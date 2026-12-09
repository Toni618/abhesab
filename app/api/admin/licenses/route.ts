// پنل مدیر — GET فهرست لایسنس‌ها / POST ایجاد لایسنس
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { generateLicenseCode } from "@/lib/security";
import { isLicenseRole } from "@/lib/roles";

async function requireAdmin() {
  const u = await getSessionUser();
  if (!u || u.role !== "SUPER_ADMIN") return null;
  return u;
}

export async function GET() {
  const u = await requireAdmin();
  if (!u) return NextResponse.json({ ok: false, error: "فقط مدیر کل" }, { status: 403 });
  const licenses = await db.license.findMany({
    select: {
      id: true, code: true, role: true, isAdmin: true, status: true, issuedAt: true, expiresAt: true,
      deviceHash: true, deviceLabel: true, activatedAt: true, note: true, lastUsedAt: true,
      user: { select: { id: true, name: true, email: true, role: true, isActive: true } },
      activations: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, deviceLabel: true, success: true, reason: true, createdAt: true } },
    },
    orderBy: { issuedAt: "desc" },
  });
  const stats = {
    total: licenses.length,
    active: licenses.filter((l) => l.status === "ACTIVE").length,
    unused: licenses.filter((l) => l.status === "UNUSED").length,
    expired: licenses.filter((l) => l.status === "EXPIRED").length,
    suspended: licenses.filter((l) => l.status === "SUSPENDED").length,
  };
  return NextResponse.json({ ok: true, licenses, stats });
}

export async function POST(req: NextRequest) {
  const u = await requireAdmin();
  if (!u) return NextResponse.json({ ok: false, error: "فقط مدیر کل" }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const monthsInput = Number(body.months ?? 12);
  if (!Number.isInteger(monthsInput) || monthsInput < 1 || monthsInput > 60) {
    return NextResponse.json({ ok: false, error: "مدت لایسنس باید عدد صحیح بین ۱ تا ۶۰ ماه باشد." }, { status: 400 });
  }
  const months = monthsInput;
  const role = body.role ?? "FARMER";
  if (!isLicenseRole(role)) return NextResponse.json({ ok: false, error: "نقش انتخاب‌شده معتبر نیست؛ مدیر کل با این مسیر صادر نمی‌شود." }, { status: 400 });
  const note = (body.note ?? "").toString().slice(0, 200);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "کاربر آب‌حساب";
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase().slice(0, 190) : null;
  if (email && await db.user.findFirst({ where: { email } })) return NextResponse.json({ ok: false, error: "این ایمیل قبلاً به یک حساب متصل است؛ برای هر کاربر ایمیل یکتا وارد کنید." }, { status: 409 });
  const code = generateLicenseCode();
  const lic = await db.$transaction(async (tx) => {
    const created = await tx.license.create({
      data: { code, role, isAdmin: false, expiresAt: new Date(Date.now() + months * 30.44 * 86400000), note },
    });
    await tx.user.create({ data: { name: name || "کاربر آب‌حساب", email, role, licenseId: created.id, isActive: false } });
    return created;
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "LICENSE_CREATE", entity: lic.id, detail: `نقش ${role}؛ شناسه ${lic.id}` } });
  return NextResponse.json({ ok: true, license: lic });
}

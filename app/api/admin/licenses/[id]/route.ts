// مدیریت لایسنس — PATCH /api/admin/licenses/[id]
// actions: block | unblock | renew(months) | release-device | revoke
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isLicenseRole } from "@/lib/roles";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u || u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "فقط مدیر کل" }, { status: 403 });
  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const action = String(body.action ?? "");
  const lic = await db.license.findUnique({ where: { id } });
  if (!lic) return NextResponse.json({ ok: false, error: "لایسنس یافت نشد" }, { status: 404 });

  let updated = lic;
  if (action === "block") {
    updated = await db.license.update({ where: { id }, data: { status: "SUSPENDED" } });
  } else if (action === "unblock") {
    updated = await db.license.update({ where: { id }, data: { status: lic.deviceHash ? "ACTIVE" : "UNUSED" } });
  } else if (action === "renew") {
    const months = Number(body.months ?? 12);
    if (!Number.isInteger(months) || months < 1 || months > 60) {
      return NextResponse.json({ ok: false, error: "مدت تمدید باید عدد صحیح بین ۱ تا ۶۰ ماه باشد." }, { status: 400 });
    }
    const base = Math.max(Date.now(), lic.expiresAt.getTime());
    updated = await db.license.update({ where: { id }, data: { expiresAt: new Date(base + months * 30.44 * 86400000), status: "ACTIVE" } });
  } else if (action === "release-device") {
    if (!body.confirm) return NextResponse.json({ ok: false, error: "آزادسازی دستگاه نیازمند تأیید صریح مدیر است (confirm=true)" }, { status: 400 });
    updated = await db.license.update({ where: { id }, data: { deviceHash: null, deviceLabel: null, status: "UNUSED" } });
  } else if (action === "revoke") {
    updated = await db.license.update({ where: { id }, data: { status: "REVOKED" } });
  } else if (action === "change-role") {
    const role = body.role;
    if (lic.isAdmin || !isLicenseRole(role)) return NextResponse.json({ ok: false, error: "نقش مدیر کل قابل تغییر از این مسیر نیست؛ نقش انتخابی نیز باید مجاز باشد." }, { status: 400 });
    updated = await db.$transaction(async (tx) => {
      const next = await tx.license.update({ where: { id }, data: { role } });
      await tx.user.updateMany({ where: { licenseId: id }, data: { role } });
      return next;
    });
  } else {
    return NextResponse.json({ ok: false, error: "عملیات ناشناخته" }, { status: 400 });
  }
  await db.auditLog.create({ data: { userId: u.uid, action: `LICENSE_${action.toUpperCase()}`, entity: id, detail: `کد لایسنس؛ چهار نویسه پایانی: ${lic.code.slice(-4)}` } });
  return NextResponse.json({ ok: true, license: updated });
}

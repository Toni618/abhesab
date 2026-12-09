import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isLicenseRole } from "@/lib/roles";

async function canManage(orgId: string, userId: string, role: string) {
  if (role === "SUPER_ADMIN") return true;
  const org = await db.organization.findUnique({ where: { id: orgId }, include: { members: { where: { userId, status: "ACTIVE" } } } });
  return Boolean(org && (org.ownerId === userId || org.members.some((m) => m.role === "ORG_MANAGER")));
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const org = await db.organization.findUnique({ where: { id }, include: { members: { include: { user: { select: { id: true, name: true, email: true, role: true, isActive: true } } } } } });
  if (!org || !(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "سازمان یافت نشد یا دسترسی ندارید." }, { status: 404 });
  return NextResponse.json({ ok: true, members: org.members });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "اجازه مدیریت اعضا ندارید." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body.role;
  if (!email || !isLicenseRole(role)) return NextResponse.json({ ok: false, error: "ایمیل و نقش معتبر لازم است." }, { status: 400 });
  const member = await db.user.findFirst({ where: { email, isActive: true, license: { is: { status: "ACTIVE" } } } });
  if (!member) return NextResponse.json({ ok: false, error: "کاربر یافت نشد؛ ابتدا از پنل مدیر کل لایسنس و حساب کاربری ایجاد کنید." }, { status: 404 });
  const org = await db.organization.findUnique({ where: { id } });
  if (role === "ORG_MANAGER" && org?.ownerId !== u.uid && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "فقط مالک سازمان یا مدیر کل می‌تواند مدیر سازمان دیگری منصوب کند." }, { status: 403 });
  const entry = await db.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: id, userId: member.id } },
    create: { organizationId: id, userId: member.id, role, status: "ACTIVE" },
    update: { role, status: "ACTIVE" },
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "ORG_MEMBER_ADD", entity: id, detail: `${member.id}:${role}` } });
  return NextResponse.json({ ok: true, member: entry, user: { id: member.id, name: member.name, email: member.email, role: member.role } });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "اجازه مدیریت اعضا ندارید." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) return NextResponse.json({ ok: false, error: "شناسه کاربر معتبر نیست." }, { status: 400 });
  const org = await db.organization.findUnique({ where: { id } });
  if (org?.ownerId === userId) return NextResponse.json({ ok: false, error: "مالک سازمان قابل حذف نیست." }, { status: 403 });
  await db.organizationMember.deleteMany({ where: { organizationId: id, userId } });
  await db.auditLog.create({ data: { userId: u.uid, action: "ORG_MEMBER_REMOVE", entity: id, detail: userId } });
  return NextResponse.json({ ok: true });
}

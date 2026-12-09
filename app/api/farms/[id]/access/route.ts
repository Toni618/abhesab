import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getFarmPermission, canFarm } from "@/lib/farm-access";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const permission = await getFarmPermission(id, u.uid, u.role);
  if (!canFarm(permission, "MANAGE")) return NextResponse.json({ ok: false, error: "فقط مالک یا مدیر سازمان می‌تواند فهرست دسترسی‌ها را ببیند." }, { status: 403 });
  const accesses = await db.farmAccess.findMany({ where: { farmId: id, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, include: { user: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ ok: true, accesses });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const permission = await getFarmPermission(id, u.uid, u.role);
  if (permission !== "OWNER" && permission !== "MANAGE") return NextResponse.json({ ok: false, error: "فقط مالک یا مدیر سازمان مجاز است." }, { status: 403 });
  let body: Record<string, unknown>;
  try { const raw: unknown = await req.json(); if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(); body = raw as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "بدنه درخواست معتبر نیست." }, { status: 400 }); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const permissionValue = body.permission;
  if (!email || !["VIEW", "ANALYZE", "COMMENT", "ANALYZE_COMMENT", "MANAGE"].includes(String(permissionValue))) return NextResponse.json({ ok: false, error: "ایمیل حساب و سطح دسترسی معتبر لازم است." }, { status: 400 });
  if (permission !== "OWNER" && permissionValue === "MANAGE") return NextResponse.json({ ok: false, error: "مدیر سازمان نمی‌تواند مالکیت یا سطح مدیریت کامل را واگذار کند." }, { status: 403 });
  const member = await db.user.findFirst({ where: { email, isActive: true, license: { is: { status: "ACTIVE" } } } });
  if (!member) return NextResponse.json({ ok: false, error: "حسابی با این ایمیل وجود ندارد؛ ابتدا برای او لایسنس و حساب صادر کنید." }, { status: 404 });
  if (member.id === u.uid) return NextResponse.json({ ok: false, error: "نمی‌توان به حساب خودتان دسترسی جداگانه داد." }, { status: 400 });
  const grant = await db.farmAccess.upsert({
    where: { farmId_userId: { farmId: id, userId: member.id } },
    create: { farmId: id, userId: member.id, permission: String(permissionValue), grantedById: u.uid },
    update: { permission: String(permissionValue), grantedById: u.uid, expiresAt: null, createdAt: new Date() },
  });
  await db.farmActivity.create({ data: { farmId: id, userId: u.uid, activityType: "ACCESS_GRANTED", description: `دسترسی ${permissionValue} برای ${member.email} ثبت شد.` } });
  await db.auditLog.create({ data: { userId: u.uid, action: "FARM_ACCESS_GRANT", entity: id, detail: `${member.id}:${permissionValue}` } });
  return NextResponse.json({ ok: true, access: grant, user: { id: member.id, name: member.name, email: member.email, role: member.role } });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const permission = await getFarmPermission(id, u.uid, u.role);
  if (permission !== "OWNER" && permission !== "MANAGE") return NextResponse.json({ ok: false, error: "اجازه لغو دسترسی ندارید." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId || userId === u.uid) return NextResponse.json({ ok: false, error: "شناسه کاربر معتبر نیست." }, { status: 400 });
  if (permission !== "OWNER") {
    const target = await db.farmAccess.findFirst({ where: { farmId: id, userId } });
    if (target?.permission === "MANAGE") return NextResponse.json({ ok: false, error: "مدیر سازمان اجازه لغو دسترسی مدیر مزرعه را ندارد." }, { status: 403 });
  }
  await db.farmAccess.deleteMany({ where: { farmId: id, userId } });
  await db.farmActivity.create({ data: { farmId: id, userId: u.uid, activityType: "ACCESS_REVOKED", description: `دسترسی کاربر ${userId} لغو شد.` } });
  await db.auditLog.create({ data: { userId: u.uid, action: "FARM_ACCESS_REVOKE", entity: id, detail: userId } });
  return NextResponse.json({ ok: true });
}

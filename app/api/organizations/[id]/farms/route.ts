import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

async function canManageOrg(id: string, userId: string, role: string) {
  if (role === "SUPER_ADMIN") return true;
  const org = await db.organization.findUnique({ where: { id }, include: { members: { where: { userId, status: "ACTIVE" } } } });
  return Boolean(org && (org.ownerId === userId || org.members.some((m) => m.role === "ORG_MANAGER")));
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManageOrg(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "سازمان یافت نشد یا دسترسی ندارید." }, { status: 404 });
  const farms = await db.farm.findMany({ where: { organizationId: id }, include: { owner: { select: { id: true, name: true, email: true } }, fields: { select: { id: true, areaHa: true } } }, orderBy: { createdAt: "asc" } });
  return NextResponse.json({ ok: true, farms });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const farmId = typeof body.farmId === "string" ? body.farmId : "";
  if (!farmId) return NextResponse.json({ ok: false, error: "شناسه مزرعه الزامی است." }, { status: 400 });
  const [farm, org, membership] = await Promise.all([
    db.farm.findUnique({ where: { id: farmId } }),
    db.organization.findUnique({ where: { id } }),
    db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: id, userId: u.uid } } }),
  ]);
  if (!farm || !org) return NextResponse.json({ ok: false, error: "مزرعه یا سازمان یافت نشد." }, { status: 404 });
  // A non-admin must be an active organization member AND the farm owner. This is the owner's explicit consent.
  if (u.role !== "SUPER_ADMIN" && (farm.ownerId !== u.uid || membership?.status !== "ACTIVE")) {
    return NextResponse.json({ ok: false, error: "فقط مالک مزرعه که عضو فعال این سازمان است می‌تواند اتصال را تأیید کند." }, { status: 403 });
  }
  if (farm.organizationId && farm.organizationId !== id) return NextResponse.json({ ok: false, error: "این مزرعه از قبل به سازمان دیگری متصل است؛ ابتدا اتصال قبلی را از مسیر مالک لغو کنید." }, { status: 409 });
  const updated = await db.farm.update({ where: { id: farmId }, data: { organizationId: id }, include: { organization: { select: { id: true, name: true } } } });
  await db.farmActivity.create({ data: { farmId, userId: u.uid, activityType: "ORGANIZATION_ATTACHED", description: `مزرعه به سازمان ${updated.organization?.name ?? id} متصل شد.` } });
  await db.auditLog.create({ data: { userId: u.uid, action: "FARM_ORGANIZATION_ATTACH", entity: farmId, detail: id } });
  return NextResponse.json({ ok: true, farm: updated });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const farmId = typeof body.farmId === "string" ? body.farmId : "";
  const farm = await db.farm.findFirst({ where: { id: farmId, organizationId: id } });
  if (!farm) return NextResponse.json({ ok: false, error: "اتصال مزرعه یافت نشد." }, { status: 404 });
  if (farm.ownerId !== u.uid && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "فقط مالک مزرعه می‌تواند اتصال سازمانی را لغو کند." }, { status: 403 });
  await db.farm.update({ where: { id: farmId }, data: { organizationId: null } });
  await db.auditLog.create({ data: { userId: u.uid, action: "FARM_ORGANIZATION_DETACH", entity: farmId, detail: id } });
  return NextResponse.json({ ok: true });
}

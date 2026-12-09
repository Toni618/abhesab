import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (u.role === "SUPER_ADMIN") {
    const organizations = await db.organization.findMany({ include: { members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } }, farms: { select: { id: true, name: true, province: true, county: true, ownerId: true } } }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ ok: true, organizations: organizations.map((o) => ({ ...o, currentRole: "SUPER_ADMIN", canManage: true })) });
  }
  const memberships = await db.organizationMember.findMany({
    where: { userId: u.uid, status: "ACTIVE" },
    include: { organization: { include: { members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } }, farms: { select: { id: true, name: true, province: true, county: true, ownerId: true } } } } },
  });
  const owned = await db.organization.findMany({ where: { ownerId: u.uid }, include: { members: { include: { user: { select: { id: true, name: true, email: true, role: true } } } }, farms: { select: { id: true, name: true, province: true, county: true } } } });
  const unique = new Map<string, unknown>();
  for (const m of memberships) {
    const canManage = m.organization.ownerId === u.uid || m.role === "ORG_MANAGER";
    const members = canManage ? m.organization.members : m.organization.members.filter((entry) => entry.userId === u.uid).map((entry) => ({ ...entry, user: { ...entry.user, email: null } }));
    unique.set(m.organization.id, { ...m.organization, members, currentRole: m.role, canManage });
  }
  for (const o of owned) unique.set(o.id, { ...o, currentRole: "ORG_MANAGER", canManage: true });
  return NextResponse.json({ ok: true, organizations: [...unique.values()] });
}

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (u.role !== "ORG_MANAGER" && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "ایجاد سازمان فقط برای مدیر سازمان مجاز است." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
  if (name.length < 2) return NextResponse.json({ ok: false, error: "نام سازمان حداقل دو نویسه باشد." }, { status: 400 });
  const org = await db.organization.create({ data: { name, description, ownerId: u.uid, members: { create: { userId: u.uid, role: "ORG_MANAGER", status: "ACTIVE" } } } });
  await db.auditLog.create({ data: { userId: u.uid, action: "ORG_CREATE", entity: org.id, detail: name } });
  return NextResponse.json({ ok: true, organization: org });
}

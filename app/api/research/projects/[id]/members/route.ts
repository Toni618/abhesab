import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

async function canManage(projectId: string, userId: string, role: string) {
  if (role === "SUPER_ADMIN") return true;
  const project = await db.researchProject.findUnique({ where: { id: projectId } });
  return Boolean(project && project.ownerId === userId);
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "فقط مالک پروژه می‌تواند اعضا را مدیریت کند." }, { status: 403 });
  const members = await db.researchProjectMember.findMany({ where: { projectId: id }, include: { user: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { createdAt: "asc" } });
  return NextResponse.json({ ok: true, members });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "فقط مالک پروژه می‌تواند عضو اضافه کند." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body.role === "EDITOR" ? "EDITOR" : body.role === "VIEWER" ? "VIEWER" : "";
  if (!email || !role) return NextResponse.json({ ok: false, error: "ایمیل حساب و سطح دسترسی VIEWER یا EDITOR لازم است." }, { status: 400 });
  const member = await db.user.findFirst({ where: { email, isActive: true, license: { is: { status: "ACTIVE" } } } });
  if (!member) return NextResponse.json({ ok: false, error: "کاربر فعال با این ایمیل پیدا نشد؛ ابتدا لایسنس را فعال کند." }, { status: 404 });
  if (member.id === u.uid) return NextResponse.json({ ok: false, error: "مالک پروژه از قبل دسترسی کامل دارد." }, { status: 400 });
  const entry = await db.researchProjectMember.upsert({ where: { projectId_userId: { projectId: id, userId: member.id } }, create: { projectId: id, userId: member.id, role }, update: { role } });
  await db.auditLog.create({ data: { userId: u.uid, action: "RESEARCH_MEMBER_ADD", entity: id, detail: `${member.id}:${role}` } });
  return NextResponse.json({ ok: true, member: { ...entry, user: { id: member.id, name: member.name, email: member.email, role: member.role } } });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canManage(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "فقط مالک پروژه می‌تواند عضویت را لغو کند." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) return NextResponse.json({ ok: false, error: "شناسه عضو معتبر نیست." }, { status: 400 });
  await db.researchProjectMember.deleteMany({ where: { projectId: id, userId } });
  await db.auditLog.create({ data: { userId: u.uid, action: "RESEARCH_MEMBER_REMOVE", entity: id, detail: userId } });
  return NextResponse.json({ ok: true });
}

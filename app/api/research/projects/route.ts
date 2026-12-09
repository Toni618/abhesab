import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const projects = await db.researchProject.findMany({
    where: u.role === "SUPER_ADMIN" ? {} : { OR: [{ ownerId: u.uid }, { members: { some: { userId: u.uid } } }] },
    include: { owner: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } }, members: { include: { user: { select: { id: true, name: true, email: true } } } }, documents: { select: { id: true, title: true, originalName: true, mimeType: true, fileSize: true, category: true, createdAt: true } } },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ ok: true, projects: projects.map((project) => {
    const canManageMembers = u.role === "SUPER_ADMIN" || project.ownerId === u.uid;
    const membership = project.members.find((member) => member.userId === u.uid);
    const canEditDocuments = canManageMembers || membership?.role === "EDITOR";
    const members = canManageMembers ? project.members : project.members.map((member) => ({ ...member, user: { ...member.user, email: null } }));
    return { ...project, members, canManageMembers, canEditDocuments };
  }) });
}

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (u.role !== "RESEARCHER" && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "ایجاد پروژه پژوهشی برای پژوهشگر مجاز است." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 3000) : "";
  if (title.length < 3) return NextResponse.json({ ok: false, error: "عنوان پروژه حداقل سه نویسه باشد." }, { status: 400 });
  const project = await db.researchProject.create({ data: { ownerId: u.uid, title, description } });
  await db.auditLog.create({ data: { userId: u.uid, action: "RESEARCH_PROJECT_CREATE", entity: project.id, detail: title } });
  return NextResponse.json({ ok: true, project });
}

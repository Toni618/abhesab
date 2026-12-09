import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { accessibleFarms } from "@/lib/farm-access";
import { db } from "@/lib/db";
import { ROLE_META } from "@/lib/roles";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const farms = await accessibleFarms(u.uid, u.role);
  const [memberships, projects, expertReviews] = await Promise.all([
    db.organizationMember.findMany({ where: { userId: u.uid, status: "ACTIVE" }, include: { organization: { select: { id: true, name: true } } } }),
    db.researchProject.count({ where: { OR: [{ ownerId: u.uid }, { members: { some: { userId: u.uid } } }] } }),
    db.expertReview.count({ where: { expertId: u.uid } }),
  ]);
  const ownedFarms = farms.filter((f) => f.ownerId === u.uid).length;
  const fields = farms.reduce((sum, farm) => sum + farm.fields.length, 0);
  const areaHa = farms.reduce((sum, farm) => sum + farm.fields.reduce((s, field) => s + field.areaHa, 0), 0);
  return NextResponse.json({
    ok: true,
    workspace: {
      role: u.role, roleLabel: ROLE_META[u.role as keyof typeof ROLE_META]?.label ?? "کاربر",
      description: ROLE_META[u.role as keyof typeof ROLE_META]?.description ?? "",
      farms: farms.length, ownedFarms, fields, areaHa: Math.round(areaHa * 100) / 100,
      organizations: memberships.length, researchProjects: projects, expertReviews,
      organizationNames: memberships.map((m) => m.organization.name),
      farmList: farms.map((f) => ({ id: f.id, name: f.name, province: f.province, fieldCount: f.fields.length, areaHa: f.fields.reduce((s, x) => s + x.areaHa, 0), owner: f.owner.name, organization: f.organization?.name ?? null })),
    },
  });
}

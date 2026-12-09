import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { accessibleField, getFarmPermission, canFarm, accessibleFarms } from "@/lib/farm-access";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const allowedFarmIds = (await accessibleFarms(u.uid, u.role)).map((farm) => farm.id);
  const reviews = await db.expertReview.findMany({
    where: { OR: [{ expertId: u.uid }, { farmId: { in: allowedFarmIds } }] },
    include: { farm: { select: { id: true, name: true } }, field: { select: { id: true, name: true } }, expert: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" }, take: 100,
  });
  return NextResponse.json({ ok: true, reviews });
}

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (u.role !== "AGRONOMIST" && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "ثبت نظر کارشناسی برای نقش کارشناس مجاز است." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const farmId = typeof body.farmId === "string" ? body.farmId : "";
  const fieldId = typeof body.fieldId === "string" ? body.fieldId : null;
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "";
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 8000) : "";
  if (!farmId || title.length < 3 || content.length < 10) return NextResponse.json({ ok: false, error: "مزرعه، عنوان و متن کارشناسی معتبر لازم است." }, { status: 400 });
  const permission = await getFarmPermission(farmId, u.uid, u.role);
  if (!canFarm(permission, "COMMENT")) return NextResponse.json({ ok: false, error: "برای ثبت نظر، دسترسی COMMENT لازم است." }, { status: 403 });
  if (fieldId) {
    const selectedField = await accessibleField(fieldId, u.uid, u.role, "VIEW");
    if (!selectedField || selectedField.farmId !== farmId) return NextResponse.json({ ok: false, error: "قطعه انتخاب‌شده در این مزرعه یا محدوده دسترسی نیست." }, { status: 404 });
  }
  const review = await db.expertReview.create({ data: { farmId, fieldId, expertId: u.uid, title, content } });
  await db.auditLog.create({ data: { userId: u.uid, action: "EXPERT_REVIEW_CREATE", entity: review.id, detail: title } });
  return NextResponse.json({ ok: true, review });
}

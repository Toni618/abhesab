// مزارع و قطعات — GET/POST /api/farms
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { accessibleFarms } from "@/lib/farm-access";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const farms = await accessibleFarms(u.uid, u.role);
  return NextResponse.json({ ok: true, farms });
}

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (!["FARMER", "FARM_MANAGER", "ORG_MANAGER", "SUPER_ADMIN"].includes(u.role)) {
    return NextResponse.json({ ok: false, error: "نقش شما اجازه ایجاد مزرعه جدید ندارد." }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  if (!body.name || typeof body.name !== "string" || body.name.trim().length < 2) {
    return NextResponse.json({ ok: false, error: "نام مزرعه لازم است" }, { status: 400 });
  }
  if (body.name.trim().length > 120) {
    return NextResponse.json({ ok: false, error: "نام مزرعه حداکثر ۱۲۰ نویسه است." }, { status: 400 });
  }
  const province = typeof body.province === "string" ? body.province.trim().slice(0, 120) : null;
  const county = typeof body.county === "string" ? body.county.trim().slice(0, 120) : null;
  const farm = await db.farm.create({
    data: { name: body.name.trim().slice(0, 120), ownerId: u.uid, province, county },
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "FARM_CREATE", entity: farm.id, detail: farm.name } });
  return NextResponse.json({ ok: true, farm });
}

// ثبت قطعه زمین با محدوده جغرافیایی — POST /api/fields
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { polygonAreaM2, ringCentroid } from "@/lib/geo";
import { getFarmPermission, canFarm } from "@/lib/farm-access";

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid body");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "بدنه درخواست معتبر نیست." }, { status: 400 });
  }
  if (typeof body.farmId !== "string" || typeof body.name !== "string") {
    return NextResponse.json({ ok: false, error: "شناسه مزرعه و نام قطعه الزامی است." }, { status: 400 });
  }
  const farmId = body.farmId;
  const ring = body.polygon as [number, number][];
  const name = body.name.trim();
  const cropType = typeof body.cropType === "string" && body.cropType.trim() ? body.cropType.trim() : "UNKNOWN";

  const farm = await db.farm.findUnique({ where: { id: farmId } });
  const permission = farm ? await getFarmPermission(farmId, u.uid, u.role) : null;
  if (!farm || !canFarm(permission, "MANAGE")) return NextResponse.json({ ok: false, error: "مزرعه یافت نشد یا اجازه مدیریت آن را ندارید." }, { status: 404 });
  if (!Array.isArray(ring) || ring.length < 3 || ring.length > 5000 || !ring.every((p) =>
    Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)) &&
    p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90
  )) {
    return NextResponse.json({ ok: false, error: "چندضلعی نامعتبر است؛ هر نقطه باید [طول، عرض] معتبر WGS84 باشد." }, { status: 400 });
  }
  const distinct = new Set(ring.map(([lon, lat]) => `${lon.toFixed(8)},${lat.toFixed(8)}`));
  if (distinct.size < 3) return NextResponse.json({ ok: false, error: "حداقل سه نقطه جغرافیایی متفاوت لازم است." }, { status: 400 });
  const areaM2 = polygonAreaM2(ring);
  if (!Number.isFinite(areaM2) || areaM2 <= 0) return NextResponse.json({ ok: false, error: "مساحت چندضلعی قابل محاسبه نیست." }, { status: 400 });
  const areaHa = Math.round((areaM2 / 10000) * 1000) / 1000;
  if (areaHa < 0.01) return NextResponse.json({ ok: false, error: "مساحت بسیار کوچک است (حداقل ۰٫۰۱ هکتار)" }, { status: 400 });
  if (areaHa > 20000) return NextResponse.json({ ok: false, error: "مساحت غیرمنطقی (>۲۰هزار هکتار)" }, { status: 400 });
  if (!name || name.length < 2) return NextResponse.json({ ok: false, error: "نام قطعه لازم است" }, { status: 400 });

  const c = ringCentroid(ring);
  const field = await db.field.create({
    data: {
      farmId: farm.id,
      name,
      cropType,
      areaHa,
      polygon: JSON.stringify(ring),
      centroidLat: Math.round(c[1] * 1000000) / 1000000,
      centroidLon: Math.round(c[0] * 1000000) / 1000000,
    },
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "FIELD_CREATE", entity: field.id, detail: `${name} (${areaHa}ha)` } });
  return NextResponse.json({ ok: true, field });
}

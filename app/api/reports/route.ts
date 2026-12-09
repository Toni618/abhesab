// گزارش‌ها — POST /api/reports (ساخت داده گزارش از محاسبات ذخیره‌شده)
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

// مخزن گزارش‌های تولیدشده در حافظه فرایند (در استقرار رسمی به جدول/صف منتقل می‌شود)
// سقف تعداد و پاکسازی قدیمی‌ها برای جلوگیری از رشد بی‌نهایت حافظه
const MAX_REPORTS = 100;
declare global {
  // eslint-disable-next-line no-var
  var __reports: Map<string, { userId: string; report: Record<string, unknown> }> | undefined;
}

function reportStore(): Map<string, { userId: string; report: Record<string, unknown> }> {
  globalThis.__reports = globalThis.__reports ?? new Map();
  const m = globalThis.__reports;
  while (m.size >= MAX_REPORTS) {
    const oldest = m.keys().next().value as string | undefined; // اولین کلید = قدیمی‌ترین درج
    if (oldest === undefined) break;
    m.delete(oldest);
  }
  return m;
}

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const fieldId = body.fieldId as string;
  const field = await accessibleField(fieldId, u.uid, u.role, "VIEW");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });

  const ndvi = await db.analysisResult.findMany({
    where: { fieldId: field.id, index: "NDVI" },
    orderBy: { datetime: "asc" },
  });
  const latestWater = await db.waterCalculation.findFirst({
    where: { fieldId: field.id, kind: "ET0_ETC" },
    orderBy: { createdAt: "desc" },
  });
  const latestPred = await db.cropPrediction.findFirst({
    where: { fieldId: field.id },
    orderBy: { createdAt: "desc" },
  });

  const report = {
    generatedAt: new Date().toISOString(),
    farm: { name: field.farm.name, province: field.farm.province, county: field.farm.county },
    field: {
      name: field.name, cropType: field.cropType, areaHa: field.areaHa,
      lat: field.centroidLat, lon: field.centroidLon,
      polygon: JSON.parse(field.polygon),
    },
    ndvi: ndvi.map((a) => {
      const st = JSON.parse(a.statsJson) as { mean: number; min: number; max: number; std: number; n: number };
      return {
        date: a.datetime.toISOString().slice(0, 10), sceneId: a.sceneId,
        cloudPct: a.cloudPct, ...st,
      };
    }),
    water: latestWater ? JSON.parse(latestWater.resultJson) : null,
    waterInputs: latestWater ? JSON.parse(latestWater.inputsJson) : null,
    prediction: latestPred ? { result: JSON.parse(latestPred.resultJson), modelInfo: JSON.parse(latestPred.modelInfo) } : null,
  };

  const id = crypto.randomUUID();
  reportStore().set(id, { userId: u.uid, report });
  await db.auditLog.create({ data: { userId: u.uid, action: "REPORT_GENERATE", entity: field.id, detail: id } });
  return NextResponse.json({ ok: true, reportId: id, report });
}

// تخمین عملکرد + تشخیص تنش — GET /api/yield?fieldId
// سری NDVI واقعی از جدول تحلیل‌های ذخیره‌شده (Sentinel-2) استخراج می‌شود.
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { yieldFromNdvi, detectStress, KY_TABLE, type NdviPoint } from "@/lib/yield";

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const fieldId = req.nextUrl.searchParams.get("fieldId") ?? "";
  const field = await accessibleField(fieldId, u.uid, u.role, "ANALYZE");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });

  const analyses = await db.analysisResult.findMany({
    where: { fieldId, index: "NDVI" },
    orderBy: { datetime: "asc" },
  });
  const ndvi: NdviPoint[] = analyses.map((a) => {
    const st = JSON.parse(a.statsJson) as { mean: number };
    return { date: a.datetime.toISOString().slice(0, 10), ndvi: st.mean };
  });

  const cropRow = await db.cropType.findUnique({ where: { nameFa: field.cropType } });
  const yMax = cropRow?.yMax ?? null;
  const fromNdvi = yMax !== null ? yieldFromNdvi(field.cropType, ndvi, yMax) : null;
  const alerts = detectStress(ndvi);

  // Kc-based water need from last water calculation (if exists)
  const lastCalc = await db.waterCalculation.findFirst({
    where: { fieldId }, orderBy: { createdAt: "desc" },
  });
  let etcMm: number | null = null;
  if (lastCalc) {
    const r = JSON.parse(lastCalc.resultJson) as { etcSum?: number };
    etcMm = r.etcSum ?? null;
  }

  const saved = await db.cropPrediction.create({
    data: {
      fieldId: field.id,
      kind: "YIELD_STRESS",
      resultJson: JSON.stringify({ ndviSeries: ndvi, alerts, fromNdvi }),
      modelInfo: JSON.stringify({
        methods: ["تشخیص تنش: تحلیل ناهنجاری سری NDVI (شواهد فارسی مستند)", "تخمین بیومس: میانگین فصلی NDVI نسبت به مرجع 0.75"],
        metrics: null,
        uncertainty: "بدون داده زمینی عملکرد، ارقام فقط نسبی‌اند؛ اعتبارسنجی میدانی لازم است.",
        ky: KY_TABLE[field.cropType] ?? null,
      }),
    },
  });

  return NextResponse.json({
    ok: true,
    predictionId: saved.id,
    field: { id: field.id, name: field.name, cropType: field.cropType, areaHa: field.areaHa },
    ndviSeries: ndvi,
    ndviCount: ndvi.length,
    yieldEstimate: fromNdvi,
    waterDeficitPath: etcMm,
    alerts,
    honesty: {
      note: "هیچ عدد عملکردی بدون اعتبارسنجی زمینی به‌عنوان 'دقت' گزارش نمی‌شود.",
      metricsStatus: "سنجه‌های MAE/RMSE/R² پس از جمع‌آوری داده زمینی واقعی قابل گزارش است؛ در حال حاضر داده زمینی وجود ندارد.",
    },
  });
}

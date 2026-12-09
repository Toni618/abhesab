// GET /api/models — فهرست مدل‌های AI فعال + پیش‌بینی NDVI (اگر modelId داده شود)
// GET /api/models?fieldId=... → آخرین مدل فعال + پیش‌بینی ۲ مشاهده آینده برای آن قطعه
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { forecastNdvi } from "@/lib/mltrain";
import type { RidgeModel } from "@/lib/ml";

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const fieldId = req.nextUrl.searchParams.get("fieldId");

  const artifacts = await db.modelArtifact.findMany({
    where: u.role === "SUPER_ADMIN" ? { active: true } : { active: true, OR: [{ createdBy: u.uid }, { createdBy: null }] },
    orderBy: { trainedAt: "desc" },
  });

  const models = artifacts.map((a) => ({
    id: a.id,
    kind: a.kind,
    version: a.version,
    trainedAt: a.trainedAt.toISOString(),
    sampleCount: a.sampleCount,
    metrics: JSON.parse(a.metricsJson),
    scope: JSON.parse(a.dataScopeJson),
    honesty: JSON.parse(a.honestyFaJson),
  }));

  let forecast: { date: string; predicted: number; lo: number; hi: number; horizonDays: number }[] | null = null;
  let forecastField: string | null = null;
  if (fieldId && models.length) {
    const allowedField = await accessibleField(fieldId, u.uid, u.role, "VIEW");
    const field = allowedField ? await db.field.findUnique({ where: { id: fieldId }, include: { analyses: { where: { index: "NDVI" } } } }) : null;
    if (field && field.analyses.length >= 2) {
      const reg = artifacts.find((a) => a.kind === "NDVI_FORECAST");
      if (reg) {
        const w = JSON.parse(reg.weightsJson) as { w: number[]; b: number; mu: number[]; sd: number[]; lambda: number };
        const model: RidgeModel = { w: w.w, b: w.b, scaler: { mu: w.mu, sd: w.sd }, lambda: w.lambda };
        const points = field.analyses
          .map((a) => {
            const st = JSON.parse(a.statsJson) as { mean: number };
            return { date: a.datetime.toISOString().slice(0, 10), ndvi: st.mean };
          })
          .sort((p, q) => p.date.localeCompare(q.date));
        const met = JSON.parse(reg.metricsJson) as { cv?: { rmse?: { mean?: number } }; holdout?: { rmse?: number } };
        const rmse = met?.cv?.rmse?.mean ?? met?.holdout?.rmse ?? 0.1;
        forecast = forecastNdvi(model, points, rmse, 2, 5);
        forecastField = field.name;
      }
    }
  }

  return NextResponse.json({ ok: true, models, forecast, forecastField });
}

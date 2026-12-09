// POST /api/ml/train — آموزش مدل‌های AI روی داده واقعی کاربر (مرحله ۳)
// فقط با نشست معتبر؛ داده آموزش = NDVI واقعی Sentinel-2 ذخیره‌شده خود کاربر.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/security";
import { trainModelsOnRealData } from "@/lib/mltrain";
import { round } from "@/lib/ml";
import { accessibleFarms, accessibleField } from "@/lib/farm-access";

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (!rateLimit(`ml:${u.uid}`, 5, 60_000)) {
    return NextResponse.json({ ok: false, error: "تعداد درخواست آموزش زیاد است؛ یک دقیقه صبر کنید." }, { status: 429 });
  }
  if (!["AGRONOMIST", "RESEARCHER", "SUPER_ADMIN"].includes(u.role)) {
    return NextResponse.json({ ok: false, error: "آموزش مدل برای نقش کارشناس، پژوهشگر یا مدیر کل مجاز است." }, { status: 403 });
  }
  let fieldId: string | null = null;
  try { const body = await req.json(); fieldId = typeof body?.fieldId === "string" ? body.fieldId : null; } catch { fieldId = null; }
  const farms = await accessibleFarms(u.uid, u.role);
  const allowedFieldIds = farms.flatMap((farm) => farm.fields.map((field) => field.id));
  if (fieldId && !(await accessibleField(fieldId, u.uid, u.role, "ANALYZE"))) {
    return NextResponse.json({ ok: false, error: "برای آموزش مدل به این قطعه دسترسی تحلیل ندارید." }, { status: 404 });
  }
  const r = await trainModelsOnRealData(u.uid, fieldId, allowedFieldIds);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.errorFa }, { status: 400 });

  // ذخیره artifacts + نسخه‌بندی: نسخه‌های قبلی غیرفعال می‌شوند
  const lastVer = await db.modelArtifact.aggregate({
    where: { kind: "NDVI_FORECAST", createdBy: u.uid }, _max: { version: true },
  });
  const version = (lastVer._max.version ?? 0) + 1;

  const regMetrics = {
    holdout: r.regression.holdout ? {
      mae: round(r.regression.holdout.mae), rmse: round(r.regression.holdout.rmse), r2: round(r.regression.holdout.r2, 3), n: r.regression.holdout.n,
    } : null,
    cv: {
      k: r.regression.cv.k,
      mae: { mean: round(r.regression.cv.mae.mean), std: round(r.regression.cv.mae.std) },
      rmse: { mean: round(r.regression.cv.rmse.mean), std: round(r.regression.cv.rmse.std) },
      pooled: {
        mae: round(r.regression.cv.pooled.mae), rmse: round(r.regression.cv.pooled.rmse),
        r2: round(r.regression.cv.pooled.r2, 3), n: r.regression.cv.pooled.n,
      },
      baselinePersistence: {
        mae: round(r.regression.cv.baselinePersistence.mae), rmse: round(r.regression.cv.baselinePersistence.rmse),
        r2: round(r.regression.cv.baselinePersistence.r2, 3), n: r.regression.cv.baselinePersistence.n,
      },
    },
    featureNames: r.regression.featureNames,
    lambda: r.regression.model.lambda,
  };
  const clsMetrics = r.classifier.metrics ? {
    precision: round(r.classifier.metrics.precision, 3), recall: round(r.classifier.metrics.recall, 3),
    f1: round(r.classifier.metrics.f1, 3), accuracy: round(r.classifier.metrics.accuracy, 3),
    auc: round(r.classifier.metrics.auc, 3), n: r.classifier.metrics.n, nPos: r.classifier.metrics.nPos,
    cvF1: r.classifier.cvF1 ? { mean: round(r.classifier.cvF1.mean, 3), std: round(r.classifier.cvF1.std, 3) } : null,
    featureNames: r.classifier.featureNames,
  } : null;

  const weights = {
    w: r.regression.model.w.map((v) => round(v, 6)),
    b: r.regression.model.b,
    mu: r.regression.model.scaler.mu, sd: r.regression.model.scaler.sd,
    lambda: r.regression.model.lambda,
  };
  const clsWeights = r.classifier.model ? {
    w: r.classifier.model.w.map((v) => round(v, 6)), b: round(r.classifier.model.b, 6),
    mu: r.classifier.model.scaler.mu, sd: r.classifier.model.scaler.sd,
    lr: r.classifier.model.lr, iters: r.classifier.model.iters, l2: r.classifier.model.l2,
  } : null;

  await db.modelArtifact.updateMany({ where: { kind: "NDVI_FORECAST", active: true, createdBy: u.uid }, data: { active: false } });
  await db.modelArtifact.updateMany({ where: { kind: "STRESS_CLASSIFIER", active: true, createdBy: u.uid }, data: { active: false } });

  const regArtifact = await db.modelArtifact.create({
    data: {
      kind: "NDVI_FORECAST", version, active: true,
      sampleCount: r.regression.sampleCount,
      featureNamesJson: JSON.stringify(r.regression.featureNames),
      weightsJson: JSON.stringify(weights),
      metricsJson: JSON.stringify(regMetrics),
      dataScopeJson: JSON.stringify(r.scope),
      honestyFaJson: JSON.stringify(r.honestyFa),
      createdBy: u.uid,
    },
  });
  let clsArtifactId: string | null = null;
  if (clsWeights) {
    const c = await db.modelArtifact.create({
      data: {
        kind: "STRESS_CLASSIFIER", version, active: true,
        sampleCount: r.classifier.metrics?.n ?? 0,
        featureNamesJson: JSON.stringify(r.classifier.featureNames),
        weightsJson: JSON.stringify(clsWeights),
        metricsJson: JSON.stringify(clsMetrics),
        dataScopeJson: JSON.stringify(r.scope),
        honestyFaJson: JSON.stringify([...r.honestyFa, r.classifier.messageFa]),
        createdBy: u.uid,
      },
    });
    clsArtifactId = c.id;
  }

  return NextResponse.json({
    ok: true,
    trained: true,
    version,
    regression: {
      sampleCount: r.regression.sampleCount,
      metrics: regMetrics,
    },
    classifier: {
      trained: r.classifier.trained,
      messageFa: r.classifier.messageFa,
      metrics: clsMetrics,
    },
    scope: r.scope,
    forecast: r.forecast,
    honesty: r.honestyFa,
    artifactId: regArtifact.id,
    classifierArtifactId: clsArtifactId,
  });
}

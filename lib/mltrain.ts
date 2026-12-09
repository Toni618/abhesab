// آب‌حساب — ساخت داده‌آموزش از داده واقعی سامانه + آموزش مدل‌ها (مرحله ۳)
// منبع داده: جدول AnalysisResult (میانگین NDVI محاسبه‌شده روی پیکسل‌های واقعی Sentinel-2)
//            + WeatherRecord (هواشناسی واقعی) برای ویژگی اقلیمی.
// مدل A (رگرسیون): پیش‌بینی NDVI مشاهدۀ بعدی از مقادیر مشاهده‌شده — برچسب‌ها خودِ داده واقعی‌اند.
// مدل B (دسته‌بندی): طبقه‌بندی «مشاهده پرتنش/پرخوش» بر اساس قواعد مستند زراعی (برچسب قاعده‌محور — شفاف اعلام می‌شود).
// هیچ داده ساختگی به مدل داده نمی‌شود؛ اگر داده کافی نباشد آموزش انجام نمی‌شود.

import { db } from "./db";
import {
  ridgeFit, ridgePredict, logisticFit, logisticPredict,
  regressionMetrics, classificationMetrics, blockedKFold, meanStd, round, chooseForecaster, type ForecasterChoice,
  type RidgeModel, type LogisticModel, type RegressionMetrics, type ClassificationMetrics,
} from "./ml";

export type NdviRow = { fieldId: string; date: string; ndvi: number };

export type ForecastPoint = { date: string; predicted: number; lo: number; hi: number; horizonDays: number };

export type TrainOutcome = {
  ok: true;
  regression: {
    featureNames: string[];
    sampleCount: number;
    holdout: RegressionMetrics | null;
    cv: { k: number; mae: { mean: number; std: number }; rmse: { mean: number; std: number }; pooled: { mae: number; rmse: number; r2: number; n: number }; baselinePersistence: { mae: number; rmse: number; r2: number; n: number } };
    model: RidgeModel;
  };
  classifier: {
    trained: boolean;
    messageFa: string;
    metrics: ClassificationMetrics | null;
    cvF1: { mean: number; std: number } | null;
    model: LogisticModel | null;
    featureNames: string[];
  };
  scope: {
    fieldCount: number;
    sceneCount: number;
    dateFrom: string;
    dateTo: string;
    fieldsNames: string[];
  };
  forecast: ForecastPoint[];
  forecasterChoice?: ForecasterChoice;
  honestyFa: string[];
  artifactId: string;
};

// ─── ساخت جدول ویژگی‌ها از سری‌های واقعی ──────────────────────────
// نمونه = (t): ویژگی‌ها فقط از داده تا زمان t ؛ برچسب = NDVI در t+1 (مISHED داده واقعی، بدون نشت آینده)
const FEATURE_NAMES = ["ndvi_t", "ndvi_t-1", "delta", "roll3_mean", "doy_sin", "doy_cos"];

type Sample = { x: number[]; y: number; fieldId: string; date: string };

function buildRegressionSamples(seriesByField: { fieldId: string; points: { date: string; ndvi: number }[] }[]): Sample[] {
  const out: Sample[] = [];
  for (const s of seriesByField) {
    const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
    for (let t = 1; t < pts.length - 1; t++) {
      const ndviT = pts[t].ndvi;
      const ndviPrev = pts[t - 1].ndvi;
      const delta = ndviT - ndviPrev;
      const roll3 = [pts[t].ndvi, pts[t - 1]?.ndvi, pts[t - 2]?.ndvi ?? pts[t].ndvi].filter((v) => v !== undefined);
      const roll3Mean = roll3.reduce((a, b) => a + b, 0) / roll3.length;
      const doy = dayOfYear(pts[t].date);
      out.push({
        x: [ndviT, ndviPrev, delta, roll3Mean, Math.sin((2 * Math.PI * doy) / 365.25), Math.cos((2 * Math.PI * doy) / 365.25)],
        y: pts[t + 1].ndvi,
        fieldId: s.fieldId,
        date: pts[t].date,
      });
    }
  }
  return out;
}

function dayOfYear(iso: string): number {
  const d = new Date(iso + "T00:00:00Z");
  return (d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000;
}

// ─── برچسب قاعده‌محور تنش (مستند در lib/yield.ts — شفاف) ─────────
const CLASS_FEATURES = ["ndvi", "delta_prev", "slope3", "level_mean3"];
function buildClassifierSamples(seriesByField: { fieldId: string; points: { date: string; ndvi: number }[] }[]): { x: number[]; y: number }[] {
  const out: { x: number[]; y: number }[] = [];
  for (const s of seriesByField) {
    const pts = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
    for (let t = 1; t < pts.length; t++) {
      const ndvi = pts[t].ndvi;
      const deltaPrev = ndvi - pts[t - 1].ndvi;
      const w = [pts[t].ndvi, pts[t - 1]?.ndvi, pts[t - 2]?.ndvi ?? ndvi];
      const levelMean = w.reduce((a, b) => a + b, 0) / w.length;
      const slope3 = w.length >= 2 ? (ndvi - (pts[t - 2]?.ndvi ?? ndvi)) / 2 : 0;
      // قاعده مستند زراعی (همان قواعد detectStress): افت ≥۰٫۱۵ یا سطح پایین <۰٫۲ → «پرتنش»
      const stressed = deltaPrev <= -0.15 || levelMean < 0.2;
      out.push({ x: [ndvi, deltaPrev, slope3, levelMean], y: stressed ? 1 : 0 });
    }
  }
  return out;
}

// ─── پیش‌بینی آینده NDVI (خروجی مدل روی داده واقعی) ──────────────
export function forecastNdvi(
  model: RidgeModel,
  points: { date: string; ndvi: number }[],
  rmse: number,
  steps: number,
  stepDays: number
): ForecastPoint[] {
  const pts = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const out: ForecastPoint[] = [];
  if (pts.length < 2) return out;
  const hist: { date: string; ndvi: number }[] = [...pts];
  const last = new Date(pts[pts.length - 1].date + "T00:00:00Z");
  for (let s = 1; s <= steps; s++) {
    const t = hist.length - 1;
    const ndviT = hist[t].ndvi;
    const ndviPrev = hist[t - 1].ndvi;
    const delta = ndviT - ndviPrev;
    const roll3Mean = [hist[t].ndvi, hist[t - 1]?.ndvi, hist[t - 2]?.ndvi ?? ndviT].reduce((a, b) => a + b, 0) / 3;
    const nextDate = new Date(last.getTime() + s * stepDays * 86400000);
    const doy = (nextDate.getTime() - Date.UTC(nextDate.getUTCFullYear(), 0, 1)) / 86400000;
    const x = [ndviT, ndviPrev, delta, roll3Mean, Math.sin((2 * Math.PI * doy) / 365.25), Math.cos((2 * Math.PI * doy) / 365.25)];
    const p = Math.max(-0.2, Math.min(1, ridgePredict(model, x)));
    const ci = 1.96 * rmse;
    out.push({
      date: nextDate.toISOString().slice(0, 10),
      predicted: round(p, 3),
      lo: round(Math.max(-0.2, p - ci), 3),
      hi: round(Math.min(1, p + ci), 3),
      horizonDays: s * stepDays,
    });
    hist.push({ date: nextDate.toISOString().slice(0, 10), ndvi: p });
  }
  return out;
}

// ─── آموزش کامل روی داده واقعی کاربر ─────────────────────────────
export async function trainModelsOnRealData(userId: string, focusFieldId?: string | null, allowedFieldIds?: string[]): Promise<
  | { ok: false; errorFa: string }
  | TrainOutcome
> {
  // داده واقعی: همه قطعات کاربر (یا فقط قطعه انتخابی)
  const allowedIds = allowedFieldIds ? new Set(allowedFieldIds) : null;
  const fields = await db.field.findMany({
    where: allowedIds
      ? { id: focusFieldId ? { in: [...allowedIds].filter((id) => id === focusFieldId) } : { in: [...allowedIds] } }
      : focusFieldId ? { id: focusFieldId, farm: { ownerId: userId } } : { farm: { ownerId: userId } },
    include: { analyses: { where: { index: "NDVI" } } },
  });
  if (!fields.length) return { ok: false, errorFa: "هیچ قطعه‌ای با داده NDVI برای این کاربر ثبت نشده است. ابتدا سری زمانی NDVI بسازید." };

  const seriesByField = fields
    .map((f) => ({
      fieldId: f.id,
      points: f.analyses
        .map((a) => {
          const st = JSON.parse(a.statsJson) as { mean: number };
          return { date: a.datetime.toISOString().slice(0, 10), ndvi: st.mean };
        })
        .sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter((s) => s.points.length >= 2);

  if (!seriesByField.length) return { ok: false, errorFa: "داده NDVI کافی وجود ندارد (هر قطعه حداقل ۲ مشاهده لازم دارد)." };

  const allPoints = seriesByField.flatMap((s) => s.points);
  const dates = allPoints.map((p) => p.date).sort();
  const sceneCount = allPoints.length;

  const samples = buildRegressionSamples(seriesByField);
  if (samples.length < 6) {
    return {
      ok: false,
      errorFa: `داده واقعی کافی برای آموزش نیست: فقط ${samples.length} نمونه قابل ساخت شد (حداقل ۶). برای هر قطعه سری زمانی NDVI طولانی‌تری (تعداد صحنه بیشتر) جمع کنید.`,
    };
  }

  // ترتیب زمانی نمونه‌ها (برای CV بلوکی زمانی) — بدون شافل: مدل هیچ اطلاع آینده‌ای را در ویژگی‌ها ندارد
  samples.sort((a, b) => a.date.localeCompare(b.date));
  const X = samples.map((s) => s.x);
  const y = samples.map((s) => s.y);

  // مدل نهایی روی همه نمونه‌ها
  // λ=۱۰: در آزمون روی داده واقعی (n=۱۰) پایدارتر از λ=۱ بود (RMSE 0.041 در برابر 0.052)
  const lambda = 10.0;
  const model = ridgeFit(X, y, lambda);
  if (!model) return { ok: false, errorFa: "حل عددی مدل رگرسیون ناموفق بود (ماتریس منفرد)." };

  // اعتبارسنجی متقاطع بلوکی زمانی: هر fold یک بلوک پیوسته از خط زمان؛
  // ویژگی‌های هر نمونه فقط از داده «تا زمان t» ساخته می‌شوند تا نشت آینده رخ ندهد.
  // R² به‌صورت «تجمیعی» روی کل پیش‌بینی‌های نگه‌داشته‌شده گزارش می‌شود؛
  // R² هر fold (n=۲-۳) به‌دلیل واریانس تقریباً صفرِ بلوک بی‌معناست.
  const k = Math.min(5, Math.floor(samples.length / 2) || 2);
  const folds = blockedKFold(samples.length, k).filter((f) => f.train.length >= 3 && f.test.length >= 1);
  const maes: number[] = [], rmses: number[] = [];
  const pooledTrue: number[] = [], pooledPred: number[] = [], pooledBase: number[] = [];
  for (const f of folds) {
    const Xtr = f.train.map((i) => X[i]);
    const ytr = f.train.map((i) => y[i]);
    const fm = ridgeFit(Xtr, ytr, lambda);
    if (!fm) continue;
    const yTrueF = f.test.map((i) => y[i]);
    const yhat = f.test.map((i) => ridgePredict(fm, X[i]));
    const met = regressionMetrics(yTrueF, yhat);
    if (Number.isFinite(met.mae)) maes.push(met.mae);
    if (Number.isFinite(met.rmse)) rmses.push(met.rmse);
    pooledTrue.push(...yTrueF);
    pooledPred.push(...yhat);
    pooledBase.push(...f.test.map((i) => X[i][0])); // مرجع persistence: t+1 = t
  }
  const cv = {
    k: folds.length,
    mae: meanStd(maes), rmse: meanStd(rmses),
    pooled: regressionMetrics(pooledTrue, pooledPred),
    baselinePersistence: regressionMetrics(pooledTrue, pooledBase),
  };

  // holdout زمانی (اگر نمونه کافی باشد): ۲۵٪ آخر زمانی → آزمون
  let holdout: RegressionMetrics | null = null;
  if (samples.length >= 10) {
    const nTest = Math.max(2, Math.round(samples.length * 0.25));
    const split = samples.length - nTest;
    const hm = ridgeFit(X.slice(0, split), y.slice(0, split), lambda);
    if (hm) {
      const yhat = X.slice(split).map((x) => ridgePredict(hm, x));
      holdout = regressionMetrics(y.slice(split), yhat);
    }
  }

  // ─── مدل دسته‌بندی تنش (برچسب قاعده‌محور مستند) ───────────────
  const clsSamples = buildClassifierSamples(seriesByField);
  const nPos = clsSamples.filter((c) => c.y === 1).length;
  const nNeg = clsSamples.length - nPos;
  let clsMetrics: ClassificationMetrics | null = null;
  let clsModel: LogisticModel | null = null;
  let clsCvF1: { mean: number; std: number } | null = null;
  let clsTrained = false;
  let clsMsg = "";
  if (nPos >= 2 && nNeg >= 2) {
    const Xc = clsSamples.map((c) => c.x);
    const yc = clsSamples.map((c) => c.y);
    clsModel = logisticFit(Xc, yc, { lr: 0.2, iters: 600, l2: 1e-3 });
    const probs = Xc.map((x) => logisticPredict(clsModel!, x));
    clsMetrics = classificationMetrics(yc, probs);
    // CV بلوکی
    const cFolds = blockedKFold(clsSamples.length, Math.min(5, Math.floor(clsSamples.length / 2) || 2))
      .filter((f) => f.train.length >= 3 && f.test.length >= 1);
    const f1s: number[] = [];
    for (const f of cFolds) {
      const fm = logisticFit(f.train.map((i) => Xc[i]), f.train.map((i) => yc[i]), { lr: 0.2, iters: 600, l2: 1e-3 });
      const probsT = f.test.map((i) => logisticPredict(fm, Xc[i]));
      const met = classificationMetrics(f.test.map((i) => yc[i]), probsT);
      if (Number.isFinite(met.f1)) f1s.push(met.f1);
    }
    if (f1s.length) clsCvF1 = meanStd(f1s);
    clsTrained = true;
    clsMsg = "آموزش‌دیده با برچسب‌های قاعده‌محور مستند (قواعد تشخیص تنش زراعی سامانه) — معیارها اعتبارسنجی مدل روی همان قواعد‌اند، نه داده زمینی مستقل.";
  } else {
    clsMsg = `برچسب کلاس کافی نیست (پرتنش=${nPos}، خوش‌سالم=${nNeg}؛ هر کلاس حداقل ۲ نمونه لازم است) — آموزش دسته‌بند انجام نشد.`;
  }

  // پیش‌بینی برای قطعه کانونی (اولین سری طولانی)
  const focus = focusFieldId ? seriesByField.find((s) => s.fieldId === focusFieldId) : seriesByField.sort((a, b) => b.points.length - a.points.length)[0];
  const rmseForCI = Number.isFinite(cv.rmse.mean) ? cv.rmse.mean : (holdout?.rmse ?? 0.1);
  const choice = chooseForecaster(cv.pooled.rmse, cv.baselinePersistence.rmse);
  let forecast: ForecastPoint[] = [];
  if (focus) {
    if (choice.selected === "ridge") {
      forecast = forecastNdvi(model, focus.points, rmseForCI, 2, 5);
    } else {
      // مرجع persistence: آخرین مقدار مشاهده‌شده؛ بازه اطمینان از RMSE همان مرجع
      const lastPt = [...focus.points].sort((a, b) => a.date.localeCompare(b.date)).slice(-1)[0];
      const ci = 1.96 * (Number.isFinite(cv.baselinePersistence.rmse) ? cv.baselinePersistence.rmse : 0.1);
      const base = new Date(lastPt.date + "T00:00:00Z").getTime();
      forecast = [1, 2].map((s) => ({
        date: new Date(base + s * 5 * 86400000).toISOString().slice(0, 10),
        predicted: round(lastPt.ndvi, 3),
        lo: round(Math.max(-0.2, lastPt.ndvi - ci), 3),
        hi: round(Math.min(1, lastPt.ndvi + ci), 3),
        horizonDays: s * 5,
      }));
    }
  }

  const honestyFa = [
    `داده آموزش کاملاً واقعی است: ${sceneCount} مشاهده NDVI از پیکسل‌های واقعی Sentinel-2 در ${seriesByField.length} قطعه (${dates[0]} تا ${dates[dates.length - 1]}).`,
    `تعداد نمونه (${samples.length}) برای استاندارد صنعتی کوچک است؛ معیارهای MAE/RMSE/R² به‌عنوان «اعتبارسنجی اولیه روی داده واقعی» گزارش می‌شوند، نه دقت نهایی محصول.`,
    `مدل ریج در برابر مرجع علمی persistence (پیش‌بینی t+1 = t): RMSE مدل ${Math.round(cv.pooled.rmse * 1000) / 1000} در برابر ${Math.round(cv.baselinePersistence.rmse * 1000) / 1000} مرجع — روی همان نمونه‌های نگه‌داشته‌شده.`,
    `انتخاب پیش‌بینی‌گر: ${choice.selected === "ridge" ? "مدل ریج" : "مرجع persistence"} — ${choice.reasonFa}`,
    "پیش‌بینی NDVI یک فرا-پیش‌بینی (extrapolation) از فنولوژی مشاهده‌شده است؛ فاصله اطمینان از RMSE اعتبارسنجی متقاطع محاسبه شده.",
    "محدودیت روش: اعتبارسنجی متقاطع بلوکی به‌صورت «قبل/بعد» تفکیک می‌کند اما زنجیره رو به جلو نیست و ممکن است خودهمبستگی زمانی سری NDVI را به‌طور کامل حذف نکند؛ برای ادعای تعمیم‌پذیری به آزمون مکانی/زمانی کاملاً مستقل نیاز است.",
    clsTrained
      ? "مدل دسته‌بندی تنش با برچسب‌های قاعده‌محور آموزش دیده (نه تشخیص مستقل میدانی)؛ خروجی همیشه «هشدار احتمالی» است."
      : clsMsg,
  ];

  return {
    ok: true,
    regression: {
      featureNames: FEATURE_NAMES,
      sampleCount: samples.length,
      holdout,
      cv,
      model,
    },
    classifier: {
      trained: clsTrained,
      messageFa: clsMsg,
      metrics: clsMetrics,
      cvF1: clsCvF1,
      model: clsModel,
      featureNames: CLASS_FEATURES,
    },
    scope: {
      fieldCount: seriesByField.length,
      sceneCount,
      dateFrom: dates[0],
      dateTo: dates[dates.length - 1],
      fieldsNames: fields.filter((f) => seriesByField.some((s) => s.fieldId === f.id)).map((f) => f.name),
    },
    forecast,
    forecasterChoice: choice,
    honestyFa,
    artifactId: "", // توسط route پس از ذخیره پر می‌شود
  };
}

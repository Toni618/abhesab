// آب‌حساب — تخمین عملکرد و تشخیص تنش (با برچسب صریح عدم قطعیت)
// Method A: FAO-33 Doorebos & Kassam yield response to water deficit:
//   1 - Ya/Ym = Ky (1 - ETa/ETc)
// Method B: seasonal NDVI integration heuristic (documented as estimate).

export type NdviPoint = { date: string; ndvi: number };

export const KY_TABLE: Record<string, number> = {
  گندم: 1.0, جو: 1.0, ذرت: 1.25, پنبه: 0.85, چغندرقند: 1.0,
  سیب‌زمینی: 1.1, گوجه‌فرنگی: 1.05, آفتابگردان: 0.95, برنج: 1.1, یونجه: 0.9,
};

export type YieldEstimate = {
  method: string;
  yMax: number; // t/ha attainable
  waterSupplyRatio: number | null; // ETa/ETc if known
  estimatedYield: number | null; // t/ha
  uncertainty: string;
};

export function yieldFromWater(
  crop: string,
  yMax: number,
  eta: number | null,
  etc: number | null
): YieldEstimate {
  const ky = KY_TABLE[crop] ?? 1.0;
  if (eta === null || etc === null || etc <= 0) {
    return {
      method: "FAO-33 Ky (داده ETa ناقص — تخمین انجام نشد)",
      yMax, waterSupplyRatio: null, estimatedYield: null,
      uncertainty: "برای تخمین عملکرد، داده تبخیر-تعرق واقعی (ETa) یا گزارش آبیاری لازم است.",
    };
  }
  const ratio = Math.min(1, eta / etc);
  const y = yMax * (1 - ky * (1 - ratio));
  return {
    method: `FAO-33: 1−Ya/Ym = Ky·(1−ETa/ETc) با Ky=${ky}، Ym=${yMax}`,
    yMax,
    waterSupplyRatio: Math.round(ratio * 1000) / 1000,
    estimatedYield: Math.round(Math.max(0, y) * 100) / 100,
    uncertainty: "این یک تخمین مدل‌محور است: Ym و Ky از FAO-33 و ETa نیازمند داده اندازه‌گیری/آبیاری واقعی است. عدم قطعیت معمول ±۱۵ تا ۲۰٪ گزارش می‌شود.",
  };
}

/** NDVI seasonal integral heuristic: Σ NDVI over season correlates with biomass (documented relation). */
export function yieldFromNdvi(
  crop: string,
  series: NdviPoint[],
  yMax: number
): YieldEstimate {
  const season = series.filter((p) => p.ndvi > 0.25);
  if (season.length < 4) {
    return {
      method: "انتگرال فصلی NDVI",
      yMax, waterSupplyRatio: null, estimatedYield: null,
      uncertainty: "سری زمانی NDVI معتبر کافی نیست (حداقل ۴ تاریخ با NDVI>0.25).",
    };
  }
  // seasonal mean NDVI as relative vigor proxy
  const mean = season.reduce((s, p) => s + p.ndvi, 0) / season.length;
  const est = yMax * Math.max(0, Math.min(1, mean / 0.75));
  return {
    method: "برآورد بیومس از میانگین NDVI فصلی (نسبت به NDVI مرجع 0.75)",
    yMax,
    waterSupplyRatio: null,
    estimatedYield: Math.round(est * 100) / 100,
    uncertainty: "این برآورد تجربی است؛ در غیاب داده زمینی (عملکرد واقعی مزارع) فقط برای مقایسه نسبی مزارع استفاده شود.",
  };
}

// ─── تشخیص تنش گیاهی از سری NDVI واقعی ──────────────────────────
export type StressAlert = {
  level: "none" | "watch" | "warning" | "alert";
  kind: string;
  messageFa: string;
  evidence: string;
};

export function detectStress(series: NdviPoint[]): StressAlert[] {
  const alerts: StressAlert[] = [];
  const s = [...series].sort((a, b) => a.date.localeCompare(b.date));
  if (s.length < 4) return [{ level: "watch", kind: "DATA", messageFa: "داده NDVI برای تحلیل تنش کافی نیست.", evidence: "کمتر از ۴ تاریخ معتبر" }];
  const ndvi = s.map((p) => p.ndvi);
  // 1) absolute drop vs previous observation
  for (let i = 1; i < ndvi.length; i++) {
    const drop = ndvi[i - 1] - ndvi[i];
    if (drop > 0.15) {
      alerts.push({
        level: drop > 0.25 ? "alert" : "warning",
        kind: "NDVI_DROP",
        messageFa: `کاهش ناگهانی NDVI (${drop.toFixed(2)}) بین ${s[i - 1].date} و ${s[i].date} — احتمال تنش (آبیاری، آفات، یا تغییر فیزیولوژی).`,
        evidence: `NDVI: ${ndvi[i - 1].toFixed(2)} → ${ndvi[i].toFixed(2)}`,
      });
    }
  }
  // 2) linear trend over season (declining when crop should be in growth stage)
  const xs = s.map((_, i) => i);
  const { slope } = linreg(xs, ndvi);
  if (slope < -0.015) {
    alerts.push({
      level: "warning",
      kind: "TREND",
      messageFa: `روند نزولی NDVI در بازه (${slope.toFixed(3)} در هر مشاهده) — پایش میدانی توصیه می‌شود.`,
      evidence: `شیب رگرسیون: ${slope.toFixed(4)}/روز-مشاهده`,
    });
  }
  // 3) plateau: stuck at low NDVI
  const recent = ndvi.slice(-3);
  if (recent.every((v) => v < 0.2)) {
    alerts.push({
      level: "watch",
      kind: "LOW_BIOMASS",
      messageFa: "سه مشاهده اخیر NDVI پایین (<0.2) — پوشش گیاهی ضعیف یا خاک لخت.",
      evidence: `آخرین مقادیر: ${recent.map((v) => v.toFixed(2)).join(", ")}`,
    });
  }
  if (alerts.length === 0) {
    alerts.push({
      level: "none",
      kind: "OK",
      messageFa: "ناهنجاری معنادار در سری NDVI شناسایی نشد.",
      evidence: `${s.length} مشاهده تحلیل شد`,
    });
  }
  return alerts;
}

function linreg(x: number[], y: number[]) {
  const n = x.length;
  const sx = x.reduce((a, b) => a + b, 0);
  const sy = y.reduce((a, b) => a + b, 0);
  const sxy = x.reduce((s, v, i) => s + v * y[i], 0);
  const sxx = x.reduce((s, v) => s + v * v, 0);
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

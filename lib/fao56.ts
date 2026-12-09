// آب‌حساب — موتور محاسبات آب بر پایه FAO-56 Penman-Monteith
// Reference: Allen et al. (1998) FAO Irrigation & Drainage Paper No. 56.
// همه فرمول‌ها با شماره معادله کتاب FAO-56 در مستندات درج شده‌اند.

import type { DailyWeather } from "./weather";

const Gsc = 0.0820; // MJ m-2 min-1 solar constant
const albedo = 0.23;
const sigma = 4.903e-9; // MJ K-4 m-2 day-1

export type Et0Result = {
  date: string;
  et0: number; // mm/day
  inputs: {
    tMean: number; tMax: number; tMin: number;
    u2: number; rs: number; ea: number;
    es: number; delta: number; gamma: number; rso: number; rnl: number; rn: number;
    windAt: string;
    radiationSource: string;
  };
};

/** Saturation vapour pressure at T (kPa) — FAO-56 eq. 11. */
const esAt = (t: number) => 0.6108 * Math.exp(17.27 * t / (t + 237.3));

/** FAO-56 Penman-Monteith daily ET0 (mm/day). */
export function et0Fao56(
  day: DailyWeather,
  opts: { lat: number; elevation: number; windAt?: "2m" | "10m" }
): Et0Result | null {
  const tMax = day.tMax ?? null;
  const tMin = day.tMin ?? null;
  if (tMax === null || tMin === null) return null;
  const tMean = day.tMean ?? (tMax + tMin) / 2;
  if (![tMax, tMin, tMean, opts.lat, opts.elevation].every(Number.isFinite) ||
      tMax < tMin || tMax > 60 || tMin < -80 || tMean < -80 || tMean > 60 ||
      opts.lat < -90 || opts.lat > 90 || opts.elevation < -500 || opts.elevation > 9000 ||
      Math.abs(tMean + 237.3) < 1e-6) return null;
  const lat = opts.lat;
  const z = opts.elevation;
  const P = 101.3 * Math.pow((293 - 0.0065 * z) / 293, 5.26); // eq. 7
  const gamma = 0.000665 * P; // eq. 8
  const delta = 4098 * esAt(tMean) / Math.pow(tMean + 237.3, 2); // eq. 13
  if (!Number.isFinite(P) || P <= 0 || !Number.isFinite(gamma) || !Number.isFinite(delta)) return null;

  // vapour pressure: from RHmean — eq. 19: ea = RHmean/100 × (es(Tmax)+es(Tmin))/2
  if (day.rhMean === null || day.rhMean === undefined || !Number.isFinite(day.rhMean) || day.rhMean < 0 || day.rhMean > 100) return null;
  const ea = (day.rhMean / 100) * ((esAt(tMax) + esAt(tMin)) / 2);
  const es = (esAt(tMax) + esAt(tMin)) / 2;
  if (![ea, es].every(Number.isFinite) || ea < 0 || es <= 0 || ea > es * 1.05) return null;

  // wind at 2 m
  let u2: number;
  let windAt: string = opts.windAt ?? "2m";
  if (day.wind2Ms !== null && day.wind2Ms !== undefined && Number.isFinite(day.wind2Ms) && day.wind2Ms >= 0) {
    u2 = day.wind2Ms;
    windAt = "2m (measured/provider)";
  } else if (day.wind10Ms !== null && day.wind10Ms !== undefined && Number.isFinite(day.wind10Ms) && day.wind10Ms >= 0) {
    u2 = day.wind10Ms * 4.87 / Math.log(67.8 * 10 - 5.42); // FAO-56 eq. 47
    windAt = "10m→2m (FAO-56 eq.47)";
  } else {
    return null; // do not silently substitute an assumed wind speed in a scientific result
  }

  // extraterrestrial radiation — eq. 21-25
  const doy = dayOfYear(day.day);
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const dec = 0.409 * Math.sin((2 * Math.PI * doy / 365) - 1.39);
  const phi = (lat * Math.PI) / 180;
  const ws = Math.acos(
    Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(dec)))
  );
  const ra = ((24 * 60) / Math.PI) * Gsc * dr * (
    ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws)
  ); // eq. 21

  // solar radiation: Rs given. If missing, use Hargreaves' Rs (eq. 50 marked as estimate)
  let rs = day.rs ?? null;
  let radiationSource = "داده تابش ارائه‌شده توسط منبع هواشناسی";
  if (rs === null) {
    rs = 0.16 * Math.sqrt(Math.max(0, tMax - tMin)) * ra; // FAO-56 eq. 50
    radiationSource = "برآورد Hargreaves طبق FAO-56 معادله ۵۰؛ نه اندازه‌گیری تابش";
  }
  const rso = (0.75 + 2e-5 * z) * ra;
  if (!Number.isFinite(rs) || rs < 0 || !(rso > 0)) return null;
  const rns = (1 - albedo) * rs;
  // FAO-56 eq. 39: cloudiness function (1.35 Rs/Rso − 0.35) with the ratio
  // limited to the 0.3–1.0 range recommended by FAO-56 before applying it.
  const cloudRatio = Math.min(1, Math.max(0.3, rs / rso));
  const rnl = sigma * (Math.pow(tMax + 273.16, 4) + Math.pow(tMin + 273.16, 4)) / 2 *
    (0.34 - 0.14 * Math.sqrt(Math.max(0, Math.min(ea, 3)))) *
    (1.35 * cloudRatio - 0.35); // eq. 39 with cloudiness correction
  const rn = rns - rnl;

  const num = 0.408 * delta * rn + gamma * (900 / (tMean + 273)) * u2 * (es - ea);
  const den = delta + gamma * (1 + 0.34 * u2);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
  const rawEt0 = num / den;
  if (!Number.isFinite(rawEt0) || rawEt0 < -2 || rawEt0 > 25) return null;
  const et0 = Math.max(0, rawEt0);
  return {
    date: day.day,
    et0: Math.round(et0 * 100) / 100,
    inputs: {
      tMean, tMax, tMin, u2: Math.round(u2 * 100) / 100, rs: Math.round(rs * 100) / 100,
      ea: Math.round(ea * 100) / 100, es: Math.round(es * 100) / 100,
      delta: Math.round(delta * 10000) / 10000, gamma: Math.round(gamma * 10000) / 10000,
      rso: Math.round(rso * 100) / 100, rnl: Math.round(rnl * 100) / 100, rn: Math.round(rn * 100) / 100,
      windAt,
      radiationSource,
    },
  };
}

function dayOfYear(day: string): number {
  const d = new Date(day + "T00:00:00Z");
  return Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400_000) + 1;
}

// ─── Kc (FAO-56 Table 12/11 + Table 17 for length) ───────────────

export type KcTable = { initial: number; dev: number; mid: number; late: number };

export const KC_TABLES: Record<string, KcTable> = {
  گندم: { initial: 0.4, dev: 0.7, mid: 1.15, late: 0.4 },
  جو: { initial: 0.4, dev: 0.75, mid: 1.15, late: 0.35 },
  ذرت: { initial: 0.4, dev: 0.8, mid: 1.15, late: 0.6 },
  پنبه: { initial: 0.4, dev: 0.8, mid: 1.18, late: 0.65 },
  چغندرقند: { initial: 0.4, dev: 0.8, mid: 1.2, late: 0.7 },
  سیب‌زمینی: { initial: 0.5, dev: 0.8, mid: 1.15, late: 0.75 },
  گوجه‌فرنگی: { initial: 0.45, dev: 0.75, mid: 1.15, late: 0.8 },
  یونجه: { initial: 0.4, dev: 0.9, mid: 1.05, late: 0.85 },
  برنج: { initial: 1.05, dev: 1.1, mid: 1.2, late: 0.9 },
  آفتابگردان: { initial: 0.35, dev: 0.75, mid: 1.05, late: 0.5 },
  انگور: { initial: 0.35, dev: 0.7, mid: 0.85, late: 0.45 },
  "باغ سیب": { initial: 0.35, dev: 0.75, mid: 0.95, late: 0.65 },
  هندوانه: { initial: 0.4, dev: 0.7, mid: 1.0, late: 0.75 },
  سبزیجات: { initial: 0.5, dev: 0.75, mid: 1.0, late: 0.8 },
  سایر: { initial: 0.4, dev: 0.7, mid: 1.0, late: 0.5 },
};

/** FAO-56 lengths of the four crop stages in days (Table 11), when known for the crop. */
export type StageLengths = { init: number; dev: number; mid: number; late: number };

const validStages = (s?: StageLengths | null): s is StageLengths =>
  !!s && [s.init, s.dev, s.mid, s.late].every((v) => Number.isFinite(v) && v > 0);

export function kcAt(crop: string, seasonDay: number, seasonLen: number, stages?: StageLengths | null): number {
  const t = KC_TABLES[crop] ?? KC_TABLES["سایر"];
  // FAO-56: 4 stages. Lengths in days from the crop library (Table 11) when available,
  // otherwise the generic 15/35/35/15 percent fractions of the season.
  const dI = validStages(stages) ? stages.init : 0.15 * seasonLen;
  const dD = validStages(stages) ? dI + stages.dev : dI + 0.35 * seasonLen;
  const dM = validStages(stages) ? dD + stages.mid : dD + 0.35 * seasonLen;
  const fD = validStages(stages) ? stages.dev : 0.35 * seasonLen;
  const fL = validStages(stages) ? stages.late : 0.15 * seasonLen;
  if (seasonDay <= dI) {
    // linear from Kc_ini (with fraction of ground cover assumed)
    return t.initial;
  }
  if (seasonDay <= dD) {
    const f = (seasonDay - dI) / fD;
    return t.initial + f * (t.mid - t.initial);
  }
  if (seasonDay <= dM) return t.mid;
  const f = (seasonDay - dM) / fL;
  return t.mid + f * (t.late - t.mid);
}

export type EtcDaily = { date: string; et0: number; kc: number; etc: number };

export function etcSeason(
  crop: string,
  et0Series: Et0Result[],
  seasonStartDay: Date,
  seasonLengthDays: number,
  stages?: StageLengths | null
): EtcDaily[] {
  const out: EtcDaily[] = [];
  for (let i = 0; i < et0Series.length; i++) {
    const d = new Date(et0Series[i].date + "T00:00:00Z");
    const dayOfSeason = Math.round((d.getTime() - seasonStartDay.getTime()) / 86400_000);
    if (dayOfSeason < 0 || dayOfSeason > seasonLengthDays) continue;
    const kc = kcAt(crop, dayOfSeason, seasonLengthDays, stages);
    out.push({
      date: et0Series[i].date,
      et0: et0Series[i].et0,
      kc,
      etc: Math.round(kc * et0Series[i].et0 * 100) / 100,
    });
  }
  return out;
}

/** Simplified daily climatic deficit Σ max(0, ETc − precipitation).
 * This is not effective rainfall or a validated net irrigation requirement.
 */
export function climaticDeficit(etcSeries: EtcDaily[], precipitation: Record<string, number | null>) {
  let etcSum = 0, precipitationSum = 0, deficitSum = 0;
  const daily: { date: string; etc: number; precipitation: number | null; deficit: number | null }[] = [];
  for (const d of etcSeries) {
    const p = precipitation[d.date];
    etcSum += d.etc;
    if (p === null || p === undefined || !Number.isFinite(p) || p < 0) {
      daily.push({ date: d.date, etc: d.etc, precipitation: null, deficit: null });
      continue;
    }
    precipitationSum += p;
    const deficit = Math.max(0, d.etc - p);
    deficitSum += deficit;
    daily.push({ date: d.date, etc: d.etc, precipitation: p, deficit });
  }
  const complete = daily.length > 0 && daily.every((d) => d.deficit !== null);
  return {
    etcSum,
    precipitationSum: complete ? precipitationSum : null,
    deficitSum: complete ? deficitSum : null,
    daily,
    complete,
  };
}

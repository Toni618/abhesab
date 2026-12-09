// آب‌حساب — منابع هواشناسی واقعی
// Open-Meteo (بدون کلید) + NASA POWER (بدون کلید) با کش در پایگاه داده.
// هر دو سرویس در Sandbox آزمایش و تأیید شده‌اند.

import { db } from "./db";

export type DailyWeather = {
  day: string; // YYYY-MM-DD
  tMin: number | null; // °C
  tMax: number | null;
  tMean: number | null;
  rhMean: number | null; // %
  wind10: number | null; // km/h (Open-Meteo) or m/s (POWER — converted)
  wind10Ms: number | null; // m/s at 10 m
  wind2Ms: number | null; // m/s at 2 m (e.g. NASA POWER WS2M)
  rs: number | null; // MJ/m²/day solar radiation
  precip: number | null; // mm
  provider: string;
};

const OM_CACHE_TTL_MS = 6 * 3600_000;

function omUrl(lat: number, lon: number, from: string, to: string) {
  return (
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${from}&end_date=${to}&daily=temperature_2m_max,temperature_2m_min,` +
    `temperature_2m_mean,relative_humidity_2m_mean,wind_speed_10m_mean,` +
    `shortwave_radiation_sum,precipitation_sum,et0_fao_evapotranspiration&timezone=UTC`
  );
}

type OmResp = {
  daily?: {
    time: string[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    temperature_2m_mean: (number | null)[];
    relative_humidity_2m_mean: (number | null)[];
    wind_speed_10m_mean: (number | null)[];
    shortwave_radiation_sum: (number | null)[];
    precipitation_sum: (number | null)[];
    et0_fao_evapotranspiration: (number | null)[];
  };
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    relative_humidity_2m: (number | null)[];
    wind_speed_10m: (number | null)[];
  };
  elevation?: number;
};

export async function fetchOpenMeteo(
  lat: number,
  lon: number,
  from: string,
  to: string
): Promise<{ days: DailyWeather[]; elevation: number | null }> {
  const res = await fetch(omUrl(lat, lon, from, to), { signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`Open-Meteo: HTTP ${res.status}`);
  const j = (await res.json()) as OmResp;
  const d = j.daily;
  if (!d || !d.time?.length) throw new Error("Open-Meteo: داده روزانه برگشت نکرد");
  const days: DailyWeather[] = d.time.map((t, i) => ({
    day: t,
    tMax: d.temperature_2m_max[i],
    tMin: d.temperature_2m_min[i],
    tMean: d.temperature_2m_mean[i],
    rhMean: d.relative_humidity_2m_mean[i],
    wind10: d.wind_speed_10m_mean[i],
    wind10Ms: d.wind_speed_10m_mean[i] !== null ? (d.wind_speed_10m_mean[i] as number) / 3.6 : null,
    wind2Ms: null,
    rs: d.shortwave_radiation_sum[i],
    precip: d.precipitation_sum[i],
    provider: "OPEN_METEO",
  }));
  return { days, elevation: j.elevation ?? null };
}

/** Open-Meteo 7-day forecast. Hourly wind/RH/temperature are averaged per UTC day. */
export async function fetchOpenMeteoForecast(lat: number, lon: number): Promise<DailyWeather[]> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,shortwave_radiation_sum,precipitation_sum,et0_fao_evapotranspiration` +
    `&forecast_days=7&timezone=UTC`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Open-Meteo forecast: HTTP ${res.status}`);
  const j = (await res.json()) as OmResp;
  const d = j.daily;
  const h = j.hourly;
  if (!d?.time?.length || !h?.time?.length) throw new Error("Open-Meteo forecast: داده روزانه/ساعتی ناقص است");

  const hourlyByDay = new Map<string, { t: number[]; rh: number[]; wind: number[] }>();
  for (let i = 0; i < h.time.length; i++) {
    const date = h.time[i].slice(0, 10);
    const row = hourlyByDay.get(date) ?? { t: [], rh: [], wind: [] };
    const t = h.temperature_2m[i], rh = h.relative_humidity_2m[i], wind = h.wind_speed_10m[i];
    if (t !== null && t !== undefined && Number.isFinite(t)) row.t.push(t);
    if (rh !== null && rh !== undefined && Number.isFinite(rh)) row.rh.push(rh);
    if (wind !== null && wind !== undefined && Number.isFinite(wind)) row.wind.push(wind);
    hourlyByDay.set(date, row);
  }
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return d.time.map((day, i) => {
    const hourly = hourlyByDay.get(day) ?? { t: [], rh: [], wind: [] };
    const windKmh = mean(hourly.wind);
    return {
      day,
      tMax: d.temperature_2m_max[i],
      tMin: d.temperature_2m_min[i],
      tMean: mean(hourly.t),
      rhMean: mean(hourly.rh),
      wind10: windKmh,
      wind10Ms: windKmh === null ? null : windKmh / 3.6,
      wind2Ms: null,
      rs: d.shortwave_radiation_sum[i],
      precip: d.precipitation_sum[i],
      provider: "OPEN_METEO_FORECAST",
    };
  });
}

// ─── NASA POWER (AG community) ────────────────────────────────────

export async function fetchNasaPower(
  lat: number,
  lon: number,
  from: string, // YYYYMMDD
  to: string
): Promise<DailyWeather[]> {
  const params = [
    "T2M_MAX", "T2M_MIN", "T2M", "RH2M", "WS2M", "ALLSKY_SFC_SW_DWN", "PRECTOTCORR",
  ].join(",");
  const url =
    `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${params}` +
    `&community=ag&longitude=${lon}&latitude=${lat}&start=${from}&end=${to}&format=JSON`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`NASA POWER: HTTP ${res.status}`);
  const j = (await res.json()) as {
    properties?: { parameter?: Record<string, Record<string, number | null>> };
  };
  const p = j.properties?.parameter;
  if (!p || !p.T2M) throw new Error("NASA POWER: پارامتری برگشت نکرد");
  const dates = Object.keys(p.T2M).sort();
  // NASA POWER fill value -999 means missing data — map to null instead of a physical value.
  const clean = (v: number | null | undefined): number | null =>
    v === null || v === undefined || v === -999 || !Number.isFinite(v) ? null : v;
  return dates.map((day8) => ({
    day: `${day8.slice(0, 4)}-${day8.slice(4, 6)}-${day8.slice(6, 8)}`,
    tMax: clean(p.T2M_MAX?.[day8]),
    tMin: clean(p.T2M_MIN?.[day8]),
    tMean: clean(p.T2M?.[day8]),
    rhMean: clean(p.RH2M?.[day8]),
    wind10: null,
    wind10Ms: null,
    wind2Ms: clean(p.WS2M?.[day8]), // NASA POWER WS2M is already at 2m
    rs: clean(p.ALLSKY_SFC_SW_DWN?.[day8]), // MJ/m²/day
    precip: clean(p.PRECTOTCORR?.[day8]),
    provider: "NASA_POWER",
  }));
}

// ─── Cache layer (DB) ─────────────────────────────────────────────

const weatherInFlight = new Map<string, Promise<DailyWeather[]>>();

export function getDailyWeatherWithCache(
  provider: "OPEN_METEO" | "NASA_POWER",
  lat: number,
  lon: number,
  from: string,
  to: string
): Promise<DailyWeather[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return Promise.reject(new Error("مختصات هواشناسی نامعتبر است؛ lat باید بین ۹۰- تا ۹۰ و lon بین ۱۸۰- تا ۱۸۰ باشد."));
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to)) || from > to) {
    return Promise.reject(new Error("بازه تاریخ هواشناسی نامعتبر است."));
  }
  const latR = Math.round(lat * 1000) / 1000;
  const lonR = Math.round(lon * 1000) / 1000;
  const key = `${provider}:${latR}:${lonR}:${from}:${to}`;
  const pending = weatherInFlight.get(key);
  if (pending) return pending;
  const task = loadDailyWeatherWithCache(provider, latR, lonR, from, to).finally(() => weatherInFlight.delete(key));
  weatherInFlight.set(key, task);
  return task;
}

async function loadDailyWeatherWithCache(
  provider: "OPEN_METEO" | "NASA_POWER",
  latR: number,
  lonR: number,
  from: string,
  to: string
): Promise<DailyWeather[]> {
  const rows: { fetchedAt: Date; dataJson: string }[] = await db.weatherRecord.findMany({
    where: { provider, lat: latR, lon: lonR, day: { gte: new Date(from), lte: new Date(to + "T23:59:59Z") } },
    orderBy: { day: "asc" },
  });
  const expectedDays = daysBetween(from, to);
  const fresh = rows.filter((r) => Date.now() - r.fetchedAt.getTime() < OM_CACHE_TTL_MS);
  if (fresh.length >= expectedDays) {
    return fresh.map((r) => JSON.parse(r.dataJson) as DailyWeather);
  }
  // fetch fresh
  const fetched =
    provider === "OPEN_METEO"
      ? (await fetchOpenMeteo(latR, lonR, from, to)).days
      : await fetchNasaPower(latR, lonR, from.replace(/-/g, ""), to.replace(/-/g, ""));
  const wanted = new Set(fetched.map((d) => d.day));
  for (const d of fetched) {
    const day = new Date(d.day + "T00:00:00Z");
    await db.weatherRecord.upsert({
      where: { provider_lat_lon_day: { provider, lat: latR, lon: lonR, day } },
      create: { provider, lat: latR, lon: lonR, day, dataJson: JSON.stringify(d) },
      update: { dataJson: JSON.stringify(d), fetchedAt: new Date() },
    }).catch(() => undefined);
  }
  return fetched.filter((d) => wanted.has(d.day));
}

function daysBetween(a: string, b: string): number {
  return Math.max(1, Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400_000) + 1);
}

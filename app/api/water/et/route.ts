// ET0 (FAO-56) و ETc فصلی — GET /api/water/et?fieldId&days
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { fetchOpenMeteo, getDailyWeatherWithCache } from "@/lib/weather";
import { et0Fao56, etcSeason, climaticDeficit, KC_TABLES, type Et0Result, type StageLengths } from "@/lib/fao56";

const SEASON_LENGTHS: Record<string, number> = {
  "گندم": 180, "جو": 155, "ذرت": 125, "پنبه": 195, "چغندرقند": 175,
  "سیب‌زمینی": 130, "گوجه‌فرنگی": 160, "آفتابگردان": 125, "برنج": 150, "یونجه": 650,
  "باغ سیب": 210, "انگور": 200, "هندوانه": 120, "سبزیجات": 90,
};

/** FAO-56 Table 11 stage lengths (days) for the crop from the DB library, when present. */
function stagesOf(c: { lengthInit: number; lengthDev: number; lengthMid: number; lengthLate: number } | null): StageLengths | null {
  if (!c) return null;
  const s = { init: c.lengthInit, dev: c.lengthDev, mid: c.lengthMid, late: c.lengthLate };
  const sum = s.init + s.dev + s.mid + s.late;
  if (![s.init, s.dev, s.mid, s.late].every((v) => Number.isFinite(v) && v > 0) || sum < 30 || sum > 700) return null;
  return s;
}

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const fieldId = q.get("fieldId") ?? "";
  const requestedDays = Number(q.get("days") ?? 120);
  if (!Number.isInteger(requestedDays) || requestedDays < 30 || requestedDays > 365) {
    return NextResponse.json({ ok: false, error: "تعداد روز باید عدد صحیح بین ۳۰ تا ۳۶۵ باشد." }, { status: 400 });
  }
  const days = requestedDays;
  const field = await accessibleField(fieldId, u.uid, u.role, "ANALYZE");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });
  if (!Number.isFinite(field.centroidLat) || !Number.isFinite(field.centroidLon) || field.centroidLat < -90 || field.centroidLat > 90 || field.centroidLon < -180 || field.centroidLon > 180) {
    return NextResponse.json({ ok: false, error: "مختصات قطعه نامعتبر است؛ طول باید بین ۱۸۰- تا ۱۸۰ و عرض بین ۹۰- تا ۹۰ باشد. قطعه را ویرایش کنید." }, { status: 422 });
  }

  const crop = field.cropType;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  try {
    let wx;
    let weatherProvider: "OPEN_METEO" | "NASA_POWER" = "OPEN_METEO";
    let elevation = field.elevationM;
    const fetchWeather = (provider: "OPEN_METEO" | "NASA_POWER") =>
      getDailyWeatherWithCache(provider, field.centroidLat, field.centroidLon, iso(from), iso(to));
    if (elevation === null || elevation === undefined) {
      // Obtain the provider's elevation metadata instead of silently assuming a regional altitude.
      try {
        const weather = await fetchOpenMeteo(field.centroidLat, field.centroidLon, iso(from), iso(to));
        wx = weather.days;
        elevation = weather.elevation;
      } catch (omError) {
        // Open-Meteo در دسترس نیست — جایگزین NASA POWER برای داده روزانه (ارتفاع همچنان لازم است)
        try { wx = await fetchWeather("NASA_POWER"); weatherProvider = "NASA_POWER"; } catch { throw omError; }
      }
      if (elevation === null || !Number.isFinite(elevation)) {
        throw new Error("ارتفاع زمین از منبع هواشناسی دریافت نشد؛ برای محاسبه معتبر FAO-56 ارتفاع را در اطلاعات زمین ثبت کنید.");
      }
      await db.field.update({ where: { id: field.id }, data: { elevationM: elevation } });
    } else {
      try {
        wx = await fetchWeather("OPEN_METEO");
      } catch (omError) {
        // جایگزین شفاف: NASA POWER پس از خطای Open-Meteo؛ باز هم داده واقعی است، نه تخمین ساختگی.
        try { wx = await fetchWeather("NASA_POWER"); weatherProvider = "NASA_POWER"; } catch { throw omError; }
      }
    }
    if (wx.length === 0) throw new Error("داده هواشناسی برای بازه انتخاب‌شده دریافت نشد.");
    const et0Series = wx.map((d) => et0Fao56(d, { lat: field.centroidLat, elevation })).filter((r): r is Et0Result => r !== null);
    if (et0Series.length === 0) throw new Error("هیچ روزی ورودی کامل FAO-56 (دما، رطوبت، باد و تابش/برآورد تابش) نداشت؛ نتیجه صفر ساختگی تولید نشد.");
    const et0Sum = et0Series.reduce((s, r) => s + r.et0, 0);

    // ETc over available series — stage lengths from the FAO-56 crop library when present
    const cropRow = await db.cropType.findUnique({ where: { nameFa: crop } });
    const stages = stagesOf(cropRow);
    const seasonLen = stages ? stages.init + stages.dev + stages.mid + stages.late : (SEASON_LENGTHS[crop] ?? 150);
    const seasonStart = new Date(new Date(to.getTime() - seasonLen * 86400000));
    const etcSeries = etcSeason(crop, et0Series, seasonStart, seasonLen, stages);
    const etcSum = etcSeries.reduce((s, d) => s + d.etc, 0);
    const precip: Record<string, number | null> = {};
    for (const d of wx) precip[d.day] = d.precip;
    const climate = climaticDeficit(etcSeries, precip);

    const kcTable = KC_TABLES[crop];
    const saved = await db.waterCalculation.create({
      data: {
        fieldId: field.id,
        kind: "ET0_ETC",
        inputsJson: JSON.stringify({ days, provider: weatherProvider, lat: field.centroidLat, lon: field.centroidLon, elevation, crop, seasonLen, stageLengths: stages }),
        resultJson: JSON.stringify({ et0Sum: Math.round(et0Sum), etcSum: Math.round(etcSum), climaticDeficitMm: climate.deficitSum === null ? null : Math.round(climate.deficitSum), etcSeries: etcSeries.slice(-90) }),
      },
    });
    await db.auditLog.create({ data: { userId: u.uid, action: "WATER_ET", entity: field.id, detail: `ET0=${Math.round(et0Sum)}mm ETc=${Math.round(etcSum)}mm` } });

    return NextResponse.json({
      ok: true,
      calculationId: saved.id,
      field: { id: field.id, name: field.name, cropType: crop, areaHa: field.areaHa, lat: field.centroidLat, lon: field.centroidLon },
      elevation,
      elevationSource: field.elevationM !== null ? "ثبت‌شده در اطلاعات قطعه" : "ارتفاع مدل‌شده توسط Open-Meteo و ذخیره‌شده برای قطعه",
      weatherDays: wx.length,
      et0ValidDays: et0Series.length,
      weatherCoveragePct: Math.round(et0Series.length / wx.length * 1000) / 10,
      et0Series: et0Series.slice(-90),
      et0SumMm: Math.round(et0Sum * 10) / 10,
      et0OpenMeteoCheckMm: null,
      crop: { name: crop, kcTable: kcTable ?? null, seasonLengthDays: seasonLen, stageLengths: stages },
      etcSeries: etcSeries.slice(-90),
      etcSumMm: Math.round(etcSum * 10) / 10,
      climaticBalance: {
        etcSumMm: Math.round(climate.etcSum * 10) / 10,
        precipitationSumMm: climate.precipitationSum === null ? null : Math.round(climate.precipitationSum * 10) / 10,
        deficitMm: climate.deficitSum === null ? null : Math.round(climate.deficitSum * 10) / 10,
        deficitM3: climate.deficitSum === null ? null : Math.round(climate.deficitSum / 1000 * field.areaHa * 10000),
        complete: climate.complete,
        daily: climate.daily.slice(-90),
      },
      notes: [
        `ET0 برآوردشده با معادله FAO-56 Penman-Monteith و ورودی‌های هواشناسی ${weatherProvider === "NASA_POWER" ? "NASA POWER (پس از خطای موقت Open-Meteo به‌عنوان منبع جایگزین واقعی)" : "Open-Meteo"} است؛ ${et0Series.length} روز از ${wx.length} روز ورودی کامل داشتند. این مقدار اندازه‌گیری مستقیم تبخیر-تعرق مزرعه نیست.`,
        "ETc = Kc × ET0 با ضرایب مرجع FAO-56 است؛ ضرایب باید با رقم، اقلیم، مدیریت و مرحله رشد محلی کالیبره شوند.",
        "کسری اقلیمی روزانه برابر مجموع max(0, ETc−بارش) است؛ این شاخص ساده است و بدون مدل بارش مؤثر، رطوبت خاک، رواناب و راندمان آبیاری نباید آن را نیاز خالص قطعی یا برداشت واقعی نامید.",
      ],
    });
  } catch (e) {
    console.error("ABHESAB water ET failed:", e);
    const reason = e instanceof Error && /دریافت نشد|داده هواشناسی|هیچ روزی/.test(e.message)
      ? e.message
      : "خطا در محاسبه یا سرویس هواشناسی؛ لطفاً دوباره تلاش کنید.";
    return NextResponse.json({ ok: false, error: `خطای محاسبه: ${reason}` }, { status: 502 });
  }
}

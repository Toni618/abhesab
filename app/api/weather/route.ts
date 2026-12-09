// هواشناسی واقعی یک قطعه — GET /api/weather?fieldId&days&provider
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { fetchOpenMeteoForecast, getDailyWeatherWithCache } from "@/lib/weather";

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const fieldId = q.get("fieldId") ?? "";
  const providerValue = q.get("provider") ?? "OPEN_METEO";
  if (providerValue !== "OPEN_METEO" && providerValue !== "NASA_POWER") {
    return NextResponse.json({ ok: false, error: "منبع هواشناسی پشتیبانی نمی‌شود." }, { status: 400 });
  }
  const provider = providerValue;
  const requestedDays = Number(q.get("days") ?? 30);
  if (!Number.isInteger(requestedDays) || requestedDays < 7 || requestedDays > 120) {
    return NextResponse.json({ ok: false, error: "تعداد روز باید عدد صحیح بین ۷ تا ۱۲۰ باشد." }, { status: 400 });
  }
  const days = requestedDays;

  const field = await accessibleField(fieldId, u.uid, u.role, "VIEW");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });
  if (!Number.isFinite(field.centroidLat) || !Number.isFinite(field.centroidLon) || field.centroidLat < -90 || field.centroidLat > 90 || field.centroidLon < -180 || field.centroidLon > 180) {
    return NextResponse.json({ ok: false, error: "مختصات قطعه نامعتبر است؛ طول باید بین ۱۸۰- تا ۱۸۰ و عرض بین ۹۰- تا ۹۰ باشد." }, { status: 422 });
  }

  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  try {
    const series = await getDailyWeatherWithCache(
      provider, field.centroidLat, field.centroidLon, iso(from), iso(to)
    );
    let forecast = null;
    if (q.get("forecast") === "1") {
      forecast = await fetchOpenMeteoForecast(field.centroidLat, field.centroidLon).catch(() => null);
    }
    return NextResponse.json({
      ok: true,
      provider,
      field: { id: field.id, name: field.name, lat: field.centroidLat, lon: field.centroidLon },
      days: series,
      forecast,
    });
  } catch (e) {
    console.error("ABHESAB weather failed:", e);
    return NextResponse.json({ ok: false, error: "سرویس هواشناسی در حال حاضر پاسخ نداد؛ لطفاً دوباره تلاش کنید." }, { status: 502 });
  }
}

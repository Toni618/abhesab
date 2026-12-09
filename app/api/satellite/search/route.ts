// جست‌وجوی واقعی صحنه‌های ماهواره‌ای — GET /api/satellite/search
import { NextRequest, NextResponse } from "next/server";
import { searchScenes } from "@/lib/stac";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const sourceValue = q.get("source") ?? "SENTINEL_2";
  if (!["SENTINEL_2", "SENTINEL_1", "LANDSAT"].includes(sourceValue)) {
    return NextResponse.json({ ok: false, error: "منبع ماهواره‌ای پشتیبانی نمی‌شود" }, { status: 400 });
  }
  const source = sourceValue as "SENTINEL_2" | "SENTINEL_1" | "LANDSAT";
  const bbox = [Number(q.get("w")), Number(q.get("s")), Number(q.get("e")), Number(q.get("n"))] as [number, number, number, number];
  const fromRaw = q.get("from");
  const toRaw = q.get("to");
  const from = new Date(fromRaw ?? new Date(Date.now() - 90 * 86400000).toISOString());
  const to = new Date(toRaw ?? new Date().toISOString());
  const maxCloud = Number(q.get("cloud") ?? 30);
  const [west, south, east, north] = bbox;
  if (bbox.some((v) => !Number.isFinite(v)) || west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    return NextResponse.json({ ok: false, error: "محدوده جغرافیایی نامعتبر است؛ طول جغرافیایی باید بین ۱۸۰- تا ۱۸۰ و عرض بین ۹۰- تا ۹۰ باشد. اگر مقدار طول جغرافیایی مثل ۴۱۷ دیدید، مختصات قطعه را اصلاح کنید." }, { status: 400 });
  }
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
    return NextResponse.json({ ok: false, error: "بازه زمانی نامعتبر است؛ تاریخ شروع باید قبل از تاریخ پایان باشد." }, { status: 400 });
  }
  if (!Number.isFinite(maxCloud) || maxCloud < 0 || maxCloud > 100) {
    return NextResponse.json({ ok: false, error: "درصد پوشش ابر باید بین صفر تا ۱۰۰ باشد." }, { status: 400 });
  }
  try {
    const scenes = await searchScenes(source, bbox, from, to, { maxCloud, limit: 25 });
    return NextResponse.json({
      ok: true,
      source,
      scenes: scenes.map((s) => ({
        sceneId: s.sceneId, datetime: s.datetime, cloudCover: s.cloudCover,
        bbox: s.bbox, satellite: s.satellite, orbit: s.orbit,
        hasPublicRaster: s.source === "SENTINEL_2",
      })),
    });
  } catch (e) {
    console.error("ABHESAB satellite search failed:", e);
    return NextResponse.json({ ok: false, error: "سرویس داده ماهواره‌ای در حال حاضر پاسخ نداد؛ لطفاً دوباره تلاش کنید." }, { status: 502 });
  }
}

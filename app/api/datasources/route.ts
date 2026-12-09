// وضعیت زنده منابع داده — GET /api/datasources
import { NextResponse } from "next/server";
import { DATA_SOURCES } from "@/lib/seed";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/security";

// نتیجه کش‌شده probe برای جلوگیری از بار/تکرار درخواست به سرویس‌های بیرونی
let probeCache: { at: number; sources: unknown[] } | null = null;
const PROBE_TTL_MS = 60_000;

async function probe(key: string): Promise<{ status: string; detail: string; ms: number }> {
  const t0 = Date.now();
  try {
    if (key === "OPEN_METEO") {
      const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=35.7&longitude=51.4&current=temperature_2m", { signal: AbortSignal.timeout(10000) });
      return { status: r.ok ? "OK" : "ERROR", detail: r.ok ? "پاسخ زنده دریافت شد" : `HTTP ${r.status}`, ms: Date.now() - t0 };
    }
    if (key === "NASA_POWER") {
      const r = await fetch("https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M&community=ag&longitude=51.4&latitude=35.7&format=JSON", { signal: AbortSignal.timeout(15000) });
      return { status: r.ok ? "OK" : "ERROR", detail: r.ok ? "پاسخ زنده دریافت شد" : `HTTP ${r.status}`, ms: Date.now() - t0 };
    }
    if (key === "SENTINEL_2") {
      const r = await fetch("https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a", { signal: AbortSignal.timeout(15000) });
      return { status: r.ok ? "OK" : "ERROR", detail: r.ok ? "کاتالوگ STAC پاسخ داد؛ دسترسی COG برای هر صحنه هنگام تحلیل جداگانه بررسی می‌شود." : `HTTP ${r.status}`, ms: Date.now() - t0 };
    }
    if (key === "SENTINEL_1") {
      const r = await fetch("https://earth-search.aws.element84.com/v1/collections/sentinel-1-grd", { signal: AbortSignal.timeout(15000) });
      const creds = Boolean(process.env.COPERNICUS_USERNAME && process.env.COPERNICUS_PASSWORD);
      return {
        status: r.ok ? (creds ? "CONFIGURED_UNVERIFIED" : "NEEDS_CREDENTIALS") : "ERROR",
        detail: r.ok
          ? creds ? "کاتالوگ در دسترس و اعتبار تنظیم شده؛ دریافت و پردازش رستر هنوز با درخواست واقعی تأیید نشده است." : "متادیتای صحنه‌ها فعال است؛ دریافت رستر نیازمند اعتبار Copernicus است"
          : `HTTP ${r.status}`,
        ms: Date.now() - t0,
      };
    }
    if (key === "LANDSAT") {
      const r = await fetch("https://earth-search.aws.element84.com/v1/collections/landsat-c2-l2", { signal: AbortSignal.timeout(15000) });
      const token = Boolean(process.env.USGS_M2M_TOKEN);
      return {
        status: r.ok ? (token ? "CONFIGURED_UNVERIFIED" : "NEEDS_CREDENTIALS") : "ERROR",
        detail: r.ok
          ? token ? "کاتالوگ در دسترس و توکن تنظیم شده؛ دریافت و پردازش رستر هنوز با درخواست واقعی تأیید نشده است." : "متادیتای صحنه‌ها فعال؛ رستر نیازمند حساب USGS M2M یا AWS requester-pays است"
          : `HTTP ${r.status}`,
        ms: Date.now() - t0,
      };
    }
    if (key === "FAO_WAPOR") {
      return { status: "NOT_IMPLEMENTED", detail: "منبع مستند شده است؛ کلاینت دریافت و پردازش داده WaPOR هنوز در این نسخه پیاده‌سازی نشده است.", ms: Date.now() - t0 };
    }
    return { status: "UNKNOWN", detail: "", ms: 0 };
  } catch (e) {
    return { status: "ERROR", detail: (e as Error).message.slice(0, 120), ms: Date.now() - t0 };
  }
}

export async function GET() {
  // این endpoint فقط health check است؛ نباید برای هر بازدید در SQLite بنویسد.
  // نوشتن lastCheckAt/lastStatus در هر درخواست باعث رقابت write و خطای Prisma P1008 می‌شد.
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (!rateLimit(`datasources:${u.uid}`, 6, 60_000)) {
    return NextResponse.json({ ok: false, error: "درخواست زیاد؛ کمی بعد دوباره امتحان کنید." }, { status: 429 });
  }
  if (probeCache && Date.now() - probeCache.at < PROBE_TTL_MS) {
    return NextResponse.json({ ok: true, sources: probeCache.sources, checkedAt: new Date(probeCache.at).toISOString(), cached: true });
  }
  const sources = await Promise.all(
    DATA_SOURCES.map(async (s) => {
      const p = await probe(s.key);
      return {
        key: s.key, nameFa: s.nameFa, nameEn: s.nameEn, url: s.url, docsUrl: s.docsUrl,
        authMode: s.authMode, requiresEnv: s.requiresEnv.split(", ").filter(Boolean),
        liveStatus: p.status, liveDetail: p.detail, latencyMs: p.ms,
      };
    })
  );
  probeCache = { at: Date.now(), sources: sources as unknown[] };
  return NextResponse.json({ ok: true, sources, checkedAt: new Date().toISOString() });
}

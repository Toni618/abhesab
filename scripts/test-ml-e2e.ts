// تست انتها-به-انتها — POST /api/ml/train روی داده ذخیره‌شده
import type { ForecastPoint } from "../lib/mltrain";

type HttpResult<T> = { status: number; headers: Headers; j: T };
type TrainResult =
  | { ok: true; version: number; regression: { sampleCount: number; metrics: unknown }; classifier: { trained: boolean; metrics: unknown; messageFa: string }; scope: unknown; forecast: ForecastPoint[]; honesty: string[] }
  | { ok: false; error?: string };
type ModelsResult = { models: unknown[]; forecast: ForecastPoint[] | null; forecastField: string | null };
// اجرا: npx tsx scripts/test-ml-e2e.ts
// پیش‌فرض: سرور production روی پورت 3000 در حال اجراست.
const BASE = "http://127.0.0.1:3000";
const DEMO_DEVICE = process.env.E2E_DEVICE_HASH ?? ""; // از env یا DB خوانده می‌شود (پایین)

async function j<T>(path: string, init?: RequestInit): Promise<HttpResult<T>> {
  const response = await fetch(BASE + path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const payload = (await response.json()) as T;
  return { status: response.status, headers: response.headers, j: payload };
}

(async () => {
  // ۱) تعیین deviceHash لایسنس نمایشی از DB (قفل واقعی دستگاه)
  // همان منطق lib/db.ts: مسیر دیتابیس از ABHESAB_DATA_DIR پیروی می‌کند تا تست E2E
  // همیشه به همان دیتابیسی که سرور با آن اجرا شده وصل شود.
  const { PrismaClient } = await import("@prisma/client");
  const pathMod = await import("node:path");
  const dataRoot = process.env.ABHESAB_DATA_DIR
    ? process.env.ABHESAB_DATA_DIR
    : pathMod.join(process.cwd(), "prisma", "data");
  const db = new PrismaClient({
    datasources: { db: { url: `file:${pathMod.join(dataRoot, "abhesab.db")}` } },
  });
  const demoCode = process.env.ABHESAB_DEMO_LICENSE;
  if (!demoCode) throw new Error("برای تست E2E مقدار ABHESAB_DEMO_LICENSE را در محیط تست تنظیم کنید.");
  const lic = await db.license.findUnique({ where: { code: demoCode } });
  const field = await db.field.findFirst({ include: { farm: true } });
  await db.$disconnect();
  if (!lic?.deviceHash) { console.error("✗ لایسنس نمایشی قفل نشده — ابتدا از UI فعال کنید."); process.exit(1); }
  const deviceHash = DEMO_DEVICE || lic.deviceHash;
  const fieldId = field?.id;

  // ۲) ورود با دستگاه ثبت‌شده → کوکی نشست
  const act = await fetch(BASE + "/api/auth/activate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ licenseCode: demoCode, deviceHash, deviceLabel: "e2e-test" }),
  });
  const cookie = (act.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  console.log("ورود:", act.status, JSON.stringify(await act.json()));
  if (act.status !== 200) process.exit(1);

  // ۳) آموزش مدل روی داده واقعی
  const tr = await j<TrainResult>("/api/ml/train", { method: "POST", body: JSON.stringify({ fieldId }), headers: { cookie } });
  console.log("\n── POST /api/ml/train:", tr.status);
  if (!tr.j.ok) { console.error("✗", tr.j.error ?? "آموزش مدل ناموفق بود"); process.exit(1); }
  const r = tr.j;
  console.log("نسخه:", r.version, "| نمونه‌ها:", r.regression.sampleCount);
  console.log("CV:", JSON.stringify(r.regression.metrics?.cv));
  console.log("holdout:", JSON.stringify(r.regression.metrics?.holdout));
  console.log("دسته‌بند:", r.classifier.trained ? JSON.stringify(r.classifier.metrics) : r.classifier.messageFa);
  console.log("scope:", JSON.stringify(r.scope));
  console.log("پیش‌بینی:", JSON.stringify(r.forecast));
  console.log("شفافیت:", ...r.honesty.map((h) => "\n  • " + h));

  // ۴) فهرست مدل‌ها + پیش‌بینی بدون آموزش مجدد
  const md = await j<ModelsResult>(`/api/models?fieldId=${fieldId}`, { headers: { cookie } });
  console.log("\n── GET /api/models:", md.status, "| مدل‌ها:", (Array.isArray(md.j.models) ? md.j.models.length : 0), "| پیش‌بینی:", JSON.stringify(md.j.forecast));

  // ۵) درستی پایه: مدل باید عدد بدهد و بازه منطقی داشته باشد
  const bad = r.forecast.some((forecast) => !(forecast.lo <= forecast.predicted && forecast.predicted <= forecast.hi));
  console.log("\nنتیجه E2E:", bad ? "✗ بازه اطمینان نامعتبر" : "✓ آموزش، معیارها و پیش‌بینی همه از داده واقعی کار کردند");
  process.exit(bad ? 1 : 0);
})();

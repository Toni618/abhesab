// بررسی و ترمیم ایمن مرکز قطعات؛ فقط با --apply تغییر می‌دهد و قبلش از SQLite نسخه پشتیبان می‌گیرد.
import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { db, DATA_ROOT } from "../lib/db";
import { ringCentroid, type Ring } from "../lib/geo";

const apply = process.argv.includes("--apply");
const dbPath = path.join(DATA_ROOT, "abhesab.db");

function validRing(value: unknown): value is Ring {
  return Array.isArray(value) && value.length >= 3 && value.length <= 5000 && value.every((p) =>
    Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)) &&
    p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90
  );
}

async function main() {
  if (!existsSync(dbPath)) throw new Error(`SQLite database not found: ${dbPath}`);
  const fields = await db.field.findMany({ select: { id: true, name: true, polygon: true, centroidLat: true, centroidLon: true } });
  const repairs: { id: string; name: string; lat: number; lon: number }[] = [];
  const invalidPolygons: string[] = [];
  for (const field of fields) {
    let ring: unknown;
    try { ring = JSON.parse(field.polygon); } catch { invalidPolygons.push(`${field.name} (${field.id}): polygon JSON خراب`); continue; }
    if (!validRing(ring)) { invalidPolygons.push(`${field.name} (${field.id}): مختصات polygon نامعتبر`); continue; }
    const centroidInvalid = !Number.isFinite(field.centroidLat) || !Number.isFinite(field.centroidLon) ||
      field.centroidLat < -90 || field.centroidLat > 90 || field.centroidLon < -180 || field.centroidLon > 180;
    if (centroidInvalid) {
      const [lon, lat] = ringCentroid(ring);
      repairs.push({ id: field.id, name: field.name, lat, lon });
    }
  }
  console.log(`قطعات بررسی‌شده: ${fields.length}`);
  console.log(`مرکز نامعتبر قابل ترمیم از polygon معتبر: ${repairs.length}`);
  for (const r of repairs) console.log(`- ${r.name}: lat=${r.lat.toFixed(6)}, lon=${r.lon.toFixed(6)}`);
  console.log(`چندضلعی‌های خراب/نامعتبر: ${invalidPolygons.length}`);
  for (const item of invalidPolygons) console.log(`! ${item}`);
  if (!apply) {
    console.log("حالت فقط بررسی بود؛ برای اعمال اصلاحات امن، دستور را با --apply اجرا کنید.");
    return;
  }
  if (!repairs.length) { console.log("اصلاحی لازم نیست."); return; }
  // Ensure any WAL pages are checkpointed before copying the SQLite main file.
  await db.$queryRawUnsafe("PRAGMA wal_checkpoint(FULL)").catch(() => undefined);
  const backup = `${dbPath}.backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(dbPath, backup);
  console.log(`نسخه پشتیبان: ${backup}`);
  for (const r of repairs) {
    await db.field.update({ where: { id: r.id }, data: { centroidLat: Math.round(r.lat * 1e6) / 1e6, centroidLon: Math.round(r.lon * 1e6) / 1e6 } });
  }
  console.log(`ترمیم انجام شد: ${repairs.length} قطعه`);
}

main().catch((e) => { console.error("ترمیم مختصات ناموفق:", e); process.exitCode = 1; }).finally(async () => db.$disconnect());

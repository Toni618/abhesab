// آب‌حساب — راه‌اندازی اولیه (bootstrap)
// Seeds: data source registry and FAO crop tables. Admin credentials are supplied only via environment.
// Seeding is idempotent.

import { db } from "./db";
import { KC_TABLES } from "./fao56";
import { isValidLicenseCodeFormat } from "./security";
import { KY_TABLE } from "./yield";

export const DATA_SOURCES: { key: string; nameFa: string; nameEn: string; url: string; authMode: string; requiresEnv: string; docsUrl: string }[] = [
  { key: "OPEN_METEO", nameFa: "Open-Meteo (هواشناسی)", nameEn: "Open-Meteo Weather API", url: "https://api.open-meteo.com/", authMode: "NONE", requiresEnv: "", docsUrl: "https://open-meteo.com/en/docs" },
  { key: "NASA_POWER", nameFa: "NASA POWER (اقلیم کشاورزی)", nameEn: "NASA POWER Agroclimatology", url: "https://power.larc.nasa.gov/", authMode: "NONE", requiresEnv: "", docsUrl: "https://power.larc.nasa.gov/docs/methodology/" },
  { key: "SENTINEL_2", nameFa: "Sentinel-2 L2A (COG عمومی)", nameEn: "Sentinel-2 L2A — Earth-Search STAC + sentinel-cogs", url: "https://earth-search.aws.element84.com/", authMode: "NONE", requiresEnv: "", docsUrl: "https://element84.com/geospatial/open-data/" },
  { key: "SENTINEL_1", nameFa: "Sentinel-1 GRD (متادیتا عمومی؛ رستر نیازمند اعتبار)", nameEn: "Sentinel-1 GRD metadata (raster: Copernicus credentials)", url: "https://dataspace.copernicus.eu/", authMode: "OAUTH", requiresEnv: "COPERNICUS_USERNAME, COPERNICUS_PASSWORD", docsUrl: "https://dataspace.copernicus.eu/explore-data/data-access" },
  { key: "LANDSAT", nameFa: "Landsat C2 L2 (متادیتا عمومی؛ رستر نیازمند حساب USGS/AWS)", nameEn: "Landsat C2 L2 metadata (raster: requester-pays)", url: "https://earth-search.aws.element84.com/", authMode: "OAUTH", requiresEnv: "USGS_M2M_TOKEN / AWS_REQUESTER_PAYS", docsUrl: "https://m2m.cr.usgs.gov/" },
  { key: "FAO_WAPOR", nameFa: "FAO WaPOR (اتصال در نقشه راه)", nameEn: "FAO WaPOR — not yet integrated", url: "https://wapor.apps.fao.org/", authMode: "NONE", requiresEnv: "", docsUrl: "https://wapor.apps.fao.org/home/WAPOR-Data/Show/2" },
];

const CROPS = [
  { nameFa: "گندم", nameEn: "Wheat", seasonStart: 11, seasonEnd: 6, len: [20, 60, 70, 30], yMax: 6.5, cost: 42_000_000, price: 65_000_000, nut: 3.3, kcalPerTon: 3.3e6 },
  { nameFa: "جو", nameEn: "Barley", seasonStart: 11, seasonEnd: 5, len: [15, 55, 60, 25], yMax: 5.0, cost: 35_000_000, price: 45_000_000, nut: 3.1, kcalPerTon: 3.1e6 },
  { nameFa: "ذرت", nameEn: "Maize", seasonStart: 5, seasonEnd: 9, len: [20, 35, 40, 30], yMax: 12.0, cost: 60_000_000, price: 90_000_000, nut: 3.6, kcalPerTon: 3.6e6 },
  { nameFa: "پنبه", nameEn: "Cotton", seasonStart: 4, seasonEnd: 10, len: [30, 50, 60, 55], yMax: 4.0, cost: 70_000_000, price: 150_000_000, nut: 0.9, kcalPerTon: 0.9e6 },
  { nameFa: "چغندرقند", nameEn: "Sugar beet", seasonStart: 3, seasonEnd: 10, len: [25, 45, 80, 25], yMax: 45.0, cost: 90_000_000, price: 22_000_000, nut: 0.8, kcalPerTon: 0.8e6 },
  { nameFa: "سیب‌زمینی", nameEn: "Potato", seasonStart: 3, seasonEnd: 8, len: [25, 30, 45, 30], yMax: 35.0, cost: 120_000_000, price: 45_000_000, nut: 0.9, kcalPerTon: 0.9e6 },
  { nameFa: "گوجه‌فرنگی", nameEn: "Tomato", seasonStart: 4, seasonEnd: 9, len: [30, 40, 60, 30], yMax: 60.0, cost: 180_000_000, price: 55_000_000, nut: 0.3, kcalPerTon: 0.3e6 },
  { nameFa: "آفتابگردان", nameEn: "Sunflower", seasonStart: 4, seasonEnd: 8, len: [20, 35, 45, 25], yMax: 3.5, cost: 45_000_000, price: 120_000_000, nut: 0.7, kcalPerTon: 0.7e6 },
  { nameFa: "برنج", nameEn: "Rice", seasonStart: 4, seasonEnd: 9, len: [30, 30, 60, 30], yMax: 6.0, cost: 150_000_000, price: 200_000_000, nut: 3.6, kcalPerTon: 3.6e6 },
  { nameFa: "یونجه", nameEn: "Alfalfa", seasonStart: 3, seasonEnd: 10, len: [10, 20, 25, 10], yMax: 18.0, cost: 55_000_000, price: 60_000_000, nut: 0.5, kcalPerTon: 0.5e6 },
];

async function runBootstrap() {
  // data sources
  for (const s of DATA_SOURCES) {
    await db.dataSource.upsert({
      where: { key: s.key },
      create: { key: s.key, nameFa: s.nameFa, nameEn: s.nameEn, url: s.url, authMode: s.authMode, requiresEnv: s.requiresEnv, docsUrl: s.docsUrl },
      update: { nameFa: s.nameFa, nameEn: s.nameEn, url: s.url, authMode: s.authMode, requiresEnv: s.requiresEnv, docsUrl: s.docsUrl },
    });
  }
  // crop types
  for (const c of CROPS) {
    const kc = KC_TABLES[c.nameFa]!;
    await db.cropType.upsert({
      where: { nameFa: c.nameFa },
      create: {
        nameFa: c.nameFa, nameEn: c.nameEn,
        kcInitial: kc.initial, kcDev: kc.dev, kcMid: kc.mid, kcLate: kc.late,
        seasonStart: c.seasonStart, seasonEnd: c.seasonEnd,
        lengthInit: c.len[0], lengthDev: c.len[1], lengthMid: c.len[2], lengthLate: c.len[3],
        ky: KY_TABLE[c.nameFa] ?? 1.0,
        yMax: c.yMax, seedCostHa: c.cost, pricePerTon: c.price,
      },
      update: {
        kcInitial: kc.initial, kcDev: kc.dev, kcMid: kc.mid, kcLate: kc.late,
        lengthInit: c.len[0], lengthDev: c.len[1], lengthMid: c.len[2], lengthLate: c.len[3],
        ky: KY_TABLE[c.nameFa] ?? 1.0, yMax: c.yMax,
      },
    });
  }
  // Admin license is never hard-coded or printed. Provision it through a secret environment variable.
  const adminCode = process.env.ABHESAB_ADMIN_LICENSE?.trim().toUpperCase();
  if (process.env.NODE_ENV === "production" && !adminCode) {
    throw new Error("ABHESAB_ADMIN_LICENSE باید در محیط production تنظیم شود؛ هیچ لایسنس مدیر پیش‌فرضی وجود ندارد.");
  }
  if (adminCode) {
    if (!isValidLicenseCodeFormat(adminCode)) throw new Error("قالب ABHESAB_ADMIN_LICENSE معتبر نیست.");
    if (adminCode === process.env.ABHESAB_DEMO_LICENSE?.trim().toUpperCase()) throw new Error("لایسنس مدیر و دمو باید متفاوت باشند.");
    // Rotating the server secret revokes any previous manager license immediately.
    await db.license.updateMany({
      where: { isAdmin: true, code: { not: adminCode } },
      data: { isAdmin: false, status: "REVOKED", deviceHash: null, deviceLabel: null },
    });
    await db.license.upsert({
      where: { code: adminCode },
      create: { code: adminCode, expiresAt: new Date("2099-12-31T23:59:59.999Z"), note: "لایسنس مدیر اصلی", isAdmin: true },
      update: { isAdmin: true, note: "لایسنس مدیر اصلی" },
    });
  }

  // Optional demo license. Disabled unless an evaluator explicitly provisions one.
  const demoCode = process.env.ABHESAB_DEMO_LICENSE?.trim().toUpperCase();
  if (demoCode) {
    if (!isValidLicenseCodeFormat(demoCode)) throw new Error("قالب ABHESAB_DEMO_LICENSE معتبر نیست.");
    const demoLicense = await db.license.upsert({
      where: { code: demoCode },
      create: { code: demoCode, expiresAt: new Date("2027-12-31T23:59:59.999Z"), note: "لایسنس نمایشی ارزیابی", isAdmin: false },
      update: { isAdmin: false },
    });
    // If an anonymized research demo DB is bundled, bind its farm-owning sample user to this optional demo license.
    const alreadyAssigned = await db.user.findFirst({ where: { licenseId: demoLicense.id } });
    const sampleOwner = alreadyAssigned ? null : await db.user.findFirst({ where: { licenseId: null, farms: { some: {} } }, orderBy: { createdAt: "asc" } });
    if (sampleOwner) await db.user.update({ where: { id: sampleOwner.id }, data: { licenseId: demoLicense.id, isActive: false, role: "FARMER" } });
  }
}

let bootstrapPromise: Promise<void> | null = null;
export function bootstrap(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((error) => {
      bootstrapPromise = null;
      throw error;
    });
  }
  return bootstrapPromise;
}

export { CROPS };

import { db } from "../lib/db";

const EXPIRY = new Date("2030-12-31T23:59:59.999Z");
const accounts = [
  { role: "FARMER", name: "کاربر نمایشی کشاورز", email: "farmer@judging.abhesab.invalid", code: "ABHESAB-KHWR-FARM-0001", admin: false },
  { role: "AGRONOMIST", name: "کاربر نمایشی کارشناس", email: "agronomist@judging.abhesab.invalid", code: "ABHESAB-KHWR-AGRO-0002", admin: false },
  { role: "FARM_MANAGER", name: "کاربر نمایشی مدیر مزرعه", email: "farmmanager@judging.abhesab.invalid", code: "ABHESAB-KHWR-MGRF-0003", admin: false },
  { role: "ORG_MANAGER", name: "کاربر نمایشی مدیر سازمان", email: "orgmanager@judging.abhesab.invalid", code: "ABHESAB-KHWR-ORGM-0004", admin: false },
  { role: "RESEARCHER", name: "کاربر نمایشی پژوهشگر", email: "researcher@judging.abhesab.invalid", code: "ABHESAB-KHWR-RESE-0005", admin: false },
  { role: "FARMER", name: "مدیر کل نمایشی داوری", email: "admin@judging.abhesab.invalid", code: "ABHESAB-KHWR-ADMN-0006", admin: true },
] as const;

async function main() {
  for (const account of accounts) {
    const license = await db.license.upsert({
      where: { code: account.code },
      create: { code: account.code, role: account.role, isAdmin: account.admin, status: "UNUSED", expiresAt: EXPIRY, note: "حساب نمایشی داوری خوارزمی؛ فقط در دیتابیس جداگانه judging" },
      update: { role: account.role, isAdmin: account.admin, status: "UNUSED", deviceHash: null, deviceLabel: null, activatedAt: null, expiresAt: EXPIRY, note: "حساب نمایشی داوری خوارزمی؛ فقط در دیتابیس جداگانه judging" },
    });
    await db.user.upsert({
      where: { licenseId: license.id },
      create: { name: account.name, email: account.email, role: account.admin ? "SUPER_ADMIN" : account.role, licenseId: license.id, isActive: false },
      update: { name: account.name, email: account.email, role: account.admin ? "SUPER_ADMIN" : account.role, isActive: false },
    });
  }
  const userRows = await db.user.findMany({ where: { license: { code: { in: accounts.map((a) => a.code) } } }, include: { license: true } });
  const byRole = new Map(userRows.map((u) => [u.license?.code ?? "", u]));
  const farmer = byRole.get(accounts[0].code)!; const agronomist = byRole.get(accounts[1].code)!;
  const farmManager = byRole.get(accounts[2].code)!; const orgManager = byRole.get(accounts[3].code)!;
  const researcher = byRole.get(accounts[4].code)!;
  const org = await db.organization.upsert({ where: { id: "khwarizmi-demo-org" }, create: { id: "khwarizmi-demo-org", name: "سازمان نمونه داوری ـ داده ساختگی", description: "تمام داده‌های این سازمان صرفاً برای نمایش قابلیت‌ها ساخته شده‌اند و داده میدانی واقعی نیستند.", ownerId: orgManager.id }, update: { name: "سازمان نمونه داوری ـ داده ساختگی", description: "داده ساختگی برای نمایش؛ نه داده میدانی", ownerId: orgManager.id } });
  for (const [user, role] of [[orgManager, "ORG_MANAGER"], [farmer, "FARMER"], [farmManager, "FARM_MANAGER"], [agronomist, "AGRONOMIST"], [researcher, "RESEARCHER"]] as const) {
    await db.organizationMember.upsert({ where: { organizationId_userId: { organizationId: org.id, userId: user.id } }, create: { organizationId: org.id, userId: user.id, role, status: "ACTIVE" }, update: { role, status: "ACTIVE" } });
  }
  const farm = await db.farm.upsert({ where: { id: "khwarizmi-demo-farm" }, create: { id: "khwarizmi-demo-farm", ownerId: farmer.id, organizationId: org.id, name: "مزرعه نمایشی ـ داده ساختگی", province: "خراسان رضوی", county: "نمونه داوری" }, update: { ownerId: farmer.id, organizationId: org.id, name: "مزرعه نمایشی ـ داده ساختگی", province: "خراسان رضوی", county: "نمونه داوری" } });
  // ارتفاع ثابت دمو برای قطعه نمایشی (درهٔ مشهد ~۹۸۵ متر)؛ مقدار راه‌اندازی نمایشی است تا محاسبه FAO-56
  // بدون وابستگی به سرویس ارتفاع بیرونی قابل اجرا باشد. در داده واقعی، ارتفاع از Open-Meteo یا ثبت کاربر می‌آید.
  const DEMO_ELEVATION_M = 985;
  await db.field.upsert({ where: { id: "khwarizmi-demo-field" }, create: { id: "khwarizmi-demo-field", farmId: farm.id, name: "قطعه نمونه ـ هندسه ساختگی", cropType: "گندم", areaHa: 12.5, polygon: JSON.stringify([[59.58,36.31],[59.59,36.31],[59.59,36.32],[59.58,36.32],[59.58,36.31]]), centroidLat: 36.315, centroidLon: 59.585, elevationM: DEMO_ELEVATION_M }, update: { farmId: farm.id, name: "قطعه نمونه ـ هندسه ساختگی", cropType: "گندم", areaHa: 12.5, polygon: JSON.stringify([[59.58,36.31],[59.59,36.31],[59.59,36.32],[59.58,36.32],[59.58,36.31]]), centroidLat: 36.315, centroidLon: 59.585, elevationM: DEMO_ELEVATION_M } });
  const grants = [[agronomist, "ANALYZE_COMMENT"], [farmManager, "MANAGE"], [researcher, "VIEW"]] as const;
  for (const [user, permission] of grants) await db.farmAccess.upsert({ where: { farmId_userId: { farmId: farm.id, userId: user.id } }, create: { farmId: farm.id, userId: user.id, permission, grantedById: farmer.id }, update: { permission, grantedById: farmer.id, expiresAt: null } });
  await db.farmActivity.create({ data: { farmId: farm.id, userId: farmer.id, activityType: "DEMO_SEED", description: "این فعالیت و داده‌های زمین ساختگی و مخصوص نمایش داوری هستند." } }).catch(() => undefined);
  const existingProject = await db.researchProject.upsert({ where: { id: "khwarizmi-demo-project" }, create: { id: "khwarizmi-demo-project", ownerId: researcher.id, title: "پروژه نمایشی اعتبارسنجی داده‌های ماهواره‌ای", description: "پروژه ساختگی برای نمایش گردش‌کار پژوهش؛ نتایج آن داده تجربی یا مقاله منتشرشده نیست." }, update: { ownerId: researcher.id, title: "پروژه نمایشی اعتبارسنجی داده‌های ماهواره‌ای", description: "داده و پروژه ساختگی مخصوص دموی داوری." } });
  await db.researchDocument.upsert({ where: { storageKey: "private-documents/demo-synthetic-protocol.csv" }, create: { projectId: existingProject.id, uploadedById: researcher.id, title: "نمونه ساختار داده ساختگی", originalName: "synthetic-demo-data.csv", storageKey: "private-documents/demo-synthetic-protocol.csv", mimeType: "text/csv", fileSize: 136, category: "DEMO" }, update: { projectId: existingProject.id, uploadedById: researcher.id, title: "نمونه ساختار داده ساختگی", originalName: "synthetic-demo-data.csv", mimeType: "text/csv", fileSize: 136, category: "DEMO" } });
  const fs = await import("node:fs/promises"); const path = await import("node:path");
  const docPath = path.join(process.env.ABHESAB_DATA_DIR ?? path.join(process.cwd(), "prisma", "data"), "private-documents", "demo-synthetic-protocol.csv");
  await fs.mkdir(path.dirname(docPath), { recursive: true });
  await fs.writeFile(docPath, "record_type,value,unit,note\nSYNTHETIC,0.42,index,نمایشی و غیرواقعی\nSYNTHETIC,12.5,ha,مساحت ساختگی برای آزمون رابط\n", { mode: 0o600 });
  console.log("Judging workspace provisioned in the configured ABHESAB_DATA_DIR. No production license or database was changed.");
}

main().catch((error) => { console.error("Judging demo provisioning failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); });

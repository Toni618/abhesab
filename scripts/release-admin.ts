// آزادسازی دستگاه لایسنس مدیر اصلی — فقط با کد محرمانه تنظیم‌شده در محیط
import { PrismaClient } from "@prisma/client";

const p = new PrismaClient();

async function main() {
  const code = process.env.ABHESAB_ADMIN_LICENSE?.trim().toUpperCase();
  if (!code) throw new Error("ABHESAB_ADMIN_LICENSE در محیط تنظیم نشده است.");
  const lic = await p.license.findUnique({ where: { code } });
  if (!lic || !lic.isAdmin) throw new Error("لایسنس مدیر اصلی یافت نشد یا نشان مدیر ندارد.");
  if (!lic.deviceHash) {
    console.log("• لایسنس مدیر اصلی از قبل آزاد است.");
    return;
  }
  await p.license.update({
    where: { id: lic.id },
    data: { deviceHash: null, deviceLabel: null, status: "UNUSED" },
  });
  const adminUser = await p.user.findFirst({ where: { licenseId: lic.id } });
  await p.auditLog.create({
    data: { userId: adminUser?.id ?? null, action: "LICENSE_RELEASE-DEVICE", entity: lic.id, detail: `مدیر اصلی؛ شناسه ${lic.id}` },
  });
  console.log("✓ قفل نصب مرورگر لایسنس مدیر آزاد شد.");
}

main().catch((e) => { console.error("✗", (e as Error).message); process.exitCode = 1; }).finally(() => p.$disconnect());

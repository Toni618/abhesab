// آب‌حساب — راه‌اندازی اولیه پایگاه داده (idempotent)
// اجرا: npm run db:seed  (پس از npm run db:push)
// ثبت: منابع داده، جدول محصولات FAO، لایسنس مدیر کل و لایسنس نمایشی.
import { bootstrap } from "../lib/seed";
import { db } from "../lib/db";

(async () => {
  try {
    await bootstrap();
    console.log("✓ راه‌اندازی اولیه انجام شد: منابع داده و محصولات FAO ثبت/به‌روز شدند.");
    console.log("  کدهای لایسنس برای امنیت در خروجی چاپ نمی‌شوند.");
  } catch (e) {
    console.error("✗ خطا در راه‌اندازی:", (e as Error).message);
    process.exit(1);
  } finally {
    await db.$disconnect();
  }
})();

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // خروجی standalone فقط برای استقرار ابری که به server.js مستقل نیاز دارد (با ABHESAB_NEXT_OUTPUT=standalone).
  // در اجرای محلی/داوری (next start) خروجی standalone ناسازگار است و سرور را متوقف می‌کند.
  ...(process.env.ABHESAB_NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  // کل سامانه نشست‌محور و پویاست؛ PPR/کش‌اجزا برای صفحات ورود‌دار کاربردی نیست
  // و پیش‌رندر ایستا را می‌شکند — حالت کلاسیک رندر پویا انتخاب شد.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

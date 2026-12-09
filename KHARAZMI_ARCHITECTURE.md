# معماری سامانه آب‌حساب — ABHESAB AI

## ۱. نمای کلی

آب‌حساب یک اپلیکیشن تک‌مخزنی Next.js 16 (App Router) با رندر پویای سمت سرور، احراز هویت نشست‌محور و دیتابیس SQLite (Prisma) است. نگاشت مستند به PostgreSQL + PostGIS برای استقرار تولید در `prisma/sql/postgis.sql` آماده است.

```
مرورگر (RTL فارسی، Vazirmatn، Leaflet، Recharts)
   │  HttpOnly session cookie (HMAC-SHA256)
   ▼
Next.js Route Handlers (app/api/**)  ← اعتبارسنجی ورودی، نقش، مالکیت، audit
   ├── lib/auth.ts + lib/security.ts   ← نشست، لایسنس، rate limit
   ├── lib/farm-access.ts + lib/permission-rules.ts + lib/roles.ts
   ├── lib/db.ts (Prisma) ──► SQLite (ABHESAB_DATA_DIR/abhesab.db)
   ├── lib/stac.ts ──► Earth-Search v1 (STAC، متادیتای صحنه)
   ├── lib/cog.ts ──► COG های عمومی Sentinel-2 (HTTP Range reads، geotiff)
   ├── lib/weather.ts ──► Open-Meteo / NASA POWER (+ کش DB)
   ├── lib/fao56.ts / lib/wateraudit.ts / lib/yield.ts / lib/optimization.ts
   ├── lib/ml.ts / lib/mltrain.ts ──► مدل‌های آموزش‌محلی
   ├── lib/llm.ts ──► سرویس LLM پیکربندی‌شده
   └── scripts/report_pdf.py (ReportLab + وزیرمتن + RTL) و ExcelJS
```

## ۲. مدل داده (Prisma، ۲۳ مدل در ۶ گروه)

۱. **هویت و لایسنس**: `User` (نقش آینه‌شده از لایسنس)، `License` (کد یکتا، وضعیت، قفل دستگاه، `role`، `isAdmin` — تنها منبع امتیاز مدیر)، `LicenseActivation`، `LoginLog`، `AuditLog`.
۲. **زمین**: `Farm` (مالک، سازمان اختیاری)، `Field` (polygon GeoJSON، مرکز، مساحت، ارتفاع)، `CropType` (Kc چهارمرحله‌ای، طول مراحل FAO-56 Table 11، Ky، yMax، هزینه/قیمت).
۳. **داده ماهواره/هواشناسی**: `SatelliteScene` (کش متادیتا)، `AnalysisResult` (آمار شاخص + PNG پوششی، یکتا در سه‌گانه field/scene/index)، `WeatherRecord` (کش روزانه به‌تفکیک منبع/مختصات/روز).
۴. **محاسبات و مدل**: `WaterCalculation` (ورودی/نتیجه JSON)، `CropPrediction`، `OptimizationScenario`، `ModelArtifact` (وزن‌ها، معیارها، دامنه داده، بندهای شفافیت — نسخه‌بندی).
۵. **همکاری**: `Organization`/`OrganizationMember`، `FarmAccess` (VIEW/ANALYZE/COMMENT/ANALYZE_COMMENT/MANAGE + انقضا)، `FarmActivity`، `ExpertReview`، `ResearchProject`/`ResearchProjectMember`/`ResearchDocument` (سند خصوصی با کلید ذخیره UUID خارج از مسیر عمومی).
۶. **دستیار**: `ChatSession`، `ChatMessage`؛ به‌علاوه `DataSource` (رجیستری منابع و وضعیت زنده).

## ۳. جریان داده‌ی تحلیل قطعه (قلب سامانه)

۱. کاربر قطعه را با چندضلعی WGS84 ثبت می‌کند؛ مساحت (ژئودزیک، شعاع اوتالیک) و مرکز محاسبه و اعتبارسنجی می‌شود (۳–۵۰۰۰ رأس، سقف مساحت، محدوده مختصات).
۲. جست‌وجوی STAC (bbox قطعه، بازه، فیلتر ابر) صحنه‌های Sentinel-2 L2A را از Earth-Search می‌گیرد؛ صحنه‌های شامل نقطه مرکز انتخاب می‌شوند.
۳. برای هر بانـد موردنیاز شاخص، پنجره UTM قطعه از COG عمومی با درخواست‌های HTTP Range (geotiff) خوانده می‌شود؛ رزولوشن ۲۰m به ۱۰m با نزدیک‌ترین همسایه بازنمونه می‌شود.
۴. پیکسل‌های درون چندضلعی ماسک می‌شوند؛ ماسک ابری/NoData: کلاس‌های SCL {۰,۱,۳,۸,۹,۱۰,۱۱} و DN نامعتبر (≤۰ یا ≥۱۰۰۰۰) حذف می‌شوند؛ شاخص با فرمول استاندارد روی DN×۱۰۰۰۰ محاسبه می‌شود.
۵. آمار (میانگین/کمینه/بیشینه/انحراف/تعداد/درصد ابر) ذخیره و تصویر PNG رنگی پوششی در دیتابیس داده نوشته می‌شود و از مسیر مجاز `/api/analysis/[id]/overlay` سرو می‌شود.
۶. سری زمانی NDVI به‌عنوان پایه تحلیل تنش، آموزش ML و بافت دستیار استفاده می‌شود.

## ۴. جریان آب (FAO-56)

`weather → et0Fao56 → etcSeason → climaticDeficit → WaterAudit`

۱. داده روزانه Open-Meteo (یا NASA POWER به‌عنوان جایگزین شفاف) با کش DB و برون‌یابی درون‌پرواز دریافت می‌شود؛ ارتفاع از فراهم‌کننده یا ثبت قطعه.
۲. ET0 با معادله ۶ فاو-۵۶ (معادلات ۷، ۸، ۱۱–۱۳، ۱۹، ۲۱–۲۵، ۳۷–۳۹، ۴۷) محاسبه و با مرجع مستقل پایتونی صحت‌سنجی شده است؛ ورودی ناقص → خروجی صادقانه null.
۳. ETc = Kc×ET0 با Kc چهارمرحله‌ای که مرزبندی مراحل از طول واقعی FAO-56 Table 11 در پایگاه محصول می‌آید.
۴. تراز اقلیمی Σ max(0, ETc−بارش) با پرچم کامل/ناقص.
۵. WaterAudit بهره‌وری kg/m³ را فقط با عملکرد واقعی و برداشت اندازه‌گیری‌شده می‌سازد و از برآورد اقلیمی جدا نگه داشته می‌شود.

## ۵. یادگیری ماشین

- رگرسیون ریج با استانداردسازی (فقط روی آموزش) + تقسیم زمانی holdout آخر ۲۵٪ و CV بلوکی ۵-fold «قبل/بعد»؛ مرجع persistence؛ معیارهای MAE/RMSE/R²/AUC (رتبه‌بندی Mann–Whitney با اصلاح پیوند).
- دسته‌بند لجستیک با برچسب قاعده‌محور مستند (هشدار احتمالی؛ نه تشخیص میدانی).
- Artifacts با نسخه‌بندی، دامنه داده و پنج بند شفافیت ذخیره می‌شوند؛ پیش‌بینی NDVI با بازه ۱٫۹۶×RMSE.

## ۶. امنیت

- لایسنس اتمیک (updateMany شرطی) + قفل دستگاه + ثبت تلاش؛ نشست HMAC با ttl-safe مقایسه؛ راز نشست در تولید الزامی ≥۳۲ نویسه.
- نقش فقط از `License.isAdmin`/`License.role` بازمشتق می‌شود؛ هر API مالکیت/مجوز را سمت سرور بررسی می‌کند؛ انقضای FarmAccess لحاظ می‌شود.
- آپلود سند: لیست‌سفید MIME + magic-byte + سقف حجم + نام UUID + ذخیره خارج از مسیر عمومی + بررسی مسیر در دانلود.
- ثبت audit در همه اعمال حساس؛ rate limit روی فعال‌سازی/آموزش/دستیار/منابع.

## ۷. محیط اجرا

- توسعه: `npm run dev` — دیتابیس `prisma/data/abhesab.db`.
- داوری: `npm run judging:start` — دیتابیس ایزوله `prisma/judging-data/abhesab.db`، راز نشست فایلی، لایسنس مدیر دمو محلی.
- استقرار: `deploy/Dockerfile` (سه‌مرحله‌ای، کاربر غیرروت، پایتون گزارش، healthcheck). خروجی standalone اختیاری با `ABHESAB_NEXT_OUTPUT=standalone`.

## ۸. نقشه ماژول‌ها به API

| ماژول | مسیرهای API |
|-------|--------------|
| احراز هویت | `/api/auth/activate`, `/api/auth/me`, `/api/auth/logout` |
| مزرعه/قطعه | `/api/farms`, `/api/farms/[id]/access`, `/api/fields`, `/api/fields/[id]` |
| ماهواره | `/api/satellite/search`, `/api/analysis/single`, `/api/analysis/timeseries`, `/api/analysis/[id]/overlay` |
| آب | `/api/water/et`, `/api/water/audit` |
| هواشناسی | `/api/weather` |
| ML | `/api/ml/train`, `/api/models` |
| عملکرد/بهینه‌سازی | `/api/yield`, `/api/optimization` |
| گزارش | `/api/reports`, `/api/reports/[id]/pdf`, `/api/reports/[id]/xlsx` |
| همکاری | `/api/expert-reviews`, `/api/organizations*`, `/api/research/*` |
| پنل/عمومی | `/api/admin/licenses*`, `/api/admin/logs`, `/api/workspace`, `/api/datasources`, `/api/assistant` |

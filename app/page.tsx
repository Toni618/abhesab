// صفحه معرفی ملی آب‌حساب
import Link from "next/link";

const SECTIONS = [
  { n: "۱", title: "مسئله ملی", text: "بخش عمده آب مصرفی ایران در کشاورزی است و مدیریت دقیق آن بدون داده به‌هنگام ناممکن است. تصمیم‌گیری امروز مبتنی بر برآورد است، نه اندازه‌گیری." },
  { n: "۲", title: "راهکار پیشنهادی", text: "آب‌حساب در نسخه فعلی تصاویر Sentinel-2 L2A و داده‌های هواشناسی Open-Meteo و NASA POWER را با محاسبات مرجع FAO-56 در یک رابط فارسی یکپارچه می‌کند." },
  { n: "۳", title: "فناوری ماهواره‌ای", text: "محاسبه شاخص‌های طیفی روی پیکسل‌های تصاویر Sentinel-2 L2A و نمایش سری زمانی هر قطعه؛ کاتالوگ متادیتای Sentinel-1 و Landsat نیز قابل بررسی است، اما پردازش رستر آن‌ها هنوز کامل نیست." },
  { n: "۴", title: "هوش مصنوعی", text: "دستیار فارسی متصل به زمینه داده‌های سامانه، هشدارهای احتمالی مبتنی بر ناهنجاری سری NDVI و مدل آزمایشی پیش‌بینی NDVI؛ این نسخه مدل معتبر تشخیص نوع محصول یا پیش‌بینی عملکرد کالیبره‌شده با داده برداشت ندارد." },
  { n: "۵", title: "نوآوری پژوهشی", text: "ماژول WaterAudit بهره‌وری مبتنی بر برداشت اندازه‌گیری‌شده را از تراز اقلیمی ساده ETc−بارش جدا می‌کند تا افزایش بهره‌وری با کاهش برداشت کل اشتباه گرفته نشود." },
  { n: "۶", title: "تأثیر اقتصادی و محیط‌زیستی", text: "با بهینه‌سازی چندهدفه الگوی کشت (سود، آب، امنیت غذایی) و پایش به‌موقع تنش، مسیر تصمیم داده‌محور برای هر هکتار فراهم می‌شود." },
  { n: "۷", title: "روش اعتبارسنجی", text: "روش محاسباتی بر مبنای FAO-56 مستند شده و شاخص‌های Sentinel-2 از پیکسل‌های تصویر محاسبه می‌شوند؛ اعتبارسنجی مستقل مزرعه‌ای، کالیبراسیون محلی و سنجش برداشت آب هنوز باید در پایلوت انجام شوند." },
  { n: "۸", title: "نقشه راه توسعه", text: "نسخه فعلی یک نمونه پژوهشی قابل اجرا با اتصال Sentinel-2 و هواشناسی است. گام بعدی تکمیل رستر Sentinel-1 و Landsat، اتصال واقعی WaPOR، سپس پایلوت میدانی و آموزش مدل‌های محلی با داده برچسب‌خورده است." },
];

export default function Landing() {
  return (
    <div dir="rtl" className="min-h-screen">
      <header className="grad-hero topo-bg text-white">
        <nav className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center text-2xl">💧</span>
            <div><div className="font-bold">آب‌حساب</div><div className="text-[9px] tracking-[0.3em] text-emerald-300/80">ABHESAB AI</div></div>
          </div>
          <Link href="/login" className="text-sm px-5 py-2 rounded-xl bg-emerald-500/90 hover:bg-emerald-400 transition font-bold">ورود با لایسنس</Link>
        </nav>
        <div className="max-w-6xl mx-auto px-6 pb-24 pt-14 text-center">
          <div className="mx-auto w-24 h-24 rounded-3xl bg-white/10 backdrop-blur flex items-center justify-center text-5xl mb-8 floaty">💧</div>
          <h1 className="text-2xl md:text-4xl font-bold leading-relaxed mb-4">
            آب‌حساب؛ هوش مصنوعی برای مدیریت هوشمند آب کشاورزی ایران
          </h1>
          <p className="text-emerald-200/90 text-lg mb-3">هوشمندی در هر قطره؛ آینده‌ای پایدار برای کشاورزی ایران</p>
          <p className="text-white/70 text-sm max-w-2xl mx-auto leading-relaxed">
            نمونه پژوهشی پایش ماهواره‌ای و تحلیل آب کشاورزی — با پردازش Sentinel-2 و داده‌های هواشناسی
            و موتور محاسبات علمی آب FAO-56.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/login" className="px-8 py-3 rounded-xl bg-emerald-400 text-abyss font-bold hover:brightness-110 transition">شروع استفاده</Link>
            <a href="#sections" className="px-8 py-3 rounded-xl border border-white/25 hover:bg-white/10 transition">معرفی کامل</a>
          </div>
          <svg className="mx-auto mt-16 w-full max-w-lg opacity-60" viewBox="0 0 400 90">
            <path d="M20 70 Q120 10 210 45 T390 25" fill="none" stroke="#2fe6a0" strokeWidth="2" className="flow-line" />
            <circle cx="210" cy="45" r="4" fill="#2fe6a0" />
          </svg>
        </div>
      </header>

      <main id="sections" className="max-w-6xl mx-auto px-6 py-16 grid md:grid-cols-2 gap-6">
        {SECTIONS.map((s) => (
          <section key={s.n} className="glass p-6">
            <div className="flex items-center gap-3 mb-3">
              <span className="w-9 h-9 rounded-xl grad-hero text-white flex items-center justify-center font-bold text-sm">{s.n}</span>
              <h2 className="font-bold text-[color:var(--accent2)]">{s.title}</h2>
            </div>
            <p className="text-sm leading-loose text-[color:var(--text-dim)]">{s.text}</p>
          </section>
        ))}
      </main>

      <footer className="border-t border-[color:var(--card-border)] py-8 text-center text-xs text-[color:var(--text-dim)]">
        آب‌حساب (ABHESAB AI) — نمونه پژوهشی برای ارزیابی و توسعه؛ وضعیت واقعی هر منبع داده در سامانه نمایش داده می‌شود.
      </footer>
    </div>
  );
}

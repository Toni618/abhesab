// تنظیمات — وضعیت زنده منابع داده و راهنمای کلیدها
"use client";
import React, { useEffect, useState } from "react";
import { Card, Badge, Spinner, Btn, jsonFetch } from "@/components/ui";

type Src = {
  key: string; nameFa: string; nameEn: string; url: string; docsUrl: string;
  authMode: string; requiresEnv: string[]; liveStatus: string; liveDetail: string; latencyMs: number;
};

const HOWTO: Record<string, string[]> = {
  SENTINEL_1: [
    "کاتالوگ متادیتای Sentinel-1 در این نسخه قابل جست‌وجو است.",
    "دریافت و پردازش رستر Sentinel-1 هنوز در این نسخه کامل نشده است؛ صرفاً تنظیم نام کاربری و رمز عبور آن را فعال نمی‌کند.",
  ],
  LANDSAT: [
    "متادیتای صحنه‌ها در این نسخه قابل جست‌وجو است.",
    "دریافت و پردازش کامل رستر Landsat هنوز در این نسخه پیاده‌سازی و اعتبارسنجی نشده است.",
  ],
  FAO_WAPOR: [
    "این منبع در نقشه راه محصول ثبت شده است، اما کلاینت دریافت و پردازش آن در این نسخه پیاده‌سازی نشده است.",
    "تنظیم کلید به‌تنهایی قابلیت عملیاتی ایجاد نمی‌کند؛ پس از تکمیل کلاینت، راهنمای اتصال به‌روزرسانی خواهد شد.",
  ],
};

export default function SettingsPage() {
  const [sources, setSources] = useState<Src[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setErr(null);
    try {
      const j = await jsonFetch<{ sources: Src[] }>("/api/datasources");
      setSources(j.sources);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  useEffect(() => {
    let active = true;
    jsonFetch<{ sources: Src[] }>("/api/datasources")
      .then((j) => { if (active) setSources(j.sources); })
      .catch((e) => { if (active) setErr((e as Error).message); });
    return () => { active = false; };
  }, []);

  return (
    <>
      <div className="flex justify-between items-center">
        <h1 className="font-bold text-xl text-[color:var(--accent2)]">اتصال منابع داده</h1>
        <Btn variant="ghost" size="sm" onClick={load}>بررسی مجدد زنده</Btn>
      </div>
      {err && <Err msg={err} />}
      {sources === null ? <Card><Spinner text="بررسی زنده همه منابع…" /></Card> : (
        <div className="grid md:grid-cols-2 gap-4">
          {sources.map((s) => (
            <Card key={s.key}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-[color:var(--accent2)]">{s.nameFa}</h3>
                  <p className="text-[10px] text-[color:var(--text-dim)]" dir="ltr">{s.nameEn}</p>
                </div>
                <Badge tone={s.liveStatus === "OK" ? "emerald" : ["NEEDS_CREDENTIALS", "CONFIGURED_UNVERIFIED", "NOT_IMPLEMENTED"].includes(s.liveStatus) ? "amber" : "rose"}>
                  {s.liveStatus === "OK" ? `پاسخ‌گو · ${s.latencyMs}ms` : s.liveStatus === "NEEDS_CREDENTIALS" ? "نیازمند اعتبار" : s.liveStatus === "CONFIGURED_UNVERIFIED" ? "تنظیم‌شده؛ رستر تأییدنشده" : s.liveStatus === "NOT_IMPLEMENTED" ? "پیاده‌سازی نشده" : "خطا"}
                </Badge>
              </div>
              <p className="text-xs text-[color:var(--text-dim)] mt-2 leading-relaxed">{s.liveDetail}</p>
              {s.requiresEnv.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {s.requiresEnv.map((e) => <span key={e} className="text-[10px] bg-slate-100 rounded px-1.5 py-0.5" dir="ltr">{e}</span>)}
                </div>
              )}
              {HOWTO[s.key] && (
                <div className="mt-3 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                  <b>مراحل دریافت دسترسی:</b>
                  <ol className="list-decimal pr-4 mt-1 space-y-1 text-[color:var(--text-dim)]">
                    {HOWTO[s.key].map((s2, i) => <li key={i}>{s2}</li>)}
                  </ol>
                </div>
              )}
              <div className="mt-3 flex gap-3 text-[10px]">
                <a href={s.url} target="_blank" rel="noreferrer" className="text-[color:var(--accent)] hover:underline">سرویس</a>
                {s.docsUrl && <a href={s.docsUrl} target="_blank" rel="noreferrer" className="text-[color:var(--accent)] hover:underline">مستندات</a>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function Err({ msg }: { msg: string }) {
  return <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-sm p-4">⚠️ {msg}</div>;
}

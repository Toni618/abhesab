// صفحه ورود با لایسنس — ثبت‌نام عمومی کاملاً غیرفعال
"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { deviceHash, deviceLabel } from "@/components/device";
import { Btn, inputCls, Labeled } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<string>("در حال شناسایی دستگاه…");

  useEffect(() => {
    void deviceHash().then((h) => {
      setDeviceInfo(`شناسه نصب مرورگر: ${h.slice(0, 16)}…`);
    }).catch((e) => setDeviceInfo((e as Error).message));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const dh = await deviceHash();
      const r = await fetch("/api/auth/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ licenseCode: code.trim(), deviceHash: dh, deviceLabel: deviceLabel(), name: name.trim() }),
      });
      const j = (await r.json()) as { ok: boolean; error?: string; user?: { role: string } };
      if (j.ok) {
        setMsg({ ok: true, text: "ورود موفق؛ در حال انتقال…" });
        router.push("/dashboard");
        router.refresh();
      } else {
        setMsg({ ok: false, text: j.error ?? "خطا در فعال‌سازی" });
      }
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || "ارتباط با سرور برقرار نشد." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grad-hero topo-bg flex items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-5xl grid lg:grid-cols-2 gap-8 items-center">
        <div className="text-white hidden lg:block pl-6">
          <div className="flex items-center gap-4 mb-6">
            <span className="w-16 h-16 rounded-3xl bg-white/10 backdrop-blur flex items-center justify-center text-4xl floaty">💧</span>
            <div>
              <h1 className="text-3xl font-bold">آب‌حساب</h1>
              <p className="text-emerald-300/80 tracking-[0.3em] text-xs mt-1">ABHESAB AI</p>
            </div>
          </div>
          <p className="text-lg leading-relaxed text-white/85 mb-8">هوشمندی در هر قطره؛ آینده‌ای پایدار برای کشاورزی ایران</p>
          <ul className="space-y-3 text-sm text-white/70">
            <li>🛰️ تحلیل پیکسل‌های Sentinel-2 و جست‌وجوی متادیتای سایر مأموریت‌ها</li>
            <li>💧 برآورد ET0/ETc با روش FAO-56 و داده هواشناسی</li>
            <li>✦ دستیار فارسی مبتنی بر داده واقعی مزرعه شما</li>
            <li>⚖ بهینه‌سازی چندهدفه الگوی کشت با مدل‌سازی خطی</li>
          </ul>
          <svg className="mt-10 w-72 opacity-60" viewBox="0 0 300 80">
            <path d="M10 60 Q80 5 150 40 T290 20" fill="none" stroke="#2fe6a0" strokeWidth="2" className="flow-line" />
            <circle cx="150" cy="40" r="4" fill="#2fe6a0" />
          </svg>
        </div>

        <form onSubmit={submit} className="glass p-7 space-y-5">
          <div className="lg:hidden flex items-center gap-3 mb-2">
            <span className="w-12 h-12 rounded-2xl grad-hero flex items-center justify-center text-2xl">💧</span>
            <div><div className="font-bold text-lg">آب‌حساب</div><div className="text-[10px] tracking-widest text-emerald-700">ABHESAB AI</div></div>
          </div>
          <h2 className="font-bold text-lg text-[color:var(--accent2)]">ورود / فعال‌سازی لایسنس</h2>
          <p className="text-xs leading-relaxed text-[color:var(--text-dim)]">
            ثبت‌نام عمومی در سامانه غیرفعال است. هر لایسنس فقط روی یک دستگاه و یک حساب قابل فعال‌سازی است و اولین فعال‌سازی به‌صورت اتمیک ثبت می‌شود.
          </p>
          <Labeled label="کد لایسنس">
            <input className={inputCls} dir="ltr" placeholder="ABHESAB-XXXX-XXXX-XXXX" value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())} required />
          </Labeled>
          <Labeled label="نام شما (فقط در نخستین فعال‌سازی)">
            <input className={inputCls} placeholder="مثلاً: علی رضایی" value={name} onChange={(e) => setName(e.target.value)} />
          </Labeled>
          <div className="text-[11px] text-[color:var(--text-dim)] bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2">{deviceInfo}</div>
          {msg && (
            <div className={`text-sm rounded-xl px-4 py-3 ${msg.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-800 border border-rose-200"}`}>{msg.text}</div>
          )}
          <Btn type="submit" size="lg" className="w-full" disabled={busy || code.trim().length < 8}>
            {busy ? "در حال اعتبارسنجی…" : "فعال‌سازی و ورود"}
          </Btn>
          <Link href="/" className="block text-center text-xs text-[color:var(--text-dim)] hover:text-[color:var(--accent)] transition">→ صفحه معرفی محصول آب‌حساب</Link>
        </form>
      </div>
    </div>
  );
}

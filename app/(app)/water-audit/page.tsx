// WaterAudit — حسابرسی واقعی صرفه‌جویی آب
"use client";
import React, { useState } from "react";
import { Card, Btn, Labeled, inputCls, jsonFetch, Spinner, Err, Stat } from "@/components/ui";

type Audit = {
  wp1: number | null; wp2: number | null;
  usePerHa1: number | null; usePerHa2: number | null;
  totalUse1: number | null; totalUse2: number | null;
  measuredTotal1: number | null; measuredTotal2: number | null;
  efficiencyGain: number | null; perHaReduction: number | null; totalReduction: number | null; waterSavedVolume: number | null;
  verdictFa: string; caveatsFa: string[];
};

export default function WaterAuditPage() {
  const [p1, setP1] = useState({ areaHa: 10, etcTotal: 650, precip: 150, measuredWithdrawal: "", yield: "" });
  const [p2, setP2] = useState({ areaHa: 10, etcTotal: 580, precip: 150, measuredWithdrawal: "", yield: "" });
  const [audit, setAudit] = useState<Audit | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true); setErr(null); setAudit(null);
    const conv = (p: typeof p1) => ({
      areaHa: Number(p.areaHa), etcTotal: Number(p.etcTotal), precip: Number(p.precip),
      measuredWithdrawal: p.measuredWithdrawal === "" ? null : Number(p.measuredWithdrawal),
      yield: p.yield === "" ? null : Number(p.yield),
    });
    try {
      const j = await jsonFetch<{ audit: Audit }>("/api/water/audit", {
        method: "POST", body: JSON.stringify({ period1: conv(p1), period2: conv(p2) }),
      });
      setAudit(j.audit);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  const num = (v: number | null) => (v === null ? "—" : v.toLocaleString("fa-IR"));

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">WaterAudit — حسابرسی صرفه‌جویی واقعی آب</h1>
      <Card>
        <p className="text-sm leading-loose text-[color:var(--text-dim)]">
          عملکرد واردشده باید بر حسب تن در هکتار باشد. این ماژول بین سه چیز تفکیک قائل می‌شود: <b>بهره‌وری آب</b> (تولید در برابر مصرف)، <b>مصرف در واحد سطح</b> و <b>برداشت کل از منابع</b>.
          فقط با داده اندازه‌گیری (کنتور/دبی‌سنج) درباره برداشت واقعی داوری می‌شود — از ETc نمی‌توان برداشت واقعی را ادعا کرد.
        </p>
      </Card>

      <div className="grid md:grid-cols-2 gap-6">
        {[{ t: "دوره اول (مثلاً فصل گذشته)", p: p1, set: setP1 }, { t: "دوره دوم (مثلاً فصل جاری)", p: p2, set: setP2 }].map(({ t, p, set }, idx) => (
          <Card key={idx} title={t}>
            <div className="space-y-3">
              <Labeled label="مساحت زیر کشت (هکتار)">
                <input className={inputCls} type="number" min={0} value={p.areaHa} onChange={(e) => set({ ...p, areaHa: Number(e.target.value) })} />
              </Labeled>
              <Labeled label="مجموع ETc فصل (mm) — از ماژول تبخیر و تعرق">
                <input className={inputCls} type="number" min={0} value={p.etcTotal} onChange={(e) => set({ ...p, etcTotal: Number(e.target.value) })} />
              </Labeled>
              <Labeled label="بارش فصل (mm) — در صورت امکان بارش مؤثر">
                <input className={inputCls} type="number" min={0} value={p.precip} onChange={(e) => set({ ...p, precip: Number(e.target.value) })} />
              </Labeled>
              <Labeled label="برداشت اندازه‌گیری‌شده (m³) — اختیاری ولی کلیدی">
                <input className={inputCls} type="number" min={0} placeholder="خالی = بدون داده اندازه‌گیری" value={p.measuredWithdrawal} onChange={(e) => set({ ...p, measuredWithdrawal: e.target.value })} />
              </Labeled>
              <Labeled label="عملکرد محصول (تن در هکتار) — برای بهره‌وری آب">
                <input className={inputCls} type="number" min={0} value={p.yield} onChange={(e) => set({ ...p, yield: e.target.value })} />
              </Labeled>
            </div>
          </Card>
        ))}
      </div>

      <Btn size="lg" onClick={run} disabled={busy}>{busy ? "در حال حسابرسی…" : "اجرای WaterAudit"}</Btn>
      {busy && <Card><Spinner /></Card>}
      {err && <Err msg={err} />}

      {audit && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="تغییر بهره‌وری آب" value={audit.efficiencyGain === null ? "—" : (audit.efficiencyGain > 0 ? "+" : "") + audit.efficiencyGain} unit="٪" hint="kg محصول / m³ برداشت اندازه‌گیری‌شده" />
            <Stat label="تغییر تراز اقلیمی در هکتار" value={audit.perHaReduction === null ? "—" : (audit.perHaReduction > 0 ? "+" : "") + audit.perHaReduction} unit="٪" hint="مثبت = کاهش تراز اقلیمی؛ نه برداشت اندازه‌گیری‌شده" />
            <Stat label="کاهش برداشت اندازه‌گیری‌شده" value={audit.totalReduction === null ? "بدون داده اندازه‌گیری" : (audit.totalReduction > 0 ? "+" : "") + audit.totalReduction} unit="٪" hint="مقدار مثبت یعنی کاهش برداشت" />
            <Stat label="تغییر برداشت اندازه‌گیری‌شده" value={audit.waterSavedVolume === null ? "—" : num(audit.waterSavedVolume)} unit="m³" hint="مثبت = کاهش برداشت؛ منفی = افزایش برداشت" />
          </div>
          <Card title="داوری">
            <p className="text-sm leading-loose">{audit.verdictFa}</p>
            <div className="mt-4 space-y-2">
              {audit.caveatsFa.map((c, i) => (
                <div key={i} className="text-xs leading-relaxed bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900">⚠️ {c}</div>
              ))}
            </div>
          </Card>
          <Card title="تفکیک مفاهیم">
            <div className="overflow-auto">
              <table className="w-full text-xs">
                <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                  <th className="p-2">شاخص</th><th className="p-2">دوره اول</th><th className="p-2">دوره دوم</th><th className="p-2">مبنا</th>
                </tr></thead>
                <tbody className="text-sm">
                  <tr className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2">تراز اقلیمی ساده واحد سطح (m³/ha)</td>
                    <td className="p-2" dir="ltr">{num(audit.usePerHa1)}</td><td className="p-2" dir="ltr">{num(audit.usePerHa2)}</td>
                    <td className="p-2 text-[10px] text-[color:var(--text-dim)]">ETc − بارش</td>
                  </tr>
                  <tr className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2">تراز اقلیمی ساده کل (m³)</td>
                    <td className="p-2" dir="ltr">{num(audit.totalUse1)}</td><td className="p-2" dir="ltr">{num(audit.totalUse2)}</td>
                    <td className="p-2 text-[10px] text-[color:var(--text-dim)]">ETc − بارش × مساحت</td>
                  </tr>
                  <tr>
                    <td className="p-2">برداشت اندازه‌گیری‌شده (m³)</td>
                    <td className="p-2" dir="ltr">{num(audit.measuredTotal1)}</td><td className="p-2" dir="ltr">{num(audit.measuredTotal2)}</td>
                    <td className="p-2 text-[10px] text-[color:var(--text-dim)]">داده ورودی شما</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}

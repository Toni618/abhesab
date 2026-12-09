// بهینه‌سازی چندهدفه الگوی کشت
"use client";
import React, { useState } from "react";
import { Card, Btn, Badge, Spinner, Err, Labeled, inputCls, jsonFetch, Stat } from "@/components/ui";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

type Scenario = { label: string; waterBudget: number; areas: Record<string, number>; profit: number; waterUsed: number; yieldTotal: number; foodOK: boolean };
type Result = { scenarios: Scenario[]; pareto: Scenario[]; notes: string[]; currentStats: { waterM3: number; profitIRR: number }; method: string };

const LIB = [
  { name: "گندم", yieldPerHa: 6.5, waterNeed: 3800, pricePerTon: 65000000, costPerHa: 42000000, nutrition: 3.3e6 },
  { name: "جو", yieldPerHa: 5.0, waterNeed: 3200, pricePerTon: 45000000, costPerHa: 35000000, nutrition: 3.1e6 },
  { name: "ذرت", yieldPerHa: 12.0, waterNeed: 6500, pricePerTon: 90000000, costPerHa: 60000000, nutrition: 3.6e6 },
  { name: "چغندرقند", yieldPerHa: 45.0, waterNeed: 8000, pricePerTon: 22000000, costPerHa: 90000000, nutrition: 0.8e6 },
  { name: "سیب‌زمینی", yieldPerHa: 35.0, waterNeed: 5200, pricePerTon: 45000000, costPerHa: 120000000, nutrition: 0.9e6 },
  { name: "آفتابگردان", yieldPerHa: 3.5, waterNeed: 4500, pricePerTon: 120000000, costPerHa: 45000000, nutrition: 0.7e6 },
  { name: "یونجه", yieldPerHa: 18.0, waterNeed: 9500, pricePerTon: 60000000, costPerHa: 55000000, nutrition: 0.5e6 },
];

export default function OptimizationPage() {
  const [totalArea, setTotalArea] = useState(50);
  const [water, setWater] = useState(300000);
  const [minNut, setMinNut] = useState(0);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({ گندم: true, جو: true, ذرت: true, چغندرقند: true });
  const [current, setCurrent] = useState<Record<string, number>>({ گندم: 30, جو: 20 });
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function solve() {
    setBusy(true); setErr(null); setResult(null);
    const crops = LIB.filter((c) => enabled[c.name]);
    try {
      const j = await jsonFetch<Result>("/api/optimization", {
        method: "POST",
        body: JSON.stringify({
          totalArea, waterAvailable: water, minNutrition: minNut,
          currentPattern: current,
          crops: crops.map((c) => ({ ...c, areaMax: totalArea })),
        }),
      });
      setResult(j);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  const chartData = (result?.pareto ?? []).map((s) => {
    const o: Record<string, number | string> = { name: s.label, سود: Math.round(s.profit / 1e6), آب: Math.round(s.waterUsed / 1000) };
    for (const [crop, ha] of Object.entries(s.areas)) if (ha > 0.01) o[crop] = ha;
    return o;
  });
  const cropKeys = Array.from(new Set(chartData.flatMap((d) => Object.keys(d).filter((k) => !["name", "سود", "آب"].includes(k)))));

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">بهینه‌سازی الگوی کشت</h1>
      <div className="grid lg:grid-cols-[380px_1fr] gap-6 items-start">
        <Card title="محدودیت‌های شما" subtitle="محل‌های آب و قیمت‌ها قابل ویرایش — پیش‌فرض‌ها برآوردی و علامت‌گذاری‌شده‌اند">
          <div className="space-y-3">
            <Labeled label="مساحت کل (هکتار)">
              <input className={inputCls} type="number" min={1} value={totalArea} onChange={(e) => setTotalArea(Number(e.target.value))} />
            </Labeled>
            <Labeled label="آب در دسترس فصل (م³)">
              <input className={inputCls} type="number" min={100} value={water} onChange={(e) => setWater(Number(e.target.value))} />
            </Labeled>
            <Labeled label="حداقل کالری (×۱۰⁶ کیلوکالری/هکتار) — قید امنیت غذایی" hint="۰ = بدون قید">
              <input className={inputCls} type="number" min={0} value={minNut} onChange={(e) => setMinNut(Number(e.target.value))} />
            </Labeled>
            <div className="text-xs font-bold text-[color:var(--accent2)] pt-1">محصولات مجاز</div>
            <div className="flex flex-wrap gap-1.5">
              {LIB.map((c) => (
                <button key={c.name} onClick={() => setEnabled((e) => ({ ...e, [c.name]: !e[c.name] }))}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition ${enabled[c.name] ? "bg-emerald-100 border-emerald-300 text-emerald-800 font-bold" : "bg-white border-[color:var(--card-border)] text-[color:var(--text-dim)]"}`}>
                  {c.name}
                </button>
              ))}
            </div>
            <div className="text-xs font-bold text-[color:var(--accent2)] pt-2">الگوی فعلی شما (هکتار)</div>
            <div className="grid grid-cols-2 gap-2">
              {LIB.map((c) => (
                <div key={c.name} className="flex items-center gap-1.5 text-xs">
                  <span className="w-14 text-[color:var(--text-dim)]">{c.name}</span>
                  <input className="w-16 rounded-lg border border-[color:var(--card-border)] px-2 py-1" type="number" min={0}
                    value={current[c.name] ?? 0} onChange={(e) => setCurrent((p) => ({ ...p, [c.name]: Number(e.target.value) }))} />
                </div>
              ))}
            </div>
            <Btn className="w-full" onClick={solve} disabled={busy}>{busy ? "در حال حل…" : "حل بهینه‌سازی چندهدفه"}</Btn>
            {err && <Err msg={err} />}
          </div>
        </Card>

        <div className="space-y-6">
          {busy && <Card><Spinner text="حل برنامه‌ریزی خطی چندهدفه…" /></Card>}
          {result && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label="سناریوهای جبهه پاراتو" value={result.pareto.length} />
                <Stat label="سود الگوی فعلی" value={Math.round(result.currentStats.profitIRR / 1e6)} unit="میلیون تومان" />
                <Stat label="آب الگوی فعلی" value={Math.round(result.currentStats.waterM3 / 1000)} unit="هزار m³" />
                <Stat label="بهترین سود پاراتو" value={result.pareto.length ? Math.round(Math.max(...result.pareto.map((p) => p.profit)) / 1e6) : "—"} unit="میلیون تومان" />
              </div>

              <Card title="جبهه پاراتو — سود (میلیون تومان) و آب (هزار m³)" subtitle={result.method}>
                {result.pareto.length === 0 ? <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-4">با محدودیت‌های واردشده راه‌حل شدنی پیدا نشد. ظرفیت سطح، بودجه آب و قید امنیت غذایی را بررسی کنید.</p> : <div className="h-72" dir="ltr">
                  <ResponsiveContainer>
                    <BarChart data={chartData}>
                      <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="l" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Bar yAxisId="l" dataKey="سود" fill="#0e7c5a" radius={[6, 6, 0, 0]} />
                      <Bar yAxisId="r" dataKey="آب" fill="#0b3d5c" radius={[6, 6, 0, 0]} />
                      {cropKeys.map((k, i) => (
                        <Bar key={k} yAxisId="r" dataKey={k} stackId="a" fill={["#59f7b7", "#7dd3fc", "#fbbf24", "#c084fc", "#f87171", "#34d399", "#a3e635"][i % 7]} radius={[6, 6, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>}
              </Card>

              <Card title="مقایسه سناریوها">
                <div className="overflow-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                      <th className="p-2">سناریو</th><th className="p-2">آب (هزار m³)</th><th className="p-2">سود (میلیون)</th><th className="p-2">عملکرد کل (تن)</th><th className="p-2">امنیت غذایی</th><th className="p-2">الگوی کشت</th>
                    </tr></thead>
                    <tbody>
                      {result.pareto.map((s) => (
                        <tr key={s.label} className="border-b border-dashed border-[color:var(--card-border)]">
                          <td className="p-2 font-bold">{s.label}</td>
                          <td className="p-2" dir="ltr">{(s.waterUsed / 1000).toFixed(0)}</td>
                          <td className="p-2 font-bold text-[color:var(--accent)]" dir="ltr">{(s.profit / 1e6).toFixed(1)}</td>
                          <td className="p-2" dir="ltr">{s.yieldTotal.toFixed(0)}</td>
                          <td className="p-2">{s.foodOK ? <Badge tone="emerald">برقرار</Badge> : <Badge tone="rose">نقض</Badge>}</td>
                          <td className="p-2 text-[10px] leading-relaxed">
                            {Object.entries(s.areas).filter(([, ha]) => ha > 0.01).map(([n, ha]) => `${n}: ${ha.toFixed(1)}هکتار`).join(" · ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 text-[11px] text-[color:var(--text-dim)] leading-loose">
                  {result.notes.map((n, i) => <div key={i}>• {n}</div>)}
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}

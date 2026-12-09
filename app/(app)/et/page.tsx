// تبخیر و تعرق — ET0 (FAO-56) و ETc فصلی از هواشناسی واقعی
"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Badge, Spinner, Err, Empty, Labeled, Select, Stat, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, AreaChart, Area } from "recharts";

type ET = {
  calculationId: string;
  field: { id: string; name: string; cropType: string; areaHa: number };
  elevation: number;
  weatherDays: number;
  et0ValidDays: number;
  weatherCoveragePct: number;
  et0Series: { date: string; et0: number }[];
  et0SumMm: number;
  crop: { name: string; kcTable: { initial: number; dev: number; mid: number; late: number } | null; seasonLengthDays: number };
  etcSeries: { date: string; et0: number; kc: number; etc: number }[];
  etcSumMm: number;
  climaticBalance: { etcSumMm: number; precipitationSumMm: number | null; deficitMm: number | null; deficitM3: number | null; complete: boolean };
  notes: string[];
};

export default function EtPage() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [days, setDays] = useState(120);
  const [data, setData] = useState<ET | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  

  async function run() {
    setBusy(true); setErr(null); setData(null);
    try {
      const j = await jsonFetch<ET>(`/api/water/et?fieldId=${fieldId}&days=${days}`);
      setData(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  const chart = (data?.etcSeries ?? []).map((d) => ({ date: d.date.slice(5), et0: d.et0, kc: Math.round(d.kc * 100) / 100, etc: d.etc }));

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">تحلیل تبخیر و تعرق</h1>
      <Card title="محاسبه ET0 و ETc" subtitle="FAO-56 Penman-Monteith از داده واقعی Open-Meteo · ETc = Kc × ET0">
        <div className="grid sm:grid-cols-3 gap-3">
          <Labeled label="قطعه"><Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب…" }, ...fields.map((f) => ({ value: f.id, label: `${f.cropType} · ${f.name}` }))]} /></Labeled>
          <Labeled label="دوره داده (روز)"><Select value={String(days)} onChange={(v) => setDays(Number(v))} options={[30, 60, 90, 120, 180, 365].map((d) => ({ value: String(d), label: `${d} روز` }))} /></Labeled>
          <div className="flex items-end"><Btn className="w-full" disabled={!fieldId || busy} onClick={run}>{busy ? "در حال محاسبه…" : "محاسبه FAO-56"}</Btn></div>
        </div>
      </Card>

      {busy && <Card><Spinner text="دریافت هواشناسی واقعی و اجرای معادله Penman-Monteith…" /></Card>}
      {err && <Err msg={err} />}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="مجموع ET0" value={data.et0SumMm} unit="mm" hint={`${data.et0ValidDays}/${data.weatherDays} روز معتبر · پوشش ${data.weatherCoveragePct}٪`} />
            <Stat label="مجموع ETc" value={data.etcSumMm} unit="mm" hint={`${data.crop.name} · Kc فصلی`} />
            <Stat label="کسری اقلیمی ساده" value={data.climaticBalance.deficitMm ?? "—"} unit="mm" hint="مجموع max(0, ETc−بارش)؛ نه نیاز قطعی آبیاری" />
            <Stat label="حجم کسری اقلیمی برآوردی" value={data.climaticBalance.deficitM3 === null ? "—" : data.climaticBalance.deficitM3.toLocaleString("fa-IR")} unit="m³" hint={`${data.field.areaHa} هکتار`} />
          </div>

          <Card title={`ET0 و ETc روزانه — ${data.field.cropType}`} subtitle="برآورد مبتنی بر داده هواشناسی؛ نمایش ۹۰ روز اخیر">
            <div className="h-72" dir="ltr">
              <ResponsiveContainer>
                <AreaChart data={chart}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="et0" name="ET0 (mm)" stroke="#0b3d5c" fill="#0b3d5c" fillOpacity={0.08} />
                  <Area type="monotone" dataKey="etc" name="ETc (mm)" stroke="#0e7c5a" fill="#0e7c5a" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card title="ضرایب محصول (FAO-56 جدول ۱۲)">
              {data.crop.kcTable ? (
                <div className="grid grid-cols-4 gap-2 text-center text-sm">
                  {[["ابتدایی", data.crop.kcTable.initial], ["توسعه", data.crop.kcTable.dev], ["میانی", data.crop.kcTable.mid], ["پایانی", data.crop.kcTable.late]].map(([l, v]) => (
                    <div key={String(l)} className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
                      <div className="text-[10px] text-[color:var(--text-dim)]">{l as string}</div>
                      <div className="font-bold text-lg text-[color:var(--accent)]" dir="ltr">{v as number}</div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-[color:var(--text-dim)]">برای این محصول جدول Kc ثبت نشده — مقادیر عمومی به‌کار رفته است.</p>}
              <div className="mt-4 text-xs text-[color:var(--text-dim)] leading-loose">{data.notes.map((n, i) => <div key={i}>• {n}</div>)}</div>
            </Card>
            <Card title="تفکیک مهم اصطلاحات">
              <div className="space-y-3 text-sm leading-loose">
                <p><b>ET0 برآوردی:</b> تبخیر-تعرق مرجع محاسبه‌شده از ورودی‌های هواشناسی با روش FAO-56؛ نه اندازه‌گیری مستقیم مزرعه.</p>
                <p><b>ETc (نیاز آبی گیاه):</b> حاصل‌ضرب Kc در ET0 — نیاز فیزیولوژیک محصول، نه مقدار آبیاری واقعی.</p>
                <p><b>کسری اقلیمی ساده:</b> مجموع روزانه max(0, ETc−بارش)؛ بدون مدل بارش مؤثر، ذخیره خاک و راندمان آبیاری، نیاز قطعی آبیاری نیست.</p>
                <p className="text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3"><b>برداشت واقعی از منابع:</b> از تصویر ماهواره‌ای قابل اندازه‌گیری مستقیم نیست و صرفاً با کنتور/داده اندازه‌گیری معتبر است.</p>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

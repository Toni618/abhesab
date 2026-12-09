// شاخص‌های پوشش گیاهی — سری زمانی واقعی چندشاخصه
"use client";
import React, { useEffect, useRef, useState } from "react";
import { Card, Btn, Badge, Spinner, Err, Empty, Labeled, Select, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

const INDICES = [
  { value: "NDVI", label: "NDVI — پوشش گیاهی" },
  { value: "NDWI", label: "NDWI — محتوای آب (Gao)" },
  { value: "EVI", label: "EVI — بهبودیافته" },
  { value: "SAVI", label: "SAVI — تعدیل خاک" },
  { value: "NDMI", label: "NDMI — رطوبت پوشش" },
];

type Point = { date: string; mean: number; min: number; max: number; std: number; cloudPct: number | null; sceneId: string };

export default function IndicesPage() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [index, setIndex] = useState("NDVI");
  const [months, setMonths] = useState(6);
  const [jobId, setJobId] = useState<string | null>(null);
  const [series, setSeries] = useState<Point[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  

  async function start() {
    setSeries(null); setErr(null); setJobId(null);
    try {
      const j = await jsonFetch<{ jobId: string }>("/api/analysis/timeseries", {
        method: "POST", body: JSON.stringify({ fieldId, index, months }),
      });
      setJobId(j.jobId);
      pollRef.current = setInterval(async () => {
        const st = await fetch(`/api/analysis/timeseries?jobId=${j.jobId}`).then((r) => r.json());
        if (st.job?.status === "done") {
          setSeries(st.job.result as Point[]);
          clearInterval(pollRef.current!);
          setJobId(null);
        } else if (st.job?.status === "error") {
          setErr(st.job.error); clearInterval(pollRef.current!); setJobId(null);
        }
      }, 3000);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  React.useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const data = (series ?? []).map((p) => ({ date: p.date.slice(5), mean: p.mean, band: `${p.min.toFixed(2)}–${p.max.toFixed(2)}` }));

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">شاخص‌های پوشش گیاهی</h1>
      <Card title="محاسبه سری زمانی" subtitle="هر نقطه از باندهای واقعی Sentinel-2 L2A برای همین قطعه محاسبه می‌شود">
        <div className="grid sm:grid-cols-4 gap-3">
          <Labeled label="قطعه"><Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب…" }, ...fields.map((f) => ({ value: f.id, label: f.name }))]} /></Labeled>
          <Labeled label="شاخص"><Select value={index} onChange={setIndex} options={INDICES} /></Labeled>
          <Labeled label="عمق گذشته (ماه)"><Select value={String(months)} onChange={(v) => setMonths(Number(v))} options={[2, 3, 4, 6, 8, 12].map((m) => ({ value: String(m), label: `${m} ماه` }))} /></Labeled>
          <div className="flex items-end"><Btn className="w-full" disabled={!fieldId || jobId !== null} onClick={start}>{jobId ? "در حال محاسبه…" : "محاسبه سری زمانی"}</Btn></div>
        </div>
      </Card>

      {jobId && <Card><Spinner text="دریافت و پردازش تصاویر واقعی Sentinel-2 (هر صحنه چند لحظه)…" /></Card>}
      {err && <Err msg={err} />}

      {series && (
        <>
          <Card title={`سری زمانی ${index}`} subtitle={`${series.length} مشاهده معتبر از ${series.length + 0} صحنه جست‌وجو‌شده`}>
            {series.length === 0 ? <Empty text="صحنه معتبری برای این قطعه در بازه یافت نشد." /> : (
              <div className="h-72" dir="ltr">
                <ResponsiveContainer>
                  <LineChart data={data}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="mean" name={`${index} (میانگین قطعه)`} stroke="#0e7c5a" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
          {series.length > 0 && (
            <Card title="جدول مشاهدات" subtitle="شناسه صحنه و پوشش ابری هر مشاهده — قابل ردیابی">
              <div className="overflow-auto max-h-80">
                <table className="w-full text-xs">
                  <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                    <th className="p-2">تاریخ</th><th className="p-2">{index} میانگین</th><th className="p-2">دامنه</th><th className="p-2">σ</th><th className="p-2">ابر درون‌قطعه</th><th className="p-2">صحنه</th>
                  </tr></thead>
                  <tbody>
                    {series.map((p) => (
                      <tr key={p.sceneId + p.date} className="border-b border-dashed border-[color:var(--card-border)]">
                        <td className="p-2" dir="ltr">{p.date}</td>
                        <td className="p-2 font-bold text-[color:var(--accent)]" dir="ltr">{p.mean.toFixed(3)}</td>
                        <td className="p-2" dir="ltr">{p.min.toFixed(2)}–{p.max.toFixed(2)}</td>
                        <td className="p-2" dir="ltr">{p.std.toFixed(3)}</td>
                        <td className="p-2">{p.cloudPct === null ? "—" : p.cloudPct.toFixed(0) + "٪"}</td>
                        <td className="p-2" dir="ltr"><span className="text-[10px]">{p.sceneId.slice(0, 30)}…</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}

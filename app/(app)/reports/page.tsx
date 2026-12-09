// گزارش‌های علمی — تولید PDF و Excel فارسی
"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Spinner, Err, Empty, Labeled, Select, jsonFetch, Badge } from "@/components/ui";
import { useMyFields } from "@/components/fields";

export default function ReportsPage() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [reportId, setReportId] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ ndvi: number; et0?: number; etc?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  

  async function generate() {
    setBusy(true); setErr(null); setReportId(null); setSummary(null);
    try {
      const j = await jsonFetch<{ reportId: string; report: { ndvi: unknown[]; water: { et0Sum?: number; etcSum?: number } | null } }>("/api/reports", {
        method: "POST", body: JSON.stringify({ fieldId }),
      });
      setReportId(j.reportId);
      setSummary({ ndvi: j.report.ndvi.length, et0: j.report.water?.et0Sum, etc: j.report.water?.etcSum });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">گزارش‌های علمی</h1>
      <div className="grid lg:grid-cols-[380px_1fr] gap-6 items-start">
        <Card title="تولید گزارش" subtitle="از محاسبات واقعی ذخیره‌شده همین قطعه">
          <Labeled label="قطعه زمین">
            <Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب…" }, ...fields.map((f) => ({ value: f.id, label: `${f.cropType} · ${f.name}` }))]} />
          </Labeled>
          <div className="mt-4"><Btn className="w-full" disabled={!fieldId || busy} onClick={generate}>{busy ? "در حال تولید…" : "تولید گزارش علمی"}</Btn></div>
          {err && <div className="mt-3"><Err msg={err} /></div>}
          <p className="mt-4 text-[11px] leading-relaxed text-[color:var(--text-dim)]">
            گزارش شامل مشخصات زمین، موقعیت، مساحت، محصول، تاریخ داده‌ها، شاخص‌های گیاهی، ET0 و ETc، نیاز آبی،
            تخمین عملکرد، پیشنهادها، روش محاسبه، منابع داده و عدم قطعیت است.
          </p>
        </Card>

        <div className="space-y-4">
          {busy && <Card><Spinner text="گردآوری داده‌های ذخیره‌شده…" /></Card>}
          {reportId && (
            <>
              <Card title="گزارش آماده شد">
                <div className="flex flex-wrap gap-2">
                  <a href={`/api/reports/${reportId}/pdf`} target="_blank" rel="noreferrer"><Btn>📄 دریافت PDF فارسی</Btn></a>
                  <a href={`/api/reports/${reportId}/xlsx`}><Btn variant="ghost">📊 دریافت Excel</Btn></a>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
                    <div className="text-[10px] text-[color:var(--text-dim)]">مشاهدات NDVI</div>
                    <div className="font-bold text-lg text-[color:var(--accent)]">{summary?.ndvi ?? 0}</div>
                  </div>
                  <div className="rounded-xl bg-sky-50 border border-sky-100 p-3">
                    <div className="text-[10px] text-[color:var(--text-dim)]">ET0 فصل (mm)</div>
                    <div className="font-bold text-lg text-[color:var(--accent2)]">{summary?.et0 ?? "—"}</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
                    <div className="text-[10px] text-[color:var(--text-dim)]">ETc فصل (mm)</div>
                    <div className="font-bold text-lg text-amber-700">{summary?.etc ?? "—"}</div>
                  </div>
                </div>
              </Card>
              <Card title="محتوی و شفافیت">
                <ul className="text-xs space-y-2 text-[color:var(--text-dim)] leading-relaxed list-disc pr-4">
                  <li>هر عدد در گزارش به منبع داده و تاریخ آن متصل است (Sentinel-2، Open-Meteo، FAO-56).</li>
                  <li>عدم قطعیت تخمین عملکرد صریحاً درج می‌شود.</li>
                  <li>تفاضل ETc و برداشت واقعی در متن گزارش توضیح داده می‌شود.</li>
                </ul>
              </Card>
            </>
          )}
          {!reportId && !busy && (
            <Card><Empty text="یک قطعه انتخاب کنید و گزارش تولید کنید. گزارش‌ها از محاسبات واقعی سامانه ساخته می‌شوند — ابتدا تحلیل NDVI و محاسبه ET را اجرا کنید تا داده داشته باشد." /></Card>
          )}
        </div>
      </div>
    </>
  );
}

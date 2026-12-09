// تحلیل Sentinel-2 — جست‌وجوی صحنه واقعی + محاسبه شاخص روی پیکسل‌های واقعی
"use client";
import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Card, Btn, Badge, Spinner, Err, Empty, Select, Labeled, inputCls, jsonFetch, Stat } from "@/components/ui";
import { useMyFields, type FieldLite } from "@/components/fields";

const IranMapD = dynamic(() => import("@/components/IranMap").then((m) => m.IranMap), { ssr: false });

const INDICES = [
  { value: "NDVI", label: "NDVI — شاخص پوشش گیاهی" },
  { value: "NDWI", label: "NDWI — محتوای آب پوشش گیاهی (Gao)" },
  { value: "MNDWI", label: "MNDWI — آب سطحی (Xu)" },
  { value: "EVI", label: "EVI — پوشش بهبودیافته" },
  { value: "SAVI", label: "SAVI — تعدیل‌شده با خاک" },
  { value: "NDMI", label: "NDMI — رطوبت پوشش" },
];

type Scene = { sceneId: string; datetime: string; cloudCover: number | null; satellite?: string; bbox: number[] };
type Analysis = {
  index: string; indexName: string; sceneId: string; sceneDate: string; cloudCover: number | null;
  stats: { mean: number; min: number; max: number; std: number; n: number; cloudPct: number | null };
  bounds: { w: number; s: number; e: number; n: number };
  pngUrl: string | null;
};

export default function Sentinel2Page() {
  const { farms } = useMyFields();
  const fields: FieldLite[] = (farms ?? []).flatMap((f) => f.fields.map((x) => ({ ...x, farmName: f.name })));
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [index, setIndex] = useState("NDVI");
  const [days, setDays] = useState(120);
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [scenesFieldId, setScenesFieldId] = useState<string | null>(null);
  const [sceneErr, setSceneErr] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [anaErr, setAnaErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const field = fields.find((f) => f.id === fieldId);

  

  const fieldLat = field?.centroidLat;
  const fieldLon = field?.centroidLon;
  useEffect(() => {
    if (fieldLat === undefined || fieldLon === undefined || !fieldId) return;
    let active = true;
    const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const q = new URLSearchParams({ source: "SENTINEL_2", w: String(fieldLon), s: String(fieldLat - 0.01), e: String(fieldLon + 0.02), n: String(fieldLat + 0.01), from, to: new Date().toISOString().slice(0, 10), cloud: "30" });
    jsonFetch<{ scenes: Scene[] }>(`/api/satellite/search?${q}`)
      .then((j) => { if (active) { setScenes(j.scenes); setScenesFieldId(fieldId); } })
      .catch((e) => { if (active) setSceneErr((e as Error).message); });
    return () => { active = false; };
  }, [fieldId, fieldLat, fieldLon, days]);

  async function runAnalysis(sceneId?: string) {
    if (!field) return;
    setBusy(true); setAnaErr(null); setAnalysis(null);
    try {
      const j = await jsonFetch<{ analysis: Analysis }>("/api/analysis/single", {
        method: "POST",
        body: JSON.stringify({ fieldId: field.id, index, days, sceneId, maxCloud: 30 }),
      });
      setAnalysis(j.analysis);
    } catch (e) {
      setAnaErr((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">تحلیل Sentinel-2 L2A</h1>
      <p className="text-xs text-[color:var(--text-dim)]">تصاویر واقعی Copernicus (کاتالوگ STC عمومی Earth-Search)؛ شاخص‌ها روی پیکسل‌های واقعی باندها محاسبه می‌شوند.</p>

      <Card title="انتخاب زمین و شاخص">
        <div className="grid sm:grid-cols-4 gap-3">
          <Labeled label="قطعه زمین">
            <Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب کنید…" }, ...fields.map((f) => ({ value: f.id, label: `${f.farmName ?? ""} / ${f.name}` }))]} />
          </Labeled>
          <Labeled label="شاخص طیفی">
            <Select value={index} onChange={setIndex} options={INDICES} />
          </Labeled>
          <Labeled label="بازه (روز)">
            <input className={inputCls} type="number" min={30} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </Labeled>
          <div className="flex items-end">
            <Btn className="w-full" disabled={!fieldId || busy} onClick={() => runAnalysis()}>
              {busy ? "در حال محاسبه…" : "تحلیل بهترین صحنه"}
            </Btn>
          </div>
        </div>
      </Card>

      {field && scenes !== null && scenesFieldId === fieldId && (
        <Card title="صحنه‌های Sentinel-2 روی این زمین" subtitle="جست‌وجوی زنده از کاتالوگ STAC — متادیتای واقعی Copernicus">
          <div className="overflow-auto max-h-72">
            <table className="w-full text-xs">
              <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                <th className="p-2">تاریخ</th><th className="p-2">پوشش ابری</th><th className="p-2">ماهواره</th><th className="p-2">شناسه صحنه</th><th className="p-2">—</th>
              </tr></thead>
              <tbody>
                {scenes.map((s) => (
                  <tr key={s.sceneId} className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2" dir="ltr">{s.datetime.slice(0, 10)}</td>
                    <td className="p-2"><Badge tone={s.cloudCover === null ? "slate" : s.cloudCover < 10 ? "emerald" : s.cloudCover < 30 ? "amber" : "rose"}>{s.cloudCover === null ? "—" : s.cloudCover.toFixed(1) + "٪"}</Badge></td>
                    <td className="p-2">{s.satellite ?? "S2"}</td>
                    <td className="p-2" dir="ltr"><span className="text-[10px]">{s.sceneId}</span></td>
                    <td className="p-2"><Btn size="sm" variant="ghost" onClick={() => runAnalysis(s.sceneId)} disabled={busy}>تحلیل</Btn></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {scenes.length === 0 && <Empty text="در بازه انتخابی صحنه Sentinel-2 پیدا نشد." />}
        </Card>
      )}
      {sceneErr && <Err msg={sceneErr} />}
      {anaErr && <Err msg={anaErr} />}

      {analysis && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label={`${analysis.indexName} میانگین`} value={analysis.stats.mean.toFixed(3)} hint={`روی ${analysis.stats.n} پیکسل واقعی`} />
            <Stat label="دامنه" value={`${analysis.stats.min.toFixed(2)} تا ${analysis.stats.max.toFixed(2)}`} />
            <Stat label="تاریخ صحنه" value={analysis.sceneDate.slice(0, 10)} hint={analysis.sceneId.slice(0, 24) + "…"} />
            <Stat label="پوشش ابری صحنه" value={analysis.cloudCover?.toFixed(1) ?? "—"} unit="٪" />
          </div>
          <Card title="نقشه شاخص روی زمین" subtitle="پیکسل‌های واقعی Sentinel-2 · پیکسل‌های ابری/برف تیره نمایش داده می‌شوند">
            {analysis.pngUrl ? (
              <IranMapD
                fields={field ? [field] : []}
                drawMode={false}
                onPolygon={() => undefined}
                center={field ? [field.centroidLat, field.centroidLon] : undefined}
                overlay={{ url: analysis.pngUrl, bounds: analysis.bounds }}
              />
            ) : <Empty text="برای این تحلیل تصویر تولید نشد." />}
          </Card>
          <Card title="جزئیات محاسبه">
            <div className="grid sm:grid-cols-2 gap-2 text-sm">
              <div className="flex justify-between"><span className="text-[color:var(--text-dim)]">انحراف معیار:</span><b dir="ltr">{analysis.stats.std.toFixed(4)}</b></div>
              <div className="flex justify-between"><span className="text-[color:var(--text-dim)]">پیکسل پوشش‌دار معتبر:</span><b>{analysis.stats.n}</b></div>
              <div className="flex justify-between"><span className="text-[color:var(--text-dim)]">سهم پیکسل ابری/نامعتبر:</span><b>{analysis.stats.cloudPct?.toFixed(1) ?? "—"}٪</b></div>
              <div className="flex justify-between"><span className="text-[color:var(--text-dim)]">منبع:</span><b>Sentinel-2 L2A (Copernicus)</b></div>
            </div>
          </Card>
        </>
      )}
      {busy && <Card><Spinner text="دریافت باند B04/B08 از COG های واقعی و محاسبه شاخص…" /></Card>}
      {fieldId && !field && <Card><Spinner /></Card>}
    </>
  );
}

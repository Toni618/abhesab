// تحلیل Sentinel-1 — متادیتای واقعی رادار + وضعیت شفاف رستر
"use client";
import React, { useEffect, useState } from "react";
import { Card, Badge, Btn, Spinner, Err, Empty, Labeled, Select, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";

type Scene = { sceneId: string; datetime: string; cloudCover: number | null; satellite?: string; orbit?: string; bbox: number[] };

function getSatelliteDateRange(days: number) {
  const now = new Date();
  return {
    from: new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

export default function Sentinel1Page() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [sceneState, setSceneState] = useState<{ fieldId: string; scenes: Scene[] } | null>(null);
  const [sceneError, setSceneError] = useState<{ fieldId: string; message: string } | null>(null);
  const field = fields.find((f) => f.id === fieldId);
  const scenes = sceneState && sceneState.fieldId === field?.id ? sceneState.scenes : null;
  const err = sceneError && sceneError.fieldId === field?.id ? sceneError.message : null;



  useEffect(() => {
    if (!field) return;
    const { from, to } = getSatelliteDateRange(90);
    const q = new URLSearchParams({ source: "SENTINEL_1", w: String(field.centroidLon - 0.01), s: String(field.centroidLat - 0.01), e: String(field.centroidLon + 0.01), n: String(field.centroidLat + 0.01), from, to });
    jsonFetch<{ scenes: Scene[] }>(`/api/satellite/search?${q}`)
      .then((j) => setSceneState({ fieldId: field.id, scenes: j.scenes }))
      .catch((e) => setSceneError({ fieldId: field.id, message: (e as Error).message }));
  }, [field?.id, field]);

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">تحلیل Sentinel-1 (رادار)</h1>
      <Card>
        <div className="text-sm leading-loose text-[color:var(--text-dim)]">
          <b className="text-[color:var(--text)]">وضعیت واقعی:</b> کاتالوگ صحنه‌های Sentinel-1 GRD به‌صورت زنده جست‌وجو می‌شود (متادیتای واقعی: تاریخ، قطب‌مداری، مدار).
          این نسخه فقط متادیتای کاتالوگ را جست‌وجو می‌کند؛ دریافت و پردازش رستر Sentinel-1 هنوز پیاده‌سازی نشده است و تنظیم اعتبارنامه به‌تنهایی آن را فعال نمی‌کند.
          داده SAR می‌تواند برای تحلیل ویژگی‌های سطحی و تغییرات نسبی به‌کار رود، اما به‌تنهایی اندازه‌گیری مستقیم رطوبت ریشه یا برداشت آب نیست.
        </div>
      </Card>

      <Card title="جست‌وجوی زمین">
        <div className="max-w-sm">
          <Labeled label="قطعه زمین">
            <Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب کنید…" }, ...fields.map((f) => ({ value: f.id, label: f.name }))]} />
          </Labeled>
        </div>
      </Card>

      {err && <Err msg={err} />}
      {scenes === null && field && <Card><Spinner text="جست‌وجوی زنده صحنه‌های Sentinel-1 GRD…" /></Card>}
      {scenes && (
        <Card title="صحنه‌های Sentinel-1 (۹۰ روز اخیر)" subtitle={`${scenes.length} صحنه واقعی از کاتالوگ STAC`}>
          <div className="overflow-auto max-h-96">
            <table className="w-full text-xs">
              <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                <th className="p-2">تاریخ</th><th className="p-2">ماهواره</th><th className="p-2">مدار</th><th className="p-2">شناسه</th><th className="p-2">وضعیت رASTER</th>
              </tr></thead>
              <tbody>
                {scenes.map((s) => (
                  <tr key={s.sceneId} className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2" dir="ltr">{s.datetime.slice(0, 10)}</td>
                    <td className="p-2">{s.satellite ?? "S1"}</td>
                    <td className="p-2">{s.orbit ?? "—"}</td>
                    <td className="p-2" dir="ltr"><span className="text-[10px]">{s.sceneId.slice(0, 34)}…</span></td>
                    <td className="p-2"><Badge tone="amber">نیازمند اعتبار Copernicus</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {scenes.length === 0 && <Empty text="در این بازه صحنه Sentinel-1 یافت نشد." />}
        </Card>
      )}
    </>
  );
}

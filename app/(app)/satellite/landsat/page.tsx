// تحلیل Landsat — متادیتای واقعی + وضعیت شفاف
"use client";
import React, { useEffect, useState } from "react";
import { Card, Badge, Spinner, Err, Empty, Labeled, Select, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";

type Scene = { sceneId: string; datetime: string; cloudCover: number | null; satellite?: string; orbit?: string; bbox: number[] };

function getSatelliteDateRange(days: number) {
  const now = new Date();
  return {
    from: new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

export default function LandsatPage() {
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
    const { from, to } = getSatelliteDateRange(365);
    const q = new URLSearchParams({ source: "LANDSAT", w: String(field.centroidLon - 0.02), s: String(field.centroidLat - 0.02), e: String(field.centroidLon + 0.02), n: String(field.centroidLat + 0.02), from, to });
    jsonFetch<{ scenes: Scene[] }>(`/api/satellite/search?${q}`)
      .then((j) => setSceneState({ fieldId: field.id, scenes: j.scenes }))
      .catch((e) => setSceneError({ fieldId: field.id, message: (e as Error).message }));
  }, [field?.id, field]);

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">تحلیل Landsat (بازیابی تاریخی)</h1>
      <Card>
        <div className="text-sm leading-loose text-[color:var(--text-dim)]">
          <b className="text-[color:var(--text)]">وضعیت واقعی:</b> کاتالوگ <span dir="ltr">Landsat C2 L2</span> به‌صورت زنده جست‌وجو می‌شود و متادیتای واقعی صحنه‌ها (تاریخ، پوشش ابری، سکو) نمایش داده می‌شود.
          این نسخه فقط متادیتای کاتالوگ را جست‌وجو می‌کند؛ دریافت و پردازش رستر Landsat هنوز کامل پیاده‌سازی و اعتبارسنجی نشده است. ثبت‌نام در USGS یا تنظیم توکن به‌تنهایی این قابلیت را فعال نمی‌کند.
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
      {scenes === null && field && <Card><Spinner text="جست‌وجوی زنده صحنه‌های Landsat…" /></Card>}
      {scenes && (
        <Card title="صحنه‌های Landsat 8/9 (یک سال اخیر)" subtitle={`${scenes.length} صحنه واقعی`}>
          <div className="overflow-auto max-h-96">
            <table className="w-full text-xs">
              <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                <th className="p-2">تاریخ</th><th className="p-2">پوشش ابری</th><th className="p-2">شناسه</th><th className="p-2">وضعیت رASTER</th>
              </tr></thead>
              <tbody>
                {scenes.map((s) => (
                  <tr key={s.sceneId} className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2" dir="ltr">{s.datetime.slice(0, 10)}</td>
                    <td className="p-2">{s.cloudCover === null ? "—" : <Badge tone={s.cloudCover < 30 ? "emerald" : "amber"}>{s.cloudCover.toFixed(1)}٪</Badge>}</td>
                    <td className="p-2" dir="ltr"><span className="text-[10px]">{s.sceneId}</span></td>
                    <td className="p-2"><Badge tone="amber">نیازمند حساب USGS/AWS</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {scenes.length === 0 && <Empty text="در این بازه صحنه Landsat یافت نشد." />}
        </Card>
      )}
    </>
  );
}

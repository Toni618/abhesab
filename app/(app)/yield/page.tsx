// پیش‌بینی عملکرد و تشخیص تنش گیاهی + پنل مدل AI (مرحله ۳)
"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Badge, Spinner, Err, Empty, Labeled, Select, Stat, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

type Y = {
  field: { id: string; name: string; cropType: string; areaHa: number };
  ndviSeries: { date: string; ndvi: number }[];
  ndviCount: number;
  yieldEstimate: { method: string; estimatedYield: number | null; yMax: number; uncertainty: string } | null;
  alerts: { level: string; kind: string; messageFa: string; evidence: string }[];
  honesty: { note: string; metricsStatus: string };
};

type ModelMetrics = {
  featureNames: string[];
  lambda: number;
  holdout: { mae: number; rmse: number; r2: number; n: number } | null;
  cv: { k: number; mae: { mean: number; std: number }; rmse: { mean: number; std: number }; pooled: { mae: number; rmse: number; r2: number; n: number }; baselinePersistence: { mae: number; rmse: number; r2: number; n: number } };
};
type ClsMetrics = { precision: number; recall: number; f1: number; accuracy: number; auc: number; n: number; nPos: number; cvF1: { mean: number; std: number } | null } | null;

type TrainResp = {
  version: number;
  regression: { sampleCount: number; metrics: ModelMetrics };
  classifier: { trained: boolean; messageFa: string; metrics: ClsMetrics };
  scope: { fieldCount: number; sceneCount: number; dateFrom: string; dateTo: string; fieldsNames: string[] };
  forecast: { date: string; predicted: number; lo: number; hi: number; horizonDays: number }[];
  honesty: string[];
};

type ModelsResp = {
  models: { id: string; kind: string; version: number; trainedAt: string; sampleCount: number; scope: TrainResp["scope"] }[];
  forecast: TrainResp["forecast"] | null;
  forecastField: string | null;
};

const TONE = { none: "emerald", watch: "blue", warning: "amber", alert: "rose" } as const;
const fa = (n: number | null | undefined, d = 3) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toFixed(d));

export default function YieldPage() {
  const { farms } = useMyFields();
  const fields = (farms ?? []).flatMap((f) => f.fields);
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const fieldId = selectedFieldId || fields[0]?.id || "";
  const [data, setData] = useState<Y | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // مرحله ۳ — مدل AI
  const [trainResp, setTrainResp] = useState<TrainResp | null>(null);
  const [trainErr, setTrainErr] = useState<string | null>(null);
  const [trainBusy, setTrainBusy] = useState(false);
  const [existing, setExisting] = useState<ModelsResp | null>(null);

  // مدل فعال قبلی + پیش‌بینی (بدون آموزش مجدد)
  useEffect(() => {
    if (!fieldId) return;
    jsonFetch<ModelsResp>(`/api/models?fieldId=${fieldId}`)
      .then((j) => setExisting(j))
      .catch(() => setExisting({ models: [], forecast: null, forecastField: null }));
  }, [fieldId]);

  async function run() {
    setBusy(true); setErr(null); setData(null);
    try { setData(await jsonFetch<Y>(`/api/yield?fieldId=${fieldId}`)); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  async function train() {
    setTrainBusy(true); setTrainErr(null); setTrainResp(null);
    try {
      const j = await jsonFetch<TrainResp>("/api/ml/train", {
        method: "POST", body: JSON.stringify({ fieldId }),
      });
      setTrainResp(j);
      setExisting(null);
    } catch (e) { setTrainErr((e as Error).message); }
    finally { setTrainBusy(false); }
  }

  const forecast = trainResp?.forecast ?? existing?.forecast ?? null;
  const chart = [
    ...(data?.ndviSeries ?? []).map((p) => ({ date: p.date.slice(5), obs: Math.round(p.ndvi * 1000) / 1000, pred: null as number | null })),
    ...(forecast ?? []).map((p) => ({ date: p.date.slice(5), obs: null as number | null, pred: p.predicted })),
  ];
  const m = trainResp?.regression.metrics;
  const c = trainResp?.classifier.metrics;
  const activeModel = existing?.models?.find((x) => x.kind === "NDVI_FORECAST");

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">تحلیل پوشش گیاهی و مدل آزمایشی NDVI</h1>
      <Card title="تحلیل قطعه" subtitle="برآورد نسبی زیست‌توده از NDVI و تشخیص ناهنجاری به‌عنوان هشدار احتمالی؛ نه پیش‌بینی کالیبره‌شده عملکرد برداشت">
        <div className="grid sm:grid-cols-2 gap-3">
          <Labeled label="قطعه"><Select value={fieldId} onChange={setSelectedFieldId} options={[{ value: "", label: "انتخاب…" }, ...fields.map((f) => ({ value: f.id, label: `${f.cropType} · ${f.name}` }))]} /></Labeled>
          <div className="flex items-end"><Btn className="w-full" disabled={!fieldId || busy} onClick={run}>{busy ? "در حال تحلیل…" : "اجرای تحلیل"}</Btn></div>
        </div>
      </Card>

      <Card>
        <p className="text-xs leading-relaxed text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
          برآورد عملکرد مبتنی بر NDVI در این نسخه تجربی و کالیبره‌نشده با داده برداشت محلی است؛ برای تصمیم اقتصادی یا ادعای دقت علمی استفاده نشود. مدل یادگیری ماشین این صفحه NDVI را پیش‌بینی می‌کند، نه عملکرد برداشت را.
        </p>
      </Card>
      {busy && <Card><Spinner /></Card>}
      {err && <Err msg={err} />}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="مشاهدات NDVI واقعی" value={data.ndviCount} hint="Sentinel-2 L2A ذخیره‌شده" />
            <Stat label="برآورد آزمایشی عملکرد" value={data.yieldEstimate?.estimatedYield ?? "—"} unit="تن/هکتار" hint="شاخص نسبی؛ فاقد کالیبراسیون برداشت محلی" />
            <Stat label="عملکرد بالقوه (FAO-33)" value={data.yieldEstimate?.yMax ?? "—"} unit="تن/هکتار" />
            <Stat label="هشدارهای فعال" value={data.alerts.filter((a) => a.level !== "none").length} unit="مورد" />
          </div>

          {(data.ndviSeries.length > 0 || forecast) && (
            <Card
              title="سری زمانی NDVI + پیش‌بینی مدل AI"
              subtitle="مشاهدات واقعی Sentinel-2 (خط پیوسته) و پیش‌بینی مدل آموزش‌دیده (خط‌چین) با فاصله اطمینان ۹۵٪"
            >
              <div className="h-64" dir="ltr">
                <ResponsiveContainer>
                  <LineChart data={chart}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis domain={[-0.2, 1]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="obs" name="NDVI مشاهده‌شده" stroke="#0e7c5a" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
                    <Line type="monotone" dataKey="pred" name="پیش‌بینی مدل" stroke="#d97706" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 4 }} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {forecast && forecast.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs" dir="rtl">
                    <thead>
                      <tr className="text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                        <th className="text-right py-1.5 font-medium">افق (روز)</th>
                        <th className="text-right py-1.5 font-medium">تاریخ پیش‌بینی</th>
                        <th className="text-right py-1.5 font-medium">NDVI پیش‌بینی</th>
                        <th className="text-right py-1.5 font-medium">بازه اطمینان ۹۵٪</th>
                      </tr>
                    </thead>
                    <tbody>
                      {forecast.map((f) => (
                        <tr key={f.date} className="border-b border-dashed border-[color:var(--card-border)]">
                          <td className="py-1.5">+{f.horizonDays}</td>
                          <td className="py-1.5" dir="ltr">{f.date}</td>
                          <td className="py-1.5 font-bold">{fa(f.predicted)}</td>
                          <td className="py-1.5" dir="ltr">{fa(f.lo)} — {fa(f.hi)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          <Card
            title="آموزش و اعتبارسنجی مدل هوش مصنوعی (روی داده واقعی شما)"
            subtitle="رگرسیون ریج + اعتبارسنجی متقاطع بلوکی زمانی — داده آموزش: NDVI واقعی Sentinel-2 ذخیره‌شده قطعات شما"
            actions={<Btn variant="dark" size="sm" disabled={!fieldId || trainBusy} onClick={train}>{trainBusy ? "در حال آموزش…" : "آموزش مدل"}</Btn>}
          >
            {activeModel && !trainResp && (
              <div className="mb-3 flex items-center gap-2 text-xs text-[color:var(--text-dim)]">
                <Badge tone="emerald">مدل فعال نسخه {activeModel.version}</Badge>
                <span>آموزش‌دیده در {activeModel.trainedAt.slice(0, 10)} روی {activeModel.sampleCount} نمونه واقعی {activeModel.scope?.sceneCount ?? ""}مشاهده‌ای</span>
              </div>
            )}
            {trainBusy && <Spinner text="ساخت ویژگی از NDVI واقعی، آموزش رگرسیون ریج و اعتبارسنجی متقاطع…" />}
            {trainErr && <Err msg={trainErr} />}
            {!trainResp && !trainBusy && !trainErr && (
              <Empty text="مدلی آموزش ندیده‌اید. با «آموزش مدل»، مدل پیش‌بینی NDVI روی مشاهدات واقعی قطعات شما ساخته و اعتبارسنجی می‌شود (تقسیم train/test + K-fold)." />
            )}
            {trainResp && m && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Stat label="نمونه‌های واقعی" value={trainResp.regression.sampleCount} unit="نمونه" hint={`${trainResp.scope.sceneCount} مشاهده از ${trainResp.scope.fieldCount} قطعه`} />
                  <Stat label="RMSE (تجمیعی CV)" value={fa(m.cv.pooled.rmse)} unit="NDVI" hint={`${m.cv.k} fold بلوکی · n=${m.cv.pooled.n}`} />
                  <Stat label="MAE (تجمیعی CV)" value={fa(m.cv.pooled.mae)} unit="NDVI" hint={`میانگین foldها ±${fa(m.cv.mae.std)}`} />
                  <Stat label="R² (تجمیعی CV)" value={fa(m.cv.pooled.r2)} hint={`روی ${m.cv.pooled.n} پیش‌بینی نگه‌داشته‌شده`} />
                </div>
                {m.holdout && (
                  <div className="text-xs rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 leading-relaxed">
                    <b>آزمون زمانی مستقل (۲۵٪ انتهایی):</b> MAE={fa(m.holdout.mae)} · RMSE={fa(m.holdout.rmse)} · R²={fa(m.holdout.r2)} روی {m.holdout.n} نمونه نگه‌داشته‌شده — مدل این نمونه‌ها را در آموزش ندیده است. {m.holdout.n < 8 && "(با این n کوچک، R² این آزمون صرفاً جهت شفافیت گزارش می‌شود؛ ملاک اصلی MAE/RMSE است.)"}
                  </div>
                )}
                <div className="text-xs rounded-xl border border-[color:var(--card-border)] bg-white/60 p-3 leading-relaxed">
                  <b>مقایسه با مرجع علمی:</b> مدل ریج RMSE={fa(m.cv.pooled.rmse)} در برابر مرجع persistence (t+1 = t) RMSE={fa(m.cv.baselinePersistence.rmse)}
                  {m.cv.pooled.rmse <= m.cv.baselinePersistence.rmse
                    ? " — مدل بهتر از مرجع عمل می‌کند."
                    : " — در این داده کوچک، مدل بهتر از مرجع نیست؛ با جمع‌شدن مشاهدات بیشتر دوباره آموزش بدهید."}
                </div>
                <div className="text-xs text-[color:var(--text-dim)] leading-relaxed" dir="ltr">
                  ویژگی‌ها: {m.featureNames.join(", ")} · Ridge λ={m.lambda}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[color:var(--card-border)] bg-white/60 p-3">
                    <div className="text-xs font-bold mb-2">داده واقعی آموزش <Badge tone="blue">شفاف</Badge></div>
                    <ul className="text-xs space-y-1 text-[color:var(--text-dim)] leading-relaxed list-disc pr-4">
                      <li>{trainResp.scope.sceneCount} مشاهده NDVI واقعی ({trainResp.scope.dateFrom} تا {trainResp.scope.dateTo})</li>
                      <li>قطعات: {trainResp.scope.fieldsNames.join("، ")}</li>
                      <li>هر نمونه: ویژگی‌ها فقط از داده تا زمان t، برچسب = مقدار واقعی t+1 (بدون نشت آینده)</li>
                    </ul>
                  </div>
                  <div className="rounded-xl border border-[color:var(--card-border)] bg-white/60 p-3">
                    <div className="text-xs font-bold mb-2">دسته‌بند تنش (لجستیک)</div>
                    {c ? (
                      <div className="text-xs space-y-1 text-[color:var(--text-dim)] leading-relaxed" dir="rtl">
                        <div>Precision={fa(c.precision)} · Recall={fa(c.recall)} · F1={fa(c.f1)} · AUC={fa(c.auc)}</div>
                        <div>{c.n} پنجره زمانی ({c.nPos} پرتنش / {c.n - c.nPos} سالم) {c.cvF1 ? `· F1 اعتبارسنجی=${fa(c.cvF1.mean)}±${fa(c.cvF1.std)}` : ""}</div>
                        <div className="text-[11px] text-amber-800">برچسب‌ها قاعده‌محور مستندند — نه تشخیص میدانی مستقل.</div>
                      </div>
                    ) : (
                      <div className="text-xs text-[color:var(--text-dim)] leading-relaxed">{trainResp.classifier.messageFa}</div>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 p-3">
                  <div className="text-xs font-bold mb-1">شفافیت و محدودیت‌ها</div>
                  <ul className="text-xs space-y-1 leading-relaxed list-disc pr-4">
                    {trainResp.honesty.map((h, i) => <li key={i}>{h}</li>)}
                  </ul>
                </div>
              </div>
            )}
          </Card>

          <Card title="هشدارهای تنش گیاهی (احتمالی — نه قطعی)">
            <div className="space-y-2">
              {data.alerts.map((a, i) => (
                <div key={i} className="flex items-start gap-3 rounded-xl border border-[color:var(--card-border)] bg-white/60 p-3">
                  <Badge tone={TONE[a.level as keyof typeof TONE] ?? "slate"}>{a.kind}</Badge>
                  <div className="text-sm leading-relaxed">
                    <div>{a.messageFa}</div>
                    <div className="text-[10px] text-[color:var(--text-dim)] mt-1" dir="ltr">{a.evidence}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="شفافیت مدل">
            <div className="text-sm leading-loose text-[color:var(--text-dim)]">
              <p>{data.honesty.note}</p>
              <p className="mt-2">{data.honesty.metricsStatus}</p>
              {data.yieldEstimate && <p className="mt-2 text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3 leading-relaxed">{data.yieldEstimate.uncertainty}</p>}
            </div>
          </Card>
        </>
      )}
    </>
  );
}

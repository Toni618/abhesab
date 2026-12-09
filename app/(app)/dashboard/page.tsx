// داشبورد هوشمند
"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Card, Stat, Spinner, Empty, Btn, Badge, jsonFetch } from "@/components/ui";
import { useMyFields, type FieldLite } from "@/components/fields";
import { useMe } from "@/components/AppShell";
import { RoleWorkspace } from "@/components/RoleWorkspace";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

const IranMap = dynamic(() => import("@/components/IranMap").then((m) => m.IranMap), { ssr: false });

export default function Dashboard() {
  const me = useMe();
  if (me === "loading") return <Card><Spinner /></Card>;
  if (!me) return <Card><Empty text="نشست کاربری معتبر نیست؛ دوباره وارد شوید." /></Card>;
  if (me.role !== "FARMER") return <RoleWorkspace role={me.role} />;
  return <FarmerDashboard />;
}

function FarmerDashboard() {
  const { farms } = useMyFields();
  const fields: FieldLite[] = (farms ?? []).flatMap((f) => f.fields.map((x) => ({ ...x, farmName: f.name })));
  const [sources, setSources] = useState<{ key: string; nameFa: string; liveStatus: string; latencyMs: number }[] | null>(null);
  const [forecast, setForecast] = useState<{ day: string; tMax: number | null; tMin: number | null; precip: number | null }[] | null>(null);
  const [recentNdvi, setRecentNdvi] = useState<{ date: string; mean: number }[] | null>(null);

  useEffect(() => {
    jsonFetch<{ sources: { key: string; nameFa: string; liveStatus: string; latencyMs: number }[] }>("/api/datasources")
      .then((j) => setSources(j.sources)).catch(() => setSources([]));
  }, []);

  const first = fields[0];
  useEffect(() => {
    if (!first) return;
    const p = new URLSearchParams({ fieldId: first.id, days: "14", forecast: "1" });
    fetch(`/api/weather?${p}`).then((r) => r.ok ? r.json() : null).then((j) => setForecast(j?.days ?? null)).catch(() => setForecast(null));
    fetch(`/api/analysis/timeseries`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fieldId: first.id, index: "NDVI", months: 4 }),
    }).then((r) => r.json()).then(async (j) => {
      if (!j.jobId) return;
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await (await fetch(`/api/analysis/timeseries?jobId=${j.jobId}`)).json();
        if (st.job?.status === "done") {
          const s = (st.job.result as { date: string; mean: number }[]) ?? [];
          setRecentNdvi(s.map((x) => ({ date: x.date.slice(5), mean: Math.round(x.mean * 1000) / 1000 })));
          return;
        }
        if (st.job?.status === "error") return;
      }
    }).catch(() => undefined);
  }, [first?.id]);

  const okCount = (sources ?? []).filter((s) => s.liveStatus === "OK").length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-bold text-xl text-[color:var(--accent2)]">داشبورد هوشمند</h1>
        <div className="flex gap-2">
          <Link href="/map"><Btn variant="ghost" size="sm">🗺 ثبت زمین روی نقشه</Btn></Link>
          <Link href="/farms"><Btn size="sm">🌾 مدیریت مزارع</Btn></Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="قطعات ثبت‌شده" value={farms === null ? "…" : fields.length} unit="قطعه" icon={<span>🌾</span>} hint={(farms ?? []).length + " مزرعه"} />
        <Stat label="منابع داده فعال" value={okCount} unit={`از ${(sources ?? []).length}`} icon={<span>📡</span>} hint="بررسی زنده انجام شد" />
        <Stat label="هواشناسی زنده" value={forecast ? "فعال" : "…"} icon={<span>☀</span>} hint={first ? `برای ${first.name}` : "بدون قطعه"} />
        <Stat label="محاسبات FAO-56" value={first ? "آماده" : "—"} icon={<span>💧</span>} hint={first ? "ET0/ETc قابل اجرا" : "ابتدا زمین ثبت کنید"} />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="نقشه زمین‌های شما" subtitle={fields.length ? fields.length + " قطعه روی نقشه ماهواره‌ای" : ""}>
          {farms === null ? <Spinner /> : fields.length ? (
            <IranMap fields={fields} drawMode={false} onPolygon={() => undefined} center={fields.length ? [fields[0].centroidLat, fields[0].centroidLon] : undefined} />
          ) : (
            <Empty text="هنوز زمینی ثبت نکرده‌اید. با ترسیم محدوده روی نقشه، اولین قطعه را ثبت کنید." cta={<Link href="/map"><Btn>شروع ترسیم زمین</Btn></Link>} />
          )}
        </Card>

        <div className="space-y-6">
          <Card title={`سری زمانی NDVI — ${first?.name ?? ""}`} subtitle="Sentinel-2 L2A واقعی · هر نقطه از پیکسل‌های واقعی محاسبه شده">
            {recentNdvi === null && first && <Spinner text="در حال محاسبه NDVI از تصاویر واقعی Sentinel-2 (چند لحظه)…" />}
            {recentNdvi && recentNdvi.length > 0 && (
              <div className="h-52" dir="ltr">
                <ResponsiveContainer>
                  <LineChart data={recentNdvi}>
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis domain={[-0.2, 1]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="mean" name="NDVI" stroke="#0e7c5a" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {recentNdvi && recentNdvi.length === 0 && <Empty text="در بازه اخیر صحنه کم‌ابر Sentinel-2 برای این قطعه یافت نشد." />}
            {!first && <Empty text="برای مشاهده NDVI، ابتدا یک زمین ثبت کنید." />}
          </Card>

          <Card title="وضعیت زنده منابع داده" subtitle={`بررسی هم‌اکنون انجام شد — ${okCount} منبع فعال`}>
            <div className="space-y-2">
              {(sources ?? []).map((s) => (
                <div key={s.key} className="flex items-center justify-between text-sm border-b border-dashed border-[color:var(--card-border)] pb-2">
                  <span>{s.nameFa}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone={s.liveStatus === "OK" ? "emerald" : s.liveStatus === "NEEDS_CREDENTIALS" ? "amber" : "rose"}>
                      {s.liveStatus === "OK" ? `فعال · ${s.latencyMs}ms` : s.liveStatus === "NEEDS_CREDENTIALS" ? "نیازمند کلید" : "خطا"}
                    </Badge>
                  </span>
                </div>
              ))}
              {sources === null && <Spinner text="بررسی زنده منابع…" />}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

// نقشه ماهواره‌ای ایران — ثبت زمین روی نقشه
"use client";
import React, { useState } from "react";
import dynamic from "next/dynamic";
import { Card, Btn, Labeled, inputCls, Badge, Select, Spinner } from "@/components/ui";
import { searchPlace, useMyFields, IRAN_PROVINCES, type FieldLite } from "@/components/fields";
import { jsonFetch } from "@/components/ui";
import { useMe } from "@/components/AppShell";

const IranMapD = dynamic(() => import("@/components/IranMap").then((m) => m.IranMap), { ssr: false });

const CROPS = ["گندم", "جو", "ذرت", "پنبه", "چغندرقند", "سیب‌زمینی", "گوجه‌فرنگی", "آفتابگردان", "برنج", "یونجه", "باغ سیب", "انگور", "هندوانه", "سبزیجات", "سایر"];

export default function MapPage() {
  const { farms, reload } = useMyFields();
  const me = useMe();
  const canCreateFarm = me !== "loading" && !!me && ["FARMER", "FARM_MANAGER", "ORG_MANAGER", "SUPER_ADMIN"].includes(me.role);
  const manageableFarms = (farms ?? []).filter((farm) => farm.accessPermission === "OWNER" || farm.accessPermission === "MANAGE");
  const canDrawFields = canCreateFarm || manageableFarms.length > 0;
  const fields: FieldLite[] = (farms ?? []).flatMap((f) => f.fields.map((x) => ({ ...x, farmName: f.name })));
  const [draw, setDraw] = useState(false);
  const [ring, setRing] = useState<[number, number][] | null>(null);
  const [farmId, setFarmId] = useState("");
  const [newFarm, setNewFarm] = useState("");
  const [fieldName, setFieldName] = useState("");
  const [crop, setCrop] = useState("گندم");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [place, setPlace] = useState("");
  const [placeResults, setPlaceResults] = useState<{ name: string; lat: number; lon: number }[]>([]);

  async function doSearch() {
    if (place.trim().length < 2) return;
    setPlaceResults(await searchPlace(place.trim()).catch(() => []));
  }

  async function saveField() {
    if (!ring || ring.length < 3) { setMsg("ابتدا محدوده را روی نقشه ترسیم کنید (کلیک + دابل‌کلیک برای پایان)."); return; }
    setBusy(true); setMsg(null);
    try {
      let fid = farmId;
      if (newFarm.trim().length >= 2 && !fid && canCreateFarm) {
        const j = await jsonFetch<{ farm: { id: string } }>("/api/farms", { method: "POST", body: JSON.stringify({ name: newFarm.trim() }) });
        fid = j.farm.id;
      }
      if (!fid) { setMsg("مزرعه را انتخاب کنید یا نام مزرعه جدید بنویسید."); setBusy(false); return; }
      if (fieldName.trim().length < 2) { setMsg("نام قطعه الزامی است."); setBusy(false); return; }
      await jsonFetch("/api/fields", { method: "POST", body: JSON.stringify({ farmId: fid, name: fieldName.trim(), cropType: crop, polygon: ring }) });
      setMsg("✅ قطعه با موفقیت ثبت شد. اکنون در «تحلیل Sentinel-2» تحلیل کنید.");
      setRing(null); setFieldName(""); reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">نقشه ماهواره‌ای ایران</h1>
      <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
        <Card title="نقشه تعاملی" subtitle="جست‌وجوی مکان · ترسیم محدوده · لایه ماهواره‌ای Esri World Imagery">
          <IranMapD
            fields={fields}
            drawMode={draw && canDrawFields}
            onPolygon={(r) => { setRing(r); }}
          />
        </Card>

        <div className="space-y-4">
          <Card title="جست‌وجوی مکان و استان">
            <div className="flex gap-2">
              <input className={inputCls} placeholder="نام شهر یا روستا…" value={place} onChange={(e) => setPlace(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), doSearch())} />
              <Btn size="sm" onClick={doSearch}>جست‌وجو</Btn>
            </div>
            {placeResults.length > 0 && (
              <div className="mt-3 space-y-1.5 max-h-40 overflow-auto text-sm">
                {placeResults.map((r, i) => <div key={i} className="px-3 py-1.5 rounded-lg bg-white/70 border border-[color:var(--card-border)] text-xs">{r.name} · {r.lat.toFixed(3)}, {r.lon.toFixed(3)}</div>)}
              </div>
            )}
            <div className="mt-4">
              <Select value="" onChange={() => undefined} options={[{ value: "", label: "پرش سریع به استان…" }, ...IRAN_PROVINCES.map((p) => ({ value: p.name, label: p.name }))]} />
            </div>
          </Card>

          {canDrawFields ? <Card title="ثبت زمین جدید">
            <div className="space-y-3">
              <Btn variant={draw ? "danger" : "primary"} className="w-full" onClick={() => { setDraw(!draw); setRing(null); }}>
                {draw ? "توقف ترسیم" : "شروع ترسیم محدوده"}
              </Btn>
              {draw && <p className="text-xs text-[color:var(--text-dim)]">روی نقشه کلیک کنید تا رأس‌ها ساخته شوند؛ با دابل‌کلیک محدوده بسته می‌شود.</p>}
              {ring && <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">محدوده با {ring.length} رأس ثبت شد · مساحت هنگام ذخیره از فرمول ژئودزیک محاسبه می‌شود</div>}
              <Labeled label="مزرعه قابل مدیریت">
                <Select value={farmId} onChange={setFarmId} options={[{ value: "", label: canCreateFarm ? "— ایجاد مزرعه جدید —" : "— انتخاب مزرعه —" }, ...manageableFarms.map((f) => ({ value: f.id, label: f.name }))]} />
              </Labeled>
              {!farmId && canCreateFarm && <Labeled label="نام مزرعه جدید"><input className={inputCls} value={newFarm} onChange={(e) => setNewFarm(e.target.value)} placeholder="مثلاً: مزرعه شهید مرادی" /></Labeled>}
              <Labeled label="نام قطعه"><input className={inputCls} value={fieldName} onChange={(e) => setFieldName(e.target.value)} placeholder="مثلاً: قطعه شمالی" /></Labeled>
              <Labeled label="نوع محصول"><Select value={crop} onChange={setCrop} options={CROPS.map((c) => ({ value: c, label: c }))} /></Labeled>
              <Btn className="w-full" onClick={saveField} disabled={busy || !ring || (!farmId && (!canCreateFarm || newFarm.trim().length < 2))}>{busy ? "در حال ثبت…" : "ذخیره قطعه"}</Btn>
              {msg && <div className="text-xs rounded-xl px-3 py-2 bg-slate-50 border border-slate-200">{msg}</div>}
            </div>
          </Card> : <Card title="دسترسی نقشه"><p className="text-sm text-[color:var(--text-dim)] leading-7">می‌توانید زمین‌های مجاز را مشاهده کنید. برای ترسیم یا ویرایش قطعه، مالک باید سطح دسترسی «مدیریت مزرعه» را به حساب شما اعطا کند.</p></Card>}

          <Card title="زمین‌های ثبت‌شده">
            {farms === null ? <Spinner /> : fields.length === 0 ? <p className="text-sm text-[color:var(--text-dim)]">هنوز زمینی ثبت نشده است.</p> : (
              <div className="space-y-2 max-h-64 overflow-auto">
                {fields.map((f) => (
                  <div key={f.id} className="flex items-center justify-between text-sm border-b border-dashed border-[color:var(--card-border)] pb-2">
                    <div className="truncate">
                      <div className="font-medium">{f.name}</div>
                      <div className="text-[10px] text-[color:var(--text-dim)]">{f.farmName} · {f.cropType}</div>
                    </div>
                    <Badge tone="emerald">{f.areaHa} هکتار</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

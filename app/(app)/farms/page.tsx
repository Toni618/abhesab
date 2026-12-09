// مدیریت مزارع و قطعات
"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Card, Btn, Labeled, inputCls, Badge, Select, Spinner, Empty, jsonFetch } from "@/components/ui";
import { useMyFields } from "@/components/fields";
import { FarmAccessPanel } from "@/components/FarmAccessPanel";
import { useMe } from "@/components/AppShell";

const CROPS = ["گندم", "جو", "ذرت", "پنبه", "چغندرقند", "سیب‌زمینی", "گوجه‌فرنگی", "آفتابگردان", "برنج", "یونجه", "باغ سیب", "انگور", "هندوانه", "سبزیجات", "سایر"];

export default function FarmsPage() {
  const { farms, reload } = useMyFields();
  const me = useMe();
  const canCreateFarm = me !== "loading" && !!me && ["FARMER", "FARM_MANAGER", "ORG_MANAGER", "SUPER_ADMIN"].includes(me.role);
  const canRegisterField = canCreateFarm || (farms ?? []).some((farm) => farm.accessPermission === "OWNER" || farm.accessPermission === "MANAGE");
  const [newFarm, setNewFarm] = useState("");
  const [province, setProvince] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function addFarm() {
    if (newFarm.trim().length < 2) return;
    await jsonFetch("/api/farms", { method: "POST", body: JSON.stringify({ name: newFarm.trim(), province: province || undefined }) }).catch((e) => setMsg((e as Error).message));
    setNewFarm(""); setProvince(""); reload();
  }

  async function delField(id: string) {
    if (!confirm("این قطعه و همه تحلیل‌هایش حذف شود؟")) return;
    await jsonFetch(`/api/fields/${id}`, { method: "DELETE" }).catch(() => undefined);
    reload();
  }

  async function setCrop(fid: string, crop: string) {
    await jsonFetch(`/api/fields/${fid}`, { method: "PATCH", body: JSON.stringify({ cropType: crop }) }).catch(() => undefined);
    reload();
  }

  return (
    <>
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <h1 className="font-bold text-xl text-[color:var(--accent2)]">مدیریت زمین‌ها</h1>
        {canRegisterField && <Link href="/map"><Btn size="sm">➕ ثبت قطعه روی نقشه</Btn></Link>}
      </div>
      {canCreateFarm && <Card title="افزودن مزرعه">
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3">
          <Labeled label="نام مزرعه">
            <input className={inputCls} value={newFarm} onChange={(e) => setNewFarm(e.target.value)} placeholder="مثلاً: مزرعه نور" />
          </Labeled>
          <Labeled label="استان (اختیاری)">
            <input className={inputCls} value={province} onChange={(e) => setProvince(e.target.value)} placeholder="مثلاً: فارس" />
          </Labeled>
          <div className="flex items-end"><Btn onClick={addFarm}>افزودن</Btn></div>
        </div>
        {msg && <div className="mt-3 text-xs text-rose-700">{msg}</div>}
      </Card>}

      {farms === null ? <Card><Spinner /></Card> : farms.length === 0 ? (
        <Card><Empty text={canCreateFarm ? "هنوز مزرعه‌ای ثبت نشده است." : "هنوز مزرعه‌ای با دسترسی معتبر به این حساب واگذار نشده است."} cta={canCreateFarm ? <Link href="/map"><Btn>ثبت اولین زمین</Btn></Link> : undefined} /></Card>
      ) : farms.map((f) => (
        <div key={f.id} className="space-y-3">
        <Card title={f.name} subtitle={f.fields.length + " قطعه"}>
          {f.fields.length === 0 ? (
            <p className="text-sm text-[color:var(--text-dim)]">قطعه‌ای ندارد — از نقشه اضافه کنید.</p>
          ) : (
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                    <th className="p-2">قطعه</th><th className="p-2">مساحت</th><th className="p-2">محصول</th><th className="p-2">موقعیت</th><th className="p-2">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {f.fields.map((x) => (
                    <tr key={x.id} className="border-b border-dashed border-[color:var(--card-border)]">
                      <td className="p-2 font-medium">{x.name}</td>
                      <td className="p-2"><Badge tone="emerald">{x.areaHa} هکتار</Badge></td>
                      <td className="p-2">
                        {f.accessPermission === "OWNER" || f.accessPermission === "MANAGE" ? <Select value={x.cropType} onChange={(c) => setCrop(x.id, c)} options={CROPS.map((c) => ({ value: c, label: c }))} className="!py-1 !text-xs w-32" /> : <span>{x.cropType}</span>}
                      </td>
                      <td className="p-2 text-[10px] text-[color:var(--text-dim)]" dir="ltr">{x.centroidLat.toFixed(4)}, {x.centroidLon.toFixed(4)}</td>
                      <td className="p-2">
                        <div className="flex gap-1.5">
                          <Link href="/satellite/sentinel-2"><Btn size="sm" variant="ghost">تحلیل</Btn></Link>
                          {(f.accessPermission === "OWNER" || me !== "loading" && me?.role === "SUPER_ADMIN") && <Btn size="sm" variant="danger" onClick={() => delField(x.id)}>حذف</Btn>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <FarmAccessPanel farmId={f.id} />
        </div>
      ))}
    </>
  );
}

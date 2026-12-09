"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Labeled, inputCls, Badge } from "@/components/ui";

type Share = { id: string; userId: string; permission: string; expiresAt: string | null; user: { id: string; name: string; email: string | null; role: string } };
export function FarmAccessPanel({ farmId }: { farmId: string }) {
  const [items, setItems] = useState<Share[]>([]); const [email, setEmail] = useState(""); const [permission, setPermission] = useState("ANALYZE_COMMENT");
  const [canManage, setCanManage] = useState(false); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function load() {
    try { const r = await fetch(`/api/farms/${farmId}/access`); const j = await r.json(); if (!r.ok) { setCanManage(false); return; } setItems(j.accesses ?? []); setCanManage(true); }
    catch { setCanManage(false); }
  }
  useEffect(() => {
    let active = true;
    fetch(`/api/farms/${farmId}/access`)
      .then(async (r) => ({ r, j: await r.json() }))
      .then(({ r, j }) => {
        if (!active) return;
        if (!r.ok) { setCanManage(false); return; }
        setItems(j.accesses ?? []);
        setCanManage(true);
      })
      .catch(() => { if (active) setCanManage(false); });
    return () => { active = false; };
  }, [farmId]);
  async function grant() {
    setBusy(true); setError("");
    try { const r = await fetch(`/api/farms/${farmId}/access`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, permission }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setEmail(""); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function revoke(userId: string) {
    if (!confirm("دسترسی این کاربر فوراً لغو شود؟")) return;
    try { const r = await fetch(`/api/farms/${farmId}/access`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); await load(); }
    catch (e) { setError((e as Error).message); }
  }
  if (!canManage) return null;
  return <Card title="اشتراک‌گذاری امن با همکاران">
    <div className="grid md:grid-cols-3 gap-2">
      <Labeled label="ایمیل حساب همکار"><input className={inputCls} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@example.com" /></Labeled>
      <Labeled label="سطح دسترسی"><select className={inputCls} value={permission} onChange={(e) => setPermission(e.target.value)}><option value="VIEW">مشاهده</option><option value="ANALYZE">مشاهده و تحلیل</option><option value="COMMENT">مشاهده و نظر کارشناسی</option><option value="ANALYZE_COMMENT">تحلیل + نظر کارشناسی</option><option value="MANAGE">مدیریت مزرعه</option></select></Labeled>
      <div className="flex items-end"><Btn className="w-full" onClick={grant} disabled={busy || !email.includes("@")}>{busy ? "در حال ثبت…" : "اعطای دسترسی"}</Btn></div>
    </div>
    {error && <p className="text-xs text-rose-700 mt-2">{error}</p>}
    <div className="mt-3 space-y-2">{items.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed py-2"><div><div className="text-sm font-bold">{item.user.name}</div><div className="text-xs text-[color:var(--text-dim)]" dir="ltr">{item.user.email ?? "بدون ایمیل"}</div></div><div className="flex items-center gap-2"><Badge>{item.permission}</Badge><Btn size="sm" variant="danger" onClick={() => revoke(item.userId)}>لغو</Btn></div></div>)}{items.length === 0 && <p className="text-xs text-[color:var(--text-dim)]">هنوز دسترسی مستقیمی ثبت نشده است.</p>}</div>
    <p className="mt-2 text-xs text-[color:var(--text-dim)]">برای اعطای دسترسی، ابتدا حساب همکار باید با ایمیل ثبت و لایسنس آن فعال شده باشد.</p>
  </Card>;
}

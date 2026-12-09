"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Labeled, inputCls, Spinner, Badge } from "@/components/ui";
import type { Prisma } from "@prisma/client";
type OrganizationItem = Prisma.OrganizationGetPayload<{ include: {
members: { include: { user: { select: { id: true; name: true; email: true; role: true } } } };
farms: { select: { id: true; name: true; province: true; county: true; ownerId: true } };
} }> & { currentRole: string; canManage: boolean };
type AvailableFarm = { id: string; name: string; ownerId: string; organizationId: string | null };

export default function OrganizationPage() {
  const [items, setItems] = useState<OrganizationItem[]>([]); const [error, setError] = useState(""); const [name, setName] = useState(""); const [description, setDescription] = useState("");
  const [me, setMe] = useState<{ uid: string; role: string } | null>(null);
  const [availableFarms, setAvailableFarms] = useState<AvailableFarm[]>([]); const [farmId, setFarmId] = useState("");
  const [email, setEmail] = useState(""); const [memberRole, setMemberRole] = useState("FARM_MANAGER"); const [selected, setSelected] = useState(""); const [loading, setLoading] = useState(true);
  async function load() { setLoading(true); try { const [r, fr] = await Promise.all([fetch("/api/organizations"), fetch("/api/farms")]); const j = await r.json(); const fj = await fr.json(); if (!r.ok) throw new Error(j.error); setItems(j.organizations ?? []); setSelected((v) => v || j.organizations?.[0]?.id || ""); setAvailableFarms(fj.farms ?? []); setError(""); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }
  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/organizations"), fetch("/api/farms")]).then(async ([r, fr]) => {
      const j = await r.json(); const fj = await fr.json();
      if (!r.ok) throw new Error(j.error);
      if (!active) return;
      setItems(j.organizations ?? []);
      setSelected((v) => v || j.organizations?.[0]?.id || "");
      setAvailableFarms(fj.farms ?? []);
      setError(""); setLoading(false);
    }).catch((e) => { if (active) { setError((e as Error).message); setLoading(false); } });
    fetch("/api/auth/me").then((r) => r.ok ? r.json() : null)
      .then((j) => { if (active) setMe(j?.user ? { uid: j.user.uid, role: j.user.role } : null); })
      .catch(() => { if (active) setMe(null); });
    return () => { active = false; };
  }, []);
  async function create() { try { const r = await fetch("/api/organizations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, description }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setName(""); setDescription(""); await load(); setSelected(j.organization.id); } catch (e) { setError((e as Error).message); } }
  async function addMember() { try { const r = await fetch(`/api/organizations/${selected}/members`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, role: memberRole }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setEmail(""); setError("عضو به سازمان اضافه شد."); await load(); } catch (e) { setError((e as Error).message); } }
  async function removeMember(userId: string) { if (!confirm("عضویت این کاربر لغو شود؟")) return; const r = await fetch(`/api/organizations/${selected}/members`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) }); const j = await r.json(); if (!r.ok) setError(j.error); await load(); }
  async function attachFarm() { try { const r = await fetch(`/api/organizations/${selected}/farms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ farmId }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setFarmId(""); setError("مزرعه با تأیید مالک به سازمان متصل شد."); await load(); } catch (e) { setError((e as Error).message); } }
  async function detachFarm(id: string) { if (!confirm("اتصال سازمانی مزرعه لغو شود؟")) return; try { const r = await fetch(`/api/organizations/${selected}/farms`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ farmId: id }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); await load(); } catch (e) { setError((e as Error).message); } }
  if (loading) return <Card><Spinner /></Card>;
  const org = items.find((x) => x.id === selected);
  return <div className="space-y-5"><div><h1 className="text-xl font-black">مدیریت سازمان</h1><p className="text-sm text-[color:var(--text-dim)] mt-2">عضویت سازمانی به‌تنهایی دسترسی به زمین خصوصی ایجاد نمی‌کند؛ دسترسی مزرعه جداگانه کنترل می‌شود.</p></div>
    {(me?.role === "ORG_MANAGER" || me?.role === "SUPER_ADMIN") && <Card title="ایجاد سازمان"><div className="grid md:grid-cols-3 gap-3"><Labeled label="نام سازمان"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Labeled><Labeled label="توضیحات"><input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} /></Labeled><div className="flex items-end"><Btn className="w-full" onClick={create} disabled={name.trim().length < 2}>ایجاد سازمان</Btn></div></div></Card>}
    {items.length > 0 && <><Card title="انتخاب سازمان"><select className={inputCls} value={selected} onChange={(e) => setSelected(e.target.value)}>{items.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select><div className="text-xs text-[color:var(--text-dim)] mt-2">{org?.description}</div></Card>
      {org?.canManage && <Card title="افزودن عضو"><div className="grid md:grid-cols-3 gap-3"><Labeled label="ایمیل حساب موجود"><input className={inputCls} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></Labeled><Labeled label="نقش سازمانی"><select className={inputCls} value={memberRole} onChange={(e) => setMemberRole(e.target.value)}><option value="FARMER">کشاورز</option><option value="FARM_MANAGER">مدیر مزرعه</option><option value="AGRONOMIST">کارشناس کشاورزی</option><option value="RESEARCHER">پژوهشگر</option></select></Labeled><div className="flex items-end"><Btn className="w-full" onClick={addMember} disabled={!email || !selected}>افزودن عضو</Btn></div></div><p className="text-xs text-[color:var(--text-dim)] mt-2">ابتدا باید مدیر کل برای کاربر لایسنس صادر کرده و ایمیل او را ثبت کرده باشد.</p></Card>}
      <Card title="اعضای سازمان"><div className="space-y-2">{(org?.members ?? []).map((m) => <div key={m.id} className="flex items-center justify-between border-b border-dashed py-2"><div><div className="text-sm font-bold">{m.user?.name ?? "کاربر"}</div><div className="text-xs text-[color:var(--text-dim)]" dir="ltr">{m.user?.email ?? "بدون ایمیل"}</div></div><div className="flex items-center gap-2"><Badge>{m.role}</Badge>{org?.canManage && org?.ownerId !== m.userId && <Btn size="sm" variant="danger" onClick={() => removeMember(m.userId)}>لغو عضویت</Btn>}</div></div>)}{!org?.members?.length && <p className="text-sm">عضوی ثبت نشده است.</p>}</div></Card>
      <Card title="اتصال مزرعه با رضایت مالک"><div className="grid md:grid-cols-2 gap-3"><Labeled label="مزرعه‌ای که مالک آن هستید"><select className={inputCls} value={farmId} onChange={(e) => setFarmId(e.target.value)}><option value="">انتخاب مزرعه</option>{availableFarms.filter((f) => f.ownerId === me?.uid && (!f.organizationId || f.organizationId === selected)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Labeled><div className="flex items-end"><Btn className="w-full" onClick={attachFarm} disabled={!selected || !farmId || !me}>تأیید اتصال مزرعه من</Btn></div></div><p className="text-xs text-[color:var(--text-dim)] mt-2">فقط مالک مزرعه که عضو فعال سازمان است می‌تواند اتصال را تأیید یا لغو کند؛ عضویت به‌تنهایی دسترسی خصوصی ایجاد نمی‌کند.</p></Card>
      <Card title="مزارع متصل"><div className="space-y-2">{(org?.farms ?? []).map((f) => <div key={f.id} className="text-sm flex items-center justify-between gap-3 border-b border-dashed py-2"><span>{f.name} · {f.province ?? "—"}</span>{(f.ownerId === me?.uid || me?.role === "SUPER_ADMIN") && <Btn size="sm" variant="danger" onClick={() => detachFarm(f.id)}>لغو اتصال</Btn>}</div>)}{!org?.farms?.length && <p className="text-sm text-[color:var(--text-dim)]">هنوز مزرعه‌ای متصل نشده است؛ اتصال باید با مجوز مالک مزرعه انجام شود.</p>}</div></Card></>}
    {error && <p className="text-sm text-rose-700">{error}</p>}</div>;
}

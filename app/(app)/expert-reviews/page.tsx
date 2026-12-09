"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Labeled, inputCls, Spinner } from "@/components/ui";
import { useMyFields } from "@/components/fields";
import { useMe } from "@/components/AppShell";

type Review = { id: string; title: string; createdAt: string; content: string; farm?: { name: string } | null; expert?: { name: string } | null };

export default function ExpertReviewsPage() {
  const { farms } = useMyFields(); const me = useMe(); const [reviews, setReviews] = useState<Review[]>([]); const [selectedFarmId, setSelectedFarmId] = useState(""); const farmId = selectedFarmId || farms?.[0]?.id || ""; const [title, setTitle] = useState(""); const [content, setContent] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function load() { const r = await fetch("/api/expert-reviews"); const j = await r.json(); if (!r.ok) throw new Error(j.error); setReviews(j.reviews ?? []); }
  useEffect(() => {
    let active = true;
    fetch("/api/expert-reviews").then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (active) setReviews(j.reviews ?? []);
    }).catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);
  async function submit() { setBusy(true); try { const r = await fetch("/api/expert-reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ farmId, title, content }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setTitle(""); setContent(""); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  return <div className="space-y-5"><div><h1 className="text-xl font-black">پرونده‌های کارشناسی</h1><p className="text-sm text-[color:var(--text-dim)] mt-2">کارشناس فقط برای مزرعه‌ای که مجوز COMMENT یا ANALYZE_COMMENT دریافت کرده می‌تواند نظر ثبت کند.</p></div>
    {(me !== "loading" && me && ["AGRONOMIST", "SUPER_ADMIN"].includes(me.role)) && <Card title="ثبت نظر کارشناسی"><div className="grid gap-3"><Labeled label="مزرعه"><select className={inputCls} value={farmId} onChange={(e) => setSelectedFarmId(e.target.value)}>{(farms ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Labeled><Labeled label="عنوان"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Labeled><Labeled label="مشاهده و پیشنهاد کارشناسی"><textarea className={inputCls} rows={5} value={content} onChange={(e) => setContent(e.target.value)} /></Labeled><Btn onClick={submit} disabled={busy || !farmId || title.trim().length < 3 || content.trim().length < 10}>{busy ? "در حال ثبت…" : "ثبت نظر"}</Btn></div></Card>}
    <Card title="سوابق بررسی"><div className="space-y-3">{reviews.map((r) => <div key={r.id} className="border-b border-dashed pb-3"><div className="font-bold text-sm">{r.title}</div><div className="text-xs text-[color:var(--text-dim)] mt-1">{r.farm?.name} · {r.expert?.name} · {new Date(r.createdAt).toLocaleDateString("fa-IR")}</div><p className="text-sm leading-7 mt-2 whitespace-pre-wrap">{r.content}</p></div>)}{!reviews.length && <div className="text-sm text-[color:var(--text-dim)]">هنوز پرونده‌ای ثبت نشده است.</div>}</div></Card>
    {error && <p className="text-sm text-rose-700">{error}</p>}</div>;
}

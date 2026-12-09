"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Labeled, inputCls, Spinner, Badge } from "@/components/ui";
import type { Prisma } from "@prisma/client";
type ResearchProjectItem = Prisma.ResearchProjectGetPayload<{ include: {
owner: { select: { id: true; name: true } };
organization: { select: { id: true; name: true } };
members: { include: { user: { select: { id: true; name: true; email: true } } } };
documents: { select: { id: true; title: true; originalName: true; mimeType: true; fileSize: true; category: true; createdAt: true } };
} }> & { canManageMembers: boolean; canEditDocuments: boolean };

export default function ResearchPage() {
  const [role, setRole] = useState("");
  const [projects, setProjects] = useState<ResearchProjectItem[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [title, setTitle] = useState(""); const [memberEmail, setMemberEmail] = useState(""); const [memberRole, setMemberRole] = useState("VIEWER"); const [description, setDescription] = useState(""); const [selected, setSelected] = useState(""); const [docTitle, setDocTitle] = useState(""); const [file, setFile] = useState<File | null>(null);
  async function load() { setLoading(true); try { const r = await fetch("/api/research/projects"); const j = await r.json(); if (!r.ok) throw new Error(j.error); setProjects(j.projects ?? []); setSelected((v) => v || j.projects?.[0]?.id || ""); setError(""); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }
  useEffect(() => {
    let active = true;
    fetch("/api/research/projects").then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (!active) return;
      setProjects(j.projects ?? []);
      setSelected((v) => v || j.projects?.[0]?.id || "");
      setError(""); setLoading(false);
    }).catch((e) => { if (active) { setError((e as Error).message); setLoading(false); } });
    fetch("/api/auth/me").then((r) => r.ok ? r.json() : null)
      .then((j) => { if (active) setRole(j?.user?.role ?? ""); })
      .catch(() => { if (active) setRole(""); });
    return () => { active = false; };
  }, []);
  async function createProject() { try { const r = await fetch("/api/research/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, description }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setTitle(""); setDescription(""); await load(); setSelected(j.project.id); } catch (e) { setError((e as Error).message); } }
  async function upload() { if (!file || !selected) return; try { const form = new FormData(); form.set("file", file); form.set("title", docTitle || file.name); form.set("category", "RESEARCH"); const r = await fetch(`/api/research/projects/${selected}/documents`, { method: "POST", body: form }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setFile(null); setDocTitle(""); await load(); } catch (e) { setError((e as Error).message); } }
  async function addMember() { try { const r = await fetch(`/api/research/projects/${selected}/members`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: memberEmail, role: memberRole }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setMemberEmail(""); await load(); } catch (e) { setError((e as Error).message); } }
  async function removeMember(userId: string) { if (!confirm("دسترسی پژوهشی این عضو لغو شود؟")) return; try { const r = await fetch(`/api/research/projects/${selected}/members`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); await load(); } catch (e) { setError((e as Error).message); } }
  if (loading) return <Card><Spinner /></Card>;
  const project = projects.find((p) => p.id === selected);
  return <div className="space-y-5"><div><h1 className="text-xl font-black">آزمایشگاه پژوهشی</h1><p className="text-sm text-[color:var(--text-dim)] mt-2">مستندات به‌صورت خصوصی ذخیره می‌شوند و دانلود آن‌ها فقط پس از احراز دسترسی انجام می‌شود.</p></div>
    {(role === "RESEARCHER" || role === "SUPER_ADMIN") && <Card title="ایجاد پروژه پژوهشی"><div className="grid md:grid-cols-3 gap-3"><Labeled label="عنوان پروژه"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Labeled><Labeled label="توضیحات و پرسش پژوهش"><input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} /></Labeled><div className="flex items-end"><Btn className="w-full" onClick={createProject} disabled={title.trim().length < 3}>ایجاد پروژه</Btn></div></div></Card>}
    {projects.length > 0 && <><Card title="انتخاب پروژه"><select className={inputCls} value={selected} onChange={(e) => setSelected(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select><p className="text-xs text-[color:var(--text-dim)] mt-2">مالک: {project?.owner?.name} · وضعیت: {project?.status}</p></Card>
      {project?.canManageMembers && <Card title="همکاران پروژه"><div className="grid md:grid-cols-3 gap-2"><Labeled label="ایمیل حساب فعال"><input className={inputCls} type="email" dir="ltr" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} /></Labeled><Labeled label="سطح دسترسی"><select className={inputCls} value={memberRole} onChange={(e) => setMemberRole(e.target.value)}><option value="VIEWER">فقط مشاهده و دانلود</option><option value="EDITOR">ویرایش و بارگذاری سند</option></select></Labeled><div className="flex items-end"><Btn className="w-full" onClick={addMember} disabled={!memberEmail.includes("@")}>افزودن همکار</Btn></div></div><div className="mt-3 space-y-2">{(project.members ?? []).map((m) => <div key={m.id} className="flex justify-between items-center border-b border-dashed py-2"><span className="text-sm">{m.user?.name} · {m.user?.email} <Badge>{m.role}</Badge></span><Btn size="sm" variant="danger" onClick={() => removeMember(m.userId)}>لغو</Btn></div>)}{!project.members?.length && <p className="text-xs text-[color:var(--text-dim)]">هنوز همکار دیگری ندارد.</p>}</div></Card>}
      {project?.canEditDocuments && <Card title="بارگذاری مستند پژوهشی"><div className="grid md:grid-cols-3 gap-3"><Labeled label="عنوان سند"><input className={inputCls} value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="مثلاً پروتکل اعتبارسنجی" /></Labeled><Labeled label="انتخاب فایل"><input className={inputCls} type="file" accept=".pdf,.txt,.csv,.xlsx,.docx,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Labeled><div className="flex items-end"><Btn className="w-full" onClick={upload} disabled={!file}>بارگذاری امن</Btn></div></div><p className="text-xs text-[color:var(--text-dim)] mt-2">حداکثر ۱۵ مگابایت؛ PDF، TXT، CSV، XLSX، DOCX، PNG و JPG. فایل اجرایی پذیرفته نمی‌شود.</p></Card>}
      <Card title="اسناد پروژه"><div className="space-y-2">{(project?.documents ?? []).map((d) => <div className="flex items-center justify-between border-b border-dashed py-2" key={d.id}><div><div className="text-sm font-bold">{d.title}</div><div className="text-xs text-[color:var(--text-dim)]">{d.originalName} · {(d.fileSize / 1024).toFixed(1)} KB</div></div><a className="text-xs text-emerald-700 underline" href={`/api/research/projects/${selected}/documents/${d.id}`}>دانلود امن</a></div>)}{!project?.documents?.length && <p className="text-sm text-[color:var(--text-dim)]">سندی در این پروژه ثبت نشده است.</p>}</div></Card></>}
    {error && <p className="text-sm text-rose-700">{error}</p>}</div>;
}

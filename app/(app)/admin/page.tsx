// پنل مدیریت — لایسنس‌ها، دستگاه‌ها، رخدادها (فقط SUPER_ADMIN)
"use client";
import React, { useEffect, useState } from "react";
import { Card, Btn, Badge, Spinner, Labeled, inputCls, Stat, jsonFetch } from "@/components/ui";
import { Select } from "@/components/ui";

type License = {
  id: string; code: string; status: string; issuedAt: string; expiresAt: string;
  deviceHash: string | null; deviceLabel: string | null; activatedAt: string | null;
  note: string | null; lastUsedAt: string | null; role: string; isAdmin: boolean;
  user: { name: string; email?: string | null; role: string } | null;
  activations: { deviceHash: string; deviceLabel: string | null; success: boolean; reason: string | null; createdAt: string }[];
};
type Log = { id: string; ok: boolean; reason: string | null; createdAt: string; license: { code: string } | null; user: { name: string } | null };

export default function AdminPage() {
  const [data, setData] = useState<{ licenses: License[]; stats: { total: number; active: number; unused: number; expired: number; suspended: number } } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [months, setMonths] = useState(12);
  const [note, setNote] = useState("");
  const [role, setRole] = useState("FARMER");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const [logs, setLogs] = useState<Log[] | null>(null);

  async function load() {
    try { setData(await jsonFetch("/api/admin/licenses")); }
    catch (e) { setErr((e as Error).message); }
  }
  useEffect(() => {
    let active = true;
    jsonFetch<{ licenses: License[]; stats: { total: number; active: number; unused: number; expired: number; suspended: number } }>("/api/admin/licenses")
      .then((value) => { if (active) setData(value); })
      .catch((e) => { if (active) setErr((e as Error).message); });
    return () => { active = false; };
  }, []);

  async function create() {
    const j = await jsonFetch<{ license: License }>("/api/admin/licenses", { method: "POST", body: JSON.stringify({ months, note, role, name, email }) });
    alert(`لایسنس جدید صادر شد:\n${j.license.code}`);
    setNote(""); setName(""); setEmail(""); load();
  }

  async function act(id: string, action: string, extra: Record<string, unknown> = {}) {
    if (action === "release-device" && !confirm("قطعاً آزادسازی دستگاه؟ لایسنس قابل فعال‌سازی مجدد روی دستگاه جدید خواهد بود.")) return;
    try {
      await jsonFetch(`/api/admin/licenses/${id}`, { method: "PATCH", body: JSON.stringify({ action, ...extra }) });
      setErr(null);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function showLogs() {
    const j = await jsonFetch<{ logs: Log[] }>("/api/admin/logs?kind=logins&take=60");
    setLogs(j.logs);
  }

  if (err) return <Card><div className="text-sm text-rose-700">{err}</div></Card>;
  if (!data) return <Card><Spinner /></Card>;

  const st = (s: string) => ({ ACTIVE: "emerald", UNUSED: "blue", EXPIRED: "slate", SUSPENDED: "rose", REVOKED: "rose" } as Record<string, "emerald" | "blue" | "slate" | "rose">)[s] ?? "slate";
  const stFa = (s: string) => ({ ACTIVE: "فعال", UNUSED: "استفاده‌نشده", EXPIRED: "منقضی", SUSPENDED: "مسدود", REVOKED: "ابطال‌شده" } as Record<string, string>)[s] ?? s;

  return (
    <>
      <h1 className="font-bold text-xl text-[color:var(--accent2)]">پنل مدیریت لایسنس</h1>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="کل لایسنس‌ها" value={data.stats.total} />
        <Stat label="فعال" value={data.stats.active} />
        <Stat label="استفاده‌نشده" value={data.stats.unused} />
        <Stat label="منقضی" value={data.stats.expired} />
        <Stat label="مسدود" value={data.stats.suspended} />
      </div>

      <Card title="صدور لایسنس جدید">
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <Labeled label="نقش حساب"><select className={inputCls} value={role} onChange={(e) => setRole(e.target.value)}><option value="FARMER">🌱 کشاورز</option><option value="AGRONOMIST">🧑‍🌾 کارشناس کشاورزی</option><option value="FARM_MANAGER">🚜 مدیر مزرعه</option><option value="ORG_MANAGER">🏢 مدیر سازمان</option><option value="RESEARCHER">🔬 پژوهشگر</option></select></Labeled>
          <Labeled label="نام کاربر"><input className={inputCls} placeholder="نام و نام خانوادگی" value={name} onChange={(e) => setName(e.target.value)} /></Labeled>
          <Labeled label="ایمیل کاربر (برای اشتراک‌گذاری) "><input className={inputCls} dir="ltr" type="email" placeholder="user@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Labeled>
          <Labeled label="مدت اعتبار (ماه)"><input className={inputCls} type="number" min={1} max={60} value={months} onChange={(e) => setMonths(Number(e.target.value))} /></Labeled>
          <Labeled label="یادداشت"><input className={inputCls} placeholder="شناسه مشتری / توضیح" value={note} onChange={(e) => setNote(e.target.value)} /></Labeled>
          <div className="flex items-end"><Btn className="w-full" onClick={create}>صدور لایسنس و حساب</Btn></div>
        </div>
        <p className="text-xs text-[color:var(--text-dim)] mt-3">مدیر کل از این فرم صادر نمی‌شود؛ مجوز مدیر فقط از ABHESAB_ADMIN_LICENSE و License.isAdmin کنترل می‌شود.</p>
      </Card>

      <Card title="لایسنس‌ها" actions={<Btn size="sm" variant="ghost" onClick={showLogs}>تاریخچه ورودها</Btn>}>
        <div className="overflow-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
              <th className="p-2">کد</th><th className="p-2">نقش</th><th className="p-2">وضعیت</th><th className="p-2">کاربر</th><th className="p-2">دستگاه فعال</th><th className="p-2">انقضا</th><th className="p-2">مدیریت نقش/لایسنس</th>
            </tr></thead>
            <tbody>
              {data.licenses.map((l) => (
                <tr key={l.id} className="border-b border-dashed border-[color:var(--card-border)]">
                  <td className="p-2" dir="ltr"><span className="font-mono text-[10px]">{l.code}</span></td>
                  <td className="p-2">{l.isAdmin ? "🛡️ مدیر کل" : (({ FARMER: "🌱 کشاورز", AGRONOMIST: "🧑‍🌾 کارشناس", FARM_MANAGER: "🚜 مدیر مزرعه", ORG_MANAGER: "🏢 مدیر سازمان", RESEARCHER: "🔬 پژوهشگر" } as Record<string, string>)[l.role] ?? l.role)}</td>
                  <td className="p-2"><Badge tone={st(l.status)}>{stFa(l.status)}</Badge></td>
                  <td className="p-2">{l.user?.name ?? "—"}</td>
                  <td className="p-2 text-[10px]">{l.deviceLabel ?? "—"}</td>
                  <td className="p-2" dir="ltr">{new Date(l.expiresAt).toLocaleDateString("fa-IR")}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      <Btn size="sm" variant="ghost" onClick={() => act(l.id, "renew", { months: 12 })}>تمدید ۱۲م</Btn>
                      {l.status === "SUSPENDED" ? <Btn size="sm" variant="ghost" onClick={() => act(l.id, "unblock")}>رفع مسدودی</Btn> : <Btn size="sm" variant="danger" onClick={() => act(l.id, "block")}>مسدود</Btn>}
                      {l.deviceHash && <Btn size="sm" variant="ghost" onClick={() => act(l.id, "release-device", { confirm: true })}>آزادسازی دستگاه</Btn>}
                      {!l.isAdmin && <div className="flex items-center gap-1 mt-1"><select className={`${inputCls} !py-1 !text-[10px] min-w-32`} value={selectedRoles[l.id] ?? l.role} onChange={(e) => setSelectedRoles((v) => ({ ...v, [l.id]: e.target.value }))}><option value="FARMER">کشاورز</option><option value="AGRONOMIST">کارشناس</option><option value="FARM_MANAGER">مدیر مزرعه</option><option value="ORG_MANAGER">مدیر سازمان</option><option value="RESEARCHER">پژوهشگر</option></select><Btn size="sm" variant="ghost" onClick={() => act(l.id, "change-role", { role: selectedRoles[l.id] ?? l.role })}>ثبت نقش</Btn></div>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {logs && (
        <Card title="تاریخچه ورودها (۶۰ رخداد اخیر)">
          <div className="overflow-auto max-h-96">
            <table className="w-full text-xs">
              <thead><tr className="text-right text-[color:var(--text-dim)] border-b border-[color:var(--card-border)]">
                <th className="p-2">زمان</th><th className="p-2">نتیجه</th><th className="p-2">کاربر/لایسنس</th><th className="p-2">علت</th>
              </tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-b border-dashed border-[color:var(--card-border)]">
                    <td className="p-2" dir="ltr">{new Date(l.createdAt).toLocaleString("fa-IR")}</td>
                    <td className="p-2"><Badge tone={l.ok ? "emerald" : "rose"}>{l.ok ? "موفق" : "ناموفق"}</Badge></td>
                    <td className="p-2">{l.user?.name ?? l.license?.code ?? "—"}</td>
                    <td className="p-2 text-[10px] text-[color:var(--text-dim)]">{l.reason ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

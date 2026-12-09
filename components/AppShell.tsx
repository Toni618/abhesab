"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Map, Sprout, Satellite, RadioTower, ChartLine, Droplets, Wheat, Sparkles, FileText, Settings, ShieldCheck, Building2, Users, Microscope, Tractor, ClipboardCheck, FlaskConical } from "lucide-react";

type NavItem = { href: string; label: string; Icon: React.ComponentType<{ className?: string }> };
const COMMON: NavItem[] = [
  { href: "/dashboard", label: "فضای کاری", Icon: LayoutDashboard },
];
const ROLE_NAV: Record<string, NavItem[]> = {
  FARMER: [
    { href: "/farms", label: "زمین‌ها و مزارع من", Icon: Sprout }, { href: "/map", label: "نقشه ماهواره‌ای", Icon: Map },
    { href: "/satellite/sentinel-2", label: "Sentinel-2", Icon: Satellite }, { href: "/indices", label: "شاخص‌های گیاهی", Icon: ChartLine },
    { href: "/et", label: "برآورد نیاز آبی", Icon: Droplets }, { href: "/assistant", label: "راهنمای هوشمند", Icon: Sparkles },
    { href: "/expert-reviews", label: "نظرهای کارشناسی", Icon: ClipboardCheck }, { href: "/organization", label: "عضویت سازمانی", Icon: Building2 }, { href: "/reports", label: "گزارش‌ها", Icon: FileText }, { href: "/settings", label: "منابع داده", Icon: Settings },
  ],
  AGRONOMIST: [
    { href: "/farms", label: "مزارع ارجاع‌شده", Icon: Sprout }, { href: "/map", label: "نقشه و قطعات", Icon: Map },
    { href: "/satellite/sentinel-2", label: "تحلیل Sentinel-2", Icon: Satellite }, { href: "/satellite/sentinel-1", label: "Sentinel-1", Icon: RadioTower },
    { href: "/indices", label: "شاخص‌های گیاهی", Icon: ChartLine }, { href: "/et", label: "تحلیل تبخیر و تعرق", Icon: Droplets },
    { href: "/expert-reviews", label: "پرونده کارشناسی", Icon: ClipboardCheck }, { href: "/reports", label: "گزارش کارشناسی", Icon: FileText },
  ],
  FARM_MANAGER: [
    { href: "/farms", label: "مزارع تحت مدیریت", Icon: Tractor }, { href: "/map", label: "نقشه مزارع", Icon: Map },
    { href: "/farms", label: "دسترسی همکاران", Icon: Users }, { href: "/water-audit", label: "حسابرسی آب", Icon: Droplets },
    { href: "/yield", label: "وضعیت محصولات", Icon: Wheat }, { href: "/reports", label: "گزارش‌های مدیریتی", Icon: FileText },
  ],
  ORG_MANAGER: [
    { href: "/organization", label: "سازمان و اعضا", Icon: Building2 }, { href: "/farms", label: "مزارع سازمان", Icon: Sprout },
    { href: "/map", label: "نقشه مزارع", Icon: Map }, { href: "/indices", label: "شاخص‌های پوشش", Icon: ChartLine },
    { href: "/reports", label: "گزارش تجمیعی", Icon: FileText }, { href: "/settings", label: "منابع داده", Icon: Settings },
  ],
  RESEARCHER: [
    { href: "/research", label: "پروژه‌ها و اسناد", Icon: Microscope }, { href: "/farms", label: "داده‌های مجاز", Icon: Map },
    { href: "/satellite/sentinel-2", label: "داده ماهواره‌ای", Icon: Satellite }, { href: "/indices", label: "شاخص‌ها", Icon: ChartLine },
    { href: "/yield", label: "مدل‌ها و برآوردها", Icon: FlaskConical }, { href: "/reports", label: "خروجی پژوهش", Icon: FileText },
  ],
  SUPER_ADMIN: [
    { href: "/admin", label: "مدیریت سامانه و لایسنس", Icon: ShieldCheck }, { href: "/organization", label: "سازمان‌ها", Icon: Building2 },
    { href: "/farms", label: "مزارع", Icon: Sprout }, { href: "/settings", label: "منابع داده", Icon: Settings },
  ],
};
const ROLE_FA: Record<string, string> = { FARMER: "کشاورز", AGRONOMIST: "کارشناس کشاورزی", FARM_MANAGER: "مدیر مزرعه", ORG_MANAGER: "مدیر سازمان", RESEARCHER: "پژوهشگر", SUPER_ADMIN: "مدیر کل" };
const ROLE_ICON: Record<string, string> = { FARMER: "🌱", AGRONOMIST: "🧑‍🌾", FARM_MANAGER: "🚜", ORG_MANAGER: "🏢", RESEARCHER: "🔬", SUPER_ADMIN: "🛡️" };

export function AppShell({ children, user }: { children: React.ReactNode; user: { name: string; role: string; lic: string } }) {
  const path = usePathname(); const router = useRouter();
  const [open, setOpen] = useState(false); const [time, setTime] = useState("");
  useEffect(() => { const update = () => setTime(new Intl.DateTimeFormat("fa-IR", { dateStyle: "full", timeStyle: "short" }).format(new Date())); update(); const t = setInterval(update, 60_000); return () => clearInterval(t); }, []);
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); router.refresh(); }
  const items = [...COMMON, ...(ROLE_NAV[user.role] ?? ROLE_NAV.FARMER)];
  return <div className="min-h-screen flex" dir="rtl">
    <aside className={`fixed lg:sticky top-0 h-screen w-64 shrink-0 z-40 grad-hero topo-bg flex flex-col transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "translate-x-full lg:translate-x-0"}`}>
      <div className="p-5 border-b border-white/10"><Link href="/dashboard" className="flex items-center gap-3"><span className="w-11 h-11 rounded-2xl bg-white/10 backdrop-blur flex items-center justify-center text-2xl">💧</span><span><span className="block font-bold text-white text-lg">آب‌حساب</span><span className="block text-[10px] tracking-widest text-emerald-300/80">ABHESAB AI</span></span></Link><div className="mt-4 rounded-xl bg-white/10 border border-white/10 px-3 py-2"><div className="text-2xl">{ROLE_ICON[user.role] ?? "🌱"}</div><div className="text-sm text-white font-bold mt-1">{ROLE_FA[user.role] ?? "کاربر"}</div><div className="text-[10px] text-white/60 mt-1">محیط کاری اختصاصی</div></div></div>
      <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">{items.map((n) => { const active = path === n.href || path.startsWith(n.href + "/"); const Icon = n.Icon; return <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-all ${active ? "bg-emerald-400/20 text-white font-bold border border-emerald-300/30" : "text-white/75 hover:bg-white/10 hover:text-white"}`}><Icon className="w-4 h-4 shrink-0"/><span className="truncate">{n.label}</span></Link>; })}</nav>
      <div className="p-4 border-t border-white/10 text-[11px] text-white/70 space-y-2"><div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-400"/> سامانه در دسترس</div><div>کاربر: {user.name}</div><div className="truncate">لایسنس: {user.lic}</div><button onClick={logout} className="mt-2 w-full text-right text-rose-300 hover:text-rose-200 text-xs underline underline-offset-4">خروج از سامانه</button></div>
    </aside>
    <div className="flex-1 min-w-0 flex flex-col"><header className="sticky top-0 z-30 backdrop-blur-md bg-white/70 border-b border-[color:var(--card-border)] px-4 lg:px-8 py-3 flex items-center justify-between"><button className="lg:hidden px-3 py-2 rounded-lg border border-[color:var(--card-border)]" onClick={() => setOpen(!open)} aria-label="بازکردن منو">☰</button><div className="text-xs text-[color:var(--text-dim)] hidden sm:block">{time}</div><div className="flex items-center gap-2 text-xs"><span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">{ROLE_ICON[user.role]} {ROLE_FA[user.role]}</span></div></header><main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto space-y-6">{children}</main></div>
  </div>;
}

export function useMe() {
  const [me, setMe] = useState<{ uid: string; name: string; role: string; lic: string } | null | "loading">("loading");
  useEffect(() => { fetch("/api/auth/me").then((r) => r.ok ? r.json() : null).then((j) => setMe(j?.user ?? null)).catch(() => setMe(null)); }, []);
  return me;
}

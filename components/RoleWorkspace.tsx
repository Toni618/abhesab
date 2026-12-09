"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sprout, Wheat, Tractor, Building2, Microscope, ShieldCheck, MapPinned, FileText, Users, FlaskConical, Satellite, Droplets, ChartNoAxesCombined, ClipboardCheck } from "lucide-react";
import { Card, Stat, Spinner, Badge, Btn } from "@/components/ui";

type WorkspaceFarm = {
  id: string;
  name: string;
  province: string | null;
  fieldCount: number;
  areaHa: number;
  owner: string;
  organization: string | null;
};

type WorkspaceData = {
  role: string;
  roleLabel: string;
  description: string;
  farms: number;
  ownedFarms: number;
  fields: number;
  areaHa: number;
  organizations: number;
  researchProjects: number;
  expertReviews: number;
  organizationNames: string[];
  farmList: WorkspaceFarm[];
};

type WorkspaceResponse = {
  ok: boolean;
  error?: string;
  workspace: WorkspaceData;
};

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  FARMER: Sprout, AGRONOMIST: Wheat, FARM_MANAGER: Tractor, ORG_MANAGER: Building2, RESEARCHER: Microscope, SUPER_ADMIN: ShieldCheck,
};
const titles: Record<string, string> = {
  FARMER: "فضای کاری کشاورز", AGRONOMIST: "میز کار کارشناسی", FARM_MANAGER: "اتاق عملیات مزرعه",
  ORG_MANAGER: "مرکز مدیریت سازمان", RESEARCHER: "آزمایشگاه پژوهشی", SUPER_ADMIN: "مرکز مدیریت کل",
};
const introductions: Record<string, string> = {
  FARMER: "وضعیت زمین‌های خود را بررسی کنید، تحلیل ماهواره‌ای بگیرید و گزارش قابل فهم دریافت کنید.",
  AGRONOMIST: "مزارع به‌اشتراک‌گذاشته‌شده را بررسی کنید، تحلیل تخصصی انجام دهید و نظر کارشناسی ثبت کنید.",
  FARM_MANAGER: "مزارع واگذارشده، قطعات، فعالیت‌ها و دسترسی همکاران را مدیریت کنید.",
  ORG_MANAGER: "اعضای سازمان، مزارع متصل و شاخص‌های تجمیعی را در یک محیط مشاهده کنید.",
  RESEARCHER: "پروژه‌های تحقیقاتی، داده‌ها و مستندات قابل دسترس را مدیریت کنید.",
  SUPER_ADMIN: "وضعیت مجوزها و رخدادهای مدیریتی را بررسی کنید.",
};

export function RoleWorkspace({ role }: { role: string }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch("/api/workspace", { signal: controller.signal })
      .then(async (response): Promise<WorkspaceResponse> => {
        const payload = (await response.json()) as WorkspaceResponse;
        if (!response.ok) throw new Error(payload.error || "خطا در دریافت فضای کاری");
        return payload;
      })
      .then((payload) => {
        if (active) setData(payload.workspace);
      })
      .catch((cause: unknown) => {
        if (!active || (cause instanceof DOMException && cause.name === "AbortError")) return;
        setError(cause instanceof Error ? cause.message : "خطای ناشناخته در دریافت اطلاعات");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const Icon = icons[role] ?? Sprout;
  const shortcuts: Record<string, { title: string; href: string; Icon: React.ComponentType<{ className?: string }>; text: string }[]> = {
    FARMER: [
      { title: "زمین‌های من", href: "/farms", Icon: MapPinned, text: "ثبت و مشاهده مزارع و قطعات" },
      { title: "تصاویر ماهواره‌ای", href: "/satellite/sentinel-2", Icon: Satellite, text: "مشاهده صحنه‌های قابل دسترس Sentinel-2" },
      { title: "نیاز آبی", href: "/et", Icon: Droplets, text: "برآورد FAO-56 و محدودیت‌های آن" },
      { title: "گزارش‌ها", href: "/reports", Icon: FileText, text: "ساخت گزارش از داده‌های ذخیره‌شده" },
    ],
    AGRONOMIST: [
      { title: "مزارع ارجاع‌شده", href: "/farms", Icon: MapPinned, text: "فقط مزارع به‌اشتراک‌گذاشته‌شده" },
      { title: "تحلیل ماهواره‌ای", href: "/satellite/sentinel-2", Icon: Satellite, text: "تحلیل با مجوز ANALYZE" },
      { title: "نظر کارشناسی", href: "/expert-reviews", Icon: ClipboardCheck, text: "ثبت و پیگیری نظر تخصصی" },
      { title: "گزارش‌ها", href: "/reports", Icon: FileText, text: "گزارش مبتنی بر داده‌های مجاز" },
    ],
    FARM_MANAGER: [
      { title: "مزارع تحت مدیریت", href: "/farms", Icon: MapPinned, text: "مدیریت مزارع واگذارشده" },
      { title: "اشتراک‌گذاری", href: "/farms", Icon: Users, text: "مدیریت دسترسی کارشناسان و تیم" },
      { title: "وضعیت آب", href: "/water-audit", Icon: Droplets, text: "مرور برآوردها و داده‌های ثبت‌شده" },
      { title: "گزارش‌ها", href: "/reports", Icon: FileText, text: "گزارش مدیریتی مزرعه" },
    ],
    ORG_MANAGER: [
      { title: "سازمان و اعضا", href: "/organization", Icon: Users, text: "مدیریت اعضا و مزارع سازمان" },
      { title: "مزارع سازمان", href: "/farms", Icon: MapPinned, text: "مزارع متصل به سازمان" },
      { title: "تحلیل‌ها", href: "/indices", Icon: ChartNoAxesCombined, text: "نمای کلی شاخص‌ها" },
      { title: "گزارش‌های سازمان", href: "/reports", Icon: FileText, text: "خروجی از مزارع مجاز" },
    ],
    RESEARCHER: [
      { title: "پروژه‌ها و اسناد", href: "/research", Icon: FlaskConical, text: "مدیریت پروژه‌ها و فایل‌های پژوهشی" },
      { title: "مجموعه داده", href: "/farms", Icon: MapPinned, text: "فقط زمین‌های دارای مجوز" },
      { title: "مدل‌ها", href: "/yield", Icon: ChartNoAxesCombined, text: "بررسی روش و محدودیت مدل‌ها" },
      { title: "گزارش پژوهشی", href: "/reports", Icon: FileText, text: "تولید خروجی برای بررسی علمی" },
    ],
    SUPER_ADMIN: [
      { title: "مدیریت لایسنس", href: "/admin", Icon: ShieldCheck, text: "صدور، تمدید و ابطال مجوزها" },
      { title: "رخدادها", href: "/admin", Icon: ClipboardCheck, text: "مشاهده ورودها و رخدادهای ثبت‌شده" },
      { title: "منابع داده", href: "/settings", Icon: Satellite, text: "بررسی وضعیت اتصال منابع" },
    ],
  };

  if (loading) return <Card><Spinner /></Card>;
  if (error) return <Card><div className="text-sm text-rose-700">{error}</div><Btn className="mt-3" onClick={() => location.reload()}>تلاش دوباره</Btn></Card>;
  const shortcutsForRole = shortcuts[role] ?? shortcuts.FARMER;
  return <div className="space-y-6">
    <div className="rounded-3xl p-6 md:p-8 text-white bg-gradient-to-l from-slate-950 via-emerald-950 to-teal-900 border border-emerald-900/30">
      <div className="flex items-start gap-4"><div className="rounded-2xl bg-white/10 p-3"><Icon className="w-8 h-8" /></div><div><div className="text-xs text-emerald-200">ABHESAB AI · فضای کاری اختصاصی</div><h1 className="text-2xl font-black mt-1">{titles[role] ?? "فضای کاری آب‌حساب"}</h1><p className="text-sm text-white/75 mt-3 max-w-3xl leading-7">{introductions[role] ?? ""}</p></div></div>
      <div className="mt-5 flex flex-wrap gap-2"><Badge tone="emerald">{data?.roleLabel ?? role}</Badge><Badge tone="blue">داده‌ها بر اساس سطح دسترسی</Badge></div>
    </div>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      <Stat label="مزارع در دسترس" value={data?.farms ?? 0} />
      <Stat label="قطعات در دسترس" value={data?.fields ?? 0} />
      <Stat label="مساحت مجموع (هکتار)" value={data?.areaHa ?? 0} />
      {role === "RESEARCHER" ? <Stat label="پروژه‌های پژوهشی" value={data?.researchProjects ?? 0} /> : role === "AGRONOMIST" ? <Stat label="نظرهای کارشناسی" value={data?.expertReviews ?? 0} /> : <Stat label="سازمان‌های عضو" value={data?.organizations ?? 0} />}
    </div>
    <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
      {shortcutsForRole.map(({ title, href, Icon: CardIcon, text }) => <Link key={title} href={href} className="block"><Card><div className="flex items-center justify-between"><span className="font-bold">{title}</span><CardIcon className="w-5 h-5 text-emerald-700" /></div><p className="text-xs text-[color:var(--text-dim)] mt-3 leading-6">{text}</p><div className="text-xs text-emerald-700 mt-4">ورود به بخش ←</div></Card></Link>)}
    </div>
    <Card title="مزارع و محدوده دسترسی">
      {data?.farmList?.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-right border-b"><th className="p-2">مزرعه</th><th className="p-2">مالک</th><th className="p-2">سازمان</th><th className="p-2">قطعات</th><th className="p-2">مساحت (هکتار)</th></tr></thead><tbody>{data.farmList.map((farm) => <tr key={farm.id} className="border-b border-dashed"><td className="p-2">{farm.name}</td><td className="p-2">{farm.owner}</td><td className="p-2">{farm.organization ?? "—"}</td><td className="p-2">{farm.fieldCount}</td><td className="p-2">{farm.areaHa.toFixed(2)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-[color:var(--text-dim)]">هنوز مزرعه‌ای به حساب شما واگذار نشده است.</p>}
    </Card>
    <p className="text-xs text-[color:var(--text-dim)]">مقادیر بالا از اطلاعات ذخیره‌شده سامانه محاسبه شده‌اند. برآوردهای ماهواره‌ای و ET، اندازه‌گیری مستقیم برداشت آب چاه نیستند.</p>
  </div>;
}

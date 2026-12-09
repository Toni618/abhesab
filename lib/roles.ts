export const LICENSE_ROLES = ["FARMER", "AGRONOMIST", "FARM_MANAGER", "ORG_MANAGER", "RESEARCHER"] as const;
export type LicenseRole = (typeof LICENSE_ROLES)[number];
export type AppRole = LicenseRole | "SUPER_ADMIN";

export const ROLE_META: Record<AppRole, { label: string; icon: string; description: string }> = {
  FARMER: { label: "کشاورز", icon: "Sprout", description: "مدیریت زمین، مشاهده وضعیت و دریافت راهنمایی" },
  AGRONOMIST: { label: "کارشناس کشاورزی", icon: "Wheat", description: "تحلیل مزارع ارجاع‌شده و ثبت نظر کارشناسی" },
  FARM_MANAGER: { label: "مدیر مزرعه", icon: "Tractor", description: "مدیریت عملیات و دسترسی‌های مزرعه" },
  ORG_MANAGER: { label: "مدیر سازمان", icon: "Building2", description: "مدیریت اعضا، مزارع سازمان و گزارش‌های تجمیعی" },
  RESEARCHER: { label: "پژوهشگر", icon: "Microscope", description: "مدیریت پروژه، داده و مستندات پژوهشی" },
  SUPER_ADMIN: { label: "مدیر کل", icon: "ShieldCheck", description: "مدیریت سراسری لایسنس و رخدادهای سامانه" },
};

export function isLicenseRole(value: unknown): value is LicenseRole {
  return typeof value === "string" && (LICENSE_ROLES as readonly string[]).includes(value);
}

export function roleFromLicense(role: unknown, isAdmin: boolean): AppRole {
  if (isAdmin) return "SUPER_ADMIN";
  return isLicenseRole(role) ? role : "FARMER";
}

export function roleLabel(role: string): string {
  return ROLE_META[role as AppRole]?.label ?? "کاربر";
}

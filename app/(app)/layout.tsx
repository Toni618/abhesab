// گارد احراز هویت برای کل سامانه — بدون نشست به صفحه ورود می‌رود
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection(); // صفحات محتوی نشست، پویا رندر می‌شوند نه پیش‌رندر ایستا
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return <AppShell user={u}>{children}</AppShell>;
}

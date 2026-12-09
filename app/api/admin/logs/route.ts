// گزارش‌ها و رخدادها برای مدیر — GET /api/admin/logs
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u || u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "فقط مدیر کل" }, { status: 403 });
  const kind = req.nextUrl.searchParams.get("kind") ?? "logins";
  const takeParam = Number(req.nextUrl.searchParams.get("take") ?? 60);
  if (!Number.isInteger(takeParam) || takeParam < 1 || takeParam > 200) {
    return NextResponse.json({ ok: false, error: "پارامتر take باید عدد صحیح بین ۱ تا ۲۰۰ باشد." }, { status: 400 });
  }
  const take = takeParam;
  if (kind === "audit") {
    const logs = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take, include: { user: true } });
    return NextResponse.json({ ok: true, logs });
  }
  const logs = await db.loginLog.findMany({
    orderBy: { createdAt: "desc" }, take,
    include: { license: { select: { code: true } }, user: { select: { name: true } } },
  });
  return NextResponse.json({ ok: true, logs });
}

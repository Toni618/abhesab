// فعال‌سازی لایسنس + ورود — POST /api/auth/activate
// قانون اولین فعال‌سازی: اولین درخواست معتبر به‌صورت اتمیک دستگاه را قفل می‌کند.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bootstrap } from "@/lib/seed";
import { isValidLicenseCodeFormat, rateLimit } from "@/lib/security";
import { setSessionCookie } from "@/lib/auth";
import { roleFromLicense } from "@/lib/roles";

const INVALID_DEVICE = "این لایسنس قبلاً روی دستگاه دیگری فعال شده است.";

export async function POST(req: NextRequest) {
  try {
    await bootstrap();
    const raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
    }
    const body = raw as { licenseCode?: unknown; deviceHash?: unknown; deviceLabel?: unknown; name?: unknown };
    const code = typeof body.licenseCode === "string" ? body.licenseCode.trim().toUpperCase() : "";
    const deviceHash = typeof body.deviceHash === "string" ? body.deviceHash : "";
    const deviceLabel = typeof body.deviceLabel === "string" ? body.deviceLabel.slice(0, 120) : null;
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    const ip = (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim().slice(0, 64);

    if (!isValidLicenseCodeFormat(code) || !/^[a-f0-9]{64}$/i.test(deviceHash)) {
      return NextResponse.json({ ok: false, error: "درخواست نامعتبر" }, { status: 400 });
    }
    if (!rateLimit(`act:${code}:${ip}`, 8, 60_000)) {
      return NextResponse.json({ ok: false, error: "تلاش بیش از حد مجاز؛ کمی بعد دوباره امتحان کنید." }, { status: 429 });
    }

    const lic = await db.license.findUnique({ where: { code } });
    if (!lic) {
      await db.loginLog.create({ data: { licenseId: null, ok: false, reason: "کد لایسنس یافت نشد", ip, ua: deviceLabel ?? "" } });
      return NextResponse.json({ ok: false, error: "کد لایسنس یافت نشد." }, { status: 404 });
    }
    if (lic.expiresAt.getTime() <= Date.now() || lic.status === "EXPIRED") {
      if (lic.status !== "EXPIRED") await db.license.update({ where: { id: lic.id }, data: { status: "EXPIRED" } });
      return NextResponse.json({ ok: false, error: "این لایسنس منقضی شده است." }, { status: 403 });
    }
    if (lic.status === "SUSPENDED" || lic.status === "REVOKED") {
      await db.licenseActivation.create({ data: { licenseId: lic.id, deviceHash, deviceLabel, ip, success: false, reason: lic.status } });
      return NextResponse.json({ ok: false, error: `این لایسنس ${lic.status === "SUSPENDED" ? "مسدود" : "ابطال"} شده است. با پشتیبانی تماس بگیرید.` }, { status: 403 });
    }

    // ── First activation: atomic conditional update (race-safe) ──
    if (lic.status === "UNUSED" && !lic.deviceHash) {
      const won = await db.license.updateMany({
        where: { id: lic.id, status: "UNUSED", deviceHash: null },
        data: {
          status: "ACTIVE",
          deviceHash,
          deviceLabel: deviceLabel ?? null,
          activatedAt: new Date(),
        },
      });
      if (won.count === 1) {
        await db.licenseActivation.create({
          data: { licenseId: lic.id, deviceHash, deviceLabel, ip, success: true, reason: "first-activation" },
        });
      } else {
        // Another request may have won from this same browser. Re-read before rejecting.
        const latest = await db.license.findUnique({ where: { id: lic.id } });
        if (!latest || latest.status !== "ACTIVE" || latest.deviceHash !== deviceHash) {
          await db.licenseActivation.create({
            data: { licenseId: lic.id, deviceHash, deviceLabel, ip, success: false, reason: "race-lost" },
          });
          return NextResponse.json({ ok: false, error: INVALID_DEVICE }, { status: 409 });
        }
      }
    } else if (lic.status === "ACTIVE" && lic.deviceHash && lic.deviceHash !== deviceHash) {
      await db.licenseActivation.create({
        data: { licenseId: lic.id, deviceHash, deviceLabel, ip, success: false, reason: "device-mismatch" },
      });
      return NextResponse.json({ ok: false, error: INVALID_DEVICE }, { status: 409 });
    } else if (lic.status !== "ACTIVE") {
      return NextResponse.json({ ok: false, error: "وضعیت لایسنس اجازه ورود نمی‌دهد." }, { status: 403 });
    }

    // Privilege is derived only from the protected License.isAdmin field, never from user-editable notes.
    let user = await db.user.findFirst({ where: { licenseId: lic.id } });
    const role = roleFromLicense(lic.role, lic.isAdmin);
    if (!user) {
      user = await db.user.create({
        data: { name: name || (role === "SUPER_ADMIN" ? "مدیر سامانه" : "کاربر آب‌حساب"), licenseId: lic.id, isActive: true, role },
      });
    } else if (!user.isActive || user.role !== role) {
      user = await db.user.update({ where: { id: user.id }, data: { isActive: true, role } });
    }

    await db.license.update({ where: { id: lic.id }, data: { lastUsedAt: new Date() } });
    await db.loginLog.create({ data: { userId: user.id, licenseId: lic.id, ok: true, ip, ua: deviceLabel ?? "" } });

    await setSessionCookie(user.id, user.role, lic.code);
    return NextResponse.json({
      ok: true,
      user: { name: user.name, role: user.role },
      license: { code: lic.code, expiresAt: lic.expiresAt, activatedAt: lic.activatedAt },
    });
  } catch (e) {
    console.error("ABHESAB license activation failed:", e);
    return NextResponse.json({ ok: false, error: "خطای داخلی در فعال‌سازی رخ داد. بعداً دوباره تلاش کنید." }, { status: 500 });
  }
}

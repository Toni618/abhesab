// آب‌حساب — احراز هویت (session helpers)
import { cookies } from "next/headers";
import { db } from "./db";
import { SESSION_COOKIE, verifySession, signSession, SESSION_TTL_MS, rateLimit, hashDevice } from "./security";
import { cookies as resCookies } from "next/headers";
import { roleFromLicense } from "./roles";

export type SessionUser = { uid: string; name: string; role: string; lic: string };

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const p = verifySession(token);
  if (!p) return null;
  const u = await db.user.findUnique({ where: { id: p.uid }, include: { license: true } });
  if (!u || !u.isActive || !u.license || u.license.status !== "ACTIVE") return null;
  if (u.license.expiresAt.getTime() <= Date.now()) {
    await db.license.update({ where: { id: u.license.id }, data: { status: "EXPIRED" } }).catch(() => undefined);
    return null;
  }
  // The protected license is authoritative: admin is derived only from isAdmin; other roles from License.role.
  const role = roleFromLicense(u.license.role, u.license.isAdmin);
  if (u.role !== role) {
    await db.user.update({ where: { id: u.id }, data: { role } });
  }
  return { uid: u.id, name: u.name, role, lic: u.license.code };
}

export async function setSessionCookie(uid: string, role: string, lic: string) {
  const store = await resCookies();
  store.set(SESSION_COOKIE, signSession({ uid, role, lic, exp: Date.now() + SESSION_TTL_MS }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function clearSessionCookie() {
  const store = await resCookies();
  store.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export { SESSION_COOKIE, rateLimit, hashDevice };

import { NextResponse } from "next/server";
import { getSessionUser, clearSessionCookie } from "@/lib/auth";

export async function GET() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نشست معتبر نیست" }, { status: 401 });
  return NextResponse.json({ ok: true, user: u });
}

export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}

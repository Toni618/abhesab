import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { accessibleField } from "@/lib/farm-access";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const field = await accessibleField(id, u.uid, u.role, "VIEW");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد یا دسترسی ندارید" }, { status: 404 });
  return NextResponse.json({ ok: true, field: { ...field, polygon: JSON.parse(field.polygon) } });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const field = await accessibleField(id, u.uid, u.role, "MANAGE");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد یا اجازه ویرایش ندارید" }, { status: 404 });
  let body: Record<string, unknown>;
  try { const raw: unknown = await req.json(); if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(); body = raw as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "بدنه درخواست معتبر نیست" }, { status: 400 }); }
  const data: { cropType?: string; name?: string } = {};
  if (typeof body.cropType === "string" && body.cropType.trim()) data.cropType = body.cropType.trim().slice(0, 80);
  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim().slice(0, 120);
  if (!Object.keys(data).length) return NextResponse.json({ ok: false, error: "فیلد قابل ویرایشی ارسال نشده است." }, { status: 400 });
  const updated = await db.field.update({ where: { id }, data });
  await db.auditLog.create({ data: { userId: u.uid, action: "FIELD_UPDATE", entity: id, detail: JSON.stringify(data) } });
  return NextResponse.json({ ok: true, field: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  const field = await db.field.findFirst({ where: { id, farm: { ownerId: u.uid } } });
  if (!field && u.role !== "SUPER_ADMIN") return NextResponse.json({ ok: false, error: "فقط مالک مزرعه می‌تواند قطعه را حذف کند." }, { status: 403 });
  if (!field && u.role === "SUPER_ADMIN") {
    const adminField = await db.field.findUnique({ where: { id } });
    if (!adminField) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });
    await db.field.delete({ where: { id } });
  } else {
    await db.field.delete({ where: { id } });
  }
  await db.auditLog.create({ data: { userId: u.uid, action: "FIELD_DELETE", entity: id, detail: field?.name ?? "admin deletion" } });
  return NextResponse.json({ ok: true });
}

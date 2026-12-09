// سری زمانی شاخص روی قطعه (پردازش طولانی، غيرهمگام) — POST start / GET status
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { runNdviTimeseries, getJob } from "@/lib/jobs";
import { bboxOf, type Ring } from "@/lib/geo";
import { INDICES } from "@/lib/indices";
import crypto from "node:crypto";

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const fieldId = body.fieldId as string;
  const indexKey = (body.index ?? "NDVI") as string;
  const monthsInput = Number(body.months ?? 6);
  if (!Number.isFinite(monthsInput) || monthsInput < 2 || monthsInput > 24) {
    return NextResponse.json({ ok: false, error: "بازه ماه باید بین ۲ تا ۲۴ باشد." }, { status: 400 });
  }
  const months = Math.min(24, Math.max(2, Math.round(monthsInput)));
  // تعداد صحنه: پیش‌فرض ۱۴ (رفتار قبلی)؛ برای جمع‌آوری داده بیشتر آموزش ML تا ۶۰
  const scenesInput = body.maxScenes === undefined ? 14 : Number(body.maxScenes);
  if (!Number.isFinite(scenesInput) || scenesInput < 6 || scenesInput > 60) {
    return NextResponse.json({ ok: false, error: "تعداد صحنه باید بین ۶ تا ۶۰ باشد." }, { status: 400 });
  }
  const maxScenes = Math.round(scenesInput);
  if (!INDICES[indexKey]) return NextResponse.json({ ok: false, error: "شاخص ناشناخته" }, { status: 400 });
  const field = await accessibleField(fieldId, u.uid, u.role, "ANALYZE");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });

  const ring = JSON.parse(field.polygon) as Ring;
  const jobId = crypto.randomUUID();
  const from = new Date(Date.now() - months * 30 * 86400000);
  const to = new Date();
  // fire-and-forget background job (dev-mode worker; production maps to Celery)
  void runNdviTimeseries({
    jobId, userId: u.uid, fieldId: field.id, ring, bbox: bboxOf(ring), lon: field.centroidLon, lat: field.centroidLat,
    from, to, index: indexKey, maxCloud: 35, maxScenes,
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "TIMESERIES_START", entity: fieldId, detail: indexKey } });
  return NextResponse.json({ ok: true, jobId });
}

export async function GET(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const jobId = req.nextUrl.searchParams.get("jobId") ?? "";
  const job = getJob(jobId);
  if (!job || (job.ownerUserId !== u.uid && u.role !== "SUPER_ADMIN")) return NextResponse.json({ ok: false, error: "کار یافت نشد" }, { status: 404 });
  return NextResponse.json({ ok: true, job });
}

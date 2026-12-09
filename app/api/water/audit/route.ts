// WaterAudit — POST /api/water/audit
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { waterAudit } from "@/lib/wateraudit";
import { accessibleField } from "@/lib/farm-access";

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ ok: false, error: "بدنه درخواست معتبر نیست." }, { status: 400 }); }
  const p1 = b.period1 as Record<string, unknown> | undefined;
  const p2 = b.period2 as Record<string, unknown> | undefined;
  if (!p1 || !p2) return NextResponse.json({ ok: false, error: "دو دوره لازم است" }, { status: 400 });
  const required = [p1.areaHa, p2.areaHa, p1.etcTotal, p2.etcTotal, p1.precip ?? 0, p2.precip ?? 0];
  const optional = [p1.measuredWithdrawal, p2.measuredWithdrawal, p1.yield, p2.yield];
  if (!required.every((v) => v !== null && v !== undefined && Number.isFinite(Number(v))) ||
      optional.some((v) => v !== null && v !== undefined && (!Number.isFinite(Number(v)) || Number(v) < 0)) ||
      Number(p1.areaHa) <= 0 || Number(p2.areaHa) <= 0 || Number(p1.etcTotal) < 0 || Number(p2.etcTotal) < 0 ||
      Number(p1.precip ?? 0) < 0 || Number(p2.precip ?? 0) < 0) {
    return NextResponse.json({ ok: false, error: "مساحت باید مثبت و سایر ورودی‌ها باید عددی و نامنفی باشند." }, { status: 400 });
  }

  // ETc totals are pulled from stored water calculations if the caller passes calcIds,
  // otherwise from the posted numbers — real data only.
  let etc1 = Number(p1.etcTotal ?? 0);
  let etc2 = Number(p2.etcTotal ?? 0);
  if (p1.calcId) {
    const c = await db.waterCalculation.findUnique({ where: { id: String(p1.calcId) } });
    if (!c || !(await accessibleField(c.fieldId, u.uid, u.role, "ANALYZE"))) return NextResponse.json({ ok: false, error: "محاسبه دوره اول یافت نشد یا دسترسی تحلیل ندارید." }, { status: 404 });
    try { etc1 = Number(JSON.parse(c.resultJson).etcSum ?? etc1); } catch { return NextResponse.json({ ok: false, error: "نتیجه محاسبه ذخیره‌شده قابل خواندن نیست." }, { status: 422 }); }
  }
  if (p2.calcId) {
    const c = await db.waterCalculation.findUnique({ where: { id: String(p2.calcId) } });
    if (!c || !(await accessibleField(c.fieldId, u.uid, u.role, "ANALYZE"))) return NextResponse.json({ ok: false, error: "محاسبه دوره دوم یافت نشد یا دسترسی تحلیل ندارید." }, { status: 404 });
    try { etc2 = Number(JSON.parse(c.resultJson).etcSum ?? etc2); } catch { return NextResponse.json({ ok: false, error: "نتیجه محاسبه ذخیره‌شده قابل خواندن نیست." }, { status: 422 }); }
  }

  const res = waterAudit(
    {
      areaHa1: Number(p1.areaHa), areaHa2: Number(p2.areaHa),
      etcTotal1: etc1, etcTotal2: etc2,
      precip1: Number(p1.precip ?? 0), precip2: Number(p2.precip ?? 0),
      measuredWithdrawal1: p1.measuredWithdrawal != null ? Number(p1.measuredWithdrawal) : null,
      measuredWithdrawal2: p2.measuredWithdrawal != null ? Number(p2.measuredWithdrawal) : null,
    },
    p1.yield != null ? Number(p1.yield) : null,
    p2.yield != null ? Number(p2.yield) : null
  );
  await db.auditLog.create({ data: { userId: u.uid, action: "WATER_AUDIT", entity: null, detail: res.verdictFa.slice(0, 80) } });
  return NextResponse.json({ ok: true, audit: res });
}

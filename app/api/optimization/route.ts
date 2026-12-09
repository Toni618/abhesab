// بهینه‌سازی الگوی کشت چندهدفه — POST /api/optimization
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { optimizePattern, type CropInput } from "@/lib/optimization";

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const totalArea = Number(body.totalArea ?? 0);
  const waterAvailable = Number(body.waterAvailable ?? 0);
  // UI unit: million kcal/ha; solver unit: kcal/ha.
  const minNutInput = Number(body.minNutrition ?? 0);
  const minNut = minNutInput * 1_000_000;
  const currentRaw = body.currentPattern ?? {};
  const postedRaw = body.crops ?? [];
  if (!currentRaw || typeof currentRaw !== "object" || Array.isArray(currentRaw) || !Array.isArray(postedRaw) || postedRaw.length > 20) {
    return NextResponse.json({ ok: false, error: "ساختار فهرست محصولات یا الگوی فعلی معتبر نیست." }, { status: 400 });
  }
  const current = currentRaw as Record<string, number>;
  if (Object.values(current).some((v) => !Number.isFinite(Number(v)) || Number(v) < 0)) {
    return NextResponse.json({ ok: false, error: "مساحت محصولات در الگوی فعلی باید عددی و نامنفی باشد." }, { status: 400 });
  }
  if (!Number.isFinite(totalArea) || !Number.isFinite(waterAvailable) || !Number.isFinite(minNutInput) ||
      !(totalArea > 0) || totalArea > 1_000_000 || !(waterAvailable > 0) || waterAvailable > 1e12 || !(minNutInput >= 0) || minNutInput > 1e9) {
    return NextResponse.json({ ok: false, error: "مساحت و آب در دسترس باید مثبت باشند" }, { status: 400 });
  }

  // crop library from DB (user-editable prices/costs) merged with posted water needs
  const dbCrops = await db.cropType.findMany();
  const posted = postedRaw as Array<Record<string, unknown>>;
  const crops: CropInput[] = [];
  // اعتبارسنجی عددی کامل پارامترهای هر محصول — مقادیر نامعتبر/NaN به‌جای ورود به LP با خطا رد می‌شوند
  const num = (v: unknown, fallback: number | null): number | null => {
    const n = v === undefined || v === null || v === "" ? (fallback as number | null) : Number(v);
    return n === null || n === undefined || !Number.isFinite(n) ? null : n;
  };
  for (const c of dbCrops) {
    const p = posted.find((x) => String(x.name) === c.nameFa);
    if (p === undefined && !(c.nameFa in current)) continue;
    const waterNeed = p ? num(p.waterNeed, null) : null;
    if (waterNeed === null || waterNeed <= 0 || waterNeed > 1e9) continue; // آب نیاز از ماژول ET محاسبه و توسط کاربر ارسال می‌شود
    const areaMax = num(p?.areaMax, totalArea);
    const yieldPerHa = num(p?.yieldPerHa, c.yMax);
    const pricePerTon = num(p?.pricePerTon, c.pricePerTon ?? 0);
    const costPerHa = num(p?.costPerHa, c.seedCostHa ?? 0);
    const nutrition = num(p?.nutrition, 1);
    if (areaMax === null || yieldPerHa === null || pricePerTon === null || costPerHa === null || nutrition === null) {
      return NextResponse.json({ ok: false, error: `پارامترهای محصول «${c.nameFa}» باید عددی و متناهی باشند.` }, { status: 400 });
    }
    if (areaMax < 0 || yieldPerHa < 0 || pricePerTon < 0 || costPerHa < 0 || nutrition < 0 || areaMax > 1_000_000 || yieldPerHa > 1e6 || pricePerTon > 1e12 || costPerHa > 1e12 || nutrition > 1e6) {
      return NextResponse.json({ ok: false, error: `مقادیر محصول «${c.nameFa}» خارج از بازه منطقی هستند.` }, { status: 400 });
    }
    crops.push({
      name: c.nameFa,
      areaMax,
      waterNeed,
      yieldPerHa,
      pricePerTon,
      costPerHa,
      nutritionalValue: nutrition,
    });
  }
  if (crops.length === 0) {
    return NextResponse.json({
      ok: false,
      error: "برای محصول انتخابی، نیاز آبی (m³/ha) از ماژول تبخیر-تعرق دریافت و وارد کنید تا بهینه‌سازی واقعی باشد.",
    }, { status: 400 });
  }

  const input = { totalArea, waterAvailable, crops, minNutritionPerHa: minNut, currentPattern: current };
  const result = optimizePattern(input);

  // current pattern stats for comparison
  const currentStats = {
    water: Object.entries(current).reduce((s, [name, ha]) => {
      const c = crops.find((x) => x.name === name);
      return s + (c ? c.waterNeed * ha : 0);
    }, 0),
    profit: Object.entries(current).reduce((s, [name, ha]) => {
      const c = crops.find((x) => x.name === name);
      return s + (c ? (c.yieldPerHa * c.pricePerTon - c.costPerHa) * ha : 0);
    }, 0),
  };

  const saved = await db.optimizationScenario.create({
    data: {
      userId: u.uid,
      inputsJson: JSON.stringify(input),
      resultJson: JSON.stringify({ scenarios: result.scenarios, pareto: result.pareto, currentStats }),
    },
  });
  await db.auditLog.create({ data: { userId: u.uid, action: "OPTIMIZATION", entity: saved.id, detail: `${crops.length} محصول` } });

  return NextResponse.json({
    ok: true,
    scenarioId: saved.id,
    crops,
    currentStats: { waterM3: Math.round(currentStats.water), profitIRR: Math.round(currentStats.profit) },
    ...result,
    method: "LP (simplex دو فازی) + epsilon-constraint روی بودجه آب؛ اهداف: بیشینه سود، کمینه آب، قید امنیت غذایی.",
  });
}

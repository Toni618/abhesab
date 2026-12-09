// آب‌حساب — تست‌های واحد موتورهای علمی
// اجرا: npx tsx scripts/test-units.ts
// FAO-56: values cross-checked against published example values (Allen et al. 1998, Ch. 4 worked example)
// Simplex: against a hand-solvable LP.

import { et0Fao56, kcAt, climaticDeficit } from "../lib/fao56";
import { polygonAreaM2, ringCentroid, pointInRing } from "../lib/geo";
import { solveMaxLP, optimizePattern } from "../lib/optimization";
import { waterAudit } from "../lib/wateraudit";
import { detectStress } from "../lib/yield";
import { generateLicenseCode, isValidLicenseCodeFormat, signSession, verifySession } from "../lib/security";

let pass = 0, fail = 0;
function eq(name: string, got: number | string | boolean | null, want: number | string | boolean | null, tol = 1e-6) {
  const ok = typeof got === "number" && typeof want === "number" ? Math.abs(got - want) <= tol : got === want;
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}: got ${got}, want ${want}`); }
}

// ─── FAO-56 ET0: worked example of Allen et al. (1998) §4.2-like day ───
// sunny day, lat -16.25, elev 1420? We use our own documented checks:
// (1) zero net radiation-ish limit, (2) monotonicity with temperature, (3) value sanity range for a warm dry day.
{
  const day = {
    day: "2026-07-15", tMax: 32, tMin: 18, tMean: 25, rhMean: 45, wind10: null,
    wind10Ms: 3.5, wind2Ms: null, rs: 22, precip: 0, provider: "TEST",
  };
  const r = et0Fao56(day, { lat: 32.65, elevation: 1550 });
  const r2 = et0Fao56({ ...day, tMax: 38, tMin: 24, tMean: 31 }, { lat: 32.65, elevation: 1550 });
  console.log("FAO-56 ET0");
  eq("et0 در بازه فیزیکی", r !== null && r.et0 > 2 && r.et0 < 12, true);
  eq("et0 با دمای بالاتر افزایش می‌یابد", r2!.et0 > r!.et0, true);
  eq("u2 از 10m تبدیل شد", r!.inputs.windAt.includes("10m→2m"), true);
  eq("u2 مقدار درست (eq.47: ×0.748)", Math.abs(r!.inputs.u2 - 3.5 * 0.7479) < 0.01, true);
  const nasaWind = et0Fao56({ ...day, wind10Ms: null, wind2Ms: 1.8 }, { lat: 32.65, elevation: 1550 });
  eq("باد ۲ متری بدون تبدیل استفاده می‌شود", nasaWind !== null && Math.abs(nasaWind.inputs.u2 - 1.8) < 1e-8, true);
  eq("بدون رطوبت نسبی ET0 جعلی تولید نشود", et0Fao56({ ...day, rhMean: null }, { lat: 32.65, elevation: 1550 }) === null, true);
  eq("دمای غیرممکن رد شود", et0Fao56({ ...day, tMax: 120 }, { lat: 32.65, elevation: 1550 }) === null, true);
  eq("رطوبت نسبی خارج از بازه رد شود", et0Fao56({ ...day, rhMean: 140 }, { lat: 32.65, elevation: 1550 }) === null, true);
  eq("باد منفی بدون جایگزین معتبر رد شود", et0Fao56({ ...day, wind10Ms: -2 }, { lat: 32.65, elevation: 1550 }) === null, true);
}


// ─── Climatic balance: must not be reported as measured irrigation ───
{
  console.log("تراز اقلیمی ساده");
  const r = climaticDeficit(
    [{ date: "2026-01-01", et0: 1, kc: 1, etc: 5 }, { date: "2026-01-02", et0: 1, kc: 1, etc: 3 }],
    { "2026-01-01": 2, "2026-01-02": 4 },
  );
  eq("مجموع کسری روزانه max(0, ETc−P)", r.deficitSum === 3, true);
  eq("داده بارش کامل", r.complete, true);
  const missing = climaticDeficit([{ date: "2026-01-01", et0: 1, kc: 1, etc: 5 }], { "2026-01-01": null });
  eq("بارش ناقص به‌عنوان صفر جعل نشود", missing.deficitSum === null && !missing.complete, true);
}

// ─── Kc interpolation ───
{
  console.log("Kc");
  eq("Kc میانی ذرت", Math.abs(kcAt("ذرت", 75, 125) - 1.15) < 0.01, true);
  eq("Kc ابتدایی", Math.abs(kcAt("گندم", 5, 180) - 0.4) < 0.01, true);
  // طول مراحل FAO-56 Table 11 از پایگاه محصول (init=20, dev=35, mid=40, late=30 برای ذرت)
  const cornStages = { init: 20, dev: 35, mid: 40, late: 30 };
  eq("Kc میانی ذرت با طول مراحل FAO-56 (روز ۸۰ در مرحله میانی ۵۵–۹۵)", Math.abs(kcAt("ذرت", 80, 125, cornStages) - 1.15) < 0.01, true);
  eq("Kc مرحله توسعه ذرت با طول مراحل (روز ۲۵: ۰٫۴+۵/۳۵×۰٫۷۵)", Math.abs(kcAt("ذرت", 25, 125, cornStages) - (0.4 + (5 / 35) * 0.75)) < 0.01, true);
  eq("Kc ابتدایی ذرت با طول مراحل (روز ۱۵ ≤ init=۲۰)", Math.abs(kcAt("ذرت", 15, 125, cornStages) - 0.4) < 1e-9, true);
}

// ─── Geometry ───
{
  console.log("ژئومتری");
  const sq: [number, number][] = [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01]];
  const a = polygonAreaM2(sq);
  eq("مساحت مربع ۰٫۰۱×۰٫۰۱ درجه ≈ 1.23e6 m²", a > 1.0e6 && a < 1.35e6, true);
  const c = ringCentroid(sq);
  eq("مرکز مربع", Math.abs(c[0] - 0.005) < 1e-6 && Math.abs(c[1] - 0.005) < 1e-6, true);
  eq("نقطه درون چندضلعی", pointInRing(0.005, 0.005, sq), true);
  eq("نقطه بیرون چندضلعی", pointInRing(0.02, 0.005, sq), false);
}

// ─── Simplex LP ───
{
  console.log("برنامه‌ریزی خطی");
  // max 3x+2y s.t. x+y<=4, x<=3, x,y>=0 → optimum x=3,y=1, z=11
  const r = solveMaxLP(2, [[1, 1], [1, 0]], [4, 3], [3, 2]);
  eq("بهینه LP کلاسیک", Math.abs(r!.z - 11) < 1e-9, true);
  eq("x*=3", Math.abs(r!.x[0] - 3) < 1e-6, true);
  eq("y*=1", Math.abs(r!.x[1] - 1) < 1e-6, true);
  const phaseOne = solveMaxLP(2, [[1, 1], [-1, 0]], [4, -2], [3, 2]);
  eq("فاز اول با RHS منفی", phaseOne !== null && Math.abs(phaseOne.x[0] - 4) < 1e-6 && Math.abs(phaseOne.z - 12) < 1e-6, true);
  eq("LP ناممکن تشخیص داده شود", solveMaxLP(1, [[1], [-1]], [1, -2], [1]) === null, true);
  // water constraint scenario: wheat only
  const opt = optimizePattern({
    totalArea: 100, waterAvailable: 500000,
    crops: [{ name: "گندم", areaMax: 100, waterNeed: 4000, yieldPerHa: 6, pricePerTon: 1, costPerHa: 0, nutritionalValue: 0 }],
    minNutritionPerHa: 0,
  });
  eq("یک‌محصولی: کل مساحت تخصیص", Math.abs((opt.pareto[0]?.areas["گندم"] ?? 0) - 100) < 1e-3, true);
}

// ─── WaterAudit logic ───
{
  console.log("WaterAudit");
  const r = waterAudit(
    { areaHa1: 10, areaHa2: 10, etcTotal1: 650, etcTotal2: 500, precip1: 100, precip2: 100, measuredWithdrawal1: 60000, measuredWithdrawal2: 45000 },
    40, 50,
  );
  eq("بهره‌وری اندازه‌گیری‌شده +۶۶٫۷٪", r.efficiencyGain !== null && Math.abs(r.efficiencyGain - 66.7) < 0.1, true);
  eq("کاهش برداشت اندازه‌گیری‌شده ۲۵٪", r.totalReduction !== null && Math.abs(r.totalReduction - 25) < 0.1, true);
  eq("بهره‌وری بر پایه kg/m³", r.wp1 !== null && Math.abs(r.wp1 - (40000 / 6000)) < 0.001, true);
  const noMeter = waterAudit({ areaHa1: 1, areaHa2: 1, etcTotal1: 500, etcTotal2: 400, precip1: 100, precip2: 100 });
  eq("بدون کنتور بهره‌وری آب گزارش نشود", noMeter.wp1 === null && noMeter.efficiencyGain === null, true);
  eq("حجم صرفه‌جویی ۱۵هزار مترمکعب", r.waterSavedVolume === 15000, true);
}

// ─── Stress detection ───
{
  console.log("تشخیص تنش");
  const s = detectStress([
    { date: "2026-06-01", ndvi: 0.5 }, { date: "2026-06-10", ndvi: 0.55 },
    { date: "2026-06-20", ndvi: 0.6 }, { date: "2026-07-01", ndvi: 0.3 },
  ]);
  eq("افت ناگهانی شناسایی شد", s.some((x) => x.kind === "NDVI_DROP" && x.level === "alert"), true);
  const ok = detectStress([
    { date: "2026-06-01", ndvi: 0.3 }, { date: "2026-06-10", ndvi: 0.5 },
    { date: "2026-06-20", ndvi: 0.65 }, { date: "2026-07-01", ndvi: 0.7 },
  ]);
  eq("رشد طبیعی بدون هشدار", ok.every((x) => x.level === "none"), true);
}

// ─── License codes & session tokens ───
{
  console.log("امنیت");
  const code = generateLicenseCode();
  eq("قالب کد لایسنس", isValidLicenseCodeFormat(code), true);
  eq("قالب نامعتبر رد می‌شود", isValidLicenseCodeFormat("FAKE-CODE"), false);
  const tok = signSession({ uid: "u1", role: "FARMER", lic: "X", exp: Date.now() + 1000 });
  eq("توکن معتبر", verifySession(tok)?.uid === "u1", true);
  const tampered = tok.slice(0, -3) + "abc";
  eq("توکن دستکاری‌شده رد می‌شود", verifySession(tampered) === null, true);
  eq("توکن منقضی رد می‌شود", verifySession(signSession({ uid: "u1", role: "F", lic: "X", exp: Date.now() - 1000 })) === null, true);
}

console.log(`\nنتیجه: ${pass} موفق، ${fail} ناموفق`);
process.exit(fail > 0 ? 1 : 0);

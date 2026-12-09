// آب‌حساب — تست‌های واحد موتور یادگیری ماشین (مرحله ۳)
// اجرا: npx tsx scripts/test-ml.ts
// این تست‌ها صحت ریاضی موتور را با داده آزمونی شناخته‌شده بررسی می‌کنند
// (داده آزمون مخصوص تست است؛ داده محصول همیشه واقعی است — lib/mltrain.ts).

import {
  trainTestSplit, blockedKFold, fitScaler, applyScaler, solveLinearSystem,
  ridgeFit, ridgePredict, logisticFit, logisticPredict,
  regressionMetrics, classificationMetrics, meanStd, mulberry32,
} from "../lib/ml";

let pass = 0, fail = 0;
function eq(name: string, got: number | boolean | string | null, want: number | boolean | string | null, tol = 1e-6) {
  const ok = typeof got === "number" && typeof want === "number" ? Math.abs(got - want) <= tol : got === want;
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}: got ${got}, want ${want}`); }
}

// ─── ۱) حل دستگاه خطی ───
console.log("حل دستگاه خطی");
{
  const x = solveLinearSystem([[3, 2], [1, 4]], [7, 9]);
  eq("x1=1", Math.abs(x![0] - 1) < 1e-9, true);
  eq("x2=2", Math.abs(x![1] - 2) < 1e-9, true);
}

// ─── ۲) تقسیم قطعی train/test ───
console.log("تقسیم train/test");
{
  const { train, test } = trainTestSplit(20, 0.25, 42);
  eq("بدون هم‌پوشانی", train.filter((i) => test.includes(i)).length === 0, true);
  eq("جامع", new Set([...train, ...test]).size === 20, true);
  eq("اندازه آزمون", test.length, 5);
  const again = trainTestSplit(20, 0.25, 42);
  eq("تکرارپذیری (seed ثابت)", JSON.stringify(again.test) === JSON.stringify(test), true);
  const other = trainTestSplit(20, 0.25, 43);
  eq("seed متفاوت → تقسیم متفاوت", JSON.stringify(other.test) !== JSON.stringify(test), true);
}

// ─── ۳) K-fold بلوکی زمانی ───
console.log("K-fold بلوکی");
{
  const folds = blockedKFold(12, 3);
  eq("تعداد fold", folds.length, 3);
  const allTests = folds.flatMap((f) => f.test);
  eq("آزمون‌ها یکتا و جامع", new Set(allTests).size === 12, true);
  const f0 = folds[0];
  eq("fold اول بلوک آغاز است", f0.test[0], 0);
}

// ─── ۴) رگرسیون ریج: بازیابی رابطه خطی دقیق ───
console.log("رگرسیون ریج");
{
  // y = 2x1 + 3x2 + 1 (بدون نویز) — مدل باید دقیق بازیابی شود
  const X: number[][] = [], y: number[] = [];
  for (let i = 0; i < 30; i++) {
    const x1 = i / 10, x2 = Math.sin(i / 5) * 2;
    X.push([x1, x2]);
    y.push(2 * x1 + 3 * x2 + 1);
  }
  const m = ridgeFit(X, y, 1e-9);
  const pred = X.map((x) => ridgePredict(m!, x));
  const met = regressionMetrics(y, pred);
  eq("بازیابی بدون خطا (MAE≈0)", met.mae < 1e-6, true);
  eq("R²=۱", Math.abs(met.r2 - 1) < 1e-6, true);
  // با ریج قوی، ضرایب کوچک می‌شوند (جمع‌شدگی)
  const shrink = ridgeFit(X, y, 100);
  eq("ریج قوی → کوچک‌شدن ضرایب", shrink!.w.every((w) => Math.abs(w) < Math.abs(m!.w[0] + 0.1)), true);
}

// ─── ۵) معیارهای رگرسیون روی مقادیر شناخته‌شده ───
console.log("معیارهای رگرسیون");
{
  const met = regressionMetrics([1, 2, 3], [1.5, 2, 4]);
  eq("MAE", met.mae, (0.5 + 0 + 1) / 3, 1e-9);
  eq("RMSE", met.rmse, Math.sqrt((0.25 + 0 + 1) / 3), 1e-9);
  const m2 = regressionMetrics([2, 2, 2], [2, 2, 2]);
  eq("رابطه بدون واریانس → R²=۱ (پیش‌بینی کامل)", m2.r2, 1, 1e-9);
}

// ─── ۶) دسته‌بندی لجستیک: تفکیک‌پذیر خطی ───
console.log("رگرسیون لجستیک");
{
  const X: number[][] = [], y: number[] = [];
  for (let i = 0; i < 40; i++) {
    const cls = i < 20 ? 0 : 1;
    const v = cls === 0 ? -2 + (i % 5) * 0.1 : 2 - (i % 5) * 0.1;
    X.push([v]); y.push(cls);
  }
  const m = logisticFit(X, y, { lr: 0.5, iters: 800, l2: 1e-4 });
  const probs = X.map((x) => logisticPredict(m, x));
  const met = classificationMetrics(y, probs);
  eq("Precision=۱", met.precision, 1, 1e-6);
  eq("Recall=۱", met.recall, 1, 1e-6);
  eq("F1=۱", met.f1, 1, 1e-6);
  eq("AUC=۱", met.auc, 1, 1e-6);
  eq("Accuracy=۱", met.accuracy, 1, 1e-6);
}

// ─── ۷) AUC با tie و نامتوازن ───
console.log("AUC");
{
  // مثبت‌ها همه p=0.9، منفی‌ها همه p=0.4 → AUC=1 با tie تصحیح‌شده
  const met = classificationMetrics([1, 1, 1, 0, 0, 0, 0, 0], [0.9, 0.9, 0.9, 0.4, 0.4, 0.4, 0.4, 0.4]);
  eq("AUC با رتبه مساوی", met.auc, 1, 1e-9);
  // هم‌پوشانی: یک مثبت با احتمال کمتر از یک منفی
  const met2 = classificationMetrics([1, 0], [0.6, 0.7]);
  eq("AUC جفت معکوس", met2.auc, 0, 1e-9);
  const met3 = classificationMetrics([1, 0], [0.8, 0.3]);
  eq("AUC جافت درست", met3.auc, 1, 1e-9);
}

// ─── ۸) استانداردسازی ───
console.log("استانداردسازی");
{
  const X = [[1, 10], [2, 20], [3, 30]];
  const s = fitScaler(X);
  const Xs = applyScaler(s, X);
  const mean0 = Xs.reduce((a, r) => a + r[0], 0) / 3;
  eq("میانگین صفر", Math.abs(mean0) < 1e-12, true);
  const sd0 = Math.sqrt(Xs.reduce((a, r) => a + r[0] ** 2, 0) / 3);
  eq("انحراف ۱", Math.abs(sd0 - 1) < 1e-12, true);
  const restored = Xs.map((r) => r.map((v, j) => v * s.sd[j] + s.mu[j]));
  eq("بازگشت‌پذیری", restored.every((r, i) => Math.abs(r[0] - X[i][0]) < 1e-9 && Math.abs(r[1] - X[i][1]) < 1e-9), true);
}

// ─── ۹) PRNG قطعی ───
console.log("PRNG");
{
  const c = mulberry32(7), d = mulberry32(7), e = mulberry32(8);
  const seqC = Array.from({ length: 100 }, () => c());
  const seqD = Array.from({ length: 100 }, () => d());
  const seqE = Array.from({ length: 100 }, () => e());
  eq("دنباله تکرارپذیر با seed ثابت", seqC.every((v, i) => v === seqD[i]), true);
  eq("seed متفاوت → دنباله متفاوت", seqC.some((v, i) => v !== seqE[i]), true);
  eq("مقادیر در [0,1)", seqC.every((v) => v >= 0 && v < 1), true);
}

// ─── ۱۰) meanStd ───
console.log("میانگین/انحراف");
{
  const { mean, std } = meanStd([2, 4, 4, 4, 5, 5, 7, 9]);
  eq("میانگین", mean, 5, 1e-9);
  eq("انحراف (جمعیتی)", std, 2, 1e-9);
}

console.log(`\nنتیجه: ${pass} موفق / ${fail} ناموفق`);
process.exit(fail === 0 ? 0 : 1);

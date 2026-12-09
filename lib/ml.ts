// آب‌حساب — موتور یادگیری ماشین (مرحله ۳: حرفه‌ای)
// پیاده‌سازی خالص TypeScript، قطعی (deterministic) و بدون وابستگی خارجی:
//   • رگرسیون ریج (فرم بسته با حذف گاوسی + پیوت جزئی)
//   • رگرسیون لجستیک (گرادیان کاهشی با منظم‌سازی L2)
//   • تقسیم train/test با شافل قطعی (seed ثابت → تکرارپذیر)
//   • اعتبارسنجی متقاطع K-fold بلوکی زمانی (blocked time-series CV)
//   • معیارها: MAE، RMSE، R² + Precision/Recall/F1/AUC
// هیچ سنجه‌ای بدون داده واقعی گزارش نمی‌شود (نگاه کنید به lib/mltrain.ts).

// ─── PRNG قطعی (mulberry32) ────────────────────────────────────────
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffledIndices(n: number, seed: number): number[] {
  const rnd = mulberry32(seed);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

/** تقسیم قطعی train/test — بدون هم‌پوشانی، تکرارپذیر با seed. */
export function trainTestSplit(n: number, testRatio: number, seed: number): { train: number[]; test: number[] } {
  const perm = shuffledIndices(n, seed);
  const nTest = Math.max(1, Math.round(n * testRatio));
  return { test: perm.slice(0, nTest).sort((a, b) => a - b), train: perm.slice(nTest).sort((a, b) => a - b) };
}

/** K-fold بلوکی زمانی: هر fold یک بلوک پیوسته از داده مرتب‌شده است (کاهش نشت زمانی). */
export function blockedKFold(n: number, k: number): { train: number[]; test: number[] }[] {
  const kk = Math.min(k, n);
  const folds: { train: number[]; test: number[] }[] = [];
  const size = Math.floor(n / kk);
  for (let f = 0; f < kk; f++) {
    const start = f * size;
    const end = f === kk - 1 ? n : (f + 1) * size; // آخرین fold باقی‌مانده را می‌گیرد
    if (end <= start) continue;
    const test: number[] = [];
    for (let i = start; i < end; i++) test.push(i);
    const train: number[] = [];
    for (let i = 0; i < n; i++) if (i < start || i >= end) train.push(i);
    folds.push({ train, test });
  }
  return folds;
}

// ─── استانداردسازی ویژگی‌ها ────────────────────────────────────────
export type Scaler = { mu: number[]; sd: number[] };
export function fitScaler(X: number[][]): Scaler {
  const d = X[0]?.length ?? 0;
  const mu = new Array(d).fill(0);
  const sd = new Array(d).fill(0);
  for (const row of X) for (let j = 0; j < d; j++) mu[j] += row[j];
  for (let j = 0; j < d; j++) mu[j] /= X.length || 1;
  for (const row of X) for (let j = 0; j < d; j++) sd[j] += (row[j] - mu[j]) ** 2;
  for (let j = 0; j < d; j++) sd[j] = Math.sqrt(sd[j] / (X.length || 1)) || 1e-9;
  return { mu, sd };
}
export function applyScaler(s: Scaler, X: number[][]): number[][] {
  return X.map((r) => r.map((v, j) => (v - s.mu[j]) / s.sd[j]));
}

// ─── حل دستگاه خطی (حذف گاوسی با پیوت جزئی) ─────────────────────
export function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null; // منفرد
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      if (Math.abs(f) < 1e-15) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

// ─── رگرسیون ریج (فرم بسته) ──────────────────────────────────────
export type RidgeModel = { w: number[]; b: number; scaler: Scaler; lambda: number };
export function ridgeFit(X: number[][], y: number[], lambda: number): RidgeModel | null {
  const scaler = fitScaler(X);
  const Xs = applyScaler(scaler, X);
  const d = Xs[0].length;
  const yMean = y.reduce((a, b) => a + b, 0) / y.length;
  const yc = y.map((v) => v - yMean);
  // A = Xs^T Xs + λI ، b = Xs^T yc
  const A: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
  const bv = new Array(d).fill(0);
  for (let i = 0; i < Xs.length; i++) {
    for (let j = 0; j < d; j++) {
      bv[j] += Xs[i][j] * yc[i];
      for (let k2 = j; k2 < d; k2++) A[j][k2] += Xs[i][j] * Xs[i][k2];
    }
  }
  for (let j = 0; j < d; j++) {
    A[j][j] += lambda;
    for (let k2 = 0; k2 < j; k2++) A[j][k2] = A[k2][j]; // تقارن
  }
  const w = solveLinearSystem(A, bv);
  if (!w) return null;
  return { w, b: yMean, scaler, lambda };
}
export function ridgePredict(m: RidgeModel, x: number[]): number {
  const xs = x.map((v, j) => (v - m.scaler.mu[j]) / m.scaler.sd[j]);
  return m.b + xs.reduce((s, v, j) => s + v * m.w[j], 0);
}

// ─── رگرسیون لجستیک (GD + L2) ────────────────────────────────────
export type LogisticModel = { w: number[]; b: number; scaler: Scaler; lr: number; iters: number; l2: number };
export function logisticFit(X: number[][], y: number[], opts: { lr?: number; iters?: number; l2?: number } = {}): LogisticModel {
  const lr = opts.lr ?? 0.1;
  const iters = opts.iters ?? 400;
  const l2 = opts.l2 ?? 1e-3;
  const scaler = fitScaler(X);
  const Xs = applyScaler(scaler, X);
  const d = Xs[0].length;
  const w = new Array(d).fill(0);
  let b = 0;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  for (let it = 0; it < iters; it++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < Xs.length; i++) {
      const z = b + Xs[i].reduce((s, v, j) => s + v * w[j], 0);
      const p = sigmoid(z);
      const err = p - y[i];
      gb += err;
      for (let j = 0; j < d; j++) gw[j] += err * Xs[i][j];
    }
    b -= (lr * gb) / Xs.length;
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / Xs.length + l2 * w[j]);
  }
  return { w, b, scaler, lr, iters, l2 };
}
export function logisticPredict(m: LogisticModel, x: number[]): number {
  const xs = x.map((v, j) => (v - m.scaler.mu[j]) / m.scaler.sd[j]);
  const z = m.b + xs.reduce((s, v, j) => s + v * m.w[j], 0);
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
}

// ─── معیارها ─────────────────────────────────────────────────────
export type RegressionMetrics = { mae: number; rmse: number; r2: number; n: number };
export function regressionMetrics(yTrue: number[], yPred: number[]): RegressionMetrics {
  const n = yTrue.length;
  if (n === 0) return { mae: NaN, rmse: NaN, r2: NaN, n: 0 };
  const mae = yTrue.reduce((s, t, i) => s + Math.abs(t - yPred[i]), 0) / n;
  const rmse = Math.sqrt(yTrue.reduce((s, t, i) => s + (t - yPred[i]) ** 2, 0) / n);
  const ym = yTrue.reduce((a, b) => a + b, 0) / n;
  const ssTot = yTrue.reduce((s, t) => s + (t - ym) ** 2, 0);
  const ssRes = yTrue.reduce((s, t, i) => s + (t - yPred[i]) ** 2, 0);
  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : (ssRes < 1e-12 ? 1 : NaN);
  return { mae, rmse, r2, n };
}

export type ClassificationMetrics = { precision: number; recall: number; f1: number; accuracy: number; auc: number; n: number; nPos: number };
export function classificationMetrics(yTrue: number[], yProb: number[], threshold = 0.5): ClassificationMetrics {
  const n = yTrue.length;
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (let i = 0; i < n; i++) {
    const pred = yProb[i] >= threshold ? 1 : 0;
    if (yTrue[i] === 1 && pred === 1) tp++;
    else if (yTrue[i] === 0 && pred === 1) fp++;
    else if (yTrue[i] === 0 && pred === 0) tn++;
    else fn++;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : NaN;
  const recall = tp + fn > 0 ? tp / (tp + fn) : NaN;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : NaN;
  const accuracy = n > 0 ? (tp + tn) / n : NaN;
  // AUC (U آم mann-whitney با tie تصحیح‌شده)
  const pairs: { p: number; y: number }[] = yProb.map((p, i) => ({ p, y: yTrue[i] })).sort((a, b) => a.p - b.p);
  let auc = NaN;
  const nPos = yTrue.filter((v) => v === 1).length;
  const nNeg = n - nPos;
  if (nPos > 0 && nNeg > 0) {
    let rankSumPos = 0;
    let i = 0;
    const ranks = new Array(n).fill(0);
    while (i < n) {
      let j = i;
      while (j + 1 < n && pairs[j + 1].p === pairs[i].p) j++;
      const avg = (i + j + 2) / 2; // میانگین رتبه 1-based
      for (let k2 = i; k2 <= j; k2++) ranks[k2] = avg;
      i = j + 1;
    }
    for (let k2 = 0; k2 < n; k2++) if (pairs[k2].y === 1) rankSumPos += ranks[k2];
    auc = (rankSumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
  }
  return { precision, recall, f1, accuracy, auc, n, nPos };
}

// ─── میانگین±انحراف معیار روی foldها ──────────────────────────────
export function meanStd(vals: number[]): { mean: number; std: number } {
  if (!vals.length) return { mean: NaN, std: NaN };
  const m = vals.reduce((a, b) => a + b, 0) / vals.length;
  const s = Math.sqrt(vals.reduce((acc, v) => acc + (v - m) ** 2, 0) / vals.length);
  return { mean: m, std: s };
}

export function round(v: number, digits = 4): number {
  return Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null as unknown as number;
}

// ─── انتخاب مدل در برابر مرجع persistence (شفاف و قابل آزمون) ─────
export type ForecasterChoice = {
  selected: "ridge" | "persistence";
  skillVsPersistence: number | null; // 1 − RMSE_مدل/RMSE_مرجع ؛ مثبت = بهتر از مرجع
  reasonFa: string;
};
/** مدل ریج فقط وقتی برای پیش‌بینی انتخاب می‌شود که در CV بلوکی RMSE کمتری از persistence داشته باشد (حداقل ۵٪ بهتر). */
export function chooseForecaster(modelRmse: number, baselineRmse: number, minSkill = 0.05): ForecasterChoice {
  if (!Number.isFinite(modelRmse) || !Number.isFinite(baselineRmse) || baselineRmse <= 0) {
    return { selected: "persistence", skillVsPersistence: null, reasonFa: "معیار مقایسه محاسبه‌پذیر نبود؛ مرجع ساده persistence انتخاب شد." };
  }
  const skill = 1 - modelRmse / baselineRmse;
  if (skill >= minSkill) {
    return { selected: "ridge", skillVsPersistence: skill, reasonFa: `مدل ریج در اعتبارسنجی بلوکی ${Math.round(skill * 100)}٪ خطای کمتر از مرجع persistence داشت.` };
  }
  return { selected: "persistence", skillVsPersistence: skill, reasonFa: "مدل ریج از مرجع persistence بهتر نبود؛ برای پیش‌بینی از مرجع ساده استفاده شد (ادعای برتری مدل نمی‌کنیم)." };
}

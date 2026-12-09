// مقایسه استراتژی‌های اعتبارسنجی روی داده NDVI واقعی DB (توسعه مدل — مرحله ۳)
import { db } from "../lib/db";
import { ridgeFit, ridgePredict, regressionMetrics, blockedKFold } from "../lib/ml";

(async () => {
  const fields = await db.field.findMany({ include: { analyses: { where: { index: "NDVI" } } } });
  const series = fields.map((f) => ({
    fieldId: f.id,
    points: f.analyses.map((a) => ({ date: a.datetime.toISOString().slice(0, 10), ndvi: (JSON.parse(a.statsJson) as { mean: number }).mean }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  })).filter((s) => s.points.length >= 2);

  const X: number[][] = [], y: number[] = [];
  const doy = (iso: string) => (new Date(iso + "T00:00:00Z").getTime() - Date.UTC(new Date(iso + "T00:00:00Z").getUTCFullYear(), 0, 1)) / 86400000;
  for (const s of series) {
    const p = s.points;
    for (let t = 1; t < p.length - 1; t++) {
      const roll3 = [p[t].ndvi, p[t - 1].ndvi, p[t - 2]?.ndvi ?? p[t].ndvi];
      X.push([p[t].ndvi, p[t - 1].ndvi, p[t].ndvi - p[t - 1].ndvi, roll3.reduce((a, b) => a + b, 0) / 3,
        Math.sin(2 * Math.PI * doy(p[t].date) / 365.25), Math.cos(2 * Math.PI * doy(p[t].date) / 365.25)]);
      y.push(p[t + 1].ndvi);
    }
  }
  console.log("n =", X.length);

  const evalBlocked = (k: number, lambda: number) => {
    const folds = blockedKFold(X.length, k).filter((f) => f.train.length >= 3 && f.test.length >= 1);
    const t: number[] = [], p: number[] = [];
    for (const f of folds) {
      const m = ridgeFit(f.train.map((i) => X[i]), f.train.map((i) => y[i]), lambda);
      if (!m) continue;
      for (const i of f.test) { t.push(y[i]); p.push(ridgePredict(m, X[i])); }
    }
    return regressionMetrics(t, p);
  };
  const evalLOO = (lambda: number) => {
    const t: number[] = [], p: number[] = [];
    for (let i = 0; i < X.length; i++) {
      const idx = Array.from({ length: X.length }, (_, j) => j).filter((j) => j !== i);
      const m = ridgeFit(idx.map((j) => X[j]), idx.map((j) => y[j]), lambda);
      if (!m) continue;
      t.push(y[i]); p.push(ridgePredict(m, X[i]));
    }
    return regressionMetrics(t, p);
  };
  // مرجع persistence: پیش‌بینی t+1 = t
  const evalPersistence = () => {
    const t: number[] = [], p: number[] = [];
    for (let i = 0; i < X.length; i++) { t.push(y[i]); p.push(X[i][0]); }
    return regressionMetrics(t, p);
  };

  for (const k of [3, 5]) for (const lam of [1, 10]) {
    const m = evalBlocked(k, lam);
    console.log(`blocked k=${k} λ=${lam}: mae=${m.mae.toFixed(3)} rmse=${m.rmse.toFixed(3)} r2=${m.r2.toFixed(3)} n=${m.n}`);
  }
  for (const lam of [1, 10, 30]) {
    const m = evalLOO(lam);
    console.log(`LOOCV λ=${lam}: mae=${m.mae.toFixed(3)} rmse=${m.rmse.toFixed(3)} r2=${m.r2.toFixed(3)} n=${m.n}`);
  }
  const b = evalPersistence();
  console.log(`persistence: mae=${b.mae.toFixed(3)} rmse=${b.rmse.toFixed(3)} r2=${b.r2.toFixed(3)} n=${b.n}`);
  await db.$disconnect();
})();

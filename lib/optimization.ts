// آب‌حساب — موتور بهینه‌سازی چندهدفه الگوی کشت
// روش: تولید جبهه پاراتو از طریق محدودیت‌های eps-epsilon روی آب در دسترس (epsilon-constraint)
// حل هر LP با پیاده‌سازی simplex دو فازی (استاندارد، آزمون‌شده).

export type CropInput = {
  name: string; // Persian crop name
  areaMax: number; // ha upper bound (regional agronomic limit)
  waterNeed: number; // m³/ha per season (from FAO-56 ETc pipeline)
  yieldPerHa: number; // t/ha attainable (FAO-33 documented)
  pricePerTon: number; // IRR/ton (user-editable)
  costPerHa: number; // production cost IRR/ha
  nutritionalValue: number; // caloric weight per ton (food security constraint)
};

export type OptimInput = {
  totalArea: number; // ha
  waterAvailable: number; // m³ total for season
  crops: CropInput[];
  minNutritionPerHa?: number; // e.g., minimum caloric production per ha
  currentPattern?: Record<string, number>; // current areas
};

export type Scenario = {
  label: string;
  waterBudget: number;
  areas: Record<string, number>;
  profit: number;
  waterUsed: number;
  yieldTotal: number;
  nutrition: number;
  foodOK: boolean;
};

// ─── Simplex (two-phase, standard form) ────────────────────────────

/**
 * Solve max cᵀx subject to A x ≤ b and x ≥ 0 using a two-phase tableau.
 * Handles negative right-hand sides by introducing artificial variables.
 * Returns null for infeasible/unbounded/invalid inputs or iteration exhaustion.
 */
export function solveMaxLP(n: number, A: number[][], b: number[], c: number[]): { x: number[]; z: number } | null {
  const m = b.length;
  if (!Number.isInteger(n) || n <= 0 || m === 0 || A.length !== m || c.length !== n) return null;
  if (A.some((row) => row.length !== n || row.some((v) => !Number.isFinite(v))) ||
      b.some((v) => !Number.isFinite(v)) || c.some((v) => !Number.isFinite(v))) return null;

  const rows: number[][] = [];
  const basis: number[] = [];
  const artificial = new Set<number>();
  let columns = n;

  // Normalize each constraint to a non-negative RHS and add slack/surplus/artificial columns.
  const normalized: { a: number[]; b: number; sign: 1 | -1 }[] = A.map((row, i) => ({
    a: row.slice(), b: b[i], sign: b[i] >= 0 ? 1 : -1,
  }));
  for (const r of normalized) {
    if (r.sign === -1) { r.a = r.a.map((v) => -v); r.b = -r.b; }
  }

  for (let i = 0; i < m; i++) {
    const r = normalized[i];
    const row = [...r.a, ...new Array(m * 2).fill(0), r.b];
    const slackCol = n + i;
    if (r.sign === 1) {
      row[slackCol] = 1;
      basis.push(slackCol);
    } else {
      row[slackCol] = -1; // surplus
      const artCol = n + m + i;
      row[artCol] = 1;
      basis.push(artCol);
      artificial.add(artCol);
    }
    rows.push(row);
  }
  columns = n + 2 * m;

  const EPS = 1e-9;
  const MAX_ITER = 20_000;

  const canonicalObjective = (costs: number[]) => {
    const obj = new Array(columns + 1).fill(0);
    for (let j = 0; j < columns; j++) obj[j] = -(costs[j] ?? 0);
    for (let i = 0; i < m; i++) {
      const cb = costs[basis[i]] ?? 0;
      if (Math.abs(cb) < EPS) continue;
      for (let j = 0; j <= columns; j++) obj[j] += cb * rows[i][j];
    }
    return obj;
  };

  const pivot = (tableau: number[][], r: number, col: number) => {
    const p = tableau[r][col];
    if (Math.abs(p) < EPS) return false;
    for (let j = 0; j <= columns; j++) tableau[r][j] /= p;
    for (let i = 0; i < tableau.length; i++) {
      if (i === r) continue;
      const f = tableau[i][col];
      if (Math.abs(f) < EPS) continue;
      for (let j = 0; j <= columns; j++) tableau[i][j] -= f * tableau[r][j];
    }
    return true;
  };

  const runSimplex = (tableau: number[][], obj: number[], allowed: (j: number) => boolean): boolean => {
    for (let it = 0; it < MAX_ITER; it++) {
      // Bland's rule: smallest eligible negative reduced-cost column prevents cycling.
      let entering = -1;
      for (let j = 0; j < columns; j++) {
        if (allowed(j) && obj[j] < -EPS) { entering = j; break; }
      }
      if (entering < 0) return true;
      let leaving = -1;
      let minRatio = Infinity;
      for (let i = 0; i < m; i++) {
        const a = tableau[i][entering];
        if (a > EPS) {
          const ratio = tableau[i][columns] / a;
          if (ratio < minRatio - EPS || (Math.abs(ratio - minRatio) <= EPS && (leaving < 0 || basis[i] < basis[leaving]))) {
            minRatio = ratio; leaving = i;
          }
        }
      }
      if (leaving < 0 || !pivot(tableau, leaving, entering)) return false;
      basis[leaving] = entering;
      // Objective row must undergo the same row operation.
      const f = obj[entering];
      if (Math.abs(f) > EPS) for (let j = 0; j <= columns; j++) obj[j] -= f * tableau[leaving][j];
    }
    return false;
  };

  // Phase I: maximize -sum(artificial variables).
  const phaseOneCosts = new Array(columns).fill(0);
  for (const j of artificial) phaseOneCosts[j] = -1;
  let obj = canonicalObjective(phaseOneCosts);
  if (!runSimplex(rows, obj, (j) => j < columns)) return null;
  if (obj[columns] < -1e-7) return null; // positive artificial mass remains => infeasible

  // Phase II: maximize the requested objective; artificial columns cannot re-enter.
  const phaseTwoCosts = new Array(columns).fill(0);
  for (let j = 0; j < n; j++) phaseTwoCosts[j] = c[j];
  obj = canonicalObjective(phaseTwoCosts);
  if (!runSimplex(rows, obj, (j) => !artificial.has(j))) return null;

  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) {
    if (basis[i] < n) x[basis[i]] = Math.abs(rows[i][columns]) < EPS ? 0 : rows[i][columns];
  }
  if (x.some((v) => !Number.isFinite(v) || v < -1e-7)) return null;
  const clean = x.map((v) => Math.max(0, v));
  for (let i = 0; i < m; i++) {
    const lhs = A[i].reduce((sum, coefficient, j) => sum + coefficient * clean[j], 0);
    const tolerance = 1e-7 * Math.max(1, Math.abs(lhs), Math.abs(b[i]));
    if (lhs > b[i] + tolerance) return null;
  }
  const z = clean.reduce((sum, value, i) => sum + value * c[i], 0);
  if (!Number.isFinite(z)) return null;
  return { x: clean, z };
}

// ─── Multi-objective crop pattern ────────────────────────────────

export function optimizePattern(input: OptimInput): {
  scenarios: Scenario[];
  pareto: Scenario[];
  notes: string[];
} {
  const n = input.crops.length;
  const notes: string[] = [];
  const minNut = input.minNutritionPerHa ?? 0;
  if (!Number.isFinite(input.totalArea) || input.totalArea <= 0 || !Number.isFinite(input.waterAvailable) || input.waterAvailable < 0 ||
      !Number.isFinite(minNut) || minNut < 0 || n === 0 || input.crops.some((c) =>
        !c.name || ![c.areaMax, c.waterNeed, c.yieldPerHa, c.pricePerTon, c.costPerHa, c.nutritionalValue].every(Number.isFinite) ||
        c.areaMax < 0 || c.waterNeed < 0 || c.yieldPerHa < 0 || c.pricePerTon < 0 || c.costPerHa < 0 || c.nutritionalValue < 0)) {
    return { scenarios: [], pareto: [], notes: ["ورودی‌های بهینه‌سازی نامعتبر هستند؛ همه مقادیر باید عددی و نامنفی و مساحت کل مثبت باشد."] };
  }

  const waterPerHa = input.crops.map((c) => c.waterNeed);
  const profitPerHa = input.crops.map((c) => c.yieldPerHa * c.pricePerTon - c.costPerHa);
  const nutritionPerHa = input.crops.map((c) => c.yieldPerHa * c.nutritionalValue);

  // verify feasibility of water: minimum-water pattern must fit
  const eligibleWater = waterPerHa.filter((w, i) => input.crops[i].areaMax > 0);
  if (eligibleWater.length === 0) return { scenarios: [], pareto: [], notes: ["هیچ محصولی ظرفیت سطح زیرکشت مثبت ندارد."] };
  const minWaterPerHa = Math.min(...eligibleWater);
  if (input.crops.reduce((sum, c) => sum + c.areaMax, 0) + 1e-8 < input.totalArea) {
    notes.push("مجموع ظرفیت سطح زیرکشت محصولات از مساحت کل کمتر است؛ همه زمین قابل تخصیص نیست.");
  }
  if (input.waterAvailable < minWaterPerHa * input.totalArea) {
    notes.push("آب در دسترس کمتر از حداقل نیاز الگوی ممکن است؛ سناریوها ممکن نیستند (infeasible).");
    return { scenarios: [], pareto: [], notes };
  }

  // epsilon-constraint over water budgets
  const maxWaterPerHa = Math.max(...waterPerHa);
  const budgets: number[] = [];
  const steps = 5;
  const wMinPossible = minWaterPerHa * input.totalArea;
  const wMaxWanted = Math.min(input.waterAvailable, maxWaterPerHa * input.totalArea);
  for (let i = 0; i <= steps; i++) {
    budgets.push(wMinPossible + (i / steps) * (wMaxWanted - wMinPossible));
  }
  budgets.push(input.waterAvailable); // always include user budget

  const scenarios: Scenario[] = [];
  const seen = new Set<string>();
  for (const budget of budgets) {
    // constraints: Σ area ≤ total; Σ water·area ≤ budget; area_i ≤ areaMax; nutrition ≥ minNut·totalArea
    const A: number[][] = [];
    const b: number[] = [];
    A.push(new Array(n).fill(1)); b.push(input.totalArea);
    A.push(new Array(n).fill(-1)); b.push(-input.totalArea);
    A.push(waterPerHa.map((w) => w)); b.push(budget);
    for (let i = 0; i < n; i++) {
      const row = new Array(n).fill(0); row[i] = 1;
      A.push(row); b.push(input.crops[i].areaMax);
    }
    if (minNut > 0) {
      // nutrition as ≥ constraint: -Σ nut·area ≤ -minNut·totalArea
      A.push(nutritionPerHa.map((v) => -v)); b.push(-minNut * input.totalArea);
    }
    const sol = solveMaxLP(n, A, b, profitPerHa);
    if (!sol) continue;
    const areas: Record<string, number> = {};
    for (let i = 0; i < n; i++) areas[input.crops[i].name] = Math.round(sol.x[i] * 10000) / 10000;
    const key = Object.values(areas).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    const allocated = input.crops.map((c) => areas[c.name] ?? 0);
    const waterUsed = allocated.reduce((s, a, i) => s + a * waterPerHa[i], 0);
    const profit = allocated.reduce((s, a, i) => s + a * profitPerHa[i], 0);
    const yieldTotal = allocated.reduce((s, a, i) => s + a * input.crops[i].yieldPerHa, 0);
    const nutrition = allocated.reduce((s, a, i) => s + a * nutritionPerHa[i], 0);
    scenarios.push({
      label: "",
      waterBudget: Math.round(budget),
      areas,
      profit: Math.round(profit),
      waterUsed: Math.round(waterUsed),
      yieldTotal: Math.round(yieldTotal * 100) / 100,
      nutrition: Math.round(nutrition),
      foodOK: minNut === 0 || nutrition >= minNut * input.totalArea - 1e-6,
    });
  }

  // Pareto filter (maximize profit, minimize water)
  const pareto = scenarios.filter((s) =>
    !scenarios.some((t) => t !== s && t.profit >= s.profit && t.waterUsed <= s.waterUsed &&
      (t.profit > s.profit || t.waterUsed < s.waterUsed))
  );
  pareto.sort((a, b) => a.waterUsed - b.waterUsed);
  pareto.forEach((s, i) => (s.label = `سناریو ${i + 1}`));

  if (minNut > 0) notes.push(`قید امنیت غذایی اعمال شد (کالری ≥ ${minNut} واحد در هر هکتار).`);
  notes.push("روش: epsilon-constraint روی بودجه آب + برنامه‌ریزی خطی (simplex)؛ اهداف: بیشینه سود با کمینه آب و تضمین امنیت غذایی.");
  return { scenarios, pareto, notes };
}

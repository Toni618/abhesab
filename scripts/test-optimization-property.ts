// Deterministic property test: compare the in-house 2D LP solver against exhaustive vertex enumeration.
import { solveMaxLP } from "../lib/optimization";

let seed = 1_234_567;
function random(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4_294_967_296;
}
function coefficient(): number {
  return Math.round((random() * 4 - 2) * 100) / 100;
}
function bruteForce(A: number[][], b: number[], c: number[]) {
  const constraints = A.map((a, i) => ({ a, b: b[i] }));
  constraints.push({ a: [-1, 0], b: 0 }, { a: [0, -1], b: 0 }); // x,y >= 0
  let best = -Infinity;
  let point: number[] | null = null;
  for (let i = 0; i < constraints.length; i++) {
    for (let j = i + 1; j < constraints.length; j++) {
      const [a1, a2] = constraints[i].a;
      const [b1, b2] = constraints[j].a;
      const det = a1 * b2 - a2 * b1;
      if (Math.abs(det) < 1e-10) continue;
      const x = (constraints[i].b * b2 - a2 * constraints[j].b) / det;
      const y = (a1 * constraints[j].b - constraints[i].b * b1) / det;
      if (constraints.every((q) => q.a[0] * x + q.a[1] * y <= q.b + 1e-7)) {
        const z = c[0] * x + c[1] * y;
        if (z > best) { best = z; point = [x, y]; }
      }
    }
  }
  return point ? { x: point, z: best } : null;
}

for (let k = 0; k < 200; k++) {
  const A = [[1, 0], [0, 1]];
  const b = [10, 10]; // bounded feasible region
  for (let j = 0; j < 4; j++) {
    const a = [coefficient(), coefficient()];
    A.push(a);
    // Ensure the point (2,3) is feasible; some RHS values are negative to exercise phase I.
    b.push(a[0] * 2 + a[1] * 3 + random() * 5);
  }
  const c = [coefficient(), coefficient()];
  const actual = solveMaxLP(2, A, b, c);
  const expected = bruteForce(A, b, c);
  if (!actual || !expected || Math.abs(actual.z - expected.z) > 1e-5) {
    throw new Error(`LP property test ${k + 1} failed: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  }
}
console.log("✓ 200 آزمون تصادفی قطعی: حل‌گر LP با شمارش رأس‌ها منطبق بود.");

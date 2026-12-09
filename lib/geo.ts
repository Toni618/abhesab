// آب‌حساب — ابزارهای ژئومتری
// Geodesic area, centroid, point-in-polygon, WGS84↔UTM (from standard formulas,
// accuracy ~mm inside a single UTM zone, which is all we need for field polygons).

export type LonLat = [number, number];
export type Ring = LonLat[];

const R = 6378137; // WGS84 equatorial radius (m)
const R_AUTHALIC = 6371007.181; // authalic radius (m) — the standard sphere for area computation
const FLAT = 1 / 298.257223563; // WGS84 flattening

/** Signed geodesic polygon area in m² (spherical excess approximation, authalic radius). */
export function polygonAreaM2(ring: Ring): number {
  if (ring.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[(i + 1) % ring.length];
    total += ((lon2 - lon1) * (Math.PI / 180)) *
      (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
  }
  return Math.abs(total) * R_AUTHALIC * R_AUTHALIC / 2;
}

export function ringCentroid(ring: Ring): LonLat {
  let x = 0, y = 0, a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    x += (x0 + x1) * f;
    y += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-12) {
    const n = ring.length;
    return [
      ring.reduce((s, p) => s + p[0], 0) / n,
      ring.reduce((s, p) => s + p[1], 0) / n,
    ];
  }
  return [x / (3 * a), y / (3 * a)];
}

export function bboxOf(ring: Ring): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of ring) {
    if (lon < w) w = lon;
    if (lon > e) e = lon;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  return [w, s, e, n];
}

/** Ray-casting point in polygon (ring, lon/lat degrees). */
export function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Pixel mask for a ring in projected (e.g. UTM) coordinates.
 * Returns Uint8Array mask (1 = inside) for an image grid over [x0,y0,x1,y1]. */
export function maskRing(
  ring: Ring,
  W: number, H: number,
  x0: number, y0: number, x1: number, y1: number
): Uint8Array {
  // convert ring to projected grid coords
  const pts: [number, number][] = ring.map(([lon, lat]) => [
    ((lon - x0) / (x1 - x0)) * W,
    ((y1 - lat) / (y1 - y0)) * H,
  ]);
  const mask = new Uint8Array(W * H);
  // scanline fill
  const yMin = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
  const yMax = Math.min(H - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
  for (let y = yMin; y <= yMax; y++) {
    const yc = y + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > yc !== yj > yc) {
        xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - 0.5));
      const b = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = a; x <= b; x++) mask[y * W + x] = 1;
    }
  }
  return mask;
}

// ─── WGS84 → UTM (exact series formulas, Snyder 1987) ──────────────
function projectToUTM(lon: number, lat: number): [number, number] {
  const zone = Math.floor((lon + 180) / 6) + 1;
  const k0 = 0.9996;
  const a = R;
  const e = Math.sqrt(2 * FLAT - FLAT * FLAT);
  const e1sq = e * e;
  const N = a / Math.sqrt(1 - e1sq * Math.sin(lat * Math.PI / 180) ** 2);
  const T = Math.tan(lat * Math.PI / 180) ** 2;
  const C = (e1sq / (1 - e1sq)) * Math.cos(lat * Math.PI / 180) ** 2;
  const A_ = (lon - (zone * 6 - 183)) * Math.PI / 180 * Math.cos(lat * Math.PI / 180);
  const M =
    a *
    ((1 - e1sq / 4 - (3 * e1sq * e1sq) / 64 - (5 * e1sq ** 3) / 256) * (lat * Math.PI / 180) -
      ((3 * e1sq) / 8 + (3 * e1sq * e1sq) / 32 + (45 * e1sq ** 3) / 1024) *
        Math.sin(2 * lat * Math.PI / 180) +
      ((15 * e1sq * e1sq) / 256 + (45 * e1sq ** 3) / 1024) * Math.sin(4 * lat * Math.PI / 180) -
      ((35 * e1sq ** 3) / 3072) * Math.sin(6 * lat * Math.PI / 180));
  const x = k0 * N * (A_ + ((1 - T + C) * A_ ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * e1sq / (1 - e1sq)) * A_ ** 5) / 120) + 500000;
  const y = k0 * (M + N * Math.tan(lat * Math.PI / 180) * ((A_ ** 2) / 2 + ((5 - T + 9 * C + 4 * C * C) * A_ ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * e1sq / (1 - e1sq)) * A_ ** 6) / 720))
    + (lat < 0 ? 10000000 : 0); // southern hemisphere false northing
  return [x, y];
}

export function utmZoneOf(lon: number): number {
  return Math.floor((lon + 180) / 6) + 1;
}

/** Project a lon/lat ring into the UTM zone of its first point (metres). */
export function ringToUTM(ring: Ring): { pts: [number, number][]; zone: number } {
  const zone = utmZoneOf(ring[0][0]);
  return { pts: ring.map(([lon, lat]) => projectToUTM(lon, lat)), zone };
}

export function lonLatToUTM(lon: number, lat: number): [number, number] {
  return projectToUTM(lon, lat);
}

/** Haversine distance in metres. */
export function distanceM(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const d = Math.PI / 180;
  const dLat = (lat2 - lat1) * d;
  const dLon = (lon2 - lon1) * d;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

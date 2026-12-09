// آب‌حساب — موتور پردازش رASTER ماهواره‌ای
// Reads real Sentinel-2 L2A COG band rasters (HTTP range requests via geotiff),
// masks by field polygon, computes spectral indices and renders overlay PNGs.

import { fromUrl, GeoTIFFImage } from "geotiff";
import { PNG } from "pngjs";
import { INDICES, BAND_ASSET, SCL_BAD, colormap, BandKey } from "./indices";
import { bboxOf, maskRing, ringToUTM, type Ring } from "./geo";
import { StacScene } from "./stac";

export type BandData = { data: Float64Array | Int32Array | Uint8Array; width: number; height: number };

/** Full analysis of one scene over one field polygon for one index. */
export type SceneAnalysis = {
  sceneId: string;
  datetime: string;
  index: string;
  stats: { mean: number; min: number; max: number; std: number; n: number; cloudPct: number | null };
  png?: Buffer;
  pngBounds?: { w: number; s: number; e: number; n: number };
};

export async function analyzeScene(
  scene: StacScene,
  ring: Ring,
  indexKey: string
): Promise<SceneAnalysis> {
  const spec = INDICES[indexKey];
  if (!spec) throw new Error(`شاخص ناشناخته: ${indexKey}`);
  const base = scene.assets!["red"]!.replace(/B04\.tif$/, "");
  const bandUrls: Record<string, string> = {};
  for (const b of spec.bands) bandUrls[b] = base + BAND_ASSET[b];
  const sclUrl = base + "SCL.tif";

  const [bw, bs, be, bn] = bboxOf(ring);
  const { pts } = ringToUTM(ring);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs);
  const by0 = Math.min(...ys), by1 = Math.max(...ys);

  // read each needed band over the bbox
  const reads: Record<string, { data: Int32Array | Float64Array; width: number; height: number; px0: number; py0: number } | null> = {};
  for (const [k, url] of Object.entries(bandUrls)) {
    reads[k] = await readWindowWithOrigin(url, bx0, by0, bx1, by1);
  }
  const scl = await readWindowWithOrigin(sclUrl, bx0, by0, bx1, by1);

  const red = reads[spec.bands[0]];
  if (!red) throw new Error("زمین در محدوده این صحنه قرار ندارد");
  const W = red.width, H = red.height;
  if (W < 2 || H < 2) throw new Error("پنجره خوانده‌شده از صحنه بسیار کوچک است");

  // pixel → UTM mapping from the RED band grid
  const image = await (await fromUrl(bandUrls[spec.bands[0]])).getImage();
  const [oX, oY] = image.getOrigin();
  const [rX, rY] = image.getResolution();
  const west = oX + red.px0 * rX;
  const east = oX + (red.px0 + W) * rX;
  const north = oY - red.py0 * (-rY);
  const south = oY - (red.py0 + H) * (-rY);
  const mask = maskRing(pts as unknown as Ring, W, H, west, south, east, north);

  // index raster — bands may be 10m or 20m; resample to the red (10m) grid
  const idx = new Float64Array(W * H);
  let n = 0, sum = 0, sum2 = 0, vmin = Infinity, vmax = -Infinity;
  let bad = 0;
  const sample = (bd: { data: Int32Array | Float64Array; width: number; height: number } | null, col: number, row: number): number => {
    if (!bd) return 0;
    const fx = Math.min(bd.width - 1, Math.floor((col * bd.width) / W));
    const fy = Math.min(bd.height - 1, Math.floor((row * bd.height) / H));
    return Number(bd.data[fy * bd.width + fx]);
  };
  for (let row = 0; row < H; row++) {
    for (let col = 0; col < W; col++) {
      const i = row * W + col;
      if (!mask[i]) { idx[i] = NaN; continue; }
      if (scl && SCL_BAD.has(sample(scl, col, row))) { idx[i] = NaN; bad++; continue; }
      const get = (b: BandKey): number => sample(reads[b], col, row);
      // NoData guard: S2 L2A harmonised reflectance DN must be within (0, 10000);
      // DN≤0 (nodata/zero-fill) or ≥10000 (saturated) is excluded from statistics.
      const rawValid = spec.bands.every((b) => {
        const dn = get(b);
        return Number.isFinite(dn) && dn > 0 && dn < 10000;
      });
      if (!rawValid) { idx[i] = NaN; continue; }
      const v = spec.compute(get);
      idx[i] = v;
      if (Number.isFinite(v)) {
        n++; sum += v; sum2 += v * v;
        if (v < vmin) vmin = v;
        if (v > vmax) vmax = v;
      } else idx[i] = NaN;
    }
  }
  if (n < 5) throw new Error("پوشش ابری/برف زیاد — پیکسل معتبر کافی نیست");
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const cloudPct = scl ? (100 * bad) / (mask.reduce((a, b) => a + b, 0) || 1) : null;

  // render PNG (max 600px wide)
  const scale = Math.max(1, Math.ceil(W / 600));
  const OW = Math.max(2, Math.floor(W / scale));
  const OH = Math.max(2, Math.floor(H / scale));
  const png = new PNG({ width: OW, height: OH });
  for (let y = 0; y < OH; y++) {
    for (let x = 0; x < OW; x++) {
      const si = Math.min(W - 1, x * scale) + Math.min(H - 1, y * scale) * W;
      const p = (y * OW + x) << 2;
      const v = idx[si];
      if (!Number.isFinite(v)) {
        // invalid/cloud pixel — dark translucent grey
        png.data[p] = 40; png.data[p + 1] = 44; png.data[p + 2] = 52; png.data[p + 3] = 90;
      } else {
        const [r, g, b] = colormap(v, spec.domain);
        png.data[p] = r; png.data[p + 1] = g; png.data[p + 2] = b; png.data[p + 3] = 255;
      }
    }
  }
  const buf = PNG.sync.write(png);

  return {
    sceneId: scene.sceneId,
    datetime: scene.datetime,
    index: indexKey,
    stats: { mean, min: vmin, max: vmax, std, n, cloudPct },
    png: buf,
    pngBounds: { w: bw, s: bs, e: be, n: bn },
  };
}

async function readWindowWithOrigin(url: string, x0: number, y0: number, x1: number, y1: number) {
  const tiff = await fromUrl(url);
  const image = await tiff.getImage() as GeoTIFFImage;
  const [oX, oY] = image.getOrigin();
  const [rX, rY] = image.getResolution();
  const W = image.getWidth();
  const H = image.getHeight();
  // rows grow southward from the top origin: north edge → smaller row index
  const px0 = Math.max(0, Math.floor((x0 - oX) / rX));
  const px1 = Math.min(W, Math.ceil((x1 - oX) / rX));
  const pyTop = Math.max(0, Math.floor((oY - y1) / (-rY)));
  const pyBottom = Math.min(H, Math.ceil((oY - y0) / (-rY)));
  if (px1 - px0 < 2 || pyBottom - pyTop < 2) return null;
  const r = await image.readRasters({ window: [px0, pyTop, px1, pyBottom], samples: [0] });
  return { data: r[0] as Int32Array | Float64Array, width: px1 - px0, height: pyBottom - pyTop, px0, py0: pyTop };
}

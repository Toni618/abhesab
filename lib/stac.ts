// آب‌حساب — کلاینت STAC (Earth-Search / AWS Element84 mirror of Sentinel-2 L2A,
// Sentinel-1 GRD و Landsat C2 L2 scene metadata).
// جست‌وجوی واقعی صحنه‌ها؛ برای رستر Sentinel-2 از COG های عمومی استفاده می‌شود.
// Sentinel-1 rasters و Landsat rasters نیازمند اعتبار (requester-pays / حساب USGS) هستند.

export type StacScene = {
  sceneId: string;
  source: "SENTINEL_2" | "SENTINEL_1" | "LANDSAT";
  datetime: string;
  cloudCover: number | null;
  bbox: [number, number, number, number];
  satellite?: string;
  orbit?: string;
  polarisation?: string[];
  assets?: Record<string, string>; // key → https href (only public ones)
};

const ES = "https://earth-search.aws.element84.com/v1";

type StacFeature = {
  id: string;
  bbox: number[];
  properties: Record<string, unknown>;
  assets: Record<string, { href: string }>;
};

export async function searchScenes(
  source: "SENTINEL_2" | "SENTINEL_1" | "LANDSAT",
  bbox: [number, number, number, number],
  from: Date,
  to: Date,
  opts: { maxCloud?: number; limit?: number } = {}
): Promise<StacScene[]> {
  const [west, south, east, north] = bbox;
  if (![west, south, east, north].every(Number.isFinite) || west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    throw new Error("STAC bbox نامعتبر است؛ مختصات باید WGS84 و در محدوده طول/عرض جغرافیایی باشند.");
  }
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
    throw new Error("بازه تاریخ جست‌وجوی STAC نامعتبر است.");
  }
  if (opts.maxCloud !== undefined && (!Number.isFinite(opts.maxCloud) || opts.maxCloud < 0 || opts.maxCloud > 100)) {
    throw new Error("درصد پوشش ابر باید بین صفر تا ۱۰۰ باشد.");
  }
  const collection =
    source === "SENTINEL_2" ? "sentinel-2-l2a" : source === "SENTINEL_1" ? "sentinel-1-grd" : "landsat-c2-l2";
  const body = {
    collections: [collection],
    bbox: [bbox[0], bbox[1], bbox[2], bbox[3]],
    datetime: `${from.toISOString()}/${to.toISOString()}`,
    limit: opts.limit ?? 30,
    query:
      source === "SENTINEL_2" && opts.maxCloud !== undefined
        ? { "eo:cloud_cover": { lte: opts.maxCloud } }
        : undefined,
    // STAC Sort Extension parameter is `sortby` (earth-search v1 ignores `sort`).
    sortby: [{ field: "properties.datetime", direction: "desc" as const }],
  };
  const res = await fetch(`${ES}/search`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`STAC search failed: HTTP ${res.status}`);
  const json = (await res.json()) as { features: StacFeature[] };
  return json.features.map((f) => {
    const p = f.properties;
    const scene: StacScene = {
      sceneId: f.id,
      source,
      datetime: String(p.datetime),
      cloudCover:
        typeof p["eo:cloud_cover"] === "number"
          ? (p["eo:cloud_cover"] as number)
          : typeof p["landsat:scene_cloud_cover"] === "number"
            ? (p["landsat:scene_cloud_cover"] as number)
            : null,
      bbox: [f.bbox[0], f.bbox[1], f.bbox[2], f.bbox[3]],
      satellite: String(p.constellation ?? p.platform ?? ""),
      orbit: typeof p["sat:orbit_state"] === "string" ? String(p["sat:orbit_state"]) : undefined,
      assets: {},
    };
    // keep only publicly fetchable https assets
    for (const [k, v] of Object.entries(f.assets)) {
      if (v.href.startsWith("https://")) scene.assets![k] = v.href;
    }
    return scene;
  });
}

export const STAC_BASE = ES;

/** Keep only scenes whose footprint (bbox) actually contains the point. */
export function scenesContaining(
  scenes: StacScene[],
  lon: number,
  lat: number
): StacScene[] {
  return scenes.filter((s) => {
    const [w, s2, e, n] = s.bbox;
    return lon >= w && lon <= e && lat >= s2 && lat <= n;
  });
}

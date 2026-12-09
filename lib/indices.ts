// آب‌حساب — شاخص‌های طیفی بر پایه بازتاب باندهای Sentinel-2 L2A
// DN values of these COGs are reflectance × 10000 (harmonised L2A).
// رابطه‌های استاندارد: NDVI (Rouse 1974), NDWI (Gao 1996), MNDWI (Xu 2006),
// EVI (Huete 1999), SAVI (Huete 1988), NDMI (Wilson & Sader 2002).

export type BandKey = "red" | "nir" | "blue" | "green" | "swir16";

export type IndexSpec = {
  key: string;
  nameFa: string;
  nameEn: string;
  bands: BandKey[];
  /** compute on raw DN (scale of 10000 cancels or applied inside) */
  compute: (get: (b: BandKey) => number) => number;
  domain: [number, number];
  unitFa: string;
};

const div = (a: number, b: number) => (Math.abs(b) < 1e-9 ? NaN : a / b); // NoData/باند صفر → NaN و از آمار حذف می‌شود

export const INDICES: Record<string, IndexSpec> = {
  NDVI: {
    key: "NDVI",
    nameFa: "شاخص پوشش گیاهی",
    nameEn: "Normalized Difference Vegetation Index",
    bands: ["red", "nir"],
    compute: (g) => div(g("nir") - g("red"), g("nir") + g("red")),
    domain: [-1, 1],
    unitFa: "بدون واحد",
  },
  NDWI: {
    key: "NDWI",
    nameFa: "شاخص آب پوشش گیاهی (Gao)",
    nameEn: "NDWI — vegetation water content (Gao 1996)",
    bands: ["nir", "swir16"],
    compute: (g) => div(g("nir") - g("swir16"), g("nir") + g("swir16")),
    domain: [-1, 1],
    unitFa: "بدون واحد",
  },
  MNDWI: {
    key: "MNDWI",
    nameFa: "شاخص آب سطوح باز (Xu)",
    nameEn: "Modified NDWI (Xu 2006)",
    bands: ["green", "swir16"],
    compute: (g) => div(g("green") - g("swir16"), g("green") + g("swir16")),
    domain: [-1, 1],
    unitFa: "بدون واحد",
  },
  EVI: {
    key: "EVI",
    nameFa: "شاخص پوشش گیاهی بهبودیافته",
    nameEn: "Enhanced Vegetation Index (Huete 1999)",
    bands: ["red", "nir", "blue"],
    compute: (g) => {
      const red = g("red") / 10000, nir = g("nir") / 10000, blue = g("blue") / 10000;
      return 2.5 * div(nir - red, nir + 6 * red - 7.5 * blue + 1);
    },
    domain: [-2, 3],
    unitFa: "بدون واحد",
  },
  SAVI: {
    key: "SAVI",
    nameFa: "شاخص پوشش گیاهی تعدیل‌شده با خاک",
    nameEn: "Soil Adjusted Vegetation Index (Huete 1988), L=0.5",
    bands: ["red", "nir"],
    compute: (g) => 1.5 * div(g("nir") - g("red"), g("nir") + g("red") + 5000),
    domain: [-1.5, 1.5],
    unitFa: "بدون واحد",
  },
  NDMI: {
    key: "NDMI",
    nameFa: "شاخص رطوبت پوشش",
    nameEn: "Normalized Difference Moisture Index",
    bands: ["nir", "swir16"],
    compute: (g) => div(g("nir") - g("swir16"), g("nir") + g("swir16")),
    domain: [-1, 1],
    unitFa: "بدون واحد",
  },
};

/** Sentinel-2 L2A COG asset file names (10m/20m bands). */
export const BAND_ASSET: Record<BandKey, string> = {
  red: "B04.tif",
  nir: "B08.tif",
  blue: "B02.tif",
  green: "B03.tif",
  swir16: "B11.tif",
};

/** SCL classes to exclude: 0 NoData, 1 saturated/defective, 3 shadow, 8/9 cloud, 10 cirrus, 11 snow. */
export const SCL_BAD = new Set([0, 1, 3, 8, 9, 10, 11]);

/** Colour map for index rasters (value in domain → RGB). */
export function colormap(
  v: number,
  domain: [number, number]
): [number, number, number] {
  const t = Math.min(1, Math.max(0, (v - domain[0]) / (domain[1] - domain[0])));
  const stops: [number, [number, number, number]][] = [
    [0.0, [26, 42, 102]], // deep blue
    [0.25, [56, 120, 164]],
    [0.42, [214, 203, 118]], // bare soil
    [0.55, [154, 181, 90]],
    [0.7, [74, 157, 73]],
    [0.85, [34, 111, 65]],
    [1.0, [9, 60, 38]], // dense vegetation
  ];
  for (let i = 0; i + 1 < stops.length; i++) {
    if (t <= stops[i + 1][0]) {
      const [t0, c0] = stops[i];
      const [t1, c1] = stops[i + 1];
      const f = (t - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + f * (c1[0] - c0[0])),
        Math.round(c0[1] + f * (c1[1] - c0[1])),
        Math.round(c0[2] + f * (c1[2] - c0[2])),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

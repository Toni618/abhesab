// آب‌حساب — هوک فهرست مزارع/قطعات (بدون وابستگی به Leaflet تا در SSR ایمن باشد)
"use client";
import React from "react";
import { jsonFetch } from "./ui";

export type FieldLite = { id: string; name: string; cropType: string; areaHa: number; polygon: [number, number][]; centroidLat: number; centroidLon: number; farmName?: string };

export const IRAN_PROVINCES: { name: string; lat: number; lon: number }[] = [
  { name: "تهران", lat: 35.7, lon: 51.4 }, { name: "البرز", lat: 35.83, lon: 50.93 }, { name: "اصفهان", lat: 32.65, lon: 51.67 },
  { name: "خراسان رضوی", lat: 36.3, lon: 59.1 }, { name: "فارس", lat: 29.6, lon: 52.5 }, { name: "خوزستان", lat: 31.3, lon: 48.67 },
  { name: "مازندران", lat: 36.47, lon: 53.05 }, { name: "گیلان", lat: 37.28, lon: 49.58 }, { name: "آذربایجان شرقی", lat: 38.07, lon: 46.29 },
  { name: "آذربایجان غربی", lat: 37.55, lon: 45.04 }, { name: "کرمان", lat: 30.29, lon: 57.08 }, { name: "یزد", lat: 31.9, lon: 54.37 },
  { name: "قم", lat: 34.64, lon: 50.88 }, { name: "مرکزی", lat: 34.6, lon: 50.05 }, { name: "همدان", lat: 34.8, lon: 48.51 },
  { name: "کردستان", lat: 35.32, lon: 46.99 }, { name: "کرمانشاه", lat: 34.31, lon: 47.07 }, { name: "لرستان", lat: 33.49, lon: 48.35 },
  { name: "بوشهر", lat: 28.97, lon: 50.84 }, { name: "هرمزگان", lat: 27.19, lon: 56.27 }, { name: "سیستان و بلوچستان", lat: 29.5, lon: 60.9 },
  { name: "زنجان", lat: 36.67, lon: 48.48 }, { name: "قزوین", lat: 36.28, lon: 50.0 }, { name: "اردبیل", lat: 38.25, lon: 48.29 },
  { name: "گلستان", lat: 37.28, lon: 55.17 }, { name: "خراسان شمالی", lat: 37.47, lon: 58.96 }, { name: "خراسان جنوبی", lat: 32.85, lon: 59.22 },
  { name: "چهارمحال و بختیاری", lat: 32.32, lon: 50.85 }, { name: "کهگیلویه و بویراحمد", lat: 30.72, lon: 51.6 }, { name: "سمنان", lat: 35.57, lon: 53.4 },
  { name: "ایلام", lat: 33.64, lon: 46.4 },
];

export function useMyFields() {
  const [farms, setFarms] = React.useState<{ id: string; name: string; accessPermission?: string | null; organizationId?: string | null; fields: FieldLite[] }[] | null>(null);
  const reload = () => jsonFetch<{ farms: { id: string; name: string; accessPermission?: string | null; organizationId?: string | null; fields: (FieldLite & { polygon: string | [number, number][] })[] }[] }>("/api/farms")
    .then((j) => setFarms(j.farms.map((f) => ({
      ...f,
      fields: (f.fields ?? []).map((x) => ({
        ...x,
        polygon: typeof x.polygon === "string" ? (JSON.parse(x.polygon) as [number, number][]) : x.polygon,
        farmName: f.name,
      })),
    }))))
    .catch(() => setFarms(null));
  React.useEffect(() => { void reload(); }, []);
  return { farms, reload };
}

export async function searchPlace(q: string): Promise<{ name: string; lat: number; lon: number }[]> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ir&accept-language=fa&q=${encodeURIComponent(q)}`, { headers: { "User-Agent": "ABHESAB-AI/1.0" } });
  const j = (await r.json()) as { display_name: string; lat: string; lon: string }[];
  return j.map((x) => ({ name: x.display_name.split(",").slice(0, 3).reverse().join("،"), lat: Number(x.lat), lon: Number(x.lon) }));
}

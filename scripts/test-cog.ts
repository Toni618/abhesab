// Test: real NDVI analysis over a real Sentinel-2 scene for a polygon near Karaj (Alborz).
import { searchScenes } from "../lib/stac";
import { analyzeScene } from "../lib/cog";

async function main() {
  // small farm-like polygon ~ 320m × 300m near Karaj agricultural area (Mahdasht)
  const ring: [number, number][] = [
    [50.6620, 35.7920],
    [50.6650, 35.7920],
    [50.6650, 35.7945],
    [50.6620, 35.7945],
  ];
  const bbox: [number, number, number, number] = [50.6, 35.75, 50.7, 35.8];
  const scenes = await searchScenes("SENTINEL_2", bbox, new Date("2025-05-01"), new Date("2025-09-01"), { maxCloud: 20, limit: 3 });
  console.log("scenes found:", scenes.map((s) => `${s.sceneId} cloud=${s.cloudCover?.toFixed(1)}`));
  for (const s of scenes.slice(0, 2)) {
    const t0 = Date.now();
    const res = await analyzeScene(s, ring, "NDVI");
    console.log(`${s.sceneId} NDVI mean=${res.stats.mean.toFixed(3)} min=${res.stats.min.toFixed(3)} max=${res.stats.max.toFixed(3)} n=${res.stats.n} cloudPx=${res.stats.cloudPct?.toFixed(1)}% png=${res.png?.length}B in ${Date.now() - t0}ms`);
  }
}
main().catch((e) => {
  console.error("TEST FAILED:", e.message);
  process.exit(1);
});

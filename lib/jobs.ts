// آب‌حساب — پردازش‌های طولانی (جایگزین Celery در محیط اجرای جاری؛ در استقرار رسمی به Celery+Redis نگاشت می‌شود)
// In-memory job registry with progress polling.

import { searchScenes, scenesContaining } from "./stac";
import { analyzeScene } from "./cog";
import { db } from "./db";
import type { Ring } from "./geo";

export type JobState = {
  id: string;
  ownerUserId: string;
  kind: string;
  status: "running" | "done" | "error";
  progress: number; // 0..1
  total: number;
  done: number;
  result?: unknown;
  error?: string;
  startedAt: number;
  finishedAt?: number;
};

const jobs = new Map<string, JobState>();

export function getJob(id: string): JobState | undefined {
  return jobs.get(id);
}

/** انتخاب حداکثر n عنصر با فاصله تقریباً یکنواخت (ترتیب ورودی حفظ می‌شود). */
export function pickEvenly<T>(items: T[], n: number): T[] {
  if (n <= 0) return [];
  if (items.length <= n) return [...items];
  if (n === 1) return [items[0]];
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[Math.round((i * (items.length - 1)) / (n - 1))]);
  return out;
}

export async function runNdviTimeseries(opts: {
  jobId: string;
  userId: string;
  fieldId?: string | null;
  ring: Ring;
  bbox: [number, number, number, number];
  lon: number; lat: number;
  from: Date; to: Date;
  index: string;
  maxCloud: number;
  maxScenes: number;
}): Promise<void> {
  const job: JobState = {
    id: opts.jobId, ownerUserId: opts.userId, kind: "NDVI_TIMESERIES", status: "running",
    progress: 0, total: 0, done: 0, startedAt: Date.now(),
  };
  jobs.set(opts.jobId, job);
  try {
    const scenes = scenesContaining(
      await searchScenes("SENTINEL_2", opts.bbox, opts.from, opts.to, {
        maxCloud: opts.maxCloud,
        limit: opts.maxScenes * 2,
      }),
      opts.lon, opts.lat
    );
    // انتخاب یکنواخت در کل بازه (نه فقط جدیدترین N صحنه) تا سری زمانی کل فصل‌ها را پوشش دهد
    const chosen = pickEvenly(scenes, opts.maxScenes);
    job.total = chosen.length;
    const series: { sceneId: string; date: string; mean: number; min: number; max: number; std: number; cloudPct: number | null }[] = [];
    for (const s of chosen) {
      try {
        const r = await analyzeScene(s, opts.ring, opts.index);
        if (opts.fieldId) {
          await db.analysisResult.upsert({
            where: { fieldId_sceneId_index: { fieldId: opts.fieldId, sceneId: s.sceneId, index: opts.index } },
            create: {
              fieldId: opts.fieldId, source: "SENTINEL_2", sceneId: s.sceneId, datetime: new Date(s.datetime),
              index: opts.index, statsJson: JSON.stringify(r.stats), pixelCount: r.stats.n,
              cloudPct: r.stats.cloudPct, pngPath: null,
            },
            update: { statsJson: JSON.stringify(r.stats), pixelCount: r.stats.n, cloudPct: r.stats.cloudPct, createdAt: new Date() },
          }).catch(() => undefined);
        }
        series.push({
          sceneId: s.sceneId, date: s.datetime.slice(0, 10),
          mean: Math.round(r.stats.mean * 1000) / 1000,
          min: Math.round(r.stats.min * 1000) / 1000,
          max: Math.round(r.stats.max * 1000) / 1000,
          std: Math.round(r.stats.std * 1000) / 1000,
          cloudPct: r.stats.cloudPct !== null ? Math.round(r.stats.cloudPct * 10) / 10 : null,
        });
      } catch {
        // scene unusable (cloud / no valid pixels) — skipped, honest gap in series
      }
      job.done += 1;
      job.progress = job.total ? job.done / job.total : 1;
    }
    series.sort((a, b) => a.date.localeCompare(b.date));
    job.result = series;
    job.status = "done";
    job.finishedAt = Date.now();
  } catch (e) {
    job.status = "error";
    job.error = (e as Error).message;
    job.finishedAt = Date.now();
  }
}

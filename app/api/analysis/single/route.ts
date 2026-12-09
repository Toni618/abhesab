// تحلیل تک‌صحنه روی یک قطعه — POST /api/analysis/single
// فیلتر ابری، انتخاب صحنه، محاسبه شاخص روی پیکسل‌های واقعی، ذخیره نتیجه + PNG.
import { accessibleField } from "@/lib/farm-access";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { searchScenes, scenesContaining } from "@/lib/stac";
import { analyzeScene } from "@/lib/cog";
import { INDICES } from "@/lib/indices";
import { bboxOf, type Ring } from "@/lib/geo";
import { promises as fsp } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OVERLAY_DIR = process.env.ABHESAB_DATA_DIR
  ? path.join(process.env.ABHESAB_DATA_DIR, "overlays")
  : path.join(process.cwd(), "prisma", "data", "overlays");

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const fieldId = body.fieldId as string;
  const indexKey = (body.index ?? "NDVI") as string;
  const sceneId = body.sceneId as string | undefined;
  const from = new Date(typeof body.from === "string" ? body.from : new Date(Date.now() - 120 * 86400000).toISOString());
  const to = new Date(typeof body.to === "string" ? body.to : new Date().toISOString());
  const maxCloud = Number(body.maxCloud ?? 30);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
    return NextResponse.json({ ok: false, error: "بازه زمانی نامعتبر است؛ تاریخ شروع باید قبل از تاریخ پایان باشد." }, { status: 400 });
  }
  if (!Number.isFinite(maxCloud) || maxCloud < 0 || maxCloud > 100) {
    return NextResponse.json({ ok: false, error: "درصد پوشش ابر باید بین صفر تا ۱۰۰ باشد." }, { status: 400 });
  }

  const spec = INDICES[indexKey];
  if (!spec) return NextResponse.json({ ok: false, error: "شاخص ناشناخته" }, { status: 400 });

  const field = await accessibleField(fieldId, u.uid, u.role, "ANALYZE");
  if (!field) return NextResponse.json({ ok: false, error: "قطعه یافت نشد" }, { status: 404 });
  const ring = JSON.parse(field.polygon) as Ring;
  const [w, s, e, n] = bboxOf(ring);

  try {
    let scene;
    if (sceneId) {
      const all = await searchScenes("SENTINEL_2", [w, s, e, n], new Date(new Date(to).getTime() - 40 * 86400000), to, { limit: 60 });
      scene = scenesContaining(all, field.centroidLon, field.centroidLat).find((x) => x.sceneId === sceneId);
      if (!scene) return NextResponse.json({ ok: false, error: "صحنه در بازه جست‌وجو پیدا نشد" }, { status: 404 });
    } else {
      const all = await searchScenes("SENTINEL_2", [w, s, e, n], from, to, { maxCloud, limit: 40 });
      const containing = scenesContaining(all, field.centroidLon, field.centroidLat);
      scene = containing.sort((a, b) => (a.cloudCover ?? 100) - (b.cloudCover ?? 100))[0];
      if (!scene) return NextResponse.json({ ok: false, error: "در بازه انتخابی صحنه بدون ابر یافت نشد. بازه را بزرگ‌تر یا آستانه ابر را بیشتر کنید." }, { status: 404 });
    }

    const res = await analyzeScene(scene, ring, indexKey);
    let pngPath: string | null = null;
    if (res.png && res.png.length > 0) {
      const fname = `${crypto.randomUUID()}.png`;
      await fsp.mkdir(OVERLAY_DIR, { recursive: true });
      await fsp.writeFile(path.join(OVERLAY_DIR, fname), res.png);
      pngPath = fname;
    }

    const saved = await db.analysisResult.upsert({
      where: { fieldId_sceneId_index: { fieldId, sceneId: scene.sceneId, index: indexKey } },
      create: {
        fieldId, source: "SENTINEL_2", sceneId: scene.sceneId, datetime: new Date(scene.datetime),
        index: indexKey, statsJson: JSON.stringify(res.stats), pngPath,
        pixelCount: res.stats.n, cloudPct: res.stats.cloudPct,
      },
      update: { statsJson: JSON.stringify(res.stats), pngPath, pixelCount: res.stats.n, cloudPct: res.stats.cloudPct, createdAt: new Date() },
    });
    await db.auditLog.create({ data: { userId: u.uid, action: "ANALYSIS_SINGLE", entity: fieldId, detail: `${indexKey} @ ${scene.sceneId}` } });

    return NextResponse.json({
      ok: true,
      analysis: {
        id: saved.id,
        index: indexKey,
        indexName: spec.nameFa,
        sceneId: scene.sceneId,
        sceneDate: scene.datetime,
        cloudCover: scene.cloudCover,
        stats: res.stats,
        bounds: res.pngBounds,
        pngUrl: pngPath ? `/api/analysis/${saved.id}/overlay` : null,
      },
    });
  } catch (e) {
    console.error("ABHESAB analysis failed:", e);
    const reason = e instanceof Error && /ابر|صحنه|پنجره|محاسبه/.test(e.message)
      ? e.message
      : "تحلیل در حال حاضر انجام نشد؛ لطفاً دوباره تلاش کنید.";
    return NextResponse.json({ ok: false, error: reason }, { status: 502 });
  }
}

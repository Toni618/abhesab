// نمایش PNG شاخص محاسبه‌شده — GET /api/analysis/[id]/overlay
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { accessibleField } from "@/lib/farm-access";
import path from "node:path";
import { promises as fsp } from "node:fs";

const OVERLAY_DIR = process.env.ABHESAB_DATA_DIR
  ? path.join(process.env.ABHESAB_DATA_DIR, "overlays")
  : path.join(process.cwd(), "prisma", "data", "overlays");

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const a = await db.analysisResult.findUnique({ where: { id } });
  if (!a || !a.fieldId || !(await accessibleField(a.fieldId, u.uid, u.role, "VIEW")) || !a.pngPath) return new NextResponse("not found", { status: 404 });
  const buf = await fsp.readFile(path.join(OVERLAY_DIR, a.pngPath)).catch(() => null);
  if (!buf) return new NextResponse("overlay file missing", { status: 404 });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "content-type": "image/png", "cache-control": "private, max-age=3600" },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { db, DATA_ROOT } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { promises as fs } from "node:fs";
import path from "node:path";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string; docId: string }> }) {
  const u = await getSessionUser();
  if (!u) return new NextResponse("unauthorized", { status: 401 });
  const { id, docId } = await ctx.params;
  const project = await db.researchProject.findUnique({ where: { id }, include: { members: { where: { userId: u.uid } } } });
  if (!project || (project.ownerId !== u.uid && u.role !== "SUPER_ADMIN" && project.members.length === 0)) return new NextResponse("not found", { status: 404 });
  const doc = await db.researchDocument.findFirst({ where: { id: docId, projectId: id } });
  if (!doc) return new NextResponse("not found", { status: 404 });
  const base = path.resolve(DATA_ROOT, "private-documents", id);
  const target = path.resolve(DATA_ROOT, doc.storageKey);
  if (!target.startsWith(base + path.sep)) return new NextResponse("invalid storage key", { status: 400 });
  const bytes = await fs.readFile(target).catch(() => null);
  if (!bytes) return new NextResponse("file not found", { status: 404 });
  const safeName = encodeURIComponent(doc.originalName);
  return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": doc.mimeType, "content-length": String(bytes.length), "content-disposition": `attachment; filename*=UTF-8''${safeName}`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}

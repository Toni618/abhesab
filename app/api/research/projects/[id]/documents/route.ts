import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { DATA_ROOT } from "@/lib/db";
import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const MAX_FILE = 15 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  "application/pdf": ".pdf",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "image/png": ".png",
  "image/jpeg": ".jpg",
};

async function canProject(projectId: string, userId: string, role: string, write = false) {
  const project = await db.researchProject.findUnique({ where: { id: projectId }, include: { members: { where: { userId } } } });
  if (!project) return false;
  if (role === "SUPER_ADMIN" || project.ownerId === userId) return true;
  return project.members.some((m) => !write || m.role === "EDITOR");
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canProject(id, u.uid, u.role))) return NextResponse.json({ ok: false, error: "پروژه یافت نشد یا دسترسی ندارید." }, { status: 404 });
  const documents = await db.researchDocument.findMany({ where: { projectId: id }, select: { id: true, title: true, originalName: true, mimeType: true, fileSize: true, category: true, createdAt: true, uploadedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ ok: true, documents });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await canProject(id, u.uid, u.role, true))) return NextResponse.json({ ok: false, error: "اجازه بارگذاری در این پروژه را ندارید." }, { status: 403 });
  // بررسی حجم پیش از بافرکردن کل بدنه در حافظه (جلوگیری از مصرف حافظه با آپلود بزرگ)
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE + 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "حجم درخواست بیش از حد مجاز است (حداکثر ~۱۵ مگابایت)." }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار فرم بارگذاری معتبر نیست." }, { status: 400 });
  }
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim().slice(0, 180);
  const category = String(form.get("category") ?? "GENERAL").trim().slice(0, 40);
  if (!(file instanceof File) || !title) return NextResponse.json({ ok: false, error: "فایل و عنوان سند الزامی است." }, { status: 400 });
  if (file.size <= 0 || file.size > MAX_FILE) return NextResponse.json({ ok: false, error: "حجم فایل باید کمتر از ۱۵ مگابایت باشد." }, { status: 413 });
  const ext = ALLOWED[file.type];
  if (!ext) return NextResponse.json({ ok: false, error: "نوع فایل مجاز نیست. فقط PDF، TXT، CSV، XLSX، DOCX، PNG و JPG پذیرفته می‌شود." }, { status: 415 });
  const storedName = `${crypto.randomUUID()}${ext}`;
  const relative = path.join("private-documents", id, storedName);
  const absolute = path.join(DATA_ROOT, relative);
  await fs.mkdir(path.dirname(absolute), { recursive: true });
  const bytes = Buffer.from(await file.arrayBuffer());
  const starts = (signature: number[]) => signature.every((v, i) => bytes[i] === v);
  if ((file.type === "application/pdf" && !bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) ||
      (file.type === "image/png" && !starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
      (file.type === "image/jpeg" && !starts([0xff, 0xd8, 0xff])) ||
      ((file.type.includes("spreadsheetml") || file.type.includes("wordprocessingml")) && !starts([0x50, 0x4b, 0x03, 0x04])) ||
      ((file.type === "text/plain" || file.type === "text/csv") && bytes.includes(0))) {
    return NextResponse.json({ ok: false, error: "محتوای فایل با نوع اعلام‌شده سازگار نیست." }, { status: 415 });
  }
  await fs.writeFile(absolute, bytes, { flag: "wx", mode: 0o600 });
  try {
    const doc = await db.researchDocument.create({ data: { projectId: id, uploadedById: u.uid, title, originalName: path.basename(file.name).slice(0, 200), storageKey: relative, mimeType: file.type, fileSize: file.size, category } });
    await db.auditLog.create({ data: { userId: u.uid, action: "RESEARCH_DOCUMENT_UPLOAD", entity: doc.id, detail: `${id}:${file.size}` } });
    return NextResponse.json({ ok: true, document: { id: doc.id, title: doc.title, originalName: doc.originalName, fileSize: doc.fileSize } });
  } catch (error) {
    await fs.rm(absolute, { force: true }).catch(() => undefined);
    throw error;
  }
}

// خروجی PDF گزارش فارسی — GET /api/reports/[id]/pdf
// اجرای موتور ReportLab (Python) با فونت وزیرمتن و شکل‌دهی RTL (arabic_reshaper+python-bidi).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { spawn } from "node:child_process";
import path from "node:path";

type ReportStore = Map<string, { userId: string; report: Record<string, unknown> }>;

declare global {
  // eslint-disable-next-line no-var
  var __reports: Map<string, { userId: string; report: Record<string, unknown> }> | undefined;
}

async function renderPdf(report: Record<string, unknown>): Promise<Buffer> {
  const script = path.join(process.cwd(), "scripts", "report_pdf.py");
  const input = Buffer.from(JSON.stringify(report), "utf8");
  return new Promise((resolve, reject) => {
    const p = spawn("python3", [script], { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (c) => chunks.push(c));
    p.stderr.on("data", (c) => (err += c.toString("utf8")));
    p.on("close", (code) => {
      if (code !== 0) reject(new Error(`PDF engine failed: ${err.slice(-400)}`));
      else resolve(Buffer.concat(chunks));
    });
    p.on("error", (e) => reject(e));
    p.stdin.write(input);
    p.stdin.end();
  });
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const store = (globalThis.__reports ?? new Map()) as ReportStore;
  const entry = store.get(id);
  if (!entry || entry.userId !== u.uid) return new NextResponse("گزارش یافت نشد", { status: 404 });
  try {
    const pdf = await renderPdf(entry.report);
    await db.auditLog.create({ data: { userId: u.uid, action: "REPORT_PDF", entity: id, detail: `${pdf.length}B` } });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="abhesab-report-${id.slice(0, 8)}.pdf"`,
      },
    });
  } catch (e) {
    console.error("ABHESAB report PDF failed:", e);
    return NextResponse.json({ ok: false, error: "تولید PDF گزارش انجام نشد؛ لطفاً دوباره تلاش کنید." }, { status: 500 });
  }
}

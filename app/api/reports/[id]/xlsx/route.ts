// خروجی Excel گزارش — GET /api/reports/[id]/xlsx
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import ExcelJS from "exceljs";

type ReportStore = Map<string, { userId: string; report: Record<string, unknown> }>;

declare global {
  // eslint-disable-next-line no-var
  var __reports: Map<string, { userId: string; report: Record<string, unknown> }> | undefined;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const store = (globalThis.__reports ?? new Map()) as ReportStore;
  const entry = store.get(id);
  if (!entry || entry.userId !== u.uid) return new NextResponse("گزارش یافت نشد", { status: 404 });
  const r = entry.report;
  const record = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const value = (obj: Record<string, unknown>, key: string): string | number | null | undefined => {
    const v = obj[key];
    return typeof v === "string" || typeof v === "number" ? v : null;
  };
  const farm = record(r.farm);
  const field = record(r.field);
  const water = record(r.water);
  const ndvi = (Array.isArray(r.ndvi) ? r.ndvi : []).map(record);

  const wb = new ExcelJS.Workbook();
  const sh = wb.addWorksheet("گزارش آب‌حساب", { views: [{ rightToLeft: true }] });
  sh.columns = [
    { header: "مقدار", key: "v", width: 40 },
    { header: "شرح", key: "k", width: 40 },
  ];
  const add = (k: string, v: string | number | null | undefined) => sh.addRow({ k, v: v ?? "—" });
  add("نام مزرعه", value(farm, "name"));
  add("استان", value(farm, "province"));
  add("قطعه", value(field, "name"));
  add("محصول", value(field, "cropType"));
  add("مساحت (هکتار)", value(field, "areaHa"));
  add("عرض جغرافیایی", value(field, "lat"));
  add("طول جغرافیایی", value(field, "lon"));
  add("تاریخ تولید گزارش", new Date(typeof r.generatedAt === "string" ? r.generatedAt : Date.now()).toLocaleString("fa-IR"));
  add("تعداد مشاهدات NDVI", ndvi.length);
  if (Object.keys(water).length) {
    add("مجموع ET0 (mm)", value(water, "et0Sum"));
    add("مجموع ETc (mm)", value(water, "etcSum"));
    add("کسری اقلیمی ساده ETc−بارش (mm)", value(water, "climaticDeficitMm") ?? value(water, "irrReq") ?? "—");
  }
  sh.getRow(1).font = { bold: true };

  const shN = wb.addWorksheet("NDVI", { views: [{ rightToLeft: true }] });
  shN.columns = [
    { header: "NDVI میانگین", key: "mean", width: 16 },
    { header: "پوشش ابری ٪", key: "cloud", width: 14 },
    { header: "تاریخ", key: "d", width: 14 },
    { header: "شناسه صحنه Sentinel-2", key: "s", width: 36 },
  ];
  for (const a of ndvi) shN.addRow({ d: value(a, "date"), s: value(a, "sceneId"), cloud: value(a, "cloudPct"), mean: value(a, "mean") });

  const buf = await wb.xlsx.writeBuffer();
  await db.auditLog.create({ data: { userId: u.uid, action: "REPORT_XLSX", entity: id, detail: "" } });
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="abhesab-report-${id.slice(0, 8)}.xlsx"`,
    },
  });
}

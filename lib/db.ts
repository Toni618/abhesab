// آب‌حساب — SQLite در استقرار ابری: مسیر قابل‌نوشتن از ABHESAB_DATA_DIR (دایرکتوری داده نمونه)
import { PrismaClient } from "@prisma/client";
import path from "node:path";

export const DATA_ROOT = process.env.ABHESAB_DATA_DIR
  ? process.env.ABHESAB_DATA_DIR
  : path.join(process.cwd(), "prisma", "data");

declare global {
  var __prisma: PrismaClient | undefined;
}

export const db =
  global.__prisma ??
  new PrismaClient({
    datasources: { db: { url: `file:${path.join(DATA_ROOT, "abhesab.db")}` } },
  });

if (process.env.NODE_ENV !== "production") global.__prisma = db;
export default db;

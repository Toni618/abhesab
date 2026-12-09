// دستیار هوشمند — POST /api/assistant
// LLM واقعی با بافت داده واقعی سامانه (NDVI ذخیره‌شده Sentinel-2، هوا، ET).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { askAssistant, type FarmContext } from "@/lib/llm";
import { getDailyWeatherWithCache } from "@/lib/weather";
import { et0Fao56 } from "@/lib/fao56";
import { accessibleField } from "@/lib/farm-access";
import { rateLimit } from "@/lib/security";

const MAX_MESSAGE_CHARS = 4000;

export async function POST(req: NextRequest) {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ ok: false, error: "نیازمند ورود" }, { status: 401 });
  if (!rateLimit(`assistant:${u.uid}`, 12, 60_000)) {
    return NextResponse.json({ ok: false, error: "تعداد پیام‌ها زیاد است؛ کمی بعد دوباره امتحان کنید." }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "ساختار درخواست معتبر نیست." }, { status: 400 });
  }
  const message = (body.message ?? "").toString().trim().slice(0, MAX_MESSAGE_CHARS);
  const fieldId = body.fieldId as string | undefined;
  const sessionId = body.sessionId as string | undefined;
  if (!message) return NextResponse.json({ ok: false, error: "پیام خالی" }, { status: 400 });

  // build REAL context
  const field = fieldId
    ? await accessibleField(fieldId, u.uid, u.role, "VIEW")
    : undefined;

  const ctx: FarmContext = {
    farmName: field?.farm.name ?? "—",
    fieldName: field?.name ?? "—",
    crop: field?.cropType ?? "نامشخص",
    areaHa: field?.areaHa ?? 0,
    province: field?.farm.province ?? undefined,
  };

  if (field) {
    const ndviRows = await db.analysisResult.findMany({
      where: { fieldId: field.id, index: "NDVI" },
      orderBy: { datetime: "asc" },
    });
    ctx.ndvi = ndviRows.map((r) => ({ date: r.datetime.toISOString().slice(0, 10), mean: JSON.parse(r.statsJson).mean }));
    try {
      const to = new Date();
      const from = new Date(to.getTime() - 14 * 86400000);
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      const wx = await getDailyWeatherWithCache("OPEN_METEO", field.centroidLat, field.centroidLon, iso(from), iso(to));
      ctx.weather = wx.map((d) => ({ day: d.day, tMax: d.tMax, tMin: d.tMin, precip: d.precip }));
      // بدون ارتفاع ثبت‌شده/دریافت‌شده، ET0 مبتنی بر FAO-56 را با ارتفاع حدسی محاسبه نکن.
      if (field.elevationM !== null && Number.isFinite(field.elevationM)) {
        ctx.et0 = wx.map((d) => et0Fao56(d, { lat: field.centroidLat, elevation: field.elevationM! }))
          .filter((r): r is NonNullable<typeof r> => r !== null)
          .map((r) => ({ date: r.date, et0: r.et0 }));
      }
    } catch { /* weather unavailable — context honest without it */ }
    const calc = await db.waterCalculation.findFirst({ where: { fieldId: field.id }, orderBy: { createdAt: "desc" } });
    if (calc) {
      const r = JSON.parse(calc.resultJson) as { etcSum?: number };
      ctx.etcSeason = { sum: r.etcSum ?? 0, kcMax: 1.2 };
    }
  }

  // session persistence
  let session = sessionId
    ? await db.chatSession.findFirst({ where: { id: sessionId, userId: u.uid }, include: { messages: { orderBy: { createdAt: "asc" } } } })
    : undefined;
  if (!session && field) {
    session = await db.chatSession.create({
      data: { userId: u.uid, farmId: field.farmId, title: message.slice(0, 40) },
      include: { messages: true },
    });
  } else if (!session) {
    session = await db.chatSession.create({ data: { userId: u.uid, title: message.slice(0, 40) }, include: { messages: true } });
  }

  const history = (session.messages ?? []).slice(-10).map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  try {
    const reply = await askAssistant(message, ctx, history);
    await db.chatMessage.create({ data: { sessionId: session.id, role: "user", content: message } });
    await db.chatMessage.create({ data: { sessionId: session.id, role: "assistant", content: reply } });
    await db.chatSession.update({ where: { id: session.id }, data: { updatedAt: new Date() } });
    await db.auditLog.create({ data: { userId: u.uid, action: "AI_ASSISTANT", entity: session.id, detail: message.slice(0, 80) } });
    return NextResponse.json({
      ok: true,
      sessionId: session.id,
      reply,
      context: {
        ndviPoints: ctx.ndvi?.length ?? 0,
        weatherDays: ctx.weather?.length ?? 0,
        et0Days: ctx.et0?.length ?? 0,
        field: ctx.fieldName,
        dataSources: ["Sentinel-2 L2A (NDVI)", "Open-Meteo (هوا)", "محاسبه FAO-56 (ET0)"],
      },
    });
  } catch (e) {
    console.error("ABHESAB assistant failed:", e);
    return NextResponse.json({ ok: false, error: "دستیار هوشمند در حال حاضر پاسخ نداد؛ لطفاً دوباره تلاش کنید." }, { status: 502 });
  }
}

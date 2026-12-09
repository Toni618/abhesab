# -*- coding: utf-8 -*-
# آب‌حساب — موتور PDF گزارش فارسی (ReportLab + Vazirmatn + arabic_reshaper/python-bidi)
# ورودی: JSON گزارش در stdin، خروجی: PDF در stdout
import json
import sys

import arabic_reshaper
from bidi.algorithm import get_display
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle,
)

FONT_DIR = "assets/fonts"
pdfmetrics.registerFont(TTFont("Vazirmatn", f"{FONT_DIR}/Vazirmatn-Regular.ttf"))
pdfmetrics.registerFont(TTFont("Vazirmatn-Bold", f"{FONT_DIR}/Vazirmatn-Bold.ttf"))

EMERALD = colors.HexColor("#0E7C5A")
DEEPBLUE = colors.HexColor("#0B3D5C")
INK = colors.HexColor("#1E293B")
LINE = colors.HexColor("#CBD5E1")
BG = colors.HexColor("#F1F8F5")


def fa(text):
    """Shape Persian text for correct RTL rendering."""
    return get_display(arabic_reshaper.reshape(str(text)))


styles = {
    "title": ParagraphStyle("title", fontName="Vazirmatn-Bold", fontSize=17, leading=26, textColor=DEEPBLUE, alignment=1),
    "subtitle": ParagraphStyle("subtitle", fontName="Vazirmatn", fontSize=10.5, leading=16, textColor=colors.HexColor("#475569"), alignment=1),
    "h1": ParagraphStyle("h1", fontName="Vazirmatn-Bold", fontSize=13, leading=20, textColor=EMERALD, spaceBefore=8, spaceAfter=4),
    "body": ParagraphStyle("body", fontName="Vazirmatn", fontSize=9.5, leading=16, textColor=INK, alignment=2),  # right aligned
    "small": ParagraphStyle("small", fontName="Vazirmatn", fontSize=8, leading=13, textColor=colors.HexColor("#64748B"), alignment=2),
    "cell": ParagraphStyle("cell", fontName="Vazirmatn", fontSize=8.5, leading=14, textColor=INK),
    "cellh": ParagraphStyle("cellh", fontName="Vazirmatn-Bold", fontSize=8.5, leading=14, textColor=colors.white),
}


def p(text, style="body"):
    return Paragraph(fa(text), styles[style])


def header_footer(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(DEEPBLUE)
    canvas.rect(0, A4[1] - 22 * mm, A4[0], 22 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Vazirmatn-Bold", 13)
    canvas.drawCentredString(A4[0] / 2, A4[1] - 13 * mm, fa("آب‌حساب | ABHESAB AI — سامانه ملی هوشمند پایش آب و کشاورزی"))
    canvas.setFont("Vazirmatn", 8)
    canvas.drawCentredString(A4[0] / 2, A4[1] - 18 * mm, fa("هوشمندی در هر قطره؛ آینده‌ای پایدار برای کشاورزی ایران"))
    canvas.setFillColor(colors.HexColor("#94A3B8"))
    canvas.setFont("Vazirmatn", 7.5)
    canvas.drawCentredString(A4[0] / 2, 10 * mm, fa(f"صفحه {doc.page} — گزارش علمی تولیدشده از داده‌های واقعی Sentinel-2 و Open-Meteo و محاسبات FAO-56"))
    canvas.setStrokeColor(EMERALD)
    canvas.setLineWidth(1.2)
    canvas.line(0, A4[1] - 22 * mm, A4[0], A4[1] - 22 * mm)
    canvas.restoreState()


def build(report):
    doc = BaseDocTemplate(
        "report.pdf", pagesize=A4,
        leftMargin=14 * mm, rightMargin=14 * mm, topMargin=26 * mm, bottomMargin=16 * mm,
        title="ABHESAB AI Report", author="ABHESAB AI",
    )
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="main")
    doc.addPageTemplates([PageTemplate(id="all", frames=[frame], onPage=header_footer)])
    story = []

    farm = report.get("farm", {}) or {}
    field = report.get("field", {}) or {}
    story.append(Spacer(1, 2 * mm))
    story.append(p("گزارش علمی مزرعه", "title"))
    story.append(p(f"تاریخ تولید: {report.get('generatedAt','')} | سامانه آب‌حساب (ABHESAB AI)", "subtitle"))
    story.append(Spacer(1, 4 * mm))

    # مشخصات
    story.append(p("۱. مشخصات زمین", "h1"))
    rows = [
        [p("شرح", "cellh"), p("مقدار", "cellh")],
        [p("مزرعه"), p(str(farm.get("name", "—")))],
        [p("استان / شهرستان"), p(f"{farm.get('province') or '—'} / {farm.get('county') or '—'}")],
        [p("قطعه"), p(str(field.get("name", "—")))],
        [p("محصول"), p(str(field.get("cropType", "—")))],
        [p("مساحت (هکتار)"), p(field.get("areaHa", "—"))],
        [p("موقعیت (طول، عرض)"), p(f"{field.get('lon','—')} ، {field.get('lat','—')}")],
    ]
    t = Table(rows, colWidths=[55 * mm, doc.width - 55 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), DEEPBLUE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG]),
        ("GRID", (0, 0), (-1, -1), 0.5, LINE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(t)

    # NDVI
    story.append(p("۲. شاخص پوشش گیاهی NDVI (Sentinel-2 L2A واقعی)", "h1"))
    ndvi = report.get("ndvi", []) or []
    if ndvi:
        rows = [[p("تاریخ", "cellh"), p("میانگین NDVI", "cellh"), p("کمینه", "cellh"), p("بیشینه", "cellh"), p("ابر ٪", "cellh"), p("شناسه صحنه", "cellh")]]
        for a in ndvi[-14:]:
            rows.append([
                p(a.get("date", "")), p(round(a.get("mean", 0), 3)), p(round(a.get("min", 0), 2)),
                p(round(a.get("max", 0), 2)), p(a.get("cloudPct") if a.get("cloudPct") is not None else "—"),
                p(a.get("sceneId", "")[:26]),
            ])
        t = Table(rows, colWidths=[18 * mm, 22 * mm, 16 * mm, 16 * mm, 14 * mm, doc.width - 86 * mm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), EMERALD),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG]),
            ("GRID", (0, 0), (-1, -1), 0.4, LINE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        story.append(t)
    else:
        story.append(p("برای این قطعه تحلیل NDVI ذخیره نشده است.", "body"))

    # آب
    story.append(p("۳. محاسبات آب (FAO-56 Penman-Monteith)", "h1"))
    w = report.get("water") or {}
    if w:
        rows = [
            [p("شرح", "cellh"), p("مقدار", "cellh")],
            [p("مجموع ET0 (mm)"), p(w.get("et0Sum", "—"))],
            [p("مجموع ETc = Kc×ET0 (mm)"), p(w.get("etcSum", "—"))],
            [p("کسری اقلیمی ساده ETc−بارش (mm)"), p(w.get("climaticDeficitMm", w.get("irrReq", "—")))],
        ]
        t = Table(rows, colWidths=[60 * mm, doc.width - 60 * mm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), DEEPBLUE),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG]),
            ("GRID", (0, 0), (-1, -1), 0.5, LINE),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        story.append(t)
    else:
        story.append(p("محاسبه ET برای این قطعه هنوز انجام نشده است.", "body"))

    # تخمین عملکرد و هشدارها
    pred = report.get("prediction") or {}
    if pred:
        story.append(p("۴. تحلیل هوش مصنوعی (تخمین عملکرد و تنش)", "h1"))
        res = pred.get("result") or {}
        yl = res.get("yieldEstimate") or {}
        if yl:
            story.append(p(f"تخمین عملکرد: {yl.get('estimatedYield','—')} تن در هکتار — روش: {yl.get('method','—')}", "body"))
            story.append(p(f"عدم قطعیت: {yl.get('uncertainty','—')}", "small"))
        for a in (res.get("alerts") or []):
            story.append(p(f"• [{a.get('level','')}] {a.get('messageFa','')}", "body"))

    story.append(p("۵. روش محاسبه و منابع داده", "h1"))
    story.append(p("ET0 با معادله استاندارد FAO-56 Penman-Monteith از داده‌های هواشناسی واقعی Open-Meteo محاسبه شده است. ETc از حاصل‌ضرب Kc (جدول ۱۲ FAO-56) در ET0 به‌دست آمده است. NDVI از باندهای B04 و B08 تصاویر Sentinel-2 L2A (Copernicus/ESA از طریق کاتالوگ STAC عمومی) با پیکسل‌های واقعی محاسبه شده است.", "body"))
    story.append(p("توجه: مقادیر ETc «نیاز آبی خاک-گیاه» است و اندازه‌گیری برداشت واقعی از منابع آب (چاه/رودخانه) نیست؛ برای برداشت واقعی داده اندازه‌گیری لازم است.", "small"))
    story.append(Spacer(1, 3 * mm))
    story.append(p("این گزارش به‌صورت خودکار توسط سامانه آب‌حساب تولید شده است. صحت‌سنجی میدانی پیش از تصمیم‌گیری مدیریتی توصیه می‌شود.", "small"))

    doc.build(story)
    with open("report.pdf", "rb") as f:
        sys.stdout.buffer.write(f.read())


if __name__ == "__main__":
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    build(data)

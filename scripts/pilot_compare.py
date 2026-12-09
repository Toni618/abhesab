#!/usr/bin/env python3
"""
مقایسه «تبخیر-تعرق اندازه‌گیری‌شده با ترازوی گلدان» با «برآورد آب‌حساب»
(پایلوت ریزمقیاس / mini-lysimeter) — فقط کتابخانهٔ استاندارد پایتون.

اجرا:
  python3 scripts/pilot_compare.py docs/pilot/pilot_data.csv --area-cm2 314 --kc 0.9
  python3 scripts/pilot_compare.py --selftest      # فقط آزمون خود برنامه (دادهٔ ساختگی)

ستون‌های CSV:
  date        تاریخ (YYYY-MM-DD)
  weight_g    وزن گلدان+گیاه هر صبح (گرم) — هر روز همان ساعت
  added_g     آبی که بعد از وزن‌کشی روز قبل تا همین وزن‌کشی اضافه کردید (گرم؛ نداشت: 0)
  et0_mm      ET0 همان روز از آب‌حساب (میلی‌متر بر روز)

فرمول: ETc_اندازه‌گیری (mm) = (وزن دیروز + آب اضافه‌شده − وزن امروز) ÷ مساحت سطح گلدان (cm²) × 10
(هر ۱ گرم آب = ۱ cm³). Kc مشاهده‌شده = ETc اندازه‌گیری ÷ ET0.
توجه: این یک آزمایش کوچک گلدانی است، نه اعتبارسنجی مزرعه‌ای.
"""
import argparse
import csv
import math
import random
import statistics as st
import sys


def load_rows(path):
    rows = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            if not (r.get("date") or "").strip():
                continue
            try:
                rows.append({
                    "date": r["date"].strip(),
                    "w": float(r["weight_g"]),
                    "add": float(r.get("added_g") or 0),
                    "et0": float(r["et0_mm"]),
                })
            except (ValueError, KeyError, TypeError):
                continue  # ردیف ناقص/نامعتبر رد می‌شود (جعل مقدار نمی‌کنیم)
    return rows


def analyse(rows, area_cm2, kc_ref=None):
    """برمی‌گرداند (daily, skipped, stats)."""
    daily, skipped = [], []
    for prev, cur in zip(rows, rows[1:]):
        loss_g = prev["w"] + cur["add"] - cur["w"]
        et_mm = loss_g / area_cm2 * 10.0
        if et_mm < 0 or cur["et0"] <= 0:
            skipped.append((cur["date"], "ET منفی یا ET0 نامعتبر (خطای ثبت آب/وزن؟)"))
            continue
        daily.append({"date": cur["date"], "etc": et_mm, "et0": cur["et0"],
                      "kc": et_mm / cur["et0"]})
    s = {"n": len(daily), "skipped": len(skipped)}
    if len(daily) < 2:
        return daily, skipped, s
    kcs = [d["kc"] for d in daily]
    s["kc_mean"], s["kc_sd"] = st.mean(kcs), st.stdev(kcs)
    xs, ys = [d["et0"] for d in daily], [d["etc"] for d in daily]
    if st.pstdev(xs) > 0 and st.pstdev(ys) > 0:
        mx, my = st.mean(xs), st.mean(ys)
        cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
        s["r"] = cov / math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys))
    if kc_ref is not None:
        err = [kc_ref * d["et0"] - d["etc"] for d in daily]
        s["bias"] = st.mean(err)
        s["mae"] = st.mean(abs(e) for e in err)
        s["rmse"] = math.sqrt(st.mean(e * e for e in err))
        s["mean_obs"] = st.mean(ys)
        s["rel_bias_pct"] = 100 * s["bias"] / s["mean_obs"] if s["mean_obs"] else float("nan")
    return daily, skipped, s


def report(daily, skipped, s, kc_ref, synthetic=False):
    out = []
    if synthetic:
        out.append("⚠ فقط آزمون خود برنامه — دادهٔ ساختگی؛ هرگز به‌عنوان نتیجهٔ آزمایش ارائه نشود.")
    out.append(f"روزهای معتبر: {s['n']} | ردشده: {s['skipped']}")
    for d, why in skipped:
        out.append(f"  رد شد {d}: {why}")
    if s["n"] < 7:
        out.append("داده کافی نیست (حداقل ۷ روز معتبر؛ ترجیحاً ۱۴ تا ۲۱ روز). نتیجه‌گیری نکنید.")
        return "\n".join(out)
    out.append(f"Kc مشاهده‌شده: میانگین {s['kc_mean']:.2f} ± {s['kc_sd']:.2f} (انحراف معیار)")
    if "r" in s:
        out.append(f"همبستگی ET0 با ET اندازه‌گیری‌شده (r): {s['r']:.2f}")
    if kc_ref is not None:
        out.append(f"با Kc مرجع {kc_ref}: سوگیری {s['bias']:+.2f} mm/day ({s['rel_bias_pct']:+.0f}٪)، "
                   f"MAE {s['mae']:.2f}، RMSE {s['rmse']:.2f} mm/day")
        out.append("سوگیری مثبت = برآورد بیشتر از اندازه‌گیری؛ منفی = کمتر.")
    out.append("محدودیت: گلدان ≠ مزرعه؛ تعداد روز کم؛ فقط یک گیاه/یک گلدان است.")
    return "\n".join(out)


def selftest():
    random.seed(1)
    area, true_kc = 314.0, 0.85
    rows, w = [], 5000.0
    for i in range(15):
        et0 = random.uniform(3.0, 6.5)
        loss = true_kc * et0 * area / 10 * random.uniform(0.93, 1.07)
        w2 = w - loss
        rows.append({"date": f"D{i:02d}", "w": w2, "add": 0.0, "et0": et0})
        w = w2
    rows.insert(0, {"date": "D-1", "w": 5000.0, "add": 0.0, "et0": 4.0})
    d, sk, s = analyse(rows, area, kc_ref=0.85)
    print(report(d, sk, s, 0.85, synthetic=True))
    assert s["n"] == 15 and abs(s["kc_mean"] - true_kc) < 0.06, s
    assert abs(s["bias"]) < 0.3
    # ردیف ناقص نباید جعل شود
    d2, sk2, _ = analyse([{"date": "a", "w": 100, "add": 0, "et0": 4},
                          {"date": "b", "w": 200, "add": 0, "et0": 4}], area)
    assert len(d2) == 0 and len(sk2) == 1
    print("SELFTEST PASS")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", nargs="?")
    ap.add_argument("--area-cm2", type=float, help="مساحت سطح خاک گلدان، π×r² (cm²)")
    ap.add_argument("--kc", type=float, help="Kc مرجع جدول برای مقایسه (اختیاری)")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        selftest()
        return
    if not a.csv or not a.area_cm2 or a.area_cm2 <= 0:
        ap.error("فایل CSV و --area-cm2 لازم است")
    d, sk, s = analyse(load_rows(a.csv), a.area_cm2, a.kc)
    print(report(d, sk, s, a.kc))


if __name__ == "__main__":
    sys.exit(main())

# صحت‌سنجی مستقل پیاده‌سازی FAO-56 Penman-Monteith پروژه آب‌حساب در برابر فرمول کتاب
# این اسکریپت فرمول‌های استاندارد Allen et al. (1998) را مستقیماً در پایتون پیاده می‌کند
# و با خروجی lib/fao56.ts مقایسه می‌کند. اجرا: python3 scripts/verify_fao56_ref.py
import json
import math
import os
import subprocess
from datetime import date, timedelta

# ─── مرجع پایتون (کتاب FAO-56) ─────────────────────────────────
def et0_reference(day, lat_deg, elev_m, tmax, tmin, tmean, rh_mean, u2, rs):
    Gsc = 0.0820
    albedo = 0.23
    sigma = 4.903e-9
    es_t = lambda t: 0.6108 * math.exp(17.27 * t / (t + 237.3))
    P = 101.3 * ((293 - 0.0065 * elev_m) / 293) ** 5.26      # eq. 7
    gamma = 0.000665 * P                                       # eq. 8
    delta = 4098 * es_t(tmean) / (tmean + 237.3) ** 2         # eq. 13
    es = (es_t(tmax) + es_t(tmin)) / 2                         # eq. 12
    ea = (rh_mean / 100) * es                                   # eq. 19
    doy = day
    dr = 1 + 0.033 * math.cos(2 * math.pi * doy / 365)        # eq. 23
    dec = 0.409 * math.sin(2 * math.pi * doy / 365 - 1.39)    # eq. 24
    phi = math.radians(lat_deg)
    ws = math.acos(max(-1, min(1, -math.tan(phi) * math.tan(dec))))  # eq. 25
    ra = (24 * 60 / math.pi) * Gsc * dr * (
        ws * math.sin(phi) * math.sin(dec) + math.cos(phi) * math.cos(dec) * math.sin(ws))  # eq. 21
    rso = (0.75 + 2e-5 * elev_m) * ra                          # eq. 37
    rns = (1 - albedo) * rs                                    # eq. 38
    # eq. 39 — نسبت ابری محدود به [0.3, 1.0] طبق راهنمای FAO-56
    ratio = min(1.0, max(0.3, rs / rso))
    rnl = (sigma * ((tmax + 273.16) ** 4 + (tmin + 273.16) ** 4) / 2
           * (0.34 - 0.14 * math.sqrt(min(ea, 3)))
           * (1.35 * ratio - 0.35))
    rn = rns - rnl
    num = 0.408 * delta * rn + gamma * (900 / (tmean + 273)) * u2 * (es - ea)
    den = delta + gamma * (1 + 0.34 * u2)
    return max(0, num / den)

# ─── نمونه‌های آزمون: (doy, lat, elev, tmax, tmin, tmean, rh, u2, rs) ───────
cases = [
    (137, 32.65, 1550, 32.0, 18.0, 25.0, 45, 2.62, 22.0),
    (196, 36.31, 985, 35.5, 21.0, 28.2, 30, 3.10, 26.5),
    (15, 35.7, 1191, 8.5, -1.0, 3.7, 62, 1.90, 11.0),
    (279, 29.6, 1520, 24.0, 11.0, 17.5, 55, 2.20, 18.5),
]

inputs = []
for (doy, lat, elev, tmax, tmin, tmean, rh, u2, rs) in cases:
    d = date(2026, 1, 1) + timedelta(days=doy - 1)  # تاریخ واقعی معادل شماره روز
    inputs.append({
        "day": d.isoformat(), "doy": doy,
        "lat": lat, "elev": elev, "tmax": tmax, "tmin": tmin,
        "tmean": tmean, "rh": rh, "u2": u2, "rs": rs,
    })

ts = subprocess.run(
    ["npx", "tsx", "-e", """
import { et0Fao56 } from "./lib/fao56";
const inputs = JSON.parse(process.argv[1]);
const out = inputs.map((c) => {
  const day = { day: c.day, tMax: c.tmax, tMin: c.tmin, tMean: c.tmean, rhMean: c.rh,
    wind10Ms: null, wind2Ms: c.u2, rs: c.rs, precip: 0, provider: "VERIFY" };
  const r = et0Fao56(day, { lat: c.lat, elevation: c.elev });
  return r === null ? null : { et0: r.et0, rn: r.inputs.rn, rnl: r.inputs.rnl };
});
console.log(JSON.stringify(out));
""", json.dumps(inputs)],
    capture_output=True, text=True, cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ts_out = json.loads(ts.stdout.strip().splitlines()[-1])

print("صحت‌سنجی FAO-56: مقایسه پیاده‌سازی TS با مرجع پایتون کتاب")
ok = True
for i, (c, t) in enumerate(zip(inputs, ts_out)):
    ref = et0_reference(c["doy"], c["lat"], c["elev"], c["tmax"], c["tmin"], c["tmean"], c["rh"], c["u2"], c["rs"])
    diff = abs(ref - t["et0"])
    status = "PASS" if diff <= 0.02 else "FAIL"
    ok = ok and diff <= 0.02
    print(f"  نمونه {i+1}: مرجع={ref:.3f} TS={t['et0']:.3f} اختلاف={diff:.4f} [{status}]")

print("نتیجه کلی:", "PASS — پیاده‌سازی با فرمول کتاب FAO-56 منطبق است" if ok else "FAIL")
raise SystemExit(0 if ok else 1)

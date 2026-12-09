#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# آب‌حساب — تست انتها-به-انتهای ML روی محیط داوری ایزوله
# سرور production را با دیتابیس داوری بالا می‌آورد، سری زمانی NDVI
# واقعی Sentinel-2 را برای قطعه دمو محاسبه و سپس scripts/test-ml-e2e.ts
# را با لایسنس کارشناس داوری اجرا می‌کند.
# اجرا: npm run test:judging-ml
# ─────────────────────────────────────────────────────────────
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SERVER_LOG="$(mktemp)"
bash scripts/start-judging.sh >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!
cleanup() { kill "$SERVER_PID" 2>/dev/null || true; }
trap cleanup EXIT

# انتظار برای آماده شدن سرور (حداکثر ۶۰ ثانیه)
for _ in $(seq 1 60); do
  if curl -sf -o /dev/null http://127.0.0.1:3000/login; then break; fi
  sleep 1
done
if ! curl -sf -o /dev/null http://127.0.0.1:3000/login; then
  echo "✗ سرور داوری بالا نیامد:"; tail -20 "$SERVER_LOG"; exit 1
fi

DEVICE_HASH="$(python3 -c 'import hashlib; print(hashlib.sha256(b"abhesab-e2e-judging-device").hexdigest())')"

# فعال‌سازی لایسنس کارشناس داوری (مجوز ANALYZE_COMMENT روی مزرعه دمو)
ACT="$(curl -s -X POST http://127.0.0.1:3000/api/auth/activate \
  -H "content-type: application/json" \
  -d "{\"licenseCode\":\"ABHESAB-KHWR-AGRO-0002\",\"deviceHash\":\"$DEVICE_HASH\",\"deviceLabel\":\"judging-e2e\"}")"
if ! echo "$ACT" | grep -q '"ok":true'; then
  echo "✗ فعال‌سازی لایسنس کارشناس داوری ناموفق بود: $ACT"; exit 1
fi
COOKIE="$(mktemp)"
curl -s -X POST http://127.0.0.1:3000/api/auth/activate \
  -H "content-type: application/json" \
  -d "{\"licenseCode\":\"ABHESAB-KHWR-AGRO-0002\",\"deviceHash\":\"$DEVICE_HASH\",\"deviceLabel\":\"judging-e2e\"}" \
  -c "$COOKIE" -o /dev/null

# اجرای کار سری زمانی NDVI روی قطعه دمو (داده واقعی Sentinel-2)
JOB="$(curl -s -X POST http://127.0.0.1:3000/api/analysis/timeseries \
  -H "content-type: application/json" -b "$COOKIE" \
  -d '{"fieldId":"khwarizmi-demo-field","index":"NDVI","months":12}')"
JOB_ID="$(echo "$JOB" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("jobId",""))')"
if [[ -z "$JOB_ID" ]]; then
  echo "✗ آغاز کار سری زمانی ناموفق بود: $JOB"; exit 1
fi
echo "کار سری زمانی آغاز شد (jobId=$JOB_ID)؛ انتظار برای پردازش صحنه‌های Sentinel-2…"

# انتظار برای پایان کار (حداکثر ۸ دقیقه)
for _ in $(seq 1 96); do
  STATUS="$(curl -s "http://127.0.0.1:3000/api/analysis/timeseries?jobId=$JOB_ID" -b "$COOKIE")"
  S="$(echo "$STATUS" | python3 -c 'import json,sys; j=json.load(sys.stdin).get("job",{}); print(j.get("status",""))' 2>/dev/null || echo "")"
  if [[ "$S" == "done" || "$S" == "error" ]]; then break; fi
  sleep 5
done
echo "وضعیت نهایی کار: $S"
POINTS="$(curl -s "http://127.0.0.1:3000/api/analysis/timeseries?jobId=$JOB_ID" -b "$COOKIE" \
  | python3 -c 'import json,sys; j=json.load(sys.stdin).get("job",{}); r=j.get("result") or []; print(len(r))')"
echo "نقاط NDVI ذخیره‌شده از ماهواره: $POINTS"

if [[ "$S" != "done" || "$POINTS" -lt 6 ]]; then
  echo "✗ داده NDVI کافی برای آموزش مدل در محیط داوری ذخیره نشد (status=$S, points=$POINTS)."
  exit 1
fi

# اجرای تست E2E آموزش مدل با همان دیتابیس داوری
ABHESAB_DATA_DIR="$ROOT/prisma/judging-data" \
ABHESAB_DEMO_LICENSE="ABHESAB-KHWR-AGRO-0002" \
  npx tsx scripts/test-ml-e2e.ts
EXIT=$?
exit $EXIT

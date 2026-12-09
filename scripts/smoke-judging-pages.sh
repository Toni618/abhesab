#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# آب‌حساب — تست دود صفحات محیط داوری (خروجی HTTP همه صفحات کلیدی)
# سرور production را با دیتابیس داوری بالا می‌آورد، با حساب کشاورز
# وارد می‌شود و وضعیت HTTP همه صفحات را بررسی می‌کند.
# اجرا: bash scripts/smoke-judging-pages.sh
# ─────────────────────────────────────────────────────────────
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SERVER_LOG="$(mktemp)"
bash scripts/start-judging.sh >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!
cleanup() { kill "$SERVER_PID" 2>/dev/null || true; }
trap cleanup EXIT

for _ in $(seq 1 60); do
  if curl -sf -o /dev/null http://127.0.0.1:3000/login; then break; fi
  sleep 1
done
curl -sf -o /dev/null http://127.0.0.1:3000/login || { echo "✗ سرور بالا نیامد"; tail -20 "$SERVER_LOG"; exit 1; }

DEVICE_HASH="$(python3 -c 'import hashlib; print(hashlib.sha256(b"abhesab-smoke-device").hexdigest())')"
COOKIE="$(mktemp)"

PASS=0; FAIL=0
check() {
  local path="$1"; local expect="${2:-200}"; local use_cookie="${3:-yes}"
  local code
  if [[ "$use_cookie" == "no" ]]; then
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:3000$path")"
  else
    code="$(curl -s -o /dev/null -w '%{http_code}' -b "$COOKIE" "http://127.0.0.1:3000$path")"
  fi
  if [[ "$code" == "$expect" ]]; then PASS=$((PASS+1)); echo "  ✓ $path → $code"
  else FAIL=$((FAIL+1)); echo "  ✗ $path → $code (انتظار $expect)"; fi
}

echo "صفحات/API بدون نشست (انتظار دسترسی رد):"
check "/login" 200
check "/" 200        # صفحه معرفی عمومی
check "/api/farms" 401 no
check "/api/admin/licenses" 403 no  # بدون نشست: کنوانسیون این مسیر 403 برمی‌گرداند (نه 401)
check "/api/datasources" 401 no   # پس از اصلاح امنیتی: بدون ورود پاسخ نمی‌دهد

ACT="$(curl -s -X POST http://127.0.0.1:3000/api/auth/activate \
  -H "content-type: application/json" \
  -d "{\"licenseCode\":\"ABHESAB-KHWR-FARM-0001\",\"deviceHash\":\"$DEVICE_HASH\",\"deviceLabel\":\"smoke\"}" \
  -c "$COOKIE")"
echo "$ACT" | grep -q '"ok":true' || { echo "✗ ورود کشاورز ناموفق: $ACT"; exit 1; }

echo "صفحات احراز‌هویت‌شده (نقش کشاورز — همه صفحات برای هر کاربر وارد‌شده رندر می‌شوند و داده حساس فقط با نقش درست از API می‌آید):"
for p in /dashboard /farms /map /indices /et /water-audit /yield /reports /optimization /satellite/sentinel-2 /satellite/sentinel-1 /satellite/landsat /settings /assistant; do
  check "$p" 200
done
echo "صفحات نقش‌محور (برای کشاورز صفحه رندر می‌شود؛ پنل‌های حساس مشروط به نقش‌اند و API مجوز را سمت سرور اعمال می‌کند):"
for p in /admin /research /expert-reviews /organization; do
  check "$p" 200
done
check "/api/admin/licenses" 403   # کشاورز به پنل مدیر دسترسی ندارد
check "/api/admin/logs" 403

echo "APIها با نشست کشاورز:"
check "/api/auth/me" 200
check "/api/farms" 200
check "/api/workspace" 200
check "/api/datasources" 200

echo
echo "نتیجه تست دود: $PASS موفق، $FAIL ناموفق"
[[ "$FAIL" -eq 0 ]] || exit 1

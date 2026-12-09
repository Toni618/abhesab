#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$ROOT/prisma/judging-data"
mkdir -p "$DATA_DIR"
chmod 700 "$DATA_DIR"
SECRET_FILE="$DATA_DIR/.session-secret"
if [[ ! -s "$SECRET_FILE" ]]; then
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex 32 > "$SECRET_FILE";
  else python3 -c 'import secrets; print(secrets.token_hex(32))' > "$SECRET_FILE"; fi
  chmod 600 "$SECRET_FILE"
fi
export ABHESAB_DATA_DIR="$DATA_DIR"
export ABHESAB_ADMIN_LICENSE="ABHESAB-KHWR-ADMN-0006"
export ABHESAB_SESSION_SECRET="$(cat "$SECRET_FILE")"
MODE="${1:-start}"
cd "$ROOT"
if [[ "$MODE" == "dev" ]]; then exec npm run dev -- --hostname 127.0.0.1; fi
if [[ ! -d "$ROOT/.next" || ! -f "$ROOT/.next/BUILD_ID" ]]; then
  echo "ساخت production پیدا نشد؛ در حال ساخت نسخه محلی داوری…"
  npm run build
fi
exec npm run start -- --hostname 127.0.0.1

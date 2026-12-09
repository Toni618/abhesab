# ─────────────────────────────────────────────────────────────
# آب‌حساب (ABHESAB AI) — تصویر Docker چندمرحله‌ای production
# ساخت:  docker build -t abhesab -f deploy/Dockerfile .
# اجرا:  docker run -p 3000:3000 -v abhesab_data:/app/prisma/data abhesab
# ─────────────────────────────────────────────────────────────

# مرحله ۱ — نصب وابستگی‌ها
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# مرحله ۲ — ساخت production
FROM node:20-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# مرحله ۳ — تصویر اجرای نهایی (حداقل سطح دسترسی)
FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Python برای موتور گزارش PDF فارسی (ReportLab + وزیرمتن + RTL)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip \
    && pip3 install --break-system-packages --no-cache-dir reportlab arabic_reshaper python-bidi \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

# کاربر غیرروت
RUN useradd -m appuser
COPY --from=build --chown=appuser:appuser /app/.next ./.next
COPY --from=build --chown=appuser:appuser /app/node_modules ./node_modules
COPY --from=build --chown=appuser:appuser /app/package.json /app/next.config.ts ./
COPY --from=build --chown=appuser:appuser /app/prisma ./prisma
COPY --from=build --chown=appuser:appuser /app/scripts ./scripts
COPY --from=build --chown=appuser:appuser /app/assets ./assets
COPY --from=build --chown=appuser:appuser /app/public ./public
RUN mkdir -p /app/prisma/data && chown -R appuser:appuser /app/prisma/data

USER appuser
EXPOSE 3000
VOLUME ["/app/prisma/data"]
# اجرای پایگاه داده + سرور production
CMD ["sh", "-c", "npx prisma db push --skip-generate && npm run start"]
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/datasources').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

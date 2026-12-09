// آزمون واحد (بدون شبکه): توابع خالص دستیار هوشمند و انتخاب مدل ML
// اجرا: npx tsx scripts/test-ai-ml-units.ts
import assert from "node:assert/strict";
import { summarizeFacts, normalizeForClaude, pickProvider, buildSystemPrompt, offlineAnswer, askAssistant, type FarmContext } from "../lib/llm";
import { chooseForecaster } from "../lib/ml";

const ctx: FarmContext = {
  farmName: "f", fieldName: "q", crop: "گندم", areaHa: 2,
  ndvi: [{ date: "2026-01-01", mean: 0.30 }, { date: "2026-01-11", mean: 0.40 }, { date: "2026-01-21", mean: 0.50 }],
  et0: [{ date: "a", et0: 2 }, { date: "b", et0: 4 }],
  weather: [{ day: "a", tMax: 10, tMin: 0, precip: 1 }, { day: "b", tMax: 12, tMin: 1, precip: 2 }],
};
const sum = summarizeFacts(ctx);
assert.match(sum, /\+0\.100 در هر ۱۰ روز/);   // شیب دقیق = ۰٫۰۱ در روز
assert.match(sum, /6\.0 mm/);                  // جمع ET0
assert.match(sum, /3\.0 mm/);                  // جمع بارش
assert.match(summarizeFacts({ ...ctx, ndvi: [], et0: [], weather: [] }), /در دسترس نیست/);
assert.match(buildSystemPrompt(ctx), /خلاصهٔ محاسبه‌شده توسط سامانه/);

// تاریخچه: شروع با assistant حذف، ادغام هم‌نقش‌ها، پایان با user
const h = normalizeForClaude(
  [{ role: "assistant", content: "x" }, { role: "user", content: "a" }, { role: "user", content: "b" }, { role: "assistant", content: "c" }],
  "d"
);
assert.deepEqual(h.map((m) => m.role), ["user", "assistant", "user"]);
assert.equal(h[0].content, "a\n\nb");

assert.equal(pickProvider({}), "pycourse");
assert.equal(pickProvider({ ANTHROPIC_API_KEY: "k" }), "anthropic");
assert.equal(pickProvider({ ANTHROPIC_API_KEY: "k", ABHESAB_LLM_PROVIDER: "pycourse" }), "pycourse");

// انتخاب مدل
assert.equal(chooseForecaster(0.04, 0.05).selected, "ridge");        // ۲۰٪ بهتر
assert.equal(chooseForecaster(0.049, 0.05).selected, "persistence"); // ۲٪ بهتر: کافی نیست
assert.equal(chooseForecaster(0.06, 0.05).selected, "persistence");  // بدتر
assert.equal(chooseForecaster(NaN, 0.05).selected, "persistence");

// پاسخ آفلاین صریحاً برچسب می‌خورد و عدد جعل نمی‌کند
const off = offlineAnswer(ctx, "قطع شبکه");
assert.match(off, /بدون مدل زبانی/);
assert.match(off, /\+0\.100/);

(async () => {
  // بدون هیچ کلیدی، askAssistant باید به‌جای خطا پاسخ آفلاین برگرداند
  delete process.env.ANTHROPIC_API_KEY; delete process.env.PYCOURSE_API_KEY; delete process.env.ABHESAB_LLM_PROVIDER;
  const r = await askAssistant("سلام", ctx, []);
  assert.match(r, /بدون مدل زبانی/);
  process.env.ABHESAB_OFFLINE_FALLBACK = "0";
  await assert.rejects(() => askAssistant("سلام", ctx, []));
  console.log("AI/ML UNIT TESTS PASS");
})();

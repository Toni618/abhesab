// آب‌حساب — WaterAudit
// Separates measured withdrawal from ETc-based climatic balance proxies.
// Yield is tonnes/ha; measuredWithdrawal is total m³ for the period.

export type PeriodInput = {
  areaHa1: number;
  areaHa2: number;
  etcTotal1: number; // seasonal ETc, mm
  etcTotal2: number;
  precip1: number; // seasonal precipitation, mm (not necessarily effective rainfall)
  precip2: number;
  measuredWithdrawal1?: number | null; // measured total withdrawal, m³
  measuredWithdrawal2?: number | null;
};

export type WaterAuditResult = {
  wp1: number | null; // kg/m³, only when measured withdrawal is available
  wp2: number | null;
  usePerHa1: number | null; // m³/ha climatic-balance proxy, not measured irrigation
  usePerHa2: number | null;
  totalUse1: number | null; // m³ climatic-balance proxy
  totalUse2: number | null;
  measuredTotal1: number | null;
  measuredTotal2: number | null;
  efficiencyGain: number | null; // % change in measured-withdrawal water productivity
  perHaReduction: number | null; // positive means proxy decreased
  totalReduction: number | null; // positive means measured withdrawal decreased
  waterSavedVolume: number | null; // positive means measured m³ saved; negative means increased
  verdictFa: string;
  caveatsFa: string[];
};

function finiteNonNegative(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value >= 0;
}

function percentReduction(previous: number, current: number): number | null {
  if (!(previous > 0) || !Number.isFinite(current)) return null;
  return Math.round(((previous - current) / previous) * 1000) / 10;
}

function waterProductivity(yieldTonnesPerHa: number | null | undefined, withdrawalM3Total: number | null | undefined, areaHa: number): number | null {
  if (!finiteNonNegative(yieldTonnesPerHa) || yieldTonnesPerHa <= 0 || !finiteNonNegative(withdrawalM3Total) || withdrawalM3Total <= 0 || !(areaHa > 0)) return null;
  const withdrawalM3PerHa = withdrawalM3Total / areaHa;
  if (!(withdrawalM3PerHa > 0)) return null;
  return Math.round((yieldTonnesPerHa * 1000 / withdrawalM3PerHa) * 1000) / 1000;
}

export function waterAudit(input: PeriodInput, yield1?: number | null, yield2?: number | null): WaterAuditResult {
  const valid = [input.areaHa1, input.areaHa2, input.etcTotal1, input.etcTotal2, input.precip1, input.precip2]
    .every((v) => Number.isFinite(v) && v >= 0) && input.areaHa1 > 0 && input.areaHa2 > 0;
  if (!valid) throw new Error("ورودی‌های WaterAudit باید عددی، متناهی و نامنفی باشند و مساحت مثبت باشد.");

  // 1 mm over 1 ha = 10 m³. This is only a simplified ETc−P climatic balance.
  // It is NOT actual irrigation requirement or actual withdrawal.
  const usePerHa1 = Math.max(0, input.etcTotal1 - input.precip1) * 10;
  const usePerHa2 = Math.max(0, input.etcTotal2 - input.precip2) * 10;
  const totalUse1 = usePerHa1 * input.areaHa1;
  const totalUse2 = usePerHa2 * input.areaHa2;

  const hasMeasured = finiteNonNegative(input.measuredWithdrawal1) && finiteNonNegative(input.measuredWithdrawal2);
  const measuredTotal1 = hasMeasured ? input.measuredWithdrawal1! : null;
  const measuredTotal2 = hasMeasured ? input.measuredWithdrawal2! : null;
  const wp1 = hasMeasured ? waterProductivity(yield1, measuredTotal1, input.areaHa1) : null;
  const wp2 = hasMeasured ? waterProductivity(yield2, measuredTotal2, input.areaHa2) : null;
  const efficiencyGain = wp1 !== null && wp2 !== null && wp1 > 0
    ? Math.round(((wp2 - wp1) / wp1) * 1000) / 10
    : null;
  const perHaReduction = percentReduction(usePerHa1, usePerHa2);
  const totalReduction = hasMeasured ? percentReduction(measuredTotal1!, measuredTotal2!) : null;
  const waterSavedVolume = hasMeasured ? Math.round((measuredTotal1! - measuredTotal2!) * 100) / 100 : null;

  const caveats = [
    "ETc منهای بارش فقط یک تراز اقلیمی ساده است؛ بارش مؤثر، ذخیره رطوبت خاک، جریان موئینگی، رواناب و راندمان آبیاری در آن لحاظ نشده‌اند.",
    "این برآورد با نیاز خالص آبیاری یا برداشت واقعی از منابع آب یکسان نیست.",
  ];
  if (!hasMeasured) caveats.push("برای محاسبه بهره‌وری بر پایه برداشت و داوری درباره تغییر برداشت کل، اندازه‌گیری معتبر آب در هر دو دوره لازم است.");
  if (input.areaHa2 > input.areaHa1) caveats.push("سطح زیرکشت افزایش یافته است؛ کاهش تراز اقلیمی در هکتار الزاماً به معنی کاهش حجم کل نیست.");
  if (hasMeasured && (input.measuredWithdrawal1 === 0 || input.measuredWithdrawal2 === 0)) caveats.push("برای دوره‌ای با برداشت صفر، بهره‌وری آب قابل محاسبه نیست؛ صحت اندازه‌گیری صفر باید بررسی شود.");

  let verdictFa = "نتیجه قطعی ممکن نیست؛ داده کافی برای مقایسه کامل وجود ندارد.";
  if (totalReduction !== null) {
    if (totalReduction > 0) verdictFa = `برداشت اندازه‌گیری‌شده ${totalReduction.toFixed(1)}٪ کاهش یافته است.`;
    else if (totalReduction < 0) verdictFa = `برداشت اندازه‌گیری‌شده ${Math.abs(totalReduction).toFixed(1)}٪ افزایش یافته است.`;
    else verdictFa = "برداشت اندازه‌گیری‌شده در دو دوره تغییری نکرده است.";
  } else if (perHaReduction !== null) {
    verdictFa = perHaReduction > 0
      ? `تراز اقلیمی ساده در واحد سطح ${perHaReduction.toFixed(1)}٪ کاهش یافته؛ این به‌تنهایی اثبات صرفه‌جویی یا کاهش برداشت نیست.`
      : perHaReduction < 0
        ? `تراز اقلیمی ساده در واحد سطح ${Math.abs(perHaReduction).toFixed(1)}٪ افزایش یافته است.`
        : "تراز اقلیمی ساده در واحد سطح تغییری نکرده است.";
  }
  if (efficiencyGain !== null) verdictFa += ` بهره‌وری بر پایه برداشت اندازه‌گیری‌شده ${efficiencyGain >= 0 ? "افزایش" : "کاهش"} ${Math.abs(efficiencyGain).toFixed(1)}٪ داشته است.`;

  return {
    wp1, wp2,
    usePerHa1: Math.round(usePerHa1), usePerHa2: Math.round(usePerHa2),
    totalUse1: Math.round(totalUse1), totalUse2: Math.round(totalUse2),
    measuredTotal1, measuredTotal2,
    efficiencyGain, perHaReduction, totalReduction, waterSavedVolume,
    verdictFa, caveatsFa: caveats,
  };
}

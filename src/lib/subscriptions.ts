import { formatDateISO, parseISODate } from "./dateUtils.ts";
import type {
  BillingCycle,
  CurrencyCode,
  Subscription,
  SubscriptionCategory,
  SubscriptionStatus,
} from "../types/todo";

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  label: string;
  defaultRateToCNY: number;
}

export const CURRENCIES: readonly CurrencyMeta[] = [
  { code: "CNY", symbol: "¥", label: "人民币 CNY", defaultRateToCNY: 1 },
  { code: "USD", symbol: "$", label: "美元 USD", defaultRateToCNY: 7.25 },
  { code: "HKD", symbol: "HK$", label: "港币 HKD", defaultRateToCNY: 0.93 },
  { code: "EUR", symbol: "€", label: "欧元 EUR", defaultRateToCNY: 7.85 },
  { code: "JPY", symbol: "¥", label: "日元 JPY", defaultRateToCNY: 0.048 },
  { code: "GBP", symbol: "£", label: "英镑 GBP", defaultRateToCNY: 9.2 },
  { code: "TWD", symbol: "NT$", label: "新台币 TWD", defaultRateToCNY: 0.225 },
] as const;

export const DEFAULT_EXCHANGE_RATES: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: 7.25,
  HKD: 0.93,
  EUR: 7.85,
  JPY: 0.048,
  GBP: 9.2,
  TWD: 0.225,
};

export interface CycleMeta {
  id: BillingCycle;
  label: string;
  shortLabel: string;
  monthlyFactor: number;
  yearlyFactor: number;
  rrule: string;
}

export const BILLING_CYCLES: Record<BillingCycle, CycleMeta> = {
  weekly: {
    id: "weekly",
    label: "每周",
    shortLabel: "/周",
    monthlyFactor: 52 / 12,
    yearlyFactor: 52,
    rrule: "FREQ=WEEKLY",
  },
  monthly: {
    id: "monthly",
    label: "每月",
    shortLabel: "/月",
    monthlyFactor: 1,
    yearlyFactor: 12,
    rrule: "FREQ=MONTHLY",
  },
  quarterly: {
    id: "quarterly",
    label: "每季",
    shortLabel: "/季",
    monthlyFactor: 1 / 3,
    yearlyFactor: 4,
    rrule: "FREQ=MONTHLY;INTERVAL=3",
  },
  semiannual: {
    id: "semiannual",
    label: "每半年",
    shortLabel: "/半年",
    monthlyFactor: 1 / 6,
    yearlyFactor: 2,
    rrule: "FREQ=MONTHLY;INTERVAL=6",
  },
  yearly: {
    id: "yearly",
    label: "每年",
    shortLabel: "/年",
    monthlyFactor: 1 / 12,
    yearlyFactor: 1,
    rrule: "FREQ=YEARLY",
  },
};

export interface CategoryMeta {
  id: SubscriptionCategory;
  label: string;
  color: string;
}

export const SUBSCRIPTION_CATEGORIES: Record<SubscriptionCategory, CategoryMeta> = {
  ai: { id: "ai", label: "AI 工具", color: "#5856D6" },
  media: { id: "media", label: "影音娱乐", color: "#FF2D55" },
  cloud: { id: "cloud", label: "云服务与域名", color: "#007AFF" },
  software: { id: "software", label: "效率软件", color: "#30B0C7" },
  gaming: { id: "gaming", label: "游戏会员", color: "#FF9500" },
  reading: { id: "reading", label: "阅读学习", color: "#34C759" },
  life: { id: "life", label: "生活服务", color: "#AF52DE" },
  other: { id: "other", label: "其他", color: "#71717A" },
};

export const CATEGORY_LIST = Object.values(SUBSCRIPTION_CATEGORIES);
export const CYCLE_LIST = Object.values(BILLING_CYCLES);

export interface SubscriptionPreset {
  name: string;
  price: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  category: SubscriptionCategory;
  color: string;
  remindDaysBefore: number;
  url?: string;
}

export const SUBSCRIPTION_PRESETS: readonly SubscriptionPreset[] = [
  { name: "ChatGPT Plus", price: 20, currency: "USD", cycle: "monthly", category: "ai", color: "#10A37F", remindDaysBefore: 3 },
  { name: "Claude Pro", price: 20, currency: "USD", cycle: "monthly", category: "ai", color: "#D97757", remindDaysBefore: 3 },
  { name: "GitHub Copilot", price: 10, currency: "USD", cycle: "monthly", category: "ai", color: "#5856D6", remindDaysBefore: 3 },
  { name: "iCloud+", price: 6, currency: "CNY", cycle: "monthly", category: "cloud", color: "#007AFF", remindDaysBefore: 1 },
  { name: "B站大会员", price: 148, currency: "CNY", cycle: "yearly", category: "media", color: "#FB7299", remindDaysBefore: 7 },
  { name: "网易云黑胶 VIP", price: 15, currency: "CNY", cycle: "monthly", category: "media", color: "#E60026", remindDaysBefore: 3 },
  { name: "Apple Music", price: 11, currency: "CNY", cycle: "monthly", category: "media", color: "#FA243C", remindDaysBefore: 3 },
  { name: "Spotify", price: 11.99, currency: "USD", cycle: "monthly", category: "media", color: "#1DB954", remindDaysBefore: 3 },
  { name: "Netflix", price: 15.49, currency: "USD", cycle: "monthly", category: "media", color: "#E50914", remindDaysBefore: 3 },
  { name: "云服务器 / VPS", price: 99, currency: "CNY", cycle: "yearly", category: "cloud", color: "#007AFF", remindDaysBefore: 7 },
  { name: "域名续费", price: 12, currency: "USD", cycle: "yearly", category: "cloud", color: "#30B0C7", remindDaysBefore: 7 },
  { name: "WPS 会员", price: 89, currency: "CNY", cycle: "yearly", category: "software", color: "#FF3B30", remindDaysBefore: 7 },
  { name: "Notion Plus", price: 10, currency: "USD", cycle: "monthly", category: "software", color: "#3A3A3C", remindDaysBefore: 3 },
  { name: "Xbox Game Pass", price: 49, currency: "HKD", cycle: "monthly", category: "gaming", color: "#107C10", remindDaysBefore: 3 },
];

export const REMIND_DAY_OPTIONS = [0, 1, 3, 7] as const;

export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function resolveExchangeRates(
  custom?: Record<string, number>
): Record<CurrencyCode, number> {
  const merged: Record<CurrencyCode, number> = { ...DEFAULT_EXCHANGE_RATES };
  if (custom) {
    for (const { code } of CURRENCIES) {
      if (code === "CNY") continue;
      const v = custom[code];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        merged[code] = v;
      }
    }
  }
  merged.CNY = 1;
  return merged;
}

export function getCurrencySymbol(code: CurrencyCode): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? "¥";
}

export function toCNY(
  amount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number>
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const rate = rates[currency] ?? DEFAULT_EXCHANGE_RATES[currency] ?? 1;
  return amount * rate;
}

export function monthlyCNY(
  sub: Pick<Subscription, "price" | "currency" | "cycle">,
  rates: Record<CurrencyCode, number>
): number {
  const cny = toCNY(sub.price, sub.currency, rates);
  return cny * (BILLING_CYCLES[sub.cycle]?.monthlyFactor ?? 1);
}

export function yearlyCNY(
  sub: Pick<Subscription, "price" | "currency" | "cycle">,
  rates: Record<CurrencyCode, number>
): number {
  const cny = toCNY(sub.price, sub.currency, rates);
  return cny * (BILLING_CYCLES[sub.cycle]?.yearlyFactor ?? 12);
}

export function spentOriginal(sub: Pick<Subscription, "totalSpent">): number {
  const v = sub.totalSpent;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

export function spentCNY(
  sub: Pick<Subscription, "totalSpent" | "currency">,
  rates: Record<CurrencyCode, number>
): number {
  return toCNY(spentOriginal(sub), sub.currency, rates);
}

export interface LiveRatesResult {
  rates: Record<string, number>;
  updatedAt: number;
  source: string;
}

function roundRate(rate: number): number {
  return Math.round(rate * 10000) / 10000;
}

/**
 * Parse https://open.er-api.com/v6/latest/CNY response where rates[code] = foreign per 1 CNY.
 * Converts to our convention: 1 foreign currency = ? CNY.
 */
export function parseErApiRates(payload: unknown): LiveRatesResult {
  if (!payload || typeof payload !== "object") {
    throw new Error("实时汇率返回格式无效");
  }
  const obj = payload as Record<string, unknown>;
  const rawRates = obj.rates as Record<string, unknown> | undefined;
  if (!rawRates || typeof rawRates !== "object") {
    throw new Error("汇率数据缺少 rates 字段");
  }
  const rates: Record<string, number> = {};
  for (const { code } of CURRENCIES) {
    if (code === "CNY") continue;
    const perCNY = Number(rawRates[code]);
    if (Number.isFinite(perCNY) && perCNY > 0) {
      rates[code] = roundRate(1 / perCNY);
    }
  }
  if (Object.keys(rates).length === 0) {
    throw new Error("未能解析有效的外币汇率");
  }
  const unixSec = Number(obj.time_last_update_unix);
  const updatedAt =
    Number.isFinite(unixSec) && unixSec > 0 ? unixSec * 1000 : Date.now();
  return { rates, updatedAt, source: "open.er-api.com" };
}

/**
 * Parse https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json
 * where cny[code.toLowerCase()] = foreign per 1 CNY.
 */
export function parseJsDelivrRates(payload: unknown): LiveRatesResult {
  if (!payload || typeof payload !== "object") {
    throw new Error("备用汇率返回格式无效");
  }
  const obj = payload as Record<string, unknown>;
  const rawRates = obj.cny as Record<string, unknown> | undefined;
  if (!rawRates || typeof rawRates !== "object") {
    throw new Error("备用汇率数据缺少 cny 字段");
  }
  const rates: Record<string, number> = {};
  for (const { code } of CURRENCIES) {
    if (code === "CNY") continue;
    const perCNY = Number(rawRates[code.toLowerCase()]);
    if (Number.isFinite(perCNY) && perCNY > 0) {
      rates[code] = roundRate(1 / perCNY);
    }
  }
  if (Object.keys(rates).length === 0) {
    throw new Error("备用源未能解析有效汇率");
  }
  return { rates, updatedAt: Date.now(), source: "currency-api (jsDelivr)" };
}

export async function fetchLiveExchangeRates(
  fetchImpl: typeof fetch = fetch
): Promise<LiveRatesResult> {
  const endpoints: { url: string; parse: (p: unknown) => LiveRatesResult }[] = [
    {
      url: "https://open.er-api.com/v6/latest/CNY",
      parse: parseErApiRates,
    },
    {
      url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json",
      parse: parseJsDelivrRates,
    },
  ];

  let lastErr: unknown;
  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetchImpl(ep.url, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return ep.parse(json);
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(
    `获取实时汇率失败，请检查网络连接（${lastErr instanceof Error ? lastErr.message : String(lastErr)}）`
  );
}

export function formatRatesUpdatedAt(ts?: number | null): string {
  if (!ts || !Number.isFinite(ts)) return "";
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const symbol = getCurrencySymbol(currency);
  const digits = currency === "JPY" || currency === "TWD" ? (Number.isInteger(amount) ? 0 : 1) : 2;
  const formatted = amount.toFixed(digits).replace(/\.00$/, "");
  return `${symbol}${formatted}`;
}

export function formatCNY(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return "¥0";
  if (compact && amount >= 10000) {
    return `¥${(amount / 10000).toFixed(2).replace(/\.00$/, "")}万`;
  }
  return `¥${amount.toFixed(2)}`;
}

function addMonthsClamped(
  year: number,
  monthIndex: number,
  anchorDay: number,
  deltaMonths: number
): Date {
  const totalMonths = year * 12 + monthIndex + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(targetYear, targetMonth, Math.min(anchorDay, maxDay));
}

export function advanceBillingDate(
  sub: Pick<Subscription, "nextBillingDate" | "cycle" | "billingAnchorDay">,
  steps = 1
): { nextBillingDate: string; billingAnchorDay: number } {
  const base = parseISODate(sub.nextBillingDate);
  const anchor = sub.billingAnchorDay && sub.billingAnchorDay >= 1 && sub.billingAnchorDay <= 31
    ? sub.billingAnchorDay
    : base.getDate();

  let target: Date;
  switch (sub.cycle) {
    case "weekly":
      target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7 * steps);
      break;
    case "monthly":
      target = addMonthsClamped(base.getFullYear(), base.getMonth(), anchor, steps);
      break;
    case "quarterly":
      target = addMonthsClamped(base.getFullYear(), base.getMonth(), anchor, 3 * steps);
      break;
    case "semiannual":
      target = addMonthsClamped(base.getFullYear(), base.getMonth(), anchor, 6 * steps);
      break;
    case "yearly":
      target = addMonthsClamped(base.getFullYear(), base.getMonth(), anchor, 12 * steps);
      break;
  }
  return {
    nextBillingDate: formatDateISO(target),
    billingAnchorDay: anchor,
  };
}

export function daysUntilBilling(nextBillingDate: string, todayISO: string): number {
  const target = parseISODate(nextBillingDate);
  const today = parseISODate(todayISO);
  const msPerDay = 86_400_000;
  return Math.round(
    (Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      msPerDay
  );
}

export function formatDaysRemaining(days: number): {
  text: string;
  urgency: "overdue" | "urgent" | "soon" | "normal";
} {
  if (days < 0) return { text: `已过 ${Math.abs(days)} 天`, urgency: "overdue" };
  if (days === 0) return { text: "今天扣费", urgency: "urgent" };
  if (days === 1) return { text: "明天扣费", urgency: "urgent" };
  if (days <= 3) return { text: `${days} 天后`, urgency: "urgent" };
  if (days <= 7) return { text: `${days} 天后`, urgency: "soon" };
  if (days <= 30) return { text: `${days} 天后`, urgency: "normal" };
  const months = Math.floor(days / 30);
  const rem = days % 30;
  return {
    text: rem > 0 ? `${months}个月${rem}天` : `${months}个月后`,
    urgency: "normal",
  };
}

/**
 * Project all billing dates for an active subscription that fall within (year, monthIndex).
 * Projects forward from `nextBillingDate` by its billing cycle so future months are visible in calendar/forecast.
 */
export function occurrencesInMonth(
  sub: Pick<Subscription, "nextBillingDate" | "cycle" | "billingAnchorDay" | "status">,
  year: number,
  monthIndex: number
): string[] {
  if (sub.status !== "active" || !isValidISODate(sub.nextBillingDate)) return [];
  const monthStartISO = formatDateISO(new Date(year, monthIndex, 1));
  const monthEndISO = formatDateISO(new Date(year, monthIndex + 1, 0));

  if (sub.nextBillingDate > monthEndISO) return [];

  const start = parseISODate(sub.nextBillingDate);
  const anchor = sub.billingAnchorDay && sub.billingAnchorDay >= 1 && sub.billingAnchorDay <= 31
    ? sub.billingAnchorDay
    : start.getDate();

  const results: string[] = [];

  if (sub.cycle === "weekly") {
    const startUTC = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
    const monthStartUTC = Date.UTC(year, monthIndex, 1);
    const diffDays = Math.floor((monthStartUTC - startUTC) / 86_400_000);
    let step = diffDays > 0 ? Math.floor(diffDays / 7) : 0;
    for (let guard = 0; guard < 10; guard++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + step * 7);
      const iso = formatDateISO(dt);
      if (iso > monthEndISO) break;
      if (iso >= monthStartISO) results.push(iso);
      step += 1;
    }
    return results;
  }

  const monthStep =
    sub.cycle === "monthly" ? 1 : sub.cycle === "quarterly" ? 3 : sub.cycle === "semiannual" ? 6 : 12;
  const startTotal = start.getFullYear() * 12 + start.getMonth();
  const targetTotal = year * 12 + monthIndex;
  const diffMonths = targetTotal - startTotal;
  if (diffMonths < 0 || diffMonths % monthStep !== 0) return [];

  const projected = addMonthsClamped(start.getFullYear(), start.getMonth(), anchor, diffMonths);
  const iso = formatDateISO(projected);
  if (iso >= monthStartISO && iso <= monthEndISO) {
    results.push(iso);
  }
  return results;
}

export interface MonthBillingSummary {
  byDate: Record<string, Subscription[]>;
  monthTotalCNY: number;
  occurrenceCount: number;
}

export function buildMonthBillingCalendar(
  subscriptions: Subscription[],
  year: number,
  monthIndex: number,
  rates: Record<CurrencyCode, number>
): MonthBillingSummary {
  const byDate: Record<string, Subscription[]> = {};
  let monthTotalCNY = 0;
  let occurrenceCount = 0;

  for (const sub of subscriptions) {
    const dates = occurrencesInMonth(sub, year, monthIndex);
    if (dates.length === 0) continue;
    const singleCNY = toCNY(sub.price, sub.currency, rates);
    for (const iso of dates) {
      if (!byDate[iso]) byDate[iso] = [];
      byDate[iso].push(sub);
      monthTotalCNY += singleCNY;
      occurrenceCount += 1;
    }
  }

  return { byDate, monthTotalCNY, occurrenceCount };
}

export interface CategoryBreakdown {
  category: SubscriptionCategory;
  label: string;
  color: string;
  count: number;
  monthlyCNY: number;
  yearlyCNY: number;
  spentCNY: number;
  share: number; // 0..100
}

export function summarizeByCategory(
  subscriptions: Subscription[],
  rates: Record<CurrencyCode, number>
): CategoryBreakdown[] {
  const active = subscriptions.filter((s) => s.status === "active");
  const totalMonthly = active.reduce((acc, s) => acc + monthlyCNY(s, rates), 0);
  const map = new Map<
    SubscriptionCategory,
    { count: number; monthly: number; yearly: number; spent: number }
  >();

  for (const sub of active) {
    const cur = map.get(sub.category) ?? { count: 0, monthly: 0, yearly: 0, spent: 0 };
    cur.count += 1;
    cur.monthly += monthlyCNY(sub, rates);
    cur.yearly += yearlyCNY(sub, rates);
    cur.spent += spentCNY(sub, rates);
    map.set(sub.category, cur);
  }

  return [...map.entries()]
    .map(([category, data]) => {
      const meta = SUBSCRIPTION_CATEGORIES[category] ?? SUBSCRIPTION_CATEGORIES.other;
      return {
        category,
        label: meta.label,
        color: meta.color,
        count: data.count,
        monthlyCNY: data.monthly,
        yearlyCNY: data.yearly,
        spentCNY: data.spent,
        share: totalMonthly > 0 ? (data.monthly / totalMonthly) * 100 : 0,
      };
    })
    .sort((a, b) => b.monthlyCNY - a.monthlyCNY);
}

export interface MonthlyCashflowBar {
  key: string; // YYYY-MM
  year: number;
  monthIndex: number;
  label: string;
  totalCNY: number;
  count: number;
}

export function summarizeUpcomingMonths(
  subscriptions: Subscription[],
  rates: Record<CurrencyCode, number>,
  todayISO: string,
  monthCount = 6
): MonthlyCashflowBar[] {
  const base = parseISODate(todayISO);
  const bars: MonthlyCashflowBar[] = [];
  for (let i = 0; i < monthCount; i++) {
    const dt = new Date(base.getFullYear(), base.getMonth() + i, 1);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const summary = buildMonthBillingCalendar(subscriptions, y, m, rates);
    bars.push({
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      year: y,
      monthIndex: m,
      label: i === 0 ? "本月" : `${m + 1}月`,
      totalCNY: summary.monthTotalCNY,
      count: summary.occurrenceCount,
    });
  }
  return bars;
}

export interface SubscriptionOverview {
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  monthlyTotalCNY: number;
  yearlyTotalCNY: number;
  totalSpentCNY: number;
  totalBillingCount: number;
  dueSoon: { sub: Subscription; days: number }[];
  nextUpcoming: { sub: Subscription; days: number } | null;
}

export function summarizeSubscriptions(
  subscriptions: Subscription[],
  rates: Record<CurrencyCode, number>,
  todayISO: string
): SubscriptionOverview {
  let activeCount = 0;
  let pausedCount = 0;
  let cancelledCount = 0;
  let monthlyTotalCNY = 0;
  let yearlyTotalCNY = 0;
  let totalSpentCNY = 0;
  let totalBillingCount = 0;
  const activeWithDays: { sub: Subscription; days: number }[] = [];

  for (const sub of subscriptions) {
    totalSpentCNY += spentCNY(sub, rates);
    totalBillingCount += Math.max(0, Math.round(sub.billingCount ?? 0));

    if (sub.status === "paused") {
      pausedCount += 1;
      continue;
    }
    if (sub.status === "cancelled") {
      cancelledCount += 1;
      continue;
    }
    activeCount += 1;
    monthlyTotalCNY += monthlyCNY(sub, rates);
    yearlyTotalCNY += yearlyCNY(sub, rates);
    if (isValidISODate(sub.nextBillingDate)) {
      activeWithDays.push({
        sub,
        days: daysUntilBilling(sub.nextBillingDate, todayISO),
      });
    }
  }

  activeWithDays.sort((a, b) => a.days - b.days);
  const dueSoon = activeWithDays.filter(
    ({ sub, days }) => days <= Math.max(7, sub.remindDaysBefore)
  );
  const nextUpcoming = activeWithDays[0] ?? null;

  return {
    activeCount,
    pausedCount,
    cancelledCount,
    monthlyTotalCNY,
    yearlyTotalCNY,
    totalSpentCNY,
    totalBillingCount,
    dueSoon,
    nextUpcoming,
  };
}

export function subscriptionTaskSourceKey(subId: string): string {
  return `sub:${subId}`;
}

export function buildAdvanceMinutesForSubscription(remindDaysBefore: number): number[] {
  if (remindDaysBefore >= 7) return [10080, 1440]; // 1周 + 1天
  if (remindDaysBefore >= 3) return [4320, 1440]; // 3天 + 1天
  if (remindDaysBefore >= 1) return [1440]; // 1天
  return [60]; // 1小时
}

export function buildSubscriptionTaskPayload(
  sub: Subscription,
  rates: Record<CurrencyCode, number>
): {
  title: string;
  notes: string;
  dueDate: string;
  dueTime: string;
  advanceMinutes: number[];
  flagged: boolean;
  sourceKey: string;
} {
  const original = formatMoney(sub.price, sub.currency);
  const cnyText =
    sub.currency === "CNY" ? "" : ` ≈ ${formatCNY(toCNY(sub.price, sub.currency, rates))}`;
  const cycleText = BILLING_CYCLES[sub.cycle]?.label ?? sub.cycle;
  const renewHint = sub.autoRenew ? "开启自动续费，如不需要请提前取消" : "需手动续费";
  const noteParts = [
    `订阅周期：${cycleText}（${original}${cnyText}）`,
    renewHint,
    sub.notes.trim(),
  ].filter(Boolean);

  return {
    title: `续费提醒：${sub.name} (${original}${cnyText})`,
    notes: noteParts.join(" · "),
    dueDate: sub.nextBillingDate,
    dueTime: "09:00",
    advanceMinutes: buildAdvanceMinutesForSubscription(sub.remindDaysBefore),
    flagged: sub.autoRenew,
    sourceKey: subscriptionTaskSourceKey(sub.id),
  };
}

function escapeICSText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatICSDate(iso: string): string {
  return iso.replace(/-/g, "");
}

function nextDayICS(iso: string): string {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + 1);
  return formatICSDate(formatDateISO(dt));
}

export function exportSubscriptionsICS(
  subscriptions: Subscription[],
  rates: Record<CurrencyCode, number>,
  now = new Date()
): string {
  const active = subscriptions.filter(
    (s) => s.status === "active" && isValidISODate(s.nextBillingDate)
  );
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DeskReminders//Subscription Radar//CN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:订阅续费提醒",
  ];

  for (const sub of active) {
    const original = formatMoney(sub.price, sub.currency);
    const cnyNote =
      sub.currency === "CNY" ? "" : `（约 ${formatCNY(toCNY(sub.price, sub.currency, rates))}）`;
    const summary = `续费提醒：${sub.name} ${original}`;
    const desc = [
      `分类：${SUBSCRIPTION_CATEGORIES[sub.category]?.label ?? "其他"}`,
      `金额：${original}${cnyNote} / ${BILLING_CYCLES[sub.cycle]?.label ?? sub.cycle}`,
      sub.autoRenew ? "状态：自动续费" : "状态：手动续费",
      sub.notes ? `备注：${sub.notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:desk-reminders-sub-${sub.id}@local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${formatICSDate(sub.nextBillingDate)}`);
    lines.push(`DTEND;VALUE=DATE:${nextDayICS(sub.nextBillingDate)}`);
    lines.push(`RRULE:${BILLING_CYCLES[sub.cycle]?.rrule ?? "FREQ=MONTHLY"}`);
    lines.push(`SUMMARY:${escapeICSText(summary)}`);
    lines.push(`DESCRIPTION:${escapeICSText(desc)}`);

    const triggerDays = Math.max(0, Math.round(sub.remindDaysBefore));
    lines.push("BEGIN:VALARM");
    lines.push("ACTION:DISPLAY");
    lines.push(`DESCRIPTION:${escapeICSText(summary)}`);
    lines.push(triggerDays > 0 ? `TRIGGER:-P${triggerDays}D` : "TRIGGER:PT0S");
    lines.push("END:VALARM");
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

function escapeCSVCell(val: string | number | boolean): string {
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSubscriptionsCSV(
  subscriptions: Subscription[],
  rates: Record<CurrencyCode, number>
): string {
  const headers = [
    "名称",
    "分类",
    "状态",
    "原价",
    "币种",
    "周期",
    "折合月均(CNY)",
    "折合年均(CNY)",
    "累计已支出(原币种)",
    "累计已支出(CNY)",
    "已扣期数",
    "下次扣费日",
    "自动续费",
    "提前提醒(天)",
    "备注",
  ];
  const statusMap: Record<SubscriptionStatus, string> = {
    active: "生效中",
    paused: "已暂停",
    cancelled: "已取消",
  };
  const rows = subscriptions.map((s) =>
    [
      s.name,
      SUBSCRIPTION_CATEGORIES[s.category]?.label ?? s.category,
      statusMap[s.status] ?? s.status,
      s.price,
      s.currency,
      BILLING_CYCLES[s.cycle]?.label ?? s.cycle,
      monthlyCNY(s, rates).toFixed(2),
      yearlyCNY(s, rates).toFixed(2),
      spentOriginal(s).toFixed(2),
      spentCNY(s, rates).toFixed(2),
      Math.max(0, Math.round(s.billingCount ?? 0)),
      s.nextBillingDate,
      s.autoRenew ? "是" : "否",
      s.remindDaysBefore,
      s.notes,
    ]
      .map(escapeCSVCell)
      .join(",")
  );
  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n") + "\r\n";
}

export function exportSubscriptionsJSON(
  subscriptions: Subscription[],
  exchangeRates?: Record<string, number>,
  exchangeRatesUpdatedAt?: number | null
): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      exchangeRates: exchangeRates ?? {},
      exchangeRatesUpdatedAt: exchangeRatesUpdatedAt ?? null,
      subscriptions,
    },
    null,
    2
  );
}

const VALID_CURRENCIES = new Set<string>(CURRENCIES.map((c) => c.code));
const VALID_CYCLES = new Set<string>(Object.keys(BILLING_CYCLES));
const VALID_CATEGORIES = new Set<string>(Object.keys(SUBSCRIPTION_CATEGORIES));
const VALID_STATUSES = new Set<string>(["active", "paused", "cancelled"]);

export function parseImportedSubscriptionsJSON(raw: string): {
  subscriptions: Subscription[];
  exchangeRates?: Record<string, number>;
  skipped: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("JSON 文件格式无效，请检查文件内容");
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).subscriptions)
    ? ((parsed as Record<string, unknown>).subscriptions as unknown[])
    : null;

  if (!list) {
    throw new Error("未在文件中找到订阅数据数组（subscriptions）");
  }

  const now = Date.now();
  const subscriptions: Subscription[] = [];
  let skipped = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") {
      skipped += 1;
      continue;
    }
    const r = item as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    const price = typeof r.price === "number" ? r.price : Number(r.price);
    const nextBillingDate = typeof r.nextBillingDate === "string" ? r.nextBillingDate.trim() : "";
    if (!name || !Number.isFinite(price) || price < 0 || !isValidISODate(nextBillingDate)) {
      skipped += 1;
      continue;
    }
    const currency: CurrencyCode =
      typeof r.currency === "string" && VALID_CURRENCIES.has(r.currency)
        ? (r.currency as CurrencyCode)
        : "CNY";
    const cycle: BillingCycle =
      typeof r.cycle === "string" && VALID_CYCLES.has(r.cycle)
        ? (r.cycle as BillingCycle)
        : "monthly";
    const category: SubscriptionCategory =
      typeof r.category === "string" && VALID_CATEGORIES.has(r.category)
        ? (r.category as SubscriptionCategory)
        : "other";
    const status: SubscriptionStatus =
      typeof r.status === "string" && VALID_STATUSES.has(r.status)
        ? (r.status as SubscriptionStatus)
        : "active";
    const color =
      typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color)
        ? r.color
        : SUBSCRIPTION_CATEGORIES[category].color;

    subscriptions.push({
      id: typeof r.id === "string" && r.id.trim() ? r.id.trim() : `sub-imp-${now}-${i}`,
      name,
      price,
      currency,
      cycle,
      nextBillingDate,
      billingAnchorDay:
        typeof r.billingAnchorDay === "number" && r.billingAnchorDay >= 1 && r.billingAnchorDay <= 31
          ? Math.round(r.billingAnchorDay)
          : parseISODate(nextBillingDate).getDate(),
      category,
      color,
      autoRenew: r.autoRenew !== false,
      remindDaysBefore:
        typeof r.remindDaysBefore === "number" && Number.isFinite(r.remindDaysBefore)
          ? Math.max(0, Math.min(30, Math.round(r.remindDaysBefore)))
          : 3,
      status,
      totalSpent:
        typeof r.totalSpent === "number" && Number.isFinite(r.totalSpent) && r.totalSpent >= 0
          ? Math.round(r.totalSpent * 100) / 100
          : 0,
      billingCount:
        typeof r.billingCount === "number" && Number.isFinite(r.billingCount) && r.billingCount >= 0
          ? Math.round(r.billingCount)
          : 0,
      notes: typeof r.notes === "string" ? r.notes.trim() : "",
      url: typeof r.url === "string" && r.url.trim() ? r.url.trim() : undefined,
      createdAt:
        typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? r.createdAt : now + i,
    });
  }

  let exchangeRates: Record<string, number> | undefined;
  if (
    parsed &&
    typeof parsed === "object" &&
    !Array.isArray(parsed) &&
    (parsed as Record<string, unknown>).exchangeRates &&
    typeof (parsed as Record<string, unknown>).exchangeRates === "object"
  ) {
    const rawRates = (parsed as Record<string, unknown>).exchangeRates as Record<string, unknown>;
    const validRates: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawRates)) {
      if (VALID_CURRENCIES.has(k) && k !== "CNY" && typeof v === "number" && Number.isFinite(v) && v > 0) {
        validRates[k] = v;
      }
    }
    if (Object.keys(validRates).length > 0) exchangeRates = validRates;
  }

  return { subscriptions, exchangeRates, skipped };
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

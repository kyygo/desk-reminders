import { formatDateISO } from "./dateUtils.ts";
import {
  CURRENCIES,
  isValidISODate,
  toCNY,
} from "./subscriptions.ts";
import type {
  CurrencyCode,
  LedgerCategory,
  LedgerEntry,
  LedgerType,
} from "../types/todo.ts";

export interface LedgerCategoryMeta {
  id: LedgerCategory;
  type: LedgerType;
  label: string;
  color: string;
  keywords: readonly string[];
}

export const EXPENSE_CATEGORIES: readonly LedgerCategoryMeta[] = [
  {
    id: "food",
    type: "expense",
    label: "餐饮美食",
    color: "#FF9500",
    keywords: ["饭", "餐", "外卖", "奶茶", "咖啡", "火锅", "烧烤", "吃", "面", "粉", "粥", "早餐", "午饭", "午餐", "晚饭", "晚餐", "夜宵", "零食", "水果", "饮料", "星巴克", "瑞幸", "肯德基", "麦当劳", "食堂"],
  },
  {
    id: "transport",
    type: "expense",
    label: "交通出行",
    color: "#007AFF",
    keywords: ["打车", "滴滴", "地铁", "公交", "高铁", "火车", "机票", "加油", "停车", "高速", "单车", "骑车", "出行", "车费", "船票", "过路费"],
  },
  {
    id: "shopping",
    type: "expense",
    label: "购物消费",
    color: "#FF2D55",
    keywords: ["淘宝", "京东", "拼多多", "网购", "衣服", "鞋", "数码", "耳机", "键盘", "手机", "电脑", "快递", "购物", "饰品", "包", "护肤", "化妆", "下单"],
  },
  {
    id: "daily",
    type: "expense",
    label: "日用百货",
    color: "#30B0C7",
    keywords: ["超市", "便利店", "纸巾", "洗发", "牙膏", "洗衣", "日用", "生活", "理发", "剪头", "水", "干洗", "杂货"],
  },
  {
    id: "entertainment",
    type: "expense",
    label: "休闲娱乐",
    color: "#AF52DE",
    keywords: ["电影", "游戏", "steam", "演出", "演唱会", "ktv", "桌游", "门票", "旅游", "玩", "聚会", "酒吧", "剧本杀", "展览"],
  },
  {
    id: "study",
    type: "expense",
    label: "学习提升",
    color: "#5856D6",
    keywords: ["书", "课", "学费", "考试", "报名", "资料", "打印", "文具", "培训", "学习", "教程"],
  },
  {
    id: "medical",
    type: "expense",
    label: "医疗健康",
    color: "#FF3B30",
    keywords: ["药", "医院", "看病", "挂号", "体检", "牙科", "健身", "羽毛球", "游泳", "运动", "医疗"],
  },
  {
    id: "housing",
    type: "expense",
    label: "居住水电",
    color: "#EAB308",
    keywords: ["房租", "水费", "电费", "燃气", "物业", "宽带", "话费", "网费", "维修", "家政", "供暖"],
  },
  {
    id: "subscription",
    type: "expense",
    label: "订阅服务",
    color: "#6366F1",
    keywords: ["会员", "订阅", "续费", "vip", "icloud", "chatgpt", "claude", "copilot", "spotify", "netflix", "域名", "服务器"],
  },
  {
    id: "other",
    type: "expense",
    label: "其他支出",
    color: "#71717A",
    keywords: [],
  },
] as const;

export const INCOME_CATEGORIES: readonly LedgerCategoryMeta[] = [
  {
    id: "salary",
    type: "income",
    label: "工资薪酬",
    color: "#34C759",
    keywords: ["工资", "薪水", "发薪", "月薪", "奖金", "年终奖", "补贴", "津贴", "绩效", "助研", "奖学金"],
  },
  {
    id: "side",
    type: "income",
    label: "兼职副业",
    color: "#10B981",
    keywords: ["兼职", "外包", "私活", "稿费", "副业", "咨询", "接单", "家教", "劳务"],
  },
  {
    id: "reimburse",
    type: "income",
    label: "报销退款",
    color: "#30B0C7",
    keywords: ["报销", "退款", "退货", "返现", "赔付", "差旅"],
  },
  {
    id: "invest",
    type: "income",
    label: "理财收益",
    color: "#007AFF",
    keywords: ["利息", "分红", "理财", "基金", "股票", "收益"],
  },
  {
    id: "gift",
    type: "income",
    label: "红包礼金",
    color: "#FF9500",
    keywords: ["红包", "转账", "礼金", "压岁钱", "赞助"],
  },
  {
    id: "other_income",
    type: "income",
    label: "其他收入",
    color: "#71717A",
    keywords: [],
  },
] as const;

export const ALL_LEDGER_CATEGORIES: Record<LedgerCategory, LedgerCategoryMeta> = [
  ...EXPENSE_CATEGORIES,
  ...INCOME_CATEGORIES,
].reduce((acc, item) => {
  acc[item.id] = item;
  return acc;
}, {} as Record<LedgerCategory, LedgerCategoryMeta>);

export function getLedgerCategories(type: LedgerType): readonly LedgerCategoryMeta[] {
  return type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

export function getLedgerCategoryMeta(category: LedgerCategory): LedgerCategoryMeta {
  return ALL_LEDGER_CATEGORIES[category] ?? ALL_LEDGER_CATEGORIES.other;
}

export function guessLedgerCategory(text: string, type: LedgerType): LedgerCategory {
  const lower = text.toLowerCase();
  const list = getLedgerCategories(type);
  let bestId: LedgerCategory | null = null;
  let bestLen = 0;
  for (const cat of list) {
    for (const kw of cat.keywords) {
      if (lower.includes(kw) && kw.length > bestLen) {
        bestLen = kw.length;
        bestId = cat.id;
      }
    }
  }
  return bestId ?? (type === "income" ? "other_income" : "other");
}

export function matchLedgerCategoryByTag(
  tagText: string,
  type?: LedgerType
): { category: LedgerCategory; type: LedgerType } | null {
  const clean = tagText.trim().toLowerCase();
  if (!clean) return null;
  const pool = type ? getLedgerCategories(type) : [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
  for (const cat of pool) {
    if (
      cat.label.toLowerCase() === clean ||
      cat.label.toLowerCase().startsWith(clean) ||
      cat.id === clean
    ) {
      return { category: cat.id, type: cat.type };
    }
  }
  return null;
}

export function entryCNY(
  entry: Pick<LedgerEntry, "amount" | "currency">,
  rates: Record<CurrencyCode, number>
): number {
  return toCNY(entry.amount, entry.currency, rates);
}

export interface DayLedgerBucket {
  iso: string;
  entries: LedgerEntry[];
  expenseCNY: number;
  incomeCNY: number;
}

export interface MonthLedgerSummary {
  year: number;
  monthIndex: number;
  expenseCNY: number;
  incomeCNY: number;
  balanceCNY: number;
  subscriptionExpenseCNY: number;
  dailyExpenseCNY: number;
  count: number;
  expenseCount: number;
  incomeCount: number;
  budget: number | null;
  budgetRemaining: number | null;
  budgetUsagePct: number;
  byDate: Record<string, DayLedgerBucket>;
  dailyBars: { day: number; iso: string; expenseCNY: number; incomeCNY: number }[];
}

export function summarizeMonthLedger(
  entries: LedgerEntry[],
  year: number,
  monthIndex: number,
  rates: Record<CurrencyCode, number>,
  monthlyBudget?: number | null
): MonthLedgerSummary {
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}-`;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  let expenseCNY = 0;
  let incomeCNY = 0;
  let subscriptionExpenseCNY = 0;
  let expenseCount = 0;
  let incomeCount = 0;
  const byDate: Record<string, DayLedgerBucket> = {};

  for (const entry of entries) {
    if (!entry.date.startsWith(prefix)) continue;
    const cny = entryCNY(entry, rates);
    if (!byDate[entry.date]) {
      byDate[entry.date] = { iso: entry.date, entries: [], expenseCNY: 0, incomeCNY: 0 };
    }
    byDate[entry.date].entries.push(entry);
    if (entry.type === "income") {
      incomeCNY += cny;
      incomeCount += 1;
      byDate[entry.date].incomeCNY += cny;
    } else {
      expenseCNY += cny;
      expenseCount += 1;
      byDate[entry.date].expenseCNY += cny;
      if (entry.category === "subscription" || entry.subscriptionId) {
        subscriptionExpenseCNY += cny;
      }
    }
  }

  for (const bucket of Object.values(byDate)) {
    bucket.entries.sort((a, b) => b.createdAt - a.createdAt);
  }

  const dailyBars = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const iso = formatDateISO(new Date(year, monthIndex, day));
    const bucket = byDate[iso];
    return {
      day,
      iso,
      expenseCNY: bucket?.expenseCNY ?? 0,
      incomeCNY: bucket?.incomeCNY ?? 0,
    };
  });

  const validBudget =
    typeof monthlyBudget === "number" && Number.isFinite(monthlyBudget) && monthlyBudget > 0
      ? monthlyBudget
      : null;

  return {
    year,
    monthIndex,
    expenseCNY,
    incomeCNY,
    balanceCNY: incomeCNY - expenseCNY,
    subscriptionExpenseCNY,
    dailyExpenseCNY: Math.max(0, expenseCNY - subscriptionExpenseCNY),
    count: expenseCount + incomeCount,
    expenseCount,
    incomeCount,
    budget: validBudget,
    budgetRemaining: validBudget !== null ? validBudget - expenseCNY : null,
    budgetUsagePct: validBudget !== null ? (expenseCNY / validBudget) * 100 : 0,
    byDate,
    dailyBars,
  };
}

export interface LedgerCategoryBreakdown {
  category: LedgerCategory;
  label: string;
  color: string;
  count: number;
  totalCNY: number;
  share: number;
}

export function summarizeLedgerByCategory(
  entries: LedgerEntry[],
  year: number,
  monthIndex: number,
  type: LedgerType,
  rates: Record<CurrencyCode, number>
): LedgerCategoryBreakdown[] {
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}-`;
  const map = new Map<LedgerCategory, { count: number; total: number }>();
  let grandTotal = 0;

  for (const entry of entries) {
    if (!entry.date.startsWith(prefix) || entry.type !== type) continue;
    const cny = entryCNY(entry, rates);
    grandTotal += cny;
    const cur = map.get(entry.category) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += cny;
    map.set(entry.category, cur);
  }

  return [...map.entries()]
    .map(([category, data]) => {
      const meta = getLedgerCategoryMeta(category);
      return {
        category,
        label: meta.label,
        color: meta.color,
        count: data.count,
        totalCNY: data.total,
        share: grandTotal > 0 ? (data.total / grandTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.totalCNY - a.totalCNY);
}

export function groupEntriesByDate(
  entries: LedgerEntry[],
  rates: Record<CurrencyCode, number>
): DayLedgerBucket[] {
  const map = new Map<string, DayLedgerBucket>();
  for (const entry of entries) {
    let bucket = map.get(entry.date);
    if (!bucket) {
      bucket = { iso: entry.date, entries: [], expenseCNY: 0, incomeCNY: 0 };
      map.set(entry.date, bucket);
    }
    bucket.entries.push(entry);
    const cny = entryCNY(entry, rates);
    if (entry.type === "income") bucket.incomeCNY += cny;
    else bucket.expenseCNY += cny;
  }
  return [...map.values()]
    .map((b) => ({
      ...b,
      entries: [...b.entries].sort((a, b2) => b2.createdAt - a.createdAt),
    }))
    .sort((a, b) => b.iso.localeCompare(a.iso));
}

function escapeCSVCell(val: string | number): string {
  const str = String(val);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function exportLedgerCSV(
  entries: LedgerEntry[],
  rates: Record<CurrencyCode, number>
): string {
  const headers = [
    "日期",
    "类型",
    "项目",
    "分类",
    "原金额",
    "币种",
    "折合人民币(CNY)",
    "备注",
  ];
  const sorted = [...entries].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );
  const rows = sorted.map((e) =>
    [
      e.date,
      e.type === "income" ? "收入" : "支出",
      e.title,
      getLedgerCategoryMeta(e.category).label,
      e.amount.toFixed(2),
      e.currency,
      entryCNY(e, rates).toFixed(2),
      e.notes,
    ]
      .map(escapeCSVCell)
      .join(",")
  );
  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n") + "\r\n";
}

export function exportLedgerJSON(
  entries: LedgerEntry[],
  monthlyBudget?: number | null
): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      monthlyBudget: monthlyBudget ?? null,
      ledger: entries,
    },
    null,
    2
  );
}

const VALID_CURRENCIES = new Set<string>(CURRENCIES.map((c) => c.code));
const VALID_CATEGORIES = new Set<string>(Object.keys(ALL_LEDGER_CATEGORIES));

export function parseImportedLedgerJSON(raw: string): {
  entries: LedgerEntry[];
  monthlyBudget?: number | null;
  skipped: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("JSON 文件格式无效");
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).ledger)
    ? ((parsed as Record<string, unknown>).ledger as unknown[])
    : null;
  if (!list) {
    throw new Error("未找到记账记录数组（ledger）");
  }

  const now = Date.now();
  const entries: LedgerEntry[] = [];
  let skipped = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") {
      skipped += 1;
      continue;
    }
    const r = item as Record<string, unknown>;
    const title = typeof r.title === "string" ? r.title.trim() : "";
    const amount = typeof r.amount === "number" ? r.amount : Number(r.amount);
    const date = typeof r.date === "string" ? r.date.trim() : "";
    if (!title || !Number.isFinite(amount) || amount < 0 || !isValidISODate(date)) {
      skipped += 1;
      continue;
    }
    const type: LedgerType = r.type === "income" ? "income" : "expense";
    const currency: CurrencyCode =
      typeof r.currency === "string" && VALID_CURRENCIES.has(r.currency)
        ? (r.currency as CurrencyCode)
        : "CNY";
    const category: LedgerCategory =
      typeof r.category === "string" && VALID_CATEGORIES.has(r.category)
        ? (r.category as LedgerCategory)
        : guessLedgerCategory(title, type);

    entries.push({
      id: typeof r.id === "string" && r.id.trim() ? r.id.trim() : `ledger-imp-${now}-${i}`,
      type,
      amount: Math.round(amount * 100) / 100,
      currency,
      category,
      title,
      date,
      notes: typeof r.notes === "string" ? r.notes.trim() : "",
      subscriptionId: typeof r.subscriptionId === "string" ? r.subscriptionId : null,
      createdAt:
        typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? r.createdAt : now + i,
    });
  }

  let monthlyBudget: number | null | undefined;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const b = (parsed as Record<string, unknown>).monthlyBudget;
    if (typeof b === "number" && Number.isFinite(b) && b > 0) {
      monthlyBudget = b;
    }
  }

  return { entries, monthlyBudget, skipped };
}

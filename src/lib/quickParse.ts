import { formatDateISO } from "./dateUtils.ts";
import { guessLedgerCategory, matchLedgerCategoryByTag } from "./ledger.ts";
import { SUBSCRIPTION_CATEGORIES, SUBSCRIPTION_PRESETS } from "./subscriptions.ts";
import type {
  BillingCycle,
  CurrencyCode,
  LedgerCategory,
  LedgerType,
  ReminderList,
  ReminderTask,
  RepeatRule,
  SubscriptionCategory,
} from "../types/todo.ts";

export interface QuickDraft {
  title: string;
  dueDate?: string;
  dueTime?: string;
  priority?: ReminderTask["priority"];
  listId?: string;
  repeat?: RepeatRule;
  advanceMinutes?: number[];
}

export type QuickCaptureMode = "task" | "ledger" | "subscription";

export interface QuickLedgerDraft {
  type: LedgerType;
  amount: number | null;
  currency: CurrencyCode;
  category: LedgerCategory;
  title: string;
  date: string;
  recognized: boolean;
}

export interface QuickSubscriptionDraft {
  name: string;
  price: number | null;
  currency: CurrencyCode;
  cycle: BillingCycle;
  nextBillingDate: string;
  category: SubscriptionCategory;
  color: string;
  remindDaysBefore: number;
  recognized: boolean;
}

function offsetDay(from: Date, days: number) {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
}

function numberValue(text: string): number {
  if (/^\d+$/.test(text)) return Number(text);
  const digits = text.replace(/两/g, "二").replace(/〇/g, "零");
  const digit = (char: string) => "零一二三四五六七八九".indexOf(char);
  if (digits.length === 1 && digits !== "十") return digit(digits);
  if (/^零[一二三四五六七八九]$/.test(digits)) return digit(digits[1]);
  const tens = /^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(digits);
  if (!tens) return NaN;
  return (tens[1] ? digit(tens[1]) : 1) * 10 + (tens[2] ? digit(tens[2]) : 0);
}

function clockText(hour: number, minute: number) {
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

function readClock(text: string, periodHint?: string) {
  const match = /^(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|夜里|早|晚)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})(?:[:：](\d{2})(?![\d:：])|[点时](半|一刻|三刻|整|\d{1,2}分?|[零〇一二两三四五六七八九十]{1,3}分)?(?!\d))/.exec(text);
  if (!match) return null;
  const period = match[1] ?? periodHint;
  if (!period && text.startsWith("一点点")) return null;
  let hour = numberValue(match[2]);
  const unit = match[3] ?? match[4] ?? "整";
  const minute = unit === "半" ? 30 : unit === "一刻" ? 15 : unit === "三刻" ? 45
    : unit === "整" ? 0 : numberValue(unit.replace(/分$/, ""));
  if (!(hour >= 0 && hour < 24 && minute >= 0 && minute < 60)) return null;
  let nextDay = false;
  if (period) {
    if (hour > 12 || (hour === 0 && period !== "凌晨")) return null;
    if (/^(下午|傍晚|晚|晚上|夜里)$/.test(period)) {
      if (hour < 12) hour += 12;
      else if (period !== "下午") {
        hour = 0;
        nextDay = true;
      }
    } else if (period === "中午" && hour < 11) hour += 12;
    else if (period === "凌晨" && hour === 12) hour = 0;
  }
  return { length: match[0].length, dueTime: clockText(hour, minute), nextDay };
}

// An omitted year or month means the next real occurrence, including leap days.
function calendarDate(now: Date, year: number | null, month: number | null, day: number) {
  if (year !== null && (!Number.isInteger(year) || year < 1000)) return null;
  if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const first = offsetDay(now, 0);
  for (let i = 0; i <= (year ? 0 : month ? 8 : 2); i++) {
    const base = month
      ? new Date(year ?? now.getFullYear() + i, month - 1, 1)
      : new Date(now.getFullYear(), now.getMonth() + i, 1);
    base.setDate(day);
    if (base.getDate() === day && (year || base >= first)) return base;
  }
  return null;
}

// Limit numeral conversion to a date prefix. Leave the original task text intact.
const monthPrefix = /^(?:(\d{4}|[零〇一二三四五六七八九]{4})年\s*)?(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})月\s*/;
const dayPrefix = /^(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})([日号])/;

function readCalendarPrefix(text: string, now: Date) {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(text);
  if (iso) {
    const date = calendarDate(now, Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return date && { date, length: iso[0].length, monthly: false };
  }

  const month = monthPrefix.exec(text);
  const relative = /^(每个?月|本月|这个?月|下个?月)\s*/.exec(text);
  const monthly = relative?.[1].startsWith("每") ?? false;
  const prefix = month?.[0] ?? relative?.[0] ?? "";
  const tail = text.slice(prefix.length);
  const token = dayPrefix.exec(tail);
  if (!token && !monthly) return null;
  const length = prefix.length + (token?.[0].length ?? 0);
  if (!prefix && token) {
    const after = text.slice(length);
    // Common numbered objects and durations, e.g. 五号线, 二号楼, 一日游.
    if (token[2] === "号" && /^(?:线|楼|车厢|车站|门|口|桌|房|机|航站楼|选手|队员|电池|字体|馆|厅|窗口|教室|公路|仓库|球衣)/.test(after)) return null;
    if (token[2] === "日" && /^(?:游|内|后|前|起|以来|之|三餐|一夜|两夜|一次|记)/.test(after)) return null;
  }

  let year: number | null = null;
  let monthNumber: number | null = null;
  if (month) {
    if (month[1]) year = Number(month[1].replace(/[零〇一二三四五六七八九]/g, ch => String(numberValue(ch))));
    monthNumber = numberValue(month[2]);
  } else if (relative && !monthly) {
    const base = new Date(now.getFullYear(), now.getMonth() + (relative[1].startsWith("下") ? 1 : 0), 1);
    year = base.getFullYear();
    monthNumber = base.getMonth() + 1;
  }
  const day = token ? numberValue(token[1]) : now.getDate();
  const date = calendarDate(now, year, monthNumber, day);
  return date && { date, length, monthly };
}

function parseSchedule(text: string, now: Date) {
  const relative = /^(\d{1,4}|半|[一二两三四五六七八九十]{1,3})(分钟|小时|天)后/.exec(text);
  if (relative) {
    const count = relative[1] === "半" ? 0.5 : numberValue(relative[1]);
    if (!(count > 0) || (count === 0.5 && relative[2] !== "小时")) return null;
    if (relative[2] === "天") {
      const rest = text.slice(relative[0].length).trimStart();
      const clock = readClock(rest);
      return {
        title: rest.slice(clock?.length ?? 0).trim(),
        dueDate: formatDateISO(offsetDay(now, count + (clock?.nextDay ? 1 : 0))),
        dueTime: clock?.dueTime,
      };
    }
    const due = new Date(now.getTime() + count * (relative[2] === "分钟" ? 60_000 : 3_600_000));
    return {
      title: text.slice(relative[0].length).trim(),
      dueDate: formatDateISO(due),
      dueTime: clockText(due.getHours(), due.getMinutes()),
    };
  }

  let rest = text;
  let day = offsetDay(now, 0);
  let repeat: RepeatRule | undefined;
  let periodHint: string | undefined;
  // Only roll implicit dates forward if the chosen time has already passed.
  let roll = 1;
  const workday = /^(?:每个?工作日|工作日(?!程|志|记)|每天|每日)(?!的)/.exec(rest);
  const week = /^(每|下下|下|本|这)?(?:周|星期|礼拜)([一二三四五六日天])?/.exec(rest);
  const simple = /^(大后天|后天|明天|今天|[今明][早晚])/.exec(rest);
  const date = readCalendarPrefix(rest, now);
  if (workday) {
    repeat = workday[0].includes("工作日") ? "weekdays" : "daily";
    rest = rest.slice(workday[0].length);
  } else if (week && (week[2] || week[1] === "每")) {
    const current = (now.getDay() + 6) % 7;
    const target = week[2] ? "一二三四五六日天".indexOf(week[2]) : current;
    let days = Math.min(target, 6) - current;
    if (week[1] === "每") repeat = "weekly";
    if (week[1] === "下" || week[1] === "下下") days += week[1].length * 7;
    if (days < 0 && (!week[1] || repeat)) days += 7;
    day = offsetDay(now, days);
    roll = !week[1] || repeat ? 7 : 0;
    rest = rest.slice(week[0].length);
    if (/^(?:末|[、和至到,，][一二三四五六日天周])/.test(rest)) return null;
  } else if (simple) {
    const token = simple[0];
    day = offsetDay(now, token.startsWith("今") ? 0 : token.startsWith("明") ? 1 : token === "后天" ? 2 : 3);
    if (/[早晚]$/.test(token)) periodHint = token[1];
    roll = 0;
    rest = rest.slice(token.length);
  } else if (date) {
    day = date.date;
    if (date.monthly) repeat = "monthly";
    else roll = 0;
    rest = rest.slice(date.length);
  }

  const hasDate = rest !== text;
  rest = rest.trimStart();
  const clock = readClock(rest, periodHint);
  if (!clock && (!hasDate || periodHint || /^(?:上午|下午|晚上|早上|中午)?\s*\d+[:：点时]/.test(rest))) return null;
  if (clock) {
    rest = rest.slice(clock.length);
    if (clock.nextDay) {
      day = offsetDay(day, 1);
    } else if (roll && formatDateISO(day) === formatDateISO(now) && clock.dueTime < clockText(now.getHours(), now.getMinutes())) {
      day = repeat === "monthly"
        ? calendarDate(offsetDay(day, 1), null, null, day.getDate())!
        : offsetDay(day, roll);
    }
  }
  if (repeat === "weekdays") {
    while (day.getDay() === 0 || day.getDay() === 6) day = offsetDay(day, 1);
  }
  return {
    title: rest.replace(/^(?:之前|前(?=\s))?[\s,，]*/, "").trim(),
    dueDate: formatDateISO(day),
    dueTime: clock?.dueTime,
    repeat,
  };
}

// Parse only a leading phrase or a standalone trailing schedule. Ambiguous list
// names, unknown tags, ordinary exclamation marks and metadata-only titles survive.
export function parseQuickTask(
  input: string,
  lists: Pick<ReminderList, "id" | "name">[],
  now = new Date()
): QuickDraft {
  const original = input.trim();
  const draft: QuickDraft = { title: original };

  // Extract optional advance reminder phrases like "提前1小时", "提前30分钟", "提前1天", "提前1周"
  const advanceMatches: number[] = [];
  const advanceRe = /(?:^|\s)提前\s*(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(分钟|小时|天|周|星期)(?=\s|$)/g;
  const standardAdvances = [10, 30, 60, 180, 1440, 4320, 10080];
  draft.title = original
    .replace(advanceRe, (full, rawNum: string, unit: string) => {
      const n = numberValue(rawNum);
      if (!Number.isFinite(n) || n <= 0) return full;
      const mins =
        unit === "分钟" ? n : unit === "小时" ? n * 60 : unit === "天" ? n * 1440 : n * 10080;
      if (!standardAdvances.includes(mins)) return full;
      if (!advanceMatches.includes(mins)) advanceMatches.push(mins);
      return "";
    })
    .trim();
  if (advanceMatches.length > 0) {
    draft.advanceMinutes = [...advanceMatches].sort((a, b) => b - a);
  }

  draft.title = draft.title.replace(/(?:^|\s)[!！]{1,3}(?=\s|$)/, (mark) => {
    draft.priority = mark.trim().length as ReminderTask["priority"];
    return "";
  }).trim();

  const candidates = draft.title.includes("#")
    ? [...lists].sort((a, b) => b.name.length - a.name.length) : [];
  for (const list of candidates) {
    if (!list.name) continue;
    const tag = "#" + list.name;
    const start = draft.title.indexOf(tag);
    const end = start + tag.length;
    if (start < 0 || (start && !/\s/.test(draft.title[start - 1])) ||
        (end < draft.title.length && !/\s/.test(draft.title[end]))) continue;
    if (lists.some((other) => other.id !== list.id && other.name === list.name)) break;
    draft.title = (draft.title.slice(0, start).trimEnd() + " " + draft.title.slice(end).trimStart()).trim();
    draft.listId = list.id;
    break;
  }

  const schedule = parseSchedule(draft.title, now);
  if (schedule) {
    Object.assign(draft, schedule);
  } else if (/\s/.test(draft.title)) {
    // Accept both “报告 明天 09:30” and “完成 初稿 明天”, retaining spaces in the title.
    const tokens = Array.from(draft.title.matchAll(/\S+/g));
    for (const token of tokens.slice(Math.max(1, tokens.length - 2))) {
      const suffix = parseSchedule(draft.title.slice(token.index), now);
      if (suffix?.title !== "") continue;
      Object.assign(draft, suffix, { title: draft.title.slice(0, token.index).trimEnd() });
      break;
    }
  }
  return draft.title ? draft : { title: original };
}

export function detectQuickCommand(input: string): {
  mode: QuickCaptureMode;
  defaultLedgerType?: LedgerType;
  body: string;
  explicit: boolean;
} {
  const trimmed = input.trimStart();
  const payMatch = /^\/(pay|expense|spend|记账|支出|花|账)(?:\s+|$)/i.exec(trimmed);
  if (payMatch) {
    return {
      mode: "ledger",
      defaultLedgerType: "expense",
      body: trimmed.slice(payMatch[0].length),
      explicit: true,
    };
  }
  const incMatch = /^\/(in|inc|income|收入|收|赚)(?:\s+|$)/i.exec(trimmed);
  if (incMatch) {
    return {
      mode: "ledger",
      defaultLedgerType: "income",
      body: trimmed.slice(incMatch[0].length),
      explicit: true,
    };
  }
  const subMatch = /^\/(sub|subscription|订阅|续费)(?:\s+|$)/i.exec(trimmed);
  if (subMatch) {
    return {
      mode: "subscription",
      body: trimmed.slice(subMatch[0].length),
      explicit: true,
    };
  }
  return { mode: "task", body: input, explicit: false };
}

function parseCurrencyToken(
  prefix?: string,
  suffix?: string
): CurrencyCode {
  const p = (prefix ?? "").toUpperCase();
  const s = (suffix ?? "").toUpperCase();
  if (p === "HK$" || s === "HKD" || s === "港币" || s === "港元") return "HKD";
  if (p === "NT$" || s === "TWD" || s === "新台币" || s === "台币") return "TWD";
  if (p === "$" || p === "US$" || s === "USD" || s === "美元" || s === "美金" || s === "刀") return "USD";
  if (p === "€" || s === "EUR" || s === "欧元") return "EUR";
  if (p === "£" || s === "GBP" || s === "英镑") return "GBP";
  if (s === "JPY" || s === "日元") return "JPY";
  return "CNY";
}

function extractMoneyAmount(text: string): {
  amount: number;
  currency: CurrencyCode;
  sign: "+" | "-" | "";
  rest: string;
} | null {
  // Match amounts with currency prefix/suffix or standalone numbers like "35", "28.5元", "$20", "+12000", "20美元"
  const re =
    /(?:^|\s)([+-])?(HK\$|NT\$|US\$|¥|￥|\$|€|£)?\s*(\d+(?:\.\d{1,2})?)\s*(CNY|USD|HKD|EUR|JPY|GBP|TWD|人民币|美元|美金|刀|港币|港元|欧元|日元|英镑|新台币|台币|元|块)?(?=\s|$)/gi;
  let match: RegExpExecArray | null;
  let best: {
    index: number;
    length: number;
    amount: number;
    currency: CurrencyCode;
    sign: "+" | "-" | "";
    scored: number;
  } | null = null;

  while ((match = re.exec(text)) !== null) {
    const num = Number(match[3]);
    if (!Number.isFinite(num) || num < 0) continue;
    const hasCurrency = Boolean(match[2] || match[4]);
    const hasSign = Boolean(match[1]);
    // Skip bare numbers that look like years (2020..2099) when no currency/sign attached
    if (!hasCurrency && !hasSign && num >= 2000 && num <= 2099 && Number.isInteger(num)) {
      continue;
    }
    const score = (hasCurrency ? 3 : 0) + (hasSign ? 2 : 0) + 1;
    if (!best || score >= best.scored) {
      best = {
        index: match.index,
        length: match[0].length,
        amount: Math.round(num * 100) / 100,
        currency: parseCurrencyToken(match[2], match[4]),
        sign: (match[1] as "+" | "-" | undefined) ?? "",
        scored: score,
      };
    }
  }

  if (!best) return null;
  const before = text.slice(0, best.index).trimEnd();
  const after = text.slice(best.index + best.length).trimStart();
  const rest = [before, after].filter(Boolean).join(" ").trim();
  return {
    amount: best.amount,
    currency: best.currency,
    sign: best.sign,
    rest,
  };
}

function extractRelativeDateForLedger(text: string, now: Date): {
  date: string;
  rest: string;
  matched: boolean;
} {
  const today = formatDateISO(now);
  // Check ISO date YYYY-MM-DD
  const iso = /(?:^|\s)(\d{4}-\d{1,2}-\d{1,2})(?=\s|$)/.exec(text);
  if (iso) {
    const [y, m, d] = iso[1].split("-").map(Number);
    const dt = calendarDate(now, y, m, d);
    if (dt) {
      const rest = (text.slice(0, iso.index).trimEnd() + " " + text.slice(iso.index + iso[0].length).trimStart()).trim();
      return { date: formatDateISO(dt), rest, matched: true };
    }
  }
  // Check 昨天 / 前天 / 今天 / 明天
  const rel = /(?:^|\s)(前天|昨天|今天|明天)(?=\s|$)/.exec(text);
  if (rel) {
    const delta = rel[1] === "前天" ? -2 : rel[1] === "昨天" ? -1 : rel[1] === "明天" ? 1 : 0;
    const rest = (text.slice(0, rel.index).trimEnd() + " " + text.slice(rel.index + rel[0].length).trimStart()).trim();
    return { date: formatDateISO(offsetDay(now, delta)), rest, matched: true };
  }
  // Check M月D日 / M月D号 (prefer past or today in current year for ledger)
  const md = /(?:^|\s)(\d{1,2})月(\d{1,2})[日号](?=\s|$)/.exec(text);
  if (md) {
    const m = Number(md[1]);
    const d = Number(md[2]);
    const candidate = new Date(now.getFullYear(), m - 1, d);
    if (candidate.getMonth() === m - 1 && candidate.getDate() === d) {
      const rest = (text.slice(0, md.index).trimEnd() + " " + text.slice(md.index + md[0].length).trimStart()).trim();
      return { date: formatDateISO(candidate), rest, matched: true };
    }
  }
  return { date: today, rest: text, matched: false };
}

export function parseQuickLedger(
  input: string,
  now = new Date(),
  defaultType: LedgerType = "expense"
): QuickLedgerDraft {
  const today = formatDateISO(now);
  let text = input.trim();
  let type: LedgerType = defaultType;
  let explicitCategory: LedgerCategory | null = null;

  // Check explicit #category tag
  text = text
    .replace(/(?:^|\s)#([^\s#]+)(?=\s|$)/, (full, tag: string) => {
      const matched = matchLedgerCategoryByTag(tag);
      if (!matched) return full;
      explicitCategory = matched.category;
      type = matched.type;
      return "";
    })
    .trim();

  // Extract date first so "1月2号" doesn't collide with amounts
  const dateRes = extractRelativeDateForLedger(text, now);
  text = dateRes.rest;

  // Extract amount & currency (also handle attached suffix like "午饭35" or "午饭35.5元")
  let money = extractMoneyAmount(text);
  if (!money) {
    const attached = /^(.+?)(HK\$|NT\$|US\$|¥|￥|\$|€|£)?(\d+(?:\.\d{1,2})?)\s*(CNY|USD|HKD|EUR|JPY|GBP|TWD|人民币|美元|美金|刀|港币|港元|欧元|日元|英镑|新台币|台币|元|块)?$/i.exec(
      text
    );
    if (attached && attached[1].trim()) {
      const num = Number(attached[3]);
      if (Number.isFinite(num) && num >= 0) {
        money = {
          amount: Math.round(num * 100) / 100,
          currency: parseCurrencyToken(attached[2], attached[4]),
          sign: "",
          rest: attached[1].trim(),
        };
      }
    }
  }

  let amount: number | null = null;
  let currency: CurrencyCode = "CNY";
  if (money) {
    amount = money.amount;
    currency = money.currency;
    text = money.rest;
    if (money.sign === "+") type = "income";
    else if (money.sign === "-") type = "expense";
  }

  // Infer income from obvious keywords when user didn't force "-"
  if (!explicitCategory && money?.sign !== "-" && defaultType === "expense") {
    if (/(?:工资|发薪|奖金|报销|兼职收入|分红|红包收入)/.test(text)) {
      type = "income";
    }
  }

  const category = explicitCategory ?? guessLedgerCategory(text, type);
  const title = text.trim() || (amount !== null ? (type === "income" ? "收入" : "日常支出") : "");

  return {
    type,
    amount,
    currency,
    category,
    title,
    date: dateRes.date || today,
    recognized: amount !== null && title.length > 0,
  };
}

export function parseQuickSubscription(
  input: string,
  now = new Date()
): QuickSubscriptionDraft {
  const today = formatDateISO(now);
  let text = input.trim();
  let cycle: BillingCycle = "monthly";
  let nextBillingDate = today;
  let dateFound = false;

  // Detect cycle + optional anchor day (e.g. "每月5号", "每年3月15日", "每季", "每半年", "每周")
  const yearlyDate = /(?:^|\s)(?:每年|年付)\s*(?:(\d{1,2})月\s*(\d{1,2})[日号]?)?(?=\s|$)/.exec(text);
  const semiMatch = /(?:^|\s)(?:每半年|半年付)(?:\s*(\d{1,2})[日号])?(?=\s|$)/.exec(text);
  const quarterMatch = /(?:^|\s)(?:每季度?|季付)(?:\s*(\d{1,2})[日号])?(?=\s|$)/.exec(text);
  const monthlyMatch = /(?:^|\s)(?:每个?月|月付)\s*(?:(\d{1,2}|[一二三四五六七八九十]{1,3})[日号])?(?=\s|$)/.exec(text);
  const weeklyMatch = /(?:^|\s)(?:每周|每星期|周付)(?=\s|$)/.exec(text);

  if (yearlyDate) {
    cycle = "yearly";
    if (yearlyDate[1] && yearlyDate[2]) {
      const dt = calendarDate(now, null, Number(yearlyDate[1]), Number(yearlyDate[2]));
      if (dt) {
        nextBillingDate = formatDateISO(dt);
        dateFound = true;
      }
    }
    text = (text.slice(0, yearlyDate.index).trimEnd() + " " + text.slice(yearlyDate.index + yearlyDate[0].length).trimStart()).trim();
  } else if (semiMatch) {
    cycle = "semiannual";
    if (semiMatch[1]) {
      const dt = calendarDate(now, null, null, Number(semiMatch[1]));
      if (dt) {
        nextBillingDate = formatDateISO(dt);
        dateFound = true;
      }
    }
    text = (text.slice(0, semiMatch.index).trimEnd() + " " + text.slice(semiMatch.index + semiMatch[0].length).trimStart()).trim();
  } else if (quarterMatch) {
    cycle = "quarterly";
    if (quarterMatch[1]) {
      const dt = calendarDate(now, null, null, Number(quarterMatch[1]));
      if (dt) {
        nextBillingDate = formatDateISO(dt);
        dateFound = true;
      }
    }
    text = (text.slice(0, quarterMatch.index).trimEnd() + " " + text.slice(quarterMatch.index + quarterMatch[0].length).trimStart()).trim();
  } else if (monthlyMatch) {
    cycle = "monthly";
    if (monthlyMatch[1]) {
      const dayNum = numberValue(monthlyMatch[1]);
      const dt = calendarDate(now, null, null, dayNum);
      if (dt) {
        nextBillingDate = formatDateISO(dt);
        dateFound = true;
      }
    }
    text = (text.slice(0, monthlyMatch.index).trimEnd() + " " + text.slice(monthlyMatch.index + monthlyMatch[0].length).trimStart()).trim();
  } else if (weeklyMatch) {
    cycle = "weekly";
    text = (text.slice(0, weeklyMatch.index).trimEnd() + " " + text.slice(weeklyMatch.index + weeklyMatch[0].length).trimStart()).trim();
  }

  // If date wasn't paired with cycle, check standalone ISO or M月D日
  if (!dateFound) {
    const iso = /(?:^|\s)(\d{4}-\d{1,2}-\d{1,2})(?=\s|$)/.exec(text);
    if (iso) {
      const [y, m, d] = iso[1].split("-").map(Number);
      const dt = calendarDate(now, y, m, d);
      if (dt) {
        nextBillingDate = formatDateISO(dt);
        dateFound = true;
        text = (text.slice(0, iso.index).trimEnd() + " " + text.slice(iso.index + iso[0].length).trimStart()).trim();
      }
    } else {
      const md = /(?:^|\s)(\d{1,2})月(\d{1,2})[日号](?=\s|$)/.exec(text);
      if (md) {
        const dt = calendarDate(now, null, Number(md[1]), Number(md[2]));
        if (dt) {
          nextBillingDate = formatDateISO(dt);
          dateFound = true;
          text = (text.slice(0, md.index).trimEnd() + " " + text.slice(md.index + md[0].length).trimStart()).trim();
        }
      }
    }
  }

  // Extract price & currency
  const money = extractMoneyAmount(text);
  let price: number | null = null;
  let currency: CurrencyCode = "CNY";
  if (money) {
    price = money.amount;
    currency = money.currency;
    text = money.rest;
  }

  const name = text.trim();
  const lower = name.toLowerCase();
  const matchedPreset = SUBSCRIPTION_PRESETS.find(
    (p) => lower && (p.name.toLowerCase().includes(lower) || lower.includes(p.name.toLowerCase().split(" ")[0]))
  );

  let category: SubscriptionCategory = matchedPreset?.category ?? "other";
  if (!matchedPreset) {
    if (/(chatgpt|claude|copilot|cursor|ai|openai|gemini|midjourney)/.test(lower)) category = "ai";
    else if (/(netflix|spotify|b站|bilibili|音乐|视频|爱奇艺|腾讯视频|优酷|youtube|disney)/.test(lower)) category = "media";
    else if (/(icloud|云|vps|服务器|域名|domain|cloudflare|vercel|aws|aliyun|阿里云|腾讯云)/.test(lower)) category = "cloud";
    else if (/(wps|notion|office|adobe|figma|1password|软件|jetbrain)/.test(lower)) category = "software";
    else if (/(xbox|ps|switch|steam|游戏|任天堂)/.test(lower)) category = "gaming";
    else if (/(微信读书|kindle|知乎|得到|阅读|报纸|杂志)/.test(lower)) category = "reading";
  }
  const color = matchedPreset?.color ?? SUBSCRIPTION_CATEGORIES[category].color;
  const remindDaysBefore = matchedPreset?.remindDaysBefore ?? (cycle === "yearly" ? 7 : 3);

  return {
    name,
    price,
    currency,
    cycle,
    nextBillingDate,
    category,
    color,
    remindDaysBefore,
    recognized: name.length > 0 && price !== null,
  };
}

export function parseBatchQuickTasks(
  raw: string,
  lists: Pick<ReminderList, "id" | "name">[],
  now = new Date()
): QuickDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]\s*(?:\[[ xX]\]\s*)?|\d+[.)、]\s*)/, "").trim())
    .filter(Boolean);
  return lines.map((line) => parseQuickTask(line, lists, now)).filter((d) => d.title.length > 0);
}

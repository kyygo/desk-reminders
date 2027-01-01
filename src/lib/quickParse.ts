import { formatDateISO } from "./dateUtils.ts";
import type { ReminderList, ReminderTask, RepeatRule } from "../types/todo.ts";

export interface QuickDraft {
  title: string;
  dueDate?: string;
  dueTime?: string;
  priority?: ReminderTask["priority"];
  listId?: string;
  repeat?: RepeatRule;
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
  draft.title = original.replace(/(?:^|\s)[!！]{1,3}(?=\s|$)/, (mark) => {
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

import type { ReminderTask } from "../types/todo";
import { formatDateISO, parseISODate } from "./dateUtils.ts";

export type Urgency = "late" | "today" | "soon" | "later";

const minute = 60_000;
const day = 24 * 60 * minute;

// Midnight-to-midnight intervals can be 23 or 25 hours. Use calendar
// coordinates only for all-day labels, and real elapsed time for timers.
function civilDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / day;
}

function duration(minutes: number) {
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const mins = minutes % 60;
  return [
    days > 0 && days + "天",
    hours > 0 && hours + "小时",
    (mins > 0 || minutes === 0) && mins + "分钟",
  ].filter(Boolean).join(" ");
}

export function countdownFor(task: ReminderTask, now: Date) {
  if (task.completed || !task.dueDate) return null;
  const date = parseISODate(task.dueDate);
  if (formatDateISO(date) !== task.dueDate) return null;
  const days = civilDay(date) - civilDay(now);
  const deadline = new Date(date);
  if (task.dueTime) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(task.dueTime)) return null;
    const [hour, min] = task.dueTime.split(":").map(Number);
    deadline.setHours(hour, min, 0, 0);
  } else {
    deadline.setDate(deadline.getDate() + 1);
  }
  const dueAt = deadline.getTime();
  const difference = Math.ceil((dueAt - now.getTime()) / minute);
  const late = task.dueTime ? difference < 0 : days < 0;
  const urgency: Urgency = late ? "late"
    : (task.dueTime ? difference <= 1440 : days === 0) ? "today"
    : (task.dueTime ? difference <= 3 * 1440 : days <= 3) ? "soon" : "later";
  const remaining = task.dueTime
    ? difference === 0 ? "已到期" : (late ? "已逾期 " : "剩 ") + duration(Math.abs(difference))
    : late ? "已逾期 " + (-days) + "天" : days === 0 ? "今天" : days === 1 ? "明天" : "剩 " + days + "天";
  const elapsedMs = Math.max(0, now.getTime() - task.createdAt);
  const span = dueAt - task.createdAt;
  const fraction = span > 0 ? elapsedMs / span : Number(now.getTime() >= dueAt);
  const percent = Math.max(0, Math.min(100, Math.floor(fraction * 100)));
  const elapsed = elapsedMs < minute ? "不足 1 分钟" : duration(Math.floor(elapsedMs / minute));
  const dateLabel = (date.getFullYear() === now.getFullYear() ? "" : date.getFullYear() + "年") +
    (date.getMonth() + 1) + "月" + date.getDate() + "日" + (task.dueTime ? " " + task.dueTime : "");
  return { task, dueAt, remaining, elapsed, dateLabel, urgency, percent };
}

export type Countdown = NonNullable<ReturnType<typeof countdownFor>>;

export function selectCountdowns(tasks: ReminderTask[], filter: string, now: Date) {
  const entries: Countdown[] = [];
  for (const task of tasks) {
    if (filter !== "all" && !(filter === "flagged" && task.flagged) && filter !== "list:" + task.listId) continue;
    const entry = countdownFor(task, now);
    if (entry) entries.push(entry);
  }
  // Keep the next upcoming deadline at the top even when there is a backlog.
  entries.sort((a, b) => {
    const aLate = a.urgency === "late", bLate = b.urgency === "late";
    if (aLate !== bLate) return aLate ? 1 : -1;
    return (aLate ? b.dueAt - a.dueAt : a.dueAt - b.dueAt) || a.task.order - b.task.order;
  });
  return entries;
}

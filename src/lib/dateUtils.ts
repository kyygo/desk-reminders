export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayISO(): string {
  return formatDateISO(new Date());
}

export function getTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatDateISO(d);
}

export function getDayAfterTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return formatDateISO(d);
}

export function getNextWeekISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return formatDateISO(d);
}

export function isOverdue(dueDate: string | null, dueTime: string | null): boolean {
  if (!dueDate) return false;
  const now = new Date();
  const today = formatDateISO(now);
  if (dueDate < today) return true;
  if (dueDate > today) return false;
  if (!dueTime) return false;
  const [h, m] = dueTime.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return false;
  const dueMinutes = h * 60 + m;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return dueMinutes < nowMinutes;
}

export function isDueTodayOrOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  return dueDate <= getTodayISO();
}

export function formatShortDateLabel(dueDate: string): string {
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();
  const dayAfter = getDayAfterTomorrowISO();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = formatDateISO(yesterdayDate);

  if (dueDate === today) return "今天";
  if (dueDate === tomorrow) return "明天";
  if (dueDate === dayAfter) return "后天";
  if (dueDate === yesterday) return "昨天";

  const [y, m, d] = dueDate.split("-").map(Number);
  const currentYear = new Date().getFullYear();
  return y === currentYear ? `${m}月${d}日` : `${y}/${m}/${d}`;
}

export function formatDueBadge(dueDate: string | null, dueTime: string | null): string {
  if (!dueDate) return "";
  const datePart = formatShortDateLabel(dueDate);
  return dueTime ? `${datePart} ${dueTime}` : datePart;
}

export function formatChineseDateHeading(iso: string): {
  title: string;
  subtitle: string;
} {
  const d = parseISODate(iso);
  const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const currentYear = new Date().getFullYear();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const weekday = days[d.getDay()];

  const today = getTodayISO();
  const tomorrow = getTomorrowISO();
  const dayAfter = getDayAfterTomorrowISO();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = formatDateISO(yesterdayDate);

  let rel = "";
  if (iso === today) rel = "今天";
  else if (iso === tomorrow) rel = "明天";
  else if (iso === dayAfter) rel = "后天";
  else if (iso === yesterday) rel = "昨天";

  const dateText = y === currentYear ? `${m}月${day}日` : `${y}年${m}月${day}日`;
  const title = dateText;
  const subtitle = rel ? `${weekday} · ${rel}` : `${y}年 · ${weekday}`;
  return { title, subtitle };
}

export function getChineseWeekdayToday(): string {
  const now = new Date();
  const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${now.getMonth() + 1}月${now.getDate()}日 ${days[now.getDay()]}`;
}

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Build a Monday-first 6-week (or 5-week) calendar grid for a given year & 0-based month */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalNeeded = startOffset + daysInMonth;
  const cellCount = totalNeeded <= 35 ? 35 : 42;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < cellCount; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    cells.push({
      iso: formatDateISO(cellDate),
      day: cellDate.getDate(),
      inMonth:
        cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}

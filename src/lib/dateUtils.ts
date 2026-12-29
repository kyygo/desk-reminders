export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return formatDateISO(new Date());
}

export function getTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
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

export function formatDueBadge(dueDate: string | null, dueTime: string | null): string {
  if (!dueDate) return "";
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = formatDateISO(yesterdayDate);

  let datePart = "";
  if (dueDate === today) {
    datePart = "今天";
  } else if (dueDate === tomorrow) {
    datePart = "明天";
  } else if (dueDate === yesterday) {
    datePart = "昨天";
  } else {
    const [y, m, d] = dueDate.split("-").map(Number);
    const currentYear = new Date().getFullYear();
    datePart = y === currentYear ? `${m}月${d}日` : `${y}/${m}/${d}`;
  }

  return dueTime ? `${datePart} ${dueTime}` : datePart;
}

export function getChineseWeekdayToday(): string {
  const now = new Date();
  const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${now.getMonth() + 1}月${now.getDate()}日 ${days[now.getDay()]}`;
}

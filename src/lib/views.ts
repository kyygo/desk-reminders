import type { ActiveSelection, ReminderTask } from "../types/todo";

export function includesTask(t: ReminderTask, selection: ActiveSelection, today: string, date: string) {
  if (selection.type === "list") return t.listId === selection.id;
  switch (selection.id) {
    case "today": return t.focusDate === today || (!!t.dueDate && t.dueDate <= today);
    case "calendar": return t.dueDate === date;
    case "scheduled": return Boolean(t.dueDate);
    case "flagged": return t.flagged;
    case "completed": return t.completed;
    case "subscriptions":
    case "ledger": return false;
    case "all": return true;
  }
}

export function sortTasks(a: ReminderTask, b: ReminderTask, today: string, agenda = false) {
  if (a.completed !== b.completed) return a.completed ? 1 : -1;
  if (agenda) {
    const date = (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99");
    const time = (a.dueTime || "24:00").localeCompare(b.dueTime || "24:00");
    return date || time || a.order - b.order;
  }
  const focus = Number(b.focusDate === today) - Number(a.focusDate === today);
  return focus || a.order - b.order;
}

import { formatDateISO, parseISODate } from "./dateUtils.ts";
import type { ReminderTask, RepeatRule, StoreData } from "../types/todo";

export const repeatLabels: Record<RepeatRule, string> = {
  none: "不重复", daily: "每天", weekdays: "工作日", weekly: "每周", monthly: "每月",
};

export function nextOccurrence(task: ReminderTask, at: number) {
  if (!task.dueDate || !task.repeat || task.repeat === "none") return null;
  const due = parseISODate(task.dueDate);
  const today = parseISODate(formatDateISO(new Date(at)));
  const day = task.repeatDay ?? due.getDate();
  const after = due > today ? due : today;
  let date = new Date(after);
  if (task.repeat === "monthly") {
    const inMonth = (add: number) => {
      const y = after.getFullYear(), m = after.getMonth() + add;
      return new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
    };
    date = inMonth(0);
    if (date <= after) date = inMonth(1);
  } else if (task.repeat === "weekly") {
    date.setDate(date.getDate() + ((due.getDay() - after.getDay() + 7) % 7 || 7));
  } else {
    do { date.setDate(date.getDate() + 1); }
    while (task.repeat === "weekdays" && (date.getDay() === 0 || date.getDay() === 6));
  }
  return formatDateISO(date);
}

// An occurrence has a stable id across retries and concurrent check-offs.
export function occurrenceId(id: string, due: string) {
  return id.replace(/:next:\d{4}-\d{2}-\d{2}$/, "") + ":next:" + due;
}

export function completeTask(data: StoreData, id: string, at: number, skip = false): StoreData {
  const task = data.tasks.find(t => t.id === id);
  if (!task || task.completed) return data;
  const due = nextOccurrence(task, at);
  if (skip && !due) return data;
  const tasks = skip ? data.tasks.filter(t => t.id !== id) : data.tasks.map(t =>
    t.id === id ? { ...t, completed: true, completedAt: at } : t
  );
  if (due && !tasks.some(t => t.id === occurrenceId(id, due))) {
    const next: ReminderTask = {
      ...task, id: occurrenceId(id, due), dueDate: due, sourceKey: undefined, focusDate: null,
      repeatDay: task.repeat === "monthly" ? task.repeatDay ?? parseISODate(task.dueDate!).getDate() : null,
      completed: false, completedAt: null, createdAt: at, notified: false, snoozeUntil: null, advanceSent: [],
      steps: task.steps?.map(s => ({ ...s, done: false })),
    };
    tasks.push(next);
  }
  return { ...data, tasks };
}

export function reopenTask(data: StoreData, id: string): StoreData {
  const task = data.tasks.find(t => t.id === id);
  if (!task?.completed) return data;
  const due = nextOccurrence(task, task.completedAt ?? task.createdAt);
  const childId = due ? occurrenceId(id, due) : null;
  // Only remove a generated occurrence if it has not been edited or completed.
  const generated = due ? completeTask({ ...data, tasks: [{ ...task, completed: false }] },
    id, task.completedAt ?? task.createdAt).tasks[1] : undefined;
  const child = data.tasks.find(t => t.id === childId);
  const unchanged = child && generated && !child.completed && child.createdAt === generated.createdAt
    && child.title === generated.title && child.notes === generated.notes && child.dueDate === generated.dueDate
    && child.dueTime === generated.dueTime && child.listId === generated.listId && child.repeat === generated.repeat
    && !child.focusDate && child.flagged === generated.flagged && child.priority === generated.priority && !child.snoozeUntil
    && JSON.stringify(child.advanceMinutes ?? []) === JSON.stringify(generated.advanceMinutes ?? [])
    && JSON.stringify(child.steps ?? []) === JSON.stringify(generated.steps ?? []);
  return { ...data, tasks: data.tasks.filter(t => !unchanged || t.id !== childId)
    .map(t => t.id === id ? { ...t, completed: false, completedAt: null,
      repeat: child && !unchanged ? "none" as const : t.repeat } : t) };
}

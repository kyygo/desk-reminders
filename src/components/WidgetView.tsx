import { useMemo, useRef, useState } from "react";
import { Calendar, CheckCheck, Flag, Plus } from "lucide-react";
import {
  getChineseWeekdayToday,
  getTodayISO,
  isDueTodayOrOverdue,
} from "../lib/dateUtils";
import type {
  ActiveSelection,
  ReminderList,
  ReminderTask,
} from "../types/todo";
import { TaskItem } from "./TaskItem";

interface WidgetViewProps {
  lists: ReminderList[];
  tasks: ReminderTask[];
  selection: ActiveSelection;
  onSelect: (sel: ActiveSelection) => void;
  counts: {
    today: number;
    scheduled: number;
    all: number;
    flagged: number;
    byList: Record<string, number>;
  };
  isDark: boolean;
  pendingCompleteIds: Set<string>;
  onAddTask: (input: {
    title: string;
    dueDate?: string | null;
    flagged?: boolean;
  }) => void;
  onToggleComplete: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<ReminderTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onReorderTasks: (draggedId: string, targetId: string) => void;
}

export function WidgetView({
  lists,
  tasks,
  selection,
  onSelect,
  counts,
  isDark,
  pendingCompleteIds,
  onAddTask,
  onToggleComplete,
  onUpdateTask,
  onDeleteTask,
  onReorderTasks,
}: WidgetViewProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [quickToday, setQuickToday] = useState(false);
  const [quickFlag, setQuickFlag] = useState(false);
  const draggedIdRef = useRef<string | null>(null);

  const listMap = useMemo(() => {
    const m = new Map<string, ReminderList>();
    lists.forEach((l) => m.set(l.id, l));
    return m;
  }, [lists]);

  const currentMeta = useMemo(() => {
    if (selection.type === "list") {
      const l = listMap.get(selection.id);
      return {
        title: l?.name || "提醒事项",
        color: l?.color || "#007AFF",
      };
    }
    switch (selection.id) {
      case "scheduled":
        return { title: "计划", color: "#FF3B30" };
      case "flagged":
        return { title: "旗标", color: "#FF9500" };
      case "all":
        return { title: "全部", color: isDark ? "#E4E4E7" : "#27272A" };
      case "completed":
        return { title: "已完成", color: "#34C759" };
      case "today":
      default:
        return { title: "今天", color: "#007AFF" };
    }
  }, [isDark, listMap, selection]);

  const visibleTasks = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => a.order - b.order);
    return sorted.filter((t) => {
      if (selection.type === "smart" && selection.id === "completed") {
        return t.completed;
      }
      if (t.completed) return false;
      if (selection.type === "list") return t.listId === selection.id;
      switch (selection.id) {
        case "today":
          return isDueTodayOrOverdue(t.dueDate);
        case "scheduled":
          return Boolean(t.dueDate);
        case "flagged":
          return t.flagged;
        case "all":
        default:
          return true;
      }
    });
  }, [selection, tasks]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddTask({
      title: newTitle.trim(),
      dueDate: quickToday ? getTodayISO() : undefined,
      flagged: quickFlag ? true : undefined,
    });
    setNewTitle("");
    setQuickToday(false);
    setQuickFlag(false);
  };

  const smartPills: {
    sel: ActiveSelection;
    label: string;
    count: number;
    color: string;
  }[] = [
    { sel: { type: "smart", id: "today" }, label: "今天", count: counts.today, color: "#007AFF" },
    { sel: { type: "smart", id: "flagged" }, label: "旗标", count: counts.flagged, color: "#FF9500" },
    { sel: { type: "smart", id: "scheduled" }, label: "计划", count: counts.scheduled, color: "#FF3B30" },
    { sel: { type: "smart", id: "all" }, label: "全部", count: counts.all, color: "#52525B" },
    ...lists.map((l) => ({
      sel: { type: "list", id: l.id } as ActiveSelection,
      label: l.name,
      count: counts.byList[l.id] || 0,
      color: l.color,
    })),
  ];

  const isSelected = (a: ActiveSelection, b: ActiveSelection) =>
    a.type === b.type && a.id === b.id;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Compact macOS Widget Header */}
      <div className="px-4 pt-0.5 pb-2 flex items-baseline justify-between shrink-0">
        <div>
          <h1
            className="text-[22px] font-bold tracking-tight leading-none"
            style={{ color: currentMeta.color }}
          >
            {currentMeta.title}
          </h1>
          <p
            className={`text-[11px] mt-1 ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            {getChineseWeekdayToday()}
          </p>
        </div>
        <span
          className={`text-[24px] font-light tabular-nums leading-none ${
            isDark ? "text-zinc-500" : "text-zinc-400"
          }`}
        >
          {visibleTasks.length}
        </span>
      </div>

      {/* Horizontal Filter Pills */}
      <div className="px-3.5 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {smartPills.map((pill) => {
          const active = isSelected(pill.sel, selection);
          return (
            <button
              key={`${pill.sel.type}-${pill.sel.id}`}
              type="button"
              onClick={() => onSelect(pill.sel)}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium flex items-center gap-1 transition-all cursor-pointer ${
                active
                  ? "text-white shadow-xs"
                  : isDark
                  ? "bg-white/[0.07] text-zinc-300 hover:bg-white/12"
                  : "bg-black/[0.045] text-zinc-600 hover:bg-black/[0.08]"
              }`}
              style={active ? { backgroundColor: pill.color } : undefined}
            >
              <span>{pill.label}</span>
              {pill.count > 0 && (
                <span
                  className={`text-[10.5px] tabular-nums ${
                    active ? "text-white/90" : "opacity-65"
                  }`}
                >
                  {pill.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Compact Task Rows */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {visibleTasks.length === 0 ? (
          <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4">
            <CheckCheck
              size={26}
              className={isDark ? "text-zinc-600 mb-2" : "text-zinc-300 mb-2"}
            />
            <p
              className={`text-[13px] font-medium ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              当前清单全部搞定
            </p>
            <p
              className={`text-[11px] mt-1 ${
                isDark ? "text-zinc-500" : "text-zinc-400"
              }`}
            >
              下方直接输入添加，或展开完整视图管理
            </p>
          </div>
        ) : (
          visibleTasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              list={listMap.get(task.listId)}
              allLists={lists}
              accentColor={currentMeta.color}
              isDark={isDark}
              compact
              isPendingComplete={pendingCompleteIds.has(task.id)}
              showListTag={selection.type === "smart"}
              expanded={expandedTaskId === task.id}
              onToggleExpand={() =>
                setExpandedTaskId((cur) => (cur === task.id ? null : task.id))
              }
              onToggleComplete={() => onToggleComplete(task.id)}
              onUpdate={(patch) => onUpdateTask(task.id, patch)}
              onDelete={() => onDeleteTask(task.id)}
              onDragStart={(id) => {
                draggedIdRef.current = id;
              }}
              onDragOverTask={(targetId) => {
                if (draggedIdRef.current) {
                  onReorderTasks(draggedIdRef.current, targetId);
                }
              }}
              onDragEnd={() => {
                draggedIdRef.current = null;
              }}
            />
          ))
        )}
      </div>

      {/* Compact Bottom Quick Add */}
      <form
        onSubmit={handleSubmit}
        className={`px-3 py-2.5 border-t shrink-0 ${
          isDark ? "border-white/8" : "border-black/[0.06]"
        }`}
      >
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-colors ${
            isDark
              ? "bg-white/[0.07] border-white/8 focus-within:border-[#007AFF]/70"
              : "bg-black/[0.04] border-transparent focus-within:bg-white focus-within:border-[#007AFF]/50"
          }`}
        >
          <Plus
            size={15}
            style={{ color: currentMeta.color }}
            className="shrink-0"
          />
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="快速记一条待办… ↵"
            className={`flex-1 bg-transparent text-[12.5px] outline-none min-w-0 ${
              isDark
                ? "text-zinc-100 placeholder:text-zinc-500"
                : "text-zinc-800 placeholder:text-zinc-400"
            }`}
          />
          <button
            type="button"
            onClick={() => setQuickToday((v) => !v)}
            title="今天"
            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
              quickToday
                ? "bg-[#007AFF] text-white"
                : isDark
                ? "text-zinc-400 hover:bg-white/10"
                : "text-zinc-400 hover:bg-black/6"
            }`}
          >
            <Calendar size={12} />
          </button>
          <button
            type="button"
            onClick={() => setQuickFlag((v) => !v)}
            title="旗标"
            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
              quickFlag
                ? "bg-[#FF9500] text-white"
                : isDark
                ? "text-zinc-400 hover:bg-white/10"
                : "text-zinc-400 hover:bg-black/6"
            }`}
          >
            <Flag size={12} />
          </button>
        </div>
      </form>
    </div>
  );
}

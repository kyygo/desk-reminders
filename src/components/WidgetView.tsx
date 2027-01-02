import { useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Flag,
  Plus,
  X,
} from "lucide-react";
import {
  formatChineseDateHeading,
  formatDueBadge,
  formatShortDateLabel,
  getChineseWeekdayToday,
} from "../lib/dateUtils";
import type {
  ActiveSelection,
  ReminderList,
  ReminderTask,
} from "../types/todo";
import { DatePickerPopover } from "./DatePickerPopover";
import { MiniCalendar } from "./MiniCalendar";
import { includesTask, sortTasks } from "../lib/views";
import { TaskItem } from "./TaskItem";

interface WidgetViewProps {
  lists: ReminderList[];
  tasks: ReminderTask[];
  selection: ActiveSelection;
  onSelect: (sel: ActiveSelection) => void;
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  pillOrder: string[];
  onReorderPills: (order: string[]) => void;
  counts: {
    today: number;
    scheduled: number;
    all: number;
    flagged: number;
    byList: Record<string, number>;
    byDate: Record<string, number>;
  };
  isDark: boolean;
  pendingCompleteIds: Set<string>;
  onAddTask: (input: {
    title: string;
    dueDate?: string | null;
    dueTime?: string | null;
    flagged?: boolean;
  }) => void;
  onToggleComplete: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<ReminderTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onSnooze: (taskId: string, minutes: number) => void;
  clock: string;
  layout: import("../types/todo").WidgetLayout;
  onReorderTasks: (draggedId: string, targetId: string) => void;
}

export function WidgetView({
  lists,
  tasks,
  selection,
  onSelect,
  selectedDate,
  onSelectDate,
  pillOrder,
  onReorderPills,
  counts,
  isDark,
  pendingCompleteIds,
  onAddTask,
  onToggleComplete,
  onUpdateTask,
  onDeleteTask,
  onSkipTask, onSnooze, clock, layout,
  onReorderTasks,
}: WidgetViewProps) {
  const minimal = layout === "minimal";
  const agenda = layout === "agenda";
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [quickFlag, setQuickFlag] = useState(false);
  const [draggingPillKey, setDraggingPillKey] = useState<string | null>(null);
  const [draftPillOrder, setDraftPillOrder] = useState<string[] | null>(null);
  const draggedIdRef = useRef<string | null>(null);
  const pillsRef = useRef<HTMLDivElement | null>(null);
  const pillElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const suppressPillClickRef = useRef(false);

  const handlePillsWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = pillsRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY * 0.85;
    }
  };

  const listMap = useMemo(() => {
    const m = new Map<string, ReminderList>();
    lists.forEach((l) => m.set(l.id, l));
    return m;
  }, [lists]);

  const isCalendarView =
    selection.type === "smart" && selection.id === "calendar";

  const currentMeta = useMemo(() => {
    if (selection.type === "list") {
      const l = listMap.get(selection.id);
      return {
        title: l?.name || "提醒事项",
        subtitle: getChineseWeekdayToday(),
        color: l?.color || "var(--accent, #007AFF)",
      };
    }
    switch (selection.id) {
      case "calendar": {
        const heading = formatChineseDateHeading(selectedDate);
        return {
          title: heading.title,
          subtitle: heading.subtitle,
          color: "#5856D6",
        };
      }
      case "scheduled":
        return { title: "计划", subtitle: getChineseWeekdayToday(), color: "#FF3B30" };
      case "flagged":
        return { title: "旗标", subtitle: getChineseWeekdayToday(), color: "#FF9500" };
      case "all":
        return {
          title: "全部",
          subtitle: getChineseWeekdayToday(),
          color: isDark ? "#E4E4E7" : "#27272A",
        };
      case "completed":
        return { title: "已完成", subtitle: getChineseWeekdayToday(), color: "#34C759" };
      case "today":
      default:
        return { title: "今天", subtitle: getChineseWeekdayToday(), color: "var(--accent, #007AFF)" };
    }
  }, [clock, isDark, listMap, selectedDate, selection]);

  const visibleTasks = useMemo(() => {
    const completed = selection.type === "smart" && selection.id === "completed";
    return tasks.filter(t => (completed || !t.completed) && includesTask(t, selection, clock, selectedDate))
      .sort((a, b) => sortTasks(a, b, clock, agenda));
  }, [agenda, clock, selectedDate, selection, tasks]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddTask({
      title: newTitle.trim(),
      dueDate:
        pickedDate !== null
          ? pickedDate
          : isCalendarView
          ? selectedDate
          : undefined,
      dueTime: pickedTime,
      flagged: quickFlag ? true : undefined,
    });
    setNewTitle("");
    setPickedDate(null);
    setPickedTime(null);
    setQuickFlag(false);
    setDatePickerOpen(false);
  };

  const smartPills = useMemo(() => {
    const base: {
      key: string;
      sel: ActiveSelection;
      label: string;
      count: number;
      color: string;
    }[] = [
      { key: "smart:today", sel: { type: "smart", id: "today" }, label: "今天", count: counts.today, color: "var(--accent, #007AFF)" },
      {
        key: "smart:calendar",
        sel: { type: "smart", id: "calendar" },
        label: "日历",
        count: counts.byDate[selectedDate] || 0,
        color: "#5856D6",
      },
      { key: "smart:flagged", sel: { type: "smart", id: "flagged" }, label: "旗标", count: counts.flagged, color: "#FF9500" },
      { key: "smart:scheduled", sel: { type: "smart", id: "scheduled" }, label: "计划", count: counts.scheduled, color: "#FF3B30" },
      { key: "smart:all", sel: { type: "smart", id: "all" }, label: "全部", count: counts.all, color: "#52525B" },
      ...lists.map((l) => ({
        key: `list:${l.id}`,
        sel: { type: "list", id: l.id } as ActiveSelection,
        label: l.name,
        count: counts.byList[l.id] || 0,
        color: l.color,
      })),
    ];

    const activeOrder = draftPillOrder ?? pillOrder;
    if (!activeOrder || activeOrder.length === 0) return base;
    const rank = new Map<string, number>();
    activeOrder.forEach((k, idx) => rank.set(k, idx));
    return [...base].sort((a, b) => {
      const ra = rank.has(a.key) ? (rank.get(a.key) as number) : 9999;
      const rb = rank.has(b.key) ? (rank.get(b.key) as number) : 9999;
      return ra - rb;
    });
  }, [counts, draftPillOrder, lists, pillOrder, selectedDate]);

  const handlePillPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    pillKey: string
  ) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    let moved = false;
    let currentOrder = smartPills.map((p) => p.key);
    suppressPillClickRef.current = false;

    const onPointerMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) >= 5) {
        moved = true;
        setDraggingPillKey(pillKey);
        setDraftPillOrder(currentOrder);
      }
      if (!moved) return;

      // Gently auto-scroll strip when dragging near its left/right edges
      const container = pillsRef.current;
      if (container && container.scrollWidth > container.clientWidth) {
        const rect = container.getBoundingClientRect();
        if (ev.clientX < rect.left + 28) {
          container.scrollLeft -= 8;
        } else if (ev.clientX > rect.right - 28) {
          container.scrollLeft += 8;
        }
      }

      // Live Chrome-tab-style reordering by comparing cursor X against pill midpoints
      const fromIdx = currentOrder.indexOf(pillKey);
      if (fromIdx === -1) return;

      let targetIdx = fromIdx;
      for (let i = 0; i < currentOrder.length; i += 1) {
        const key = currentOrder[i];
        if (key === pillKey) continue;
        const el = pillElsRef.current.get(key);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const midX = r.left + r.width / 2;
        if (i < fromIdx && ev.clientX < midX) {
          targetIdx = i;
          break;
        }
        if (i > fromIdx && ev.clientX > midX) {
          targetIdx = i;
        }
      }

      if (targetIdx !== fromIdx) {
        const next = [...currentOrder];
        const [item] = next.splice(fromIdx, 1);
        next.splice(targetIdx, 0, item);
        currentOrder = next;
        setDraftPillOrder(next);
      }
    };

    const finishDrag = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);

      if (moved) {
        suppressPillClickRef.current = true;
        window.setTimeout(() => {
          suppressPillClickRef.current = false;
        }, 80);
        onReorderPills(currentOrder);
      }
      setDraggingPillKey(null);
      setDraftPillOrder(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
  };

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
            {currentMeta.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!minimal && isCalendarView && (
            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-medium flex items-center gap-0.5 cursor-pointer ${
                isDark
                  ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                  : "bg-black/[0.05] text-zinc-600 hover:bg-black/[0.09]"
              }`}
            >
              {calendarOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {calendarOpen ? "收起" : "选日期"}
            </button>
          )}
          <span
            className={`text-[24px] font-light tabular-nums leading-none ${
              isDark ? "text-zinc-500" : "text-zinc-400"
            }`}
          >
            {visibleTasks.length}
          </span>
        </div>
      </div>

      {/* Horizontal Reorderable Filter Pills (Live Pointer Reorder + Wheel Scroll) */}
      <div
        ref={pillsRef}
        onWheel={handlePillsWheel}
        onClickCapture={(e) => {
          if (suppressPillClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={minimal ? "hidden" : "px-3.5 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 select-none"}
      >
        {smartPills.map((pill) => {
          const active = isSelected(pill.sel, selection);
          const isDraggingThis = draggingPillKey === pill.key;

          return (
            <button
              key={pill.key}
              ref={(el) => {
                if (el) {
                  pillElsRef.current.set(pill.key, el);
                } else {
                  pillElsRef.current.delete(pill.key);
                }
              }}
              type="button"
              draggable={false}
              title="点击切换视图，按住左右拖动可自由排序（支持滚轮横向滚动）"
              onPointerDown={(e) => handlePillPointerDown(e, pill.key)}
              onClick={() => onSelect(pill.sel)}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium flex items-center gap-1 transition-transform ${
                isDraggingThis
                  ? "scale-105 ring-2 ring-[#007AFF] shadow-md z-10 cursor-grabbing"
                  : "cursor-pointer"
              } ${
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

      {/* Collapsible Compact Calendar inside Widget Calendar View */}
      {!minimal && isCalendarView && calendarOpen && (
        <div className="px-3 pb-2 shrink-0">
          <div
            className={`rounded-2xl border p-2.5 ${
              isDark
                ? "bg-white/[0.05] border-white/8"
                : "bg-black/[0.025] border-black/[0.05]"
            }`}
          >
            <MiniCalendar
              selectedDate={selectedDate}
              onSelectDate={(iso) => {
                onSelectDate(iso);
                setPickedDate(null);
              }}
              taskCountByDate={counts.byDate}
              isDark={isDark}
              compact
            />
          </div>
        </div>
      )}

      {/* Scrollable Compact Task Rows */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {visibleTasks.length === 0 ? (
          <div className="h-full min-h-[110px] flex flex-col items-center justify-center text-center px-4">
            <CheckCheck
              size={24}
              className={isDark ? "text-zinc-600 mb-1.5" : "text-zinc-300 mb-1.5"}
            />
            <p
              className={`text-[12.5px] font-medium ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              {isCalendarView
                ? `${formatShortDateLabel(selectedDate)}暂无待办`
                : "当前清单全部搞定"}
            </p>
            <p
              className={`text-[11px] mt-0.5 ${
                isDark ? "text-zinc-500" : "text-zinc-400"
              }`}
            >
              {isCalendarView
                ? "下方输入回车即可添加到所选日期"
                : "点下方日历图标可指定任意日期添加"}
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
              minimal={minimal}
              agenda={agenda}
              isPendingComplete={pendingCompleteIds.has(task.id)}
              showListTag={!minimal && selection.type === "smart"}
              expanded={expandedTaskId === task.id}
              onToggleExpand={() =>
                setExpandedTaskId((cur) => (cur === task.id ? null : task.id))
              }
              onToggleComplete={() => onToggleComplete(task.id)}
              onUpdate={(patch) => onUpdateTask(task.id, patch)}
              onSkip={() => onSkipTask(task.id)}
              onSnooze={minutes => onSnooze(task.id, minutes)}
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

      {/* Compact Bottom Quick Add with Popover Date Picker */}
      <form
        onSubmit={handleSubmit}
        className={`widget-entry relative px-3 py-2.5 border-t shrink-0 ${
          isDark ? "border-white/8" : "border-black/[0.06]"
        }`}
      >
        {(pickedDate || pickedTime) && (
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#007AFF]/14 text-[#007AFF] text-[11px] font-medium tabular-nums">
              <Calendar size={10.5} />
              {formatDueBadge(pickedDate || selectedDate, pickedTime)}
              <button
                type="button"
                onClick={() => {
                  setPickedDate(null);
                  setPickedTime(null);
                }}
                className="hover:opacity-70 cursor-pointer"
              >
                <X size={10.5} />
              </button>
            </span>
          </div>
        )}

        <div
          className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-colors ${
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
            placeholder={
              isCalendarView
                ? `添加到 ${formatShortDateLabel(selectedDate)}… ↵`
                : "快速记一条待办… ↵"
            }
            className={`flex-1 bg-transparent text-[12.5px] outline-none min-w-0 ${
              isDark
                ? "text-zinc-100 placeholder:text-zinc-500"
                : "text-zinc-800 placeholder:text-zinc-400"
            }`}
          />
          <button
            type="button"
            onClick={() => setDatePickerOpen((v) => !v)}
            title="选择任意日期与提醒时间"
            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
              datePickerOpen || pickedDate || pickedTime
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
            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
              quickFlag
                ? "bg-[#FF9500] text-white"
                : isDark
                ? "text-zinc-400 hover:bg-white/10"
                : "text-zinc-400 hover:bg-black/6"
            }`}
          >
            <Flag size={12} />
          </button>

          <DatePickerPopover
            open={datePickerOpen}
            onClose={() => setDatePickerOpen(false)}
            selectedDate={pickedDate ?? (isCalendarView ? selectedDate : null)}
            selectedTime={pickedTime}
            onChangeDate={(d) => {
              setPickedDate(d);
              if (d && isCalendarView) {
                onSelectDate(d);
              }
            }}
            onChangeTime={setPickedTime}
            taskCountByDate={counts.byDate}
            isDark={isDark}
          />
        </div>
      </form>
    </div>
  );
}

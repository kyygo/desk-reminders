import { useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  formatChineseDateHeading,
  formatDueBadge,
  formatShortDateLabel,
  getChineseWeekdayToday,
  getTodayISO,
  getTomorrowISO,
  isOverdue,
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

interface TaskListViewProps {
  lists: ReminderList[];
  tasks: ReminderTask[];
  selection: ActiveSelection;
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  taskCountByDate: Record<string, number>;
  searchQuery: string;
  showCompleted: boolean;
  onToggleShowCompleted: () => void;
  onClearCompleted: () => void;
  isDark: boolean;
  pendingCompleteIds: Set<string>;
  onAddTask: (input: {
    title: string;
    dueDate?: string | null;
    dueTime?: string | null;
    flagged?: boolean;
    listId?: string;
  }) => void;
  onToggleComplete: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<ReminderTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onSnooze: (taskId: string, minutes: number) => void;
  clock: string;
  onReorderTasks: (draggedId: string, targetId: string) => void;
}

interface TaskGroup {
  key: string;
  label: string;
  color?: string;
  items: ReminderTask[];
}

export function TaskListView({
  lists,
  tasks,
  selection,
  selectedDate,
  onSelectDate,
  taskCountByDate,
  searchQuery,
  showCompleted,
  onToggleShowCompleted,
  onClearCompleted,
  isDark,
  pendingCompleteIds,
  onAddTask,
  onToggleComplete,
  onUpdateTask,
  onDeleteTask,
  onSkipTask, onSnooze, clock,
  onReorderTasks,
}: TaskListViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [calendarExpanded, setCalendarExpanded] = useState(true);
  const [quickFlag, setQuickFlag] = useState(false);
  const draggedIdRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const listMap = useMemo(() => {
    const m = new Map<string, ReminderList>();
    lists.forEach((l) => m.set(l.id, l));
    return m;
  }, [lists]);

  const isCalendarView =
    !searchQuery.trim() &&
    selection.type === "smart" &&
    selection.id === "calendar";

  const headerInfo = useMemo(() => {
    if (searchQuery.trim()) {
      return {
        title: `搜索「${searchQuery.trim()}」`,
        subtitle: "匹配所有清单中的待办",
        color: "#007AFF",
      };
    }
    if (selection.type === "list") {
      const l = listMap.get(selection.id);
      return {
        title: l?.name || "提醒事项",
        subtitle: "",
        color: l?.color || "#007AFF",
      };
    }
    switch (selection.id) {
      case "today":
        return {
          title: "今天",
          subtitle: getChineseWeekdayToday(),
          color: "#007AFF",
        };
      case "calendar": {
        const heading = formatChineseDateHeading(selectedDate);
        return {
          title: heading.title,
          subtitle: heading.subtitle,
          color: "#5856D6",
        };
      }
      case "scheduled":
        return { title: "计划", subtitle: "按截止日期排期", color: "#FF3B30" };
      case "flagged":
        return { title: "旗标", subtitle: "重点关注的待办", color: "#FF9500" };
      case "completed":
        return { title: "已完成", subtitle: "历史归档记录", color: "#34C759" };
      case "all":
      default:
        return {
          title: "全部",
          subtitle: "按清单总览所有待办",
          color: isDark ? "#E4E4E7" : "#27272A",
        };
    }
  }, [clock, isDark, listMap, searchQuery, selectedDate, selection]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...tasks].sort((a, b) => sortTasks(a, b, clock));

    if (q) {
      return sorted.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q)
      );
    }

    if (selection.type === "smart" && selection.id === "completed") {
      return sorted
        .filter((t) => t.completed)
        .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    }

    return sorted.filter((t) => {
      if (t.completed && !showCompleted) return false;
      return includesTask(t, selection, clock, selectedDate);
    });
  }, [clock, searchQuery, selectedDate, selection, showCompleted, tasks]);

  const groups = useMemo<TaskGroup[] | null>(() => {
    if (searchQuery.trim()) return null;

    if (selection.type === "smart" && selection.id === "today") {
      const focus = filteredTasks.filter(t => !t.completed && t.focusDate === clock);
      if (focus.length) {
        const other = filteredTasks.filter(t => t.completed || t.focusDate !== clock);
        return [
          { key: "focus", label: "今日专注 · " + focus.length + "/3", color: "#5856D6", items: focus },
          ...(other.length ? [{ key: "rest", label: "其他待办", items: other }] : []),
        ];
      }
    }

    if (selection.type === "smart" && selection.id === "scheduled") {
      const today = getTodayISO();
      const tomorrow = getTomorrowISO();
      const overdueItems: ReminderTask[] = [];
      const todayItems: ReminderTask[] = [];
      const tomorrowItems: ReminderTask[] = [];
      const laterItems: ReminderTask[] = [];

      for (const t of filteredTasks) {
        if (!t.dueDate) continue;
        if (!t.completed && isOverdue(t.dueDate, t.dueTime) && t.dueDate < today) {
          overdueItems.push(t);
        } else if (t.dueDate === today) {
          todayItems.push(t);
        } else if (t.dueDate === tomorrow) {
          tomorrowItems.push(t);
        } else {
          laterItems.push(t);
        }
      }

      const res: TaskGroup[] = [];
      if (overdueItems.length)
        res.push({ key: "overdue", label: "已逾期", color: "#FF3B30", items: overdueItems });
      if (todayItems.length)
        res.push({ key: "today", label: "今天", color: "#007AFF", items: todayItems });
      if (tomorrowItems.length)
        res.push({ key: "tomorrow", label: "明天", items: tomorrowItems });
      if (laterItems.length)
        res.push({ key: "later", label: "后续日程", items: laterItems });
      return res;
    }

    if (selection.type === "smart" && selection.id === "all") {
      const res: TaskGroup[] = [];
      for (const list of lists) {
        const items = filteredTasks.filter((t) => t.listId === list.id);
        if (items.length > 0) {
          res.push({
            key: list.id,
            label: list.name,
            color: list.color,
            items,
          });
        }
      }
      return res;
    }

    return null;
  }, [clock, filteredTasks, lists, searchQuery, selection]);

  const activeCount = filteredTasks.filter((t) => !t.completed).length;
  const isCompletedView =
    !searchQuery.trim() &&
    selection.type === "smart" &&
    selection.id === "completed";

  const effectiveDateForComposer =
    pickedDate ?? (isCalendarView ? selectedDate : null);

  const handleSubmitNew = (e: React.FormEvent) => {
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

  const renderTask = (task: ReminderTask, showListTag: boolean) => (
    <TaskItem
      key={task.id}
      task={task}
      list={listMap.get(task.listId)}
      allLists={lists}
      accentColor={headerInfo.color}
      isDark={isDark}
      isPendingComplete={pendingCompleteIds.has(task.id)}
      showListTag={showListTag}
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
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Apple Big Header */}
      <div className="px-5 pt-1 pb-2.5 flex items-end justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h1
            className="text-[26px] font-bold tracking-tight leading-tight truncate"
            style={{ color: headerInfo.color }}
          >
            {headerInfo.title}
          </h1>
          {headerInfo.subtitle && (
            <p
              className={`text-[12px] mt-0.5 ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              {headerInfo.subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isCalendarView && (
            <button
              type="button"
              onClick={() => setCalendarExpanded((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
                isDark
                  ? "text-zinc-400 hover:bg-white/8 hover:text-zinc-200"
                  : "text-zinc-500 hover:bg-black/[0.05] hover:text-zinc-800"
              }`}
            >
              {calendarExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              {calendarExpanded ? "收起月历" : "展开月历"}
            </button>
          )}

          {isCompletedView ? (
            filteredTasks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirmClear) { onClearCompleted(); setConfirmClear(false); }
                  else setConfirmClear(true);
                }}
                onBlur={() => setConfirmClear(false)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11.5px] font-medium text-[#FF3B30] hover:bg-[#FF3B30]/12 transition-colors cursor-pointer"
              >
                <Trash2 size={12.5} />
                {confirmClear ? "再次点击确认清空" : "清空已完成"}
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onToggleShowCompleted}
              title={showCompleted ? "隐藏已完成任务" : "显示已完成任务"}
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
                isDark
                  ? "text-zinc-400 hover:bg-white/8 hover:text-zinc-200"
                  : "text-zinc-500 hover:bg-black/[0.05] hover:text-zinc-800"
              }`}
            >
              {showCompleted ? <EyeOff size={12.5} /> : <Eye size={12.5} />}
              {showCompleted ? "隐藏已完成" : "显示已完成"}
            </button>
          )}

          <span
            className={`text-[26px] font-light tabular-nums leading-none ml-1 ${
              isDark ? "text-zinc-500" : "text-zinc-400"
            }`}
          >
            {isCompletedView ? filteredTasks.length : activeCount}
          </span>
        </div>
      </div>

      {/* Interactive Month Calendar Card when in Calendar View */}
      {isCalendarView && calendarExpanded && (
        <div className="px-4 pb-2.5 shrink-0">
          <div
            className={`rounded-2xl border p-3 ${
              isDark
                ? "bg-white/[0.045] border-white/8"
                : "bg-black/[0.025] border-black/[0.05]"
            }`}
          >
            <MiniCalendar
              selectedDate={selectedDate}
              onSelectDate={(iso) => {
                onSelectDate(iso);
                setPickedDate(null);
              }}
              taskCountByDate={taskCountByDate}
              isDark={isDark}
              compact
            />
          </div>
        </div>
      )}

      {/* Scrollable Task Body */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {filteredTasks.length === 0 ? (
          <div
            onClick={() => inputRef.current?.focus()}
            className="h-full min-h-[140px] flex flex-col items-center justify-center text-center px-6 cursor-text"
          >
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center mb-2.5 ${
                isDark ? "bg-white/6 text-zinc-500" : "bg-black/[0.04] text-zinc-400"
              }`}
            >
              <CheckCheck size={22} />
            </div>
            <p
              className={`text-[13.5px] font-medium ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              {isCompletedView
                ? "暂无已完成的任务"
                : searchQuery
                ? "没有找到匹配的待办"
                : isCalendarView
                ? `${formatShortDateLabel(selectedDate)}暂无安排`
                : "此刻清爽无待办"}
            </p>
            {!isCompletedView && !searchQuery && (
              <p
                className={`text-[11.5px] mt-1 ${
                  isDark ? "text-zinc-500" : "text-zinc-400"
                }`}
              >
                {isCalendarView
                  ? `直接在下方输入并回车，即可添加到「${formatShortDateLabel(selectedDate)}」`
                  : "在下方输入内容按回车，点击右侧日历图标可指定任意日期"}
              </p>
            )}
          </div>
        ) : groups ? (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.key}>
                <div
                  className="px-2.5 pb-1 text-[12px] font-bold tracking-tight flex items-center justify-between"
                  style={{
                    color:
                      group.color || (isDark ? "#A1A1AA" : "#71717A"),
                  }}
                >
                  <span>{group.label}</span>
                  <span className="text-[11px] font-medium opacity-70 tabular-nums">
                    {group.items.length}
                  </span>
                </div>
                {group.items.map((t) =>
                  renderTask(
                    t,
                    selection.type === "smart" && selection.id !== "all"
                  )
                )}
              </div>
            ))}
          </div>
        ) : (
          <div>
            {filteredTasks.map((t) =>
              renderTask(t, selection.type === "smart" || Boolean(searchQuery))
            )}
          </div>
        )}
      </div>

      {/* Bottom Inline Quick Composer with Full Date Picker */}
      {!isCompletedView && (
        <form
          onSubmit={handleSubmitNew}
          className={`relative px-4 py-2.5 border-t shrink-0 ${
            isDark ? "border-white/8" : "border-black/[0.06]"
          }`}
        >
          <div
            className={`relative flex items-center gap-2 px-3 py-2 rounded-2xl border transition-colors ${
              isDark
                ? "bg-white/[0.06] border-white/8 focus-within:border-[#007AFF]/70"
                : "bg-black/[0.035] border-transparent focus-within:bg-white focus-within:border-[#007AFF]/50 focus-within:shadow-xs"
            }`}
          >
            <Plus
              size={16}
              style={{ color: headerInfo.color }}
              className="shrink-0"
            />
            <input
              ref={inputRef}
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={
                isCalendarView
                  ? `添加到「${formatShortDateLabel(selectedDate)}」… 按 Enter 创建`
                  : `添加到「${headerInfo.title}」… 按 Enter 创建`
              }
              className={`flex-1 bg-transparent text-[13px] outline-none min-w-0 ${
                isDark
                  ? "text-zinc-100 placeholder:text-zinc-500"
                  : "text-zinc-800 placeholder:text-zinc-400"
              }`}
            />

            {/* Selected Date Pill */}
            {(pickedDate || pickedTime) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#007AFF]/14 text-[#007AFF] text-[11px] font-medium shrink-0 tabular-nums">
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
            )}

            <button
              type="button"
              onClick={() => setDatePickerOpen((v) => !v)}
              title="选择任意到期日期与提醒时间"
              className={`h-6 px-1.5 rounded-lg flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                datePickerOpen || pickedDate || pickedTime
                  ? "bg-[#007AFF] text-white"
                  : isDark
                  ? "text-zinc-400 hover:bg-white/10"
                  : "text-zinc-500 hover:bg-black/6"
              }`}
            >
              <Calendar size={12.5} />
            </button>

            <button
              type="button"
              onClick={() => setQuickFlag((v) => !v)}
              title="添加旗标"
              className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                quickFlag
                  ? "bg-[#FF9500] text-white"
                  : isDark
                  ? "text-zinc-400 hover:bg-white/10"
                  : "text-zinc-400 hover:bg-black/6"
              }`}
            >
              <Flag size={12.5} />
            </button>

            <DatePickerPopover
              open={datePickerOpen}
              onClose={() => setDatePickerOpen(false)}
              selectedDate={effectiveDateForComposer}
              selectedTime={pickedTime}
              onChangeDate={(d) => {
                setPickedDate(d);
                if (d && isCalendarView) {
                  onSelectDate(d);
                }
              }}
              onChangeTime={setPickedTime}
              taskCountByDate={taskCountByDate}
              isDark={isDark}
            />
          </div>
        </form>
      )}
    </div>
  );
}

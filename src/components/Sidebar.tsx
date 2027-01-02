import { useState } from "react";
import {
  Calendar,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Flag,
  Inbox,
  Pencil,
  Plus,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { formatShortDateLabel } from "../lib/dateUtils";
import type { ActiveSelection, ReminderList, SmartFilter } from "../types/todo";
import { IconGlyph } from "./IconGlyph";

interface SidebarProps {
  lists: ReminderList[];
  selection: ActiveSelection;
  onSelect: (sel: ActiveSelection) => void;
  selectedDate: string;
  counts: {
    today: number;
    scheduled: number;
    all: number;
    flagged: number;
    completed: number;
    subscriptions: number;
    subscriptionsDueSoon: number;
    ledgerMonthCount: number;
    ledgerMonthExpenseCNY: number;
    byList: Record<string, number>;
    byDate: Record<string, number>;
  };
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isDark: boolean;
  sidebarBg: string;
  onAddList: () => void;
  onEditList: (list: ReminderList) => void;
  onDropTaskToList: (taskId: string, listId: string) => void;
}

export function Sidebar({
  lists,
  selection,
  onSelect,
  selectedDate,
  counts,
  searchQuery,
  onSearchChange,
  isDark,
  sidebarBg,
  onAddList,
  onEditList,
  onDropTaskToList,
}: SidebarProps) {
  const [dragOverListId, setDragOverListId] = useState<string | null>(null);

  const smartCards: {
    id: SmartFilter;
    label: string;
    count: number;
    color: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "today",
      label: "今天",
      count: counts.today,
      color: "#007AFF",
      icon: <Calendar size={14} strokeWidth={2.3} />,
    },
    {
      id: "scheduled",
      label: "计划",
      count: counts.scheduled,
      color: "#FF3B30",
      icon: <CalendarClock size={14} strokeWidth={2.3} />,
    },
    {
      id: "all",
      label: "全部",
      count: counts.all,
      color: isDark ? "#636366" : "#3A3A3C",
      icon: <Inbox size={14} strokeWidth={2.3} />,
    },
    {
      id: "flagged",
      label: "旗标",
      count: counts.flagged,
      color: "#FF9500",
      icon: <Flag size={14} strokeWidth={2.3} />,
    },
  ];

  return (
    <aside
      className={`w-[238px] shrink-0 flex flex-col border-r h-full overflow-hidden ${
        isDark ? "border-white/8" : "border-black/[0.07]"
      }`}
      style={{ backgroundColor: sidebarBg }}
    >
      {/* Search Box */}
      <div className="px-3 pt-1 pb-2.5">
        <div
          className={`flex items-center gap-1.5 px-2.5 h-8 rounded-xl border transition-colors ${
            isDark
              ? "bg-white/7 border-white/8 focus-within:border-[#007AFF]/70"
              : "bg-black/[0.045] border-transparent focus-within:bg-white focus-within:border-[#007AFF]/60"
          }`}
        >
          <Search
            size={13}
            className={isDark ? "text-zinc-400" : "text-zinc-400"}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜索提醒事项"
            className={`flex-1 bg-transparent text-[12.5px] outline-none ${
              isDark
                ? "text-zinc-100 placeholder:text-zinc-500"
                : "text-zinc-800 placeholder:text-zinc-400"
            }`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Smart Cards + Custom Lists */}
      <div className="flex-1 overflow-y-auto px-3 pb-2 space-y-4">
        {/* 2x2 Apple Smart Cards */}
        <div className="grid grid-cols-2 gap-2">
          {smartCards.map((card) => {
            const active =
              !searchQuery &&
              selection.type === "smart" &&
              selection.id === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  onSearchChange("");
                  onSelect({ type: "smart", id: card.id });
                }}
                className={`p-2.5 rounded-2xl text-left transition-all cursor-pointer border ${
                  active
                    ? "text-white shadow-md border-transparent scale-[1.01]"
                    : isDark
                    ? "bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.05] text-zinc-200"
                    : "bg-white/85 hover:bg-white border-black/[0.04] text-zinc-700 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                }`}
                style={active ? { backgroundColor: card.color } : undefined}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center transition-colors"
                    style={{
                      backgroundColor: active ? "#FFFFFF" : card.color,
                      color: active ? card.color : "#FFFFFF",
                    }}
                  >
                    {card.icon}
                  </span>
                  <span
                    className={`text-[20px] font-bold leading-none tabular-nums ${
                      active
                        ? "text-white"
                        : isDark
                        ? "text-zinc-100"
                        : "text-zinc-900"
                    }`}
                  >
                    {card.count}
                  </span>
                </div>
                <div
                  className={`mt-2 text-[12px] font-semibold tracking-tight ${
                    active
                      ? "text-white/95"
                      : isDark
                      ? "text-zinc-400"
                      : "text-zinc-500"
                  }`}
                >
                  {card.label}
                </div>
              </button>
            );
          })}
        </div>

        {/* Calendar & Completed Smart Rows */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              onSearchChange("");
              onSelect({ type: "smart", id: "calendar" });
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
              !searchQuery &&
              selection.type === "smart" &&
              selection.id === "calendar"
                ? "bg-[#5856D6] text-white shadow-sm"
                : isDark
                ? "text-zinc-300 hover:bg-white/8"
                : "text-zinc-700 hover:bg-black/[0.05]"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "calendar"
                      ? "#FFFFFF"
                      : "#5856D6",
                  color:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "calendar"
                      ? "#5856D6"
                      : "#FFFFFF",
                }}
              >
                <CalendarDays size={13} strokeWidth={2.3} />
              </span>
              <span className="truncate">按日期</span>
              <span
                className={`text-[10.5px] px-1.5 py-0.5 rounded-md tabular-nums ${
                  !searchQuery &&
                  selection.type === "smart" &&
                  selection.id === "calendar"
                    ? "bg-white/20 text-white"
                    : isDark
                    ? "bg-white/8 text-zinc-400"
                    : "bg-black/[0.05] text-zinc-500"
                }`}
              >
                {formatShortDateLabel(selectedDate)}
              </span>
            </span>
            <span className="text-[12px] opacity-75 tabular-nums">
              {counts.byDate[selectedDate] || 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSearchChange("");
              onSelect({ type: "smart", id: "completed" });
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
              !searchQuery &&
              selection.type === "smart" &&
              selection.id === "completed"
                ? "bg-[#34C759] text-white shadow-sm"
                : isDark
                ? "text-zinc-300 hover:bg-white/8"
                : "text-zinc-700 hover:bg-black/[0.05]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center"
                style={{
                  backgroundColor:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "completed"
                      ? "#FFFFFF"
                      : "#34C759",
                  color:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "completed"
                      ? "#34C759"
                      : "#FFFFFF",
                }}
              >
                <CheckCircle2 size={13} strokeWidth={2.3} />
              </span>
              已完成
            </span>
            <span className="text-[12px] opacity-75 tabular-nums">
              {counts.completed}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSearchChange("");
              onSelect({ type: "smart", id: "subscriptions" });
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
              !searchQuery &&
              selection.type === "smart" &&
              selection.id === "subscriptions"
                ? "bg-[#AF52DE] text-white shadow-sm"
                : isDark
                ? "text-zinc-300 hover:bg-white/8"
                : "text-zinc-700 hover:bg-black/[0.05]"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "subscriptions"
                      ? "#FFFFFF"
                      : "#AF52DE",
                  color:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "subscriptions"
                      ? "#AF52DE"
                      : "#FFFFFF",
                }}
              >
                <CreditCard size={13} strokeWidth={2.3} />
              </span>
              <span className="truncate">订阅雷达</span>
              {counts.subscriptionsDueSoon > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 font-semibold ${
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "subscriptions"
                      ? "bg-white/22 text-white"
                      : "bg-[#FF9500]/18 text-[#FF9500]"
                  }`}
                >
                  {counts.subscriptionsDueSoon}将扣
                </span>
              )}
            </span>
            <span className="text-[12px] opacity-75 tabular-nums">
              {counts.subscriptions}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSearchChange("");
              onSelect({ type: "smart", id: "ledger" });
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
              !searchQuery &&
              selection.type === "smart" &&
              selection.id === "ledger"
                ? "bg-[#34C759] text-white shadow-sm"
                : isDark
                ? "text-zinc-300 hover:bg-white/8"
                : "text-zinc-700 hover:bg-black/[0.05]"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "ledger"
                      ? "#FFFFFF"
                      : "#34C759",
                  color:
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "ledger"
                      ? "#34C759"
                      : "#FFFFFF",
                }}
              >
                <Wallet size={13} strokeWidth={2.3} />
              </span>
              <span className="truncate">收支记账</span>
              {counts.ledgerMonthExpenseCNY > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 font-semibold ${
                    !searchQuery &&
                    selection.type === "smart" &&
                    selection.id === "ledger"
                      ? "bg-white/22 text-white"
                      : isDark
                      ? "bg-white/8 text-zinc-400"
                      : "bg-black/[0.05] text-zinc-500"
                  }`}
                >
                  ¥{Math.round(counts.ledgerMonthExpenseCNY)}
                </span>
              )}
            </span>
            <span className="text-[12px] opacity-75 tabular-nums">
              {counts.ledgerMonthCount}
            </span>
          </button>
        </div>

        {/* My Lists */}
        <div className="space-y-1">
          <div
            className={`px-2 text-[11px] font-semibold tracking-wide ${
              isDark ? "text-zinc-500" : "text-zinc-400"
            }`}
          >
            我的列表
          </div>

          {lists.map((list) => {
            const active =
              !searchQuery &&
              selection.type === "list" &&
              selection.id === list.id;
            const count = counts.byList[list.id] || 0;
            const isDragTarget = dragOverListId === list.id;

            return (
              <div
                key={list.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverListId(list.id);
                }}
                onDragLeave={() => setDragOverListId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverListId(null);
                  const taskId = e.dataTransfer.getData("text/plain");
                  if (taskId) onDropTaskToList(taskId, list.id);
                }}
                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-xl transition-all cursor-pointer ${
                  isDragTarget
                    ? "ring-2 ring-[#007AFF] bg-[#007AFF]/12"
                    : active
                    ? "bg-[#007AFF] text-white shadow-sm"
                    : isDark
                    ? "text-zinc-200 hover:bg-white/8"
                    : "text-zinc-700 hover:bg-black/[0.05]"
                }`}
                onClick={() => {
                  onSearchChange("");
                  onSelect({ type: "list", id: list.id });
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: active ? "#FFFFFF" : list.color,
                      color: active ? list.color : "#FFFFFF",
                    }}
                  >
                    <IconGlyph name={list.icon} size={12.5} />
                  </span>
                  <span className="text-[13px] font-medium truncate">
                    {list.name}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditList(list);
                    }}
                    title="编辑列表"
                    className={`w-5 h-5 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                      active
                        ? "hover:bg-white/20 text-white"
                        : isDark
                        ? "hover:bg-white/12 text-zinc-400"
                        : "hover:bg-black/10 text-zinc-500"
                    }`}
                  >
                    <Pencil size={11} />
                  </button>
                  <span
                    className={`text-[12px] tabular-nums min-w-[14px] text-right ${
                      active ? "text-white/90" : "opacity-60"
                    }`}
                  >
                    {count}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Add List Button */}
      <div
        className={`px-3 py-2.5 border-t ${
          isDark ? "border-white/8" : "border-black/[0.06]"
        }`}
      >
        <button
          type="button"
          onClick={onAddList}
          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
            isDark
              ? "text-zinc-300 hover:bg-white/8"
              : "text-zinc-600 hover:bg-black/[0.05]"
          }`}
        >
          <Plus size={15} />
          添加列表
        </button>
      </div>
    </aside>
  );
}

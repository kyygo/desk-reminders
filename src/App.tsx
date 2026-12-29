import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { ListModal } from "./components/ListModal";
import { SettingsPopover } from "./components/SettingsPopover";
import { Sidebar } from "./components/Sidebar";
import { TaskListView } from "./components/TaskListView";
import { TitleBarControls } from "./components/TitleBarControls";
import { WidgetView } from "./components/WidgetView";
import { useRemindersStore } from "./hooks/useRemindersStore";
import * as api from "./lib/tauriApi";
import type { PinMode, ReminderList } from "./types/todo";

export function App() {
  const {
    store,
    isDark,
    selection,
    setSelection,
    selectedDate,
    setSelectedDate,
    searchQuery,
    setSearchQuery,
    counts,
    pendingCompleteIds,
    undoToast,
    undoLastComplete,
    statusBanner,
    showBanner,
    addTask,
    updateTask,
    toggleTaskComplete,
    deleteTask,
    clearCompletedTasks,
    reorderTasks,
    moveTaskToList,
    addList,
    updateList,
    deleteList,
    updateSettings,
    switchViewMode,
    switchPinMode,
    changeGlobalShortcut,
  } = useRemindersStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<ReminderList | null>(null);

  if (!store) {
    return null;
  }

  const { settings, lists, tasks } = store;
  const opacity = settings.opacity;

  // Dynamic glass alpha controlled smoothly by the user's opacity slider
  const mainBg = isDark
    ? `rgba(26, 26, 30, ${opacity.toFixed(2)})`
    : `rgba(255, 255, 255, ${opacity.toFixed(2)})`;
  const sidebarBg = isDark
    ? `rgba(36, 36, 42, ${Math.min(1, opacity * 0.96).toFixed(2)})`
    : `rgba(243, 243, 248, ${Math.min(1, opacity * 0.96).toFixed(2)})`;

  const cyclePinMode = () => {
    const order: PinMode[] = ["normal", "top", "desktop"];
    const next = order[(order.indexOf(settings.pinMode) + 1) % order.length];
    switchPinMode(next);
  };

  const toggleViewMode = () => {
    switchViewMode(settings.viewMode === "widget" ? "full" : "widget");
  };

  const handleOpenQuickAdd = () => {
    if (api.isTauriEnv()) {
      api.showQuickAdd().catch(() => {});
    } else {
      showBanner(`在桌面客户端按 ${settings.globalShortcut} 呼出全局速记框`);
    }
  };

  return (
    <div className="h-full w-full p-1.5 bg-transparent">
      <div
        className={`relative h-full w-full rounded-[20px] overflow-hidden flex flex-col border ${
          isDark
            ? "border-white/[0.14] shadow-[0_12px_36px_rgba(0,0,0,0.45)] text-zinc-100"
            : "border-black/[0.10] shadow-[0_12px_36px_rgba(15,23,42,0.16)] text-zinc-800"
        }`}
        style={{ backgroundColor: mainBg }}
      >
        {/* Top macOS Draggable Title Bar */}
        <TitleBarControls
          viewMode={settings.viewMode}
          pinMode={settings.pinMode}
          isDark={isDark}
          onToggleViewMode={toggleViewMode}
          onCyclePinMode={cyclePinMode}
          onOpenSettings={() => setSettingsOpen((v) => !v)}
          onQuickAdd={handleOpenQuickAdd}
          settingsOpen={settingsOpen}
          title={settings.viewMode === "full" ? "DeskReminders" : undefined}
        />

        {/* Dual Mode Body */}
        {settings.viewMode === "widget" ? (
          <WidgetView
            lists={lists}
            tasks={tasks}
            selection={selection}
            onSelect={setSelection}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            pillOrder={settings.pillOrder ?? []}
            onReorderPills={(pillOrder) => updateSettings({ pillOrder })}
            counts={counts}
            isDark={isDark}
            pendingCompleteIds={pendingCompleteIds}
            onAddTask={addTask}
            onToggleComplete={toggleTaskComplete}
            onUpdateTask={updateTask}
            onDeleteTask={deleteTask}
            onReorderTasks={reorderTasks}
          />
        ) : (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <Sidebar
              lists={lists}
              selection={selection}
              onSelect={setSelection}
              selectedDate={selectedDate}
              counts={counts}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              isDark={isDark}
              sidebarBg={sidebarBg}
              onAddList={() => {
                setEditingList(null);
                setListModalOpen(true);
              }}
              onEditList={(list) => {
                setEditingList(list);
                setListModalOpen(true);
              }}
              onDropTaskToList={moveTaskToList}
            />

            <TaskListView
              lists={lists}
              tasks={tasks}
              selection={selection}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              taskCountByDate={counts.byDate}
              searchQuery={searchQuery}
              showCompleted={settings.showCompleted}
              onToggleShowCompleted={() =>
                updateSettings({ showCompleted: !settings.showCompleted })
              }
              onClearCompleted={clearCompletedTasks}
              isDark={isDark}
              pendingCompleteIds={pendingCompleteIds}
              onAddTask={addTask}
              onToggleComplete={toggleTaskComplete}
              onUpdateTask={updateTask}
              onDeleteTask={deleteTask}
              onReorderTasks={reorderTasks}
            />
          </div>
        )}

        {/* Undo Complete Floating Pill */}
        {undoToast && (
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-40 animate-fade-up">
            <div
              className={`flex items-center gap-2.5 px-3.5 py-2 rounded-full shadow-lg border text-[12px] backdrop-blur-xl ${
                isDark
                  ? "bg-[#2C2C32]/95 border-white/12 text-zinc-100"
                  : "bg-zinc-900/90 border-white/10 text-white"
              }`}
            >
              <span className="max-w-[160px] truncate">
                已完成「{undoToast.title}」
              </span>
              <button
                type="button"
                onClick={undoLastComplete}
                className="flex items-center gap-1 font-semibold text-[#5AC8FA] hover:text-white cursor-pointer shrink-0"
              >
                <RotateCcw size={12} /> 撤销
              </button>
            </div>
          </div>
        )}

        {/* Subtle Status Notification Banner */}
        {statusBanner && (
          <div className="absolute top-11 left-1/2 -translate-x-1/2 z-40 pointer-events-none animate-fade-up">
            <div
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium shadow-md border backdrop-blur-xl whitespace-nowrap ${
                isDark
                  ? "bg-[#2E2E34]/95 border-white/12 text-zinc-100"
                  : "bg-zinc-900/88 border-white/10 text-white"
              }`}
            >
              {statusBanner}
            </div>
          </div>
        )}

        {/* Settings Popover */}
        <SettingsPopover
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          isDark={isDark}
          onUpdateSettings={updateSettings}
          onSwitchPinMode={switchPinMode}
          onChangeShortcut={changeGlobalShortcut}
          onShowBanner={showBanner}
        />

        {/* Add / Edit List Modal */}
        <ListModal
          open={listModalOpen}
          editingList={editingList}
          isDark={isDark}
          onClose={() => setListModalOpen(false)}
          canDelete={lists.length > 1}
          onDelete={deleteList}
          onSave={(name, color, icon) => {
            if (editingList) {
              updateList(editingList.id, { name, color, icon });
            } else {
              addList(name, color, icon);
            }
          }}
        />
      </div>
    </div>
  );
}
export default App;

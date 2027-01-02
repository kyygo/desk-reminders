import { CountdownView } from "./components/CountdownView";
import { useWidgetAppearance } from "./hooks/useWidgetAppearance";
import { fontStacks, widgetBackground } from "./lib/appearance";
import { useState, type CSSProperties } from "react";
import { useDesktopWindows } from "./hooks/useDesktopWindows";
import { MarkdownSync } from "./components/MarkdownSync";
import { WeeklyReview } from "./components/WeeklyReview";
import { BackupHistory } from "./components/BackupHistory";
import { BellRing, RotateCcw, X } from "lucide-react";
import { LedgerView } from "./components/LedgerView";
import { ListModal } from "./components/ListModal";
import { SettingsPopover } from "./components/SettingsPopover";
import { Sidebar } from "./components/Sidebar";
import { SubscriptionView } from "./components/SubscriptionView";
import { TaskListView } from "./components/TaskListView";
import { TitleBarControls } from "./components/TitleBarControls";
import { WidgetView } from "./components/WidgetView";
import { useRemindersStore } from "./hooks/useRemindersStore";
import * as api from "./lib/tauriApi";
import type { PinMode, ReminderList } from "./types/todo";

export function App() {
  const {
    store, clock, loadError, saveError, clearSaveError, reminder, dismissReminder, snooze, importTasks, skipTask,
    isDark: themeDark,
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
    addSubscription,
    updateSubscription,
    deleteSubscription,
    toggleSubscriptionStatus,
    renewSubscription,
    syncSubscriptionToTask,
    importSubscriptions,
    updateExchangeRates,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    importLedgerEntries,
    updateMonthlyBudget,
  } = useRemindersStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<ReminderList | null>(null);

  const [panel, setPanel] = useState<"markdown" | "review" | "history" | null>(null);
  const widget = !!store && (!api.isMainWindow() || store.settings.viewMode === "widget");
  const look = useWidgetAppearance(widget, showBanner);
  const { layout, appearance } = look;
  const isDark = widget && appearance.ink !== "system" ? appearance.ink === "light" : themeDark;
  const locked = widget && appearance.locked;
  const desktop = useDesktopWindows(store, selection, selectedDate, setSelectedDate, setSelection, showBanner,
    { snap: widget && appearance.snap, locked, layout });
  const extra = desktop.isWidgetWindow;
  if (!store) {
    return loadError ? <div className="p-5 rounded-xl bg-white text-zinc-800 text-sm">
      <p>无法加载待办，已暂停编辑。</p><p className="my-2 break-all">{loadError}</p>
      <button className="text-blue-600" onClick={() => location.reload()}>重新加载</button>
    </div> : null;
  }

  const { lists, tasks } = store;
  const subscriptions = store.subscriptions ?? [];
  const ledgerEntries = store.ledger ?? [];
  const isSubscriptionsView =
    !searchQuery.trim() &&
    selection.type === "smart" &&
    selection.id === "subscriptions";
  const isLedgerView =
    !searchQuery.trim() &&
    selection.type === "smart" &&
    selection.id === "ledger";
  const settings = extra ? { ...store.settings, viewMode: "widget" as const,
    pinMode: desktop.widgetPin, opacity: desktop.widgetOpacity } : store.settings;
  const applyPin = extra ? desktop.setWidgetPin : switchPinMode;
  const openPanel = (next: typeof panel) => { setSettingsOpen(false); setPanel(next); };
  const opacity = settings.opacity;
  const idle = look.idle && !settingsOpen && !listModalOpen && !panel && !saveError && !reminder && !undoToast && !statusBanner;
  const shellClasses = widget ? [
    "widget-shell", appearance.surface === "clear" && "is-clear",
    isDark && "light-ink", idle && "is-idle", appearance.autoHide && "auto-hide",
  ].filter(Boolean).join(" ") : "";
  const shellStyle: CSSProperties = widget ? {
    borderRadius: appearance.radius,
    "--accent": appearance.accent,
    "--task-font": fontStacks[appearance.font],
    "--task-size": appearance.size + "px",
    "--task-weight": appearance.weight,
    "--idle-opacity": appearance.fade ? appearance.idleOpacity / 100 : 1,
  } as CSSProperties : {};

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
    applyPin(next);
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
    <div className={"h-full w-full bg-transparent " + (widget && appearance.surface === "acrylic" ? "" : "p-1.5")}
      {...(widget ? look.interactions : {})}>
      <div
        className={`window-surface ${shellClasses} relative h-full w-full rounded-[20px] overflow-hidden flex flex-col border ${
          isDark
            ? "border-white/[0.14] text-zinc-100"
            : "border-black/[0.10] text-zinc-800"
        }`}
        style={widget ? shellStyle : { backgroundColor: mainBg }}
      >
        {widget && <div aria-hidden="true" className="absolute inset-0 pointer-events-none -z-10"
          style={{ background: widgetBackground(appearance, isDark, opacity),
            opacity: ["photo","gradient"].includes(appearance.surface) ? opacity : 1 }}/>}

        {/* Top macOS Draggable Title Bar */}
        <TitleBarControls
          viewMode={settings.viewMode}
          pinMode={settings.pinMode}
          isDark={isDark}
          onToggleViewMode={toggleViewMode}
          onCloseWidget={extra ? desktop.closeWidget : undefined}
          onCyclePinMode={cyclePinMode}
          onOpenSettings={() => setSettingsOpen((v) => !v)}
          onQuickAdd={handleOpenQuickAdd}
          settingsOpen={settingsOpen}
          locked={locked}
          onUnlock={() => look.update({ locked: false })}
          countdown={widget && layout === "countdown"}
          onCountdown={() => {
            if (widget) look.toggleCountdown();
            else if (api.isTauriEnv()) desktop.createWidget("countdown");
            else { look.chooseLayout("countdown"); switchViewMode("widget"); }
          }}
          subscriptionsActive={isSubscriptionsView && !(widget && layout === "countdown")}
          subscriptionsDueSoon={counts.subscriptionsDueSoon}
          onToggleSubscriptions={() => {
            setSearchQuery("");
            if (widget && layout === "countdown") {
              look.toggleCountdown();
              setSelection({ type: "smart", id: "subscriptions" });
            } else if (selection.type === "smart" && selection.id === "subscriptions") {
              setSelection({ type: "smart", id: "today" });
            } else {
              setSelection({ type: "smart", id: "subscriptions" });
            }
          }}
          ledgerActive={isLedgerView && !(widget && layout === "countdown")}
          onToggleLedger={() => {
            setSearchQuery("");
            if (widget && layout === "countdown") {
              look.toggleCountdown();
              setSelection({ type: "smart", id: "ledger" });
            } else if (selection.type === "smart" && selection.id === "ledger") {
              setSelection({ type: "smart", id: "today" });
            } else {
              setSelection({ type: "smart", id: "ledger" });
            }
          }}
          title={settings.viewMode === "full" ? "DeskReminders" : undefined}
        />

        {/* Dual Mode Body */}
        {widget && layout === "countdown" ? (
          <CountdownView
            tasks={tasks} lists={lists} isDark={isDark} windowKey={api.windowLabel()}
            pendingCompleteIds={pendingCompleteIds}
            onAddTask={addTask} onToggleComplete={toggleTaskComplete}
            onUpdateTask={updateTask} onDeleteTask={deleteTask}
            onSkipTask={skipTask} onSnooze={snooze}
          />
        ) : widget && isLedgerView ? (
          <LedgerView
            entries={ledgerEntries}
            exchangeRates={settings.exchangeRates}
            monthlyBudget={settings.monthlyBudget}
            clock={clock}
            isDark={isDark}
            compact
            onAddEntry={addLedgerEntry}
            onUpdateEntry={updateLedgerEntry}
            onDeleteEntry={deleteLedgerEntry}
            onImportEntries={importLedgerEntries}
            onUpdateBudget={updateMonthlyBudget}
            onShowBanner={showBanner}
          />
        ) : widget && isSubscriptionsView ? (
          <SubscriptionView
            subscriptions={subscriptions}
            tasks={tasks}
            exchangeRates={settings.exchangeRates}
            exchangeRatesUpdatedAt={settings.exchangeRatesUpdatedAt}
            clock={clock}
            isDark={isDark}
            compact
            onAddSubscription={addSubscription}
            onUpdateSubscription={updateSubscription}
            onDeleteSubscription={deleteSubscription}
            onToggleSubscriptionStatus={toggleSubscriptionStatus}
            onRenewSubscription={renewSubscription}
            onSyncSubscriptionToTask={syncSubscriptionToTask}
            onImportSubscriptions={importSubscriptions}
            onUpdateExchangeRates={updateExchangeRates}
            onShowBanner={showBanner}
          />
        ) : widget ? (
          <WidgetView
            lists={lists}
            tasks={tasks}
            selection={selection}
            onSelect={setSelection}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            layout={layout}
            pillOrder={settings.pillOrder ?? []}
            onReorderPills={(pillOrder) => updateSettings({ pillOrder })}
            counts={counts}
            isDark={isDark}
            pendingCompleteIds={pendingCompleteIds}
            onAddTask={addTask}
            onToggleComplete={toggleTaskComplete}
            onUpdateTask={updateTask}
            onDeleteTask={deleteTask}
            clock={clock}
            onSnooze={snooze}
            onSkipTask={skipTask}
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

            {isLedgerView ? (
              <LedgerView
                entries={ledgerEntries}
                exchangeRates={settings.exchangeRates}
                monthlyBudget={settings.monthlyBudget}
                clock={clock}
                isDark={isDark}
                onAddEntry={addLedgerEntry}
                onUpdateEntry={updateLedgerEntry}
                onDeleteEntry={deleteLedgerEntry}
                onImportEntries={importLedgerEntries}
                onUpdateBudget={updateMonthlyBudget}
                onShowBanner={showBanner}
              />
            ) : isSubscriptionsView ? (
              <SubscriptionView
                subscriptions={subscriptions}
                tasks={tasks}
                exchangeRates={settings.exchangeRates}
                exchangeRatesUpdatedAt={settings.exchangeRatesUpdatedAt}
                clock={clock}
                isDark={isDark}
                onAddSubscription={addSubscription}
                onUpdateSubscription={updateSubscription}
                onDeleteSubscription={deleteSubscription}
                onToggleSubscriptionStatus={toggleSubscriptionStatus}
                onRenewSubscription={renewSubscription}
                onSyncSubscriptionToTask={syncSubscriptionToTask}
                onImportSubscriptions={importSubscriptions}
                onUpdateExchangeRates={updateExchangeRates}
                onShowBanner={showBanner}
              />
            ) : (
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
                clock={clock}
                onSnooze={snooze}
                onSkipTask={skipTask}
                onReorderTasks={reorderTasks}
              />
            )}
          </div>
        )}

        {reminder && <div className={"absolute inset-x-3 bottom-3 z-40 rounded-2xl border p-3 shadow-xl animate-fade-up " +
          (isDark ? "bg-zinc-800 border-white/10" : "bg-white border-black/10")}>
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-orange-500">
            <BellRing size={15}/> 到期提醒
            <button type="button" className="ml-auto cursor-pointer" aria-label="关闭提醒" onClick={dismissReminder}><X size={14}/></button>
          </div>
          <p className="my-2 truncate text-sm font-medium">{reminder.title}</p>
          <div className="flex gap-1.5 items-center text-[11.5px]">
            <button type="button" className="cursor-pointer rounded-lg bg-blue-500 text-white py-1 px-2" onClick={() => {
              toggleTaskComplete(reminder.id); dismissReminder();
            }}>完成</button>
            <span>稍后提醒</span>
            {[5,10,30].map(n => <button key={n} type="button" className="cursor-pointer px-1 py-1 text-blue-500 hover:bg-blue-500/10 rounded-md"
              onClick={() => snooze(reminder.id, n)}>{n} 分</button>)}
          </div>
        </div>}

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
          <div className="absolute top-11 w-max max-w-[96%] left-1/2 -translate-x-1/2 z-[80] pointer-events-none animate-fade-up">
            <div
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium shadow-md border backdrop-blur-xl text-center break-words ${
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
          isDark={themeDark}
          onUpdateSettings={patch => {
            if (extra && patch.opacity !== undefined) desktop.setWidgetOpacity(patch.opacity);
            else updateSettings(patch);
          }}
          onSwitchPinMode={applyPin}
          onOpenPanel={openPanel}
          extra={extra}
          layout={layout}
          onLayout={look.chooseLayout}
          appearance={appearance}
          onAppearance={look.update}
          onReset={() => {
            look.reset();
            if (extra) desktop.setWidgetOpacity(0.9);
            else updateSettings({ opacity: 0.9 });
          }}
          onCreateWidget={value => { setSettingsOpen(false); desktop.createWidget(value); }}
          onChangeShortcut={changeGlobalShortcut}
          onShowBanner={showBanner}
        />

        {panel === "markdown" && <MarkdownSync store={store} isDark={isDark} onImport={importTasks} onClose={() => setPanel(null)}/>}
        {panel === "review" && <WeeklyReview store={store} isDark={isDark} onClose={() => setPanel(null)}/>}
        {panel === "history" && <BackupHistory revision={store.revision ?? 0} isDark={isDark}
          onClose={() => setPanel(null)} onSuccess={() => { setPanel(null); showBanner("清单和任务已恢复"); }}/>}
        {saveError && <div role="alert" className="absolute inset-x-3 top-12 z-[90] text-xs bg-red-600 text-white rounded-xl p-3 shadow-lg">
          <button type="button" className="float-right cursor-pointer" onClick={clearSaveError} aria-label="关闭错误"><X size={15}/></button>
          更改未保存，请重试。<p className="break-all">{saveError}</p>
        </div>}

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

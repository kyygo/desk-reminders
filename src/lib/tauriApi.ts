import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { changesBetween } from "./storeSync";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  BillingCycle,
  CurrencyCode,
  LedgerCategory,
  LedgerEntry,
  LedgerType,
  PinMode,
  ReminderTask,
  RepeatRule,
  StoreData,
  Subscription,
  SubscriptionCategory,
  ViewMode,
} from "../types/todo";

export const isTauriEnv = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function loadStore(): Promise<StoreData> {
  return invoke<StoreData>("load_store");
}

export function saveChanges(changes: ReturnType<typeof changesBetween>) {
  return invoke<[boolean, StoreData]>("save_changes", { changes });
}

export interface BackupInfo {
  name: string;
  modifiedAt: number;
  taskCount: number;
  listCount: number;
}
export const listBackups = () => invoke<BackupInfo[]>("list_backups");
export const restoreBackup = (backup: BackupInfo, revision: number) =>
  invoke<void>("restore_backup", { name: backup.name, modifiedAt: backup.modifiedAt, revision });

export const windowLabel = () => isTauriEnv() ? getCurrentWindow().label : "main";
export const isMainWindow = () => !isTauriEnv() || getCurrentWindow().label === "main";
export const onStoreError = (cb: (message: string) => void) =>
  listen<string>("store-error", event => cb(event.payload));

export interface QuickTaskParams {
  title: string;
  notes: string;
  listId: string;
  dueDate: string | null;
  dueTime: string | null;
  flagged: boolean;
  priority: number;
  repeat?: RepeatRule;
  advanceMinutes?: number[];
}

export async function addQuickTask(params: QuickTaskParams): Promise<ReminderTask> {
  return invoke<ReminderTask>("add_quick_task", {
    title: params.title,
    notes: params.notes,
    listId: params.listId,
    dueDate: params.dueDate,
    dueTime: params.dueTime,
    flagged: params.flagged,
    priority: params.priority,
    repeat: params.repeat ?? "none",
    advanceMinutes: params.advanceMinutes ?? [],
  });
}

export async function addQuickTasksBatch(items: QuickTaskParams[]): Promise<number> {
  return invoke<number>("add_quick_tasks_batch", {
    items: items.map((item) => ({
      title: item.title,
      notes: item.notes,
      listId: item.listId,
      dueDate: item.dueDate,
      dueTime: item.dueTime,
      flagged: item.flagged,
      priority: item.priority,
      repeat: item.repeat ?? "none",
      advanceMinutes: item.advanceMinutes ?? [],
    })),
  });
}

export async function addQuickLedger(params: {
  entryType: LedgerType;
  amount: number;
  currency: CurrencyCode;
  category: LedgerCategory;
  title: string;
  date: string;
  notes: string;
}): Promise<LedgerEntry> {
  return invoke<LedgerEntry>("add_quick_ledger", {
    entryType: params.entryType,
    amount: params.amount,
    currency: params.currency,
    category: params.category,
    title: params.title,
    date: params.date,
    notes: params.notes,
  });
}

export async function addQuickSubscription(params: {
  name: string;
  price: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  nextBillingDate: string;
  billingAnchorDay?: number | null;
  category: SubscriptionCategory;
  color: string;
  autoRenew: boolean;
  remindDaysBefore: number;
  includeFirstPayment: boolean;
  notes: string;
  syncTask?: QuickTaskParams | null;
}): Promise<Subscription> {
  return invoke<Subscription>("add_quick_subscription", {
    name: params.name,
    price: params.price,
    currency: params.currency,
    cycle: params.cycle,
    nextBillingDate: params.nextBillingDate,
    billingAnchorDay: params.billingAnchorDay ?? null,
    category: params.category,
    color: params.color,
    autoRenew: params.autoRenew,
    remindDaysBefore: params.remindDaysBefore,
    includeFirstPayment: params.includeFirstPayment,
    notes: params.notes,
    syncTask: params.syncTask
      ? {
          title: params.syncTask.title,
          notes: params.syncTask.notes,
          listId: params.syncTask.listId,
          dueDate: params.syncTask.dueDate,
          dueTime: params.syncTask.dueTime,
          flagged: params.syncTask.flagged,
          priority: params.syncTask.priority,
          repeat: params.syncTask.repeat ?? "none",
          advanceMinutes: params.syncTask.advanceMinutes ?? [],
        }
      : null,
  });
}

export async function setViewMode(mode: ViewMode): Promise<StoreData> {
  return invoke<StoreData>("set_view_mode", { mode });
}

export async function setPinMode(mode: PinMode): Promise<StoreData> {
  return invoke<StoreData>("set_pin_mode", { mode });
}

export async function updateGlobalShortcut(shortcut: string): Promise<StoreData> {
  return invoke<StoreData>("update_global_shortcut", { shortcut });
}

export async function showQuickAdd(): Promise<void> {
  return invoke("show_quick_add");
}

export async function hideQuickAdd(): Promise<void> {
  return invoke("hide_quick_add");
}

export async function hideMainToTray(): Promise<void> {
  return invoke("hide_main_to_tray");
}

export async function minimizeMainWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  await getCurrentWindow().minimize();
}

export async function startWindowDrag(): Promise<void> {
  if (!isTauriEnv()) return;
  await getCurrentWindow().startDragging();
}

export async function sendTestNotification(): Promise<void> {
  return invoke("send_test_notification");
}

export async function getDataPath(): Promise<string> {
  return invoke<string>("get_data_path");
}

export async function openDataFolder(): Promise<void> {
  return invoke("open_data_folder");
}

export async function getAutostart(): Promise<boolean> {
  return invoke<boolean>("get_autostart");
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  return invoke<boolean>("set_autostart", { enabled });
}

export function onStoreUpdated(cb: (store: StoreData) => void): Promise<UnlistenFn> {
  return listen<StoreData>("store-updated", (event) => {
    cb(event.payload);
  });
}

export function onQuickAddOpened(cb: () => void): Promise<UnlistenFn> {
  return listen("quick-add-opened", () => {
    cb();
  });
}

export function onAdvanceTriggered(cb: (message: string) => void): Promise<UnlistenFn> {
  return listen<string>("advance-triggered", event => cb(event.payload));
}

export function onReminderTriggered(cb: (title: string) => void): Promise<UnlistenFn> {
  return listen<string>("reminder-triggered", (event) => {
    cb(event.payload);
  });
}

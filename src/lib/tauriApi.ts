import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { PinMode, ReminderTask, StoreData, ViewMode } from "../types/todo";

export const isTauriEnv = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function loadStore(): Promise<StoreData> {
  return invoke<StoreData>("load_store");
}

export async function saveStore(data: StoreData): Promise<void> {
  return invoke("save_store", { data });
}

export async function addQuickTask(params: {
  title: string;
  notes: string;
  listId: string;
  dueDate: string | null;
  dueTime: string | null;
  flagged: boolean;
  priority: number;
}): Promise<ReminderTask> {
  return invoke<ReminderTask>("add_quick_task", {
    title: params.title,
    notes: params.notes,
    listId: params.listId,
    dueDate: params.dueDate,
    dueTime: params.dueTime,
    flagged: params.flagged,
    priority: params.priority,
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

export function onReminderTriggered(cb: (title: string) => void): Promise<UnlistenFn> {
  return listen<string>("reminder-triggered", (event) => {
    cb(event.payload);
  });
}

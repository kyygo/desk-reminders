mod models;
mod storage;
mod win_desktop;

use chrono::{Local, NaiveDate, NaiveDateTime, NaiveTime};
use models::{ReminderTask, StoreData};
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Size, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

struct AppState {
    store: Mutex<StoreData>,
    data_path: PathBuf,
}

fn emit_store_updated(app: &AppHandle, store: &StoreData) {
    let _ = app.emit("store-updated", store);
}

fn show_and_focus_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn toggle_quick_add_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("quick-add") {
        let is_visible = win.is_visible().unwrap_or(false);
        if is_visible {
            let _ = win.hide();
        } else {
            let _ = win.center();
            let _ = win.show();
            let _ = win.set_focus();
            let _ = win.emit("quick-add-opened", ());
        }
    }
}

fn register_shortcut(app: &AppHandle, shortcut_str: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    gs.on_shortcut(shortcut_str, move |app, _shortcut, event| {
        if event.state() == ShortcutState::Pressed {
            toggle_quick_add_window(app);
        }
    })
    .map_err(|e| format!("注册快捷键 {shortcut_str} 失败（可能已被其他程序占用）: {e}"))?;
    Ok(())
}

fn apply_view_mode_internal(app: &AppHandle, mode: &str, store: &mut StoreData) -> Result<(), String> {
    let target_mode = if mode == "full" { "full" } else { "widget" };
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(scale) = win.scale_factor() {
            if let Ok(phys) = win.inner_size() {
                let logical_w = phys.width as f64 / scale;
                let logical_h = phys.height as f64 / scale;
                if store.settings.view_mode == "full" && logical_w >= 620.0 {
                    store.settings.full_bounds.width = logical_w;
                    store.settings.full_bounds.height = logical_h;
                } else if store.settings.view_mode == "widget" && logical_w <= 560.0 {
                    store.settings.widget_bounds.width = logical_w;
                    store.settings.widget_bounds.height = logical_h;
                }
            }
        }

        let (w, h, min_w, min_h) = if target_mode == "full" {
            (
                store.settings.full_bounds.width.clamp(720.0, 1400.0),
                store.settings.full_bounds.height.clamp(480.0, 1000.0),
                660.0,
                440.0,
            )
        } else {
            (
                store.settings.widget_bounds.width.clamp(310.0, 520.0),
                store.settings.widget_bounds.height.clamp(380.0, 860.0),
                300.0,
                360.0,
            )
        };

        let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(min_w, min_h))));
        let _ = win.set_size(Size::Logical(LogicalSize::new(w, h)));
    }
    store.settings.view_mode = target_mode.to_string();
    Ok(())
}

#[tauri::command]
fn load_store(state: State<'_, AppState>) -> Result<StoreData, String> {
    let guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn save_store(
    app: AppHandle,
    state: State<'_, AppState>,
    data: StoreData,
) -> Result<(), String> {
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    *guard = data.clone();
    storage::save_to_disk(&state.data_path, &guard)?;
    emit_store_updated(&app, &guard);
    Ok(())
}

#[tauri::command]
fn add_quick_task(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    notes: String,
    list_id: String,
    due_date: Option<String>,
    due_time: Option<String>,
    flagged: bool,
    priority: u8,
) -> Result<ReminderTask, String> {
    let trimmed = title.trim().to_string();
    if trimmed.is_empty() {
        return Err("任务标题不能为空".to_string());
    }

    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let ts = Local::now().timestamp_millis();
    let min_order = guard.tasks.iter().map(|t| t.order).min().unwrap_or(0);
    let resolved_list = if guard.lists.iter().any(|l| l.id == list_id) {
        list_id
    } else {
        guard
            .lists
            .first()
            .map(|l| l.id.clone())
            .unwrap_or_else(|| "inbox".to_string())
    };

    let task = ReminderTask {
        id: format!("task-{ts}"),
        list_id: resolved_list,
        title: trimmed,
        notes: notes.trim().to_string(),
        completed: false,
        completed_at: None,
        due_date,
        due_time,
        flagged,
        priority: priority.min(3),
        order: min_order - 1,
        created_at: ts,
        notified: false,
    };

    guard.tasks.insert(0, task.clone());
    storage::save_to_disk(&state.data_path, &guard)?;
    emit_store_updated(&app, &guard);
    Ok(task)
}

#[tauri::command]
fn set_view_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
) -> Result<StoreData, String> {
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    apply_view_mode_internal(&app, &mode, &mut guard)?;
    storage::save_to_disk(&state.data_path, &guard)?;
    emit_store_updated(&app, &guard);
    Ok(guard.clone())
}

#[tauri::command]
fn set_pin_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
) -> Result<StoreData, String> {
    let normalized = match mode.as_str() {
        "desktop" | "top" | "normal" => mode,
        _ => "normal".to_string(),
    };
    if let Some(win) = app.get_webview_window("main") {
        win_desktop::apply_pin_mode(&win, &normalized)?;
    }
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    guard.settings.pin_mode = normalized;
    storage::save_to_disk(&state.data_path, &guard)?;
    emit_store_updated(&app, &guard);
    Ok(guard.clone())
}

#[tauri::command]
fn update_global_shortcut(
    app: AppHandle,
    state: State<'_, AppState>,
    shortcut: String,
) -> Result<StoreData, String> {
    let trimmed = shortcut.trim().to_string();
    if trimmed.is_empty() {
        return Err("快捷键不能为空".to_string());
    }
    register_shortcut(&app, &trimmed)?;
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    guard.settings.global_shortcut = trimmed;
    storage::save_to_disk(&state.data_path, &guard)?;
    emit_store_updated(&app, &guard);
    Ok(guard.clone())
}

#[tauri::command]
fn show_quick_add(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("quick-add") {
        let _ = win.center();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("quick-add-opened", ());
    }
    Ok(())
}

#[tauri::command]
fn hide_quick_add(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("quick-add") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn hide_main_to_tray(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn send_test_notification(app: AppHandle) -> Result<(), String> {
    app.notification()
        .builder()
        .title("DeskReminders 提醒测试")
        .body("桌面提醒通知已就绪！到期任务将通过 Windows 系统通知准时提醒你。")
        .show()
        .map_err(|e| format!("发送通知失败: {e}"))?;
    let _ = app.emit("reminder-triggered", "测试提醒");
    Ok(())
}

#[tauri::command]
fn get_data_path(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.data_path.to_string_lossy().to_string())
}

#[tauri::command]
fn open_data_folder(state: State<'_, AppState>) -> Result<(), String> {
    if let Some(parent) = state.data_path.parent() {
        #[cfg(windows)]
        {
            Command::new("explorer")
                .arg(parent)
                .spawn()
                .map_err(|e| format!("打开文件夹失败: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch()
        .is_enabled()
        .map_err(|e| format!("读取开机自启状态失败: {e}"))
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    if enabled {
        app.autolaunch()
            .enable()
            .map_err(|e| format!("开启开机自启失败: {e}"))?;
    } else {
        app.autolaunch()
            .disable()
            .map_err(|e| format!("关闭开机自启失败: {e}"))?;
    }
    app.autolaunch()
        .is_enabled()
        .map_err(|e| format!("读取开机自启状态失败: {e}"))
}

fn spawn_reminder_checker(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        let state = app.state::<AppState>();
        let now = Local::now().naive_local();
        let mut due_notifications: Vec<(String, String)> = Vec::new();
        let mut changed = false;

        if let Ok(mut guard) = state.store.lock() {
            let lists_snapshot = guard.lists.clone();
            for task in &mut guard.tasks {
                if task.completed || task.notified {
                    continue;
                }
                let (Some(date_str), Some(time_str)) = (&task.due_date, &task.due_time) else {
                    continue;
                };
                if time_str.trim().is_empty() {
                    continue;
                }
                if let (Ok(date), Ok(time)) = (
                    NaiveDate::parse_from_str(date_str, "%Y-%m-%d"),
                    NaiveTime::parse_from_str(time_str, "%H:%M"),
                ) {
                    let due_dt = NaiveDateTime::new(date, time);
                    // Only fire reminders within a 24h window so ancient overdue items don't spam
                    let diff_secs = (now - due_dt).num_seconds();
                    if (0..=86400).contains(&diff_secs) {
                        task.notified = true;
                        changed = true;
                        let list_name = lists_snapshot
                            .iter()
                            .find(|l| l.id == task.list_id)
                            .map(|l| l.name.clone())
                            .unwrap_or_else(|| "提醒事项".to_string());
                        let body = if task.notes.is_empty() {
                            format!("清单：{list_name} · 到期时间 {time_str}")
                        } else {
                            format!("{}（{}）", task.notes, list_name)
                        };
                        due_notifications.push((task.title.clone(), body));
                    }
                }
            }

            if changed {
                let _ = storage::save_to_disk(&state.data_path, &guard);
                emit_store_updated(&app, &guard);
            }
        }

        for (title, body) in due_notifications {
            let _ = app
                .notification()
                .builder()
                .title(&format!("待办提醒：{title}"))
                .body(&body)
                .show();
            let _ = app.emit("reminder-triggered", &title);
        }
    });
}

fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let show_item = MenuItem::with_id(app, "show_hide", "显示 / 隐藏主窗口", true, None::<&str>)?;
    let quick_item = MenuItem::with_id(app, "quick_add", "快速新建待办", true, None::<&str>)?;
    let mode_item = MenuItem::with_id(
        app,
        "toggle_mode",
        "切换小组件 / 完整双栏",
        true,
        None::<&str>,
    )?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let pin_desktop = MenuItem::with_id(app, "pin_desktop", "层级：贴附桌面底层", true, None::<&str>)?;
    let pin_normal = MenuItem::with_id(app, "pin_normal", "层级：普通窗口", true, None::<&str>)?;
    let pin_top = MenuItem::with_id(app, "pin_top", "层级：置顶悬浮", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 DeskReminders", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &quick_item,
            &mode_item,
            &sep1,
            &pin_desktop,
            &pin_normal,
            &pin_top,
            &sep2,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("DeskReminders · 桌面提醒事项")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show_hide" => {
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(false) {
                        let _ = win.hide();
                    } else {
                        show_and_focus_main(app);
                    }
                }
            }
            "quick_add" => {
                toggle_quick_add_window(app);
            }
            "toggle_mode" => {
                let state = app.state::<AppState>();
                if let Ok(mut guard) = state.store.lock() {
                    let next = if guard.settings.view_mode == "full" {
                        "widget"
                    } else {
                        "full"
                    };
                    let _ = apply_view_mode_internal(app, next, &mut guard);
                    let _ = storage::save_to_disk(&state.data_path, &guard);
                    emit_store_updated(app, &guard);
                }
                show_and_focus_main(app);
            }
            "pin_desktop" | "pin_normal" | "pin_top" => {
                let mode = match event.id.as_ref() {
                    "pin_desktop" => "desktop",
                    "pin_top" => "top",
                    _ => "normal",
                };
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win_desktop::apply_pin_mode(&win, mode);
                    let _ = win.show();
                }
                let state = app.state::<AppState>();
                if let Ok(mut guard) = state.store.lock() {
                    guard.settings.pin_mode = mode.to_string();
                    let _ = storage::save_to_disk(&state.data_path, &guard);
                    emit_store_updated(app, &guard);
                };
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_and_focus_main(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .setup(|app| {
            let handle = app.handle().clone();
            let data_path = storage::resolve_data_path(&handle)?;
            let mut initial_store = storage::load_from_disk(&data_path);

            let initial_shortcut = initial_store.settings.global_shortcut.clone();
            let initial_pin = initial_store.settings.pin_mode.clone();
            let initial_mode = initial_store.settings.view_mode.clone();

            // Register AppState FIRST so frontend load_store() can never race with setup()
            app.manage(AppState {
                store: Mutex::new(initial_store.clone()),
                data_path: data_path.clone(),
            });

            // Apply initial window mode & desktop pin state
            if let Ok(mut guard) = app.state::<AppState>().store.lock() {
                let _ = apply_view_mode_internal(&handle, &initial_mode, &mut guard);
            }
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = win_desktop::apply_pin_mode(&main_win, &initial_pin);
                let main_win_clone = main_win.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = main_win_clone.hide();
                    }
                });
            }

            if let Some(qa_win) = app.get_webview_window("quick-add") {
                let qa_clone = qa_win.clone();
                qa_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = qa_clone.hide();
                    }
                });
            }

            // Register global quick-add shortcut (fallback gracefully if occupied)
            if register_shortcut(&handle, &initial_shortcut).is_err() {
                if register_shortcut(&handle, "Ctrl+Shift+T").is_ok() {
                    initial_store.settings.global_shortcut = "Ctrl+Shift+T".to_string();
                    if let Ok(mut guard) = app.state::<AppState>().store.lock() {
                        guard.settings.global_shortcut = "Ctrl+Shift+T".to_string();
                    }
                }
            }

            setup_tray(&handle)?;
            spawn_reminder_checker(handle);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_store,
            save_store,
            add_quick_task,
            set_view_mode,
            set_pin_mode,
            update_global_shortcut,
            show_quick_add,
            hide_quick_add,
            hide_main_to_tray,
            send_test_notification,
            get_data_path,
            open_data_folder,
            get_autostart,
            set_autostart,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DeskReminders");
}

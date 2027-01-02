mod advance;
mod changes;
mod models;
mod storage;
mod win_desktop;

use chrono::{DateTime, Local};
use models::{LedgerEntry, ReminderTask, StoreData, Subscription};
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
    startup_error: Option<String>,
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

fn apply_view_mode_internal(
    app: &AppHandle,
    mode: &str,
    store: &mut StoreData,
) -> Result<(), String> {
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
    if let Some(err) = &state.startup_error {
        return Err(err.clone());
    }
    let guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    Ok(guard.clone())
}

fn commit(
    app: &AppHandle,
    state: &AppState,
    current: &mut StoreData,
    mut next: StoreData,
) -> Result<(), String> {
    if let Some(err) = &state.startup_error {
        return Err(err.clone());
    }
    next.revision = current.revision.checked_add(1).ok_or("数据版本号异常")?;
    storage::save_to_disk(&state.data_path, &next)?;
    *current = next;
    emit_store_updated(app, current);
    Ok(())
}

#[tauri::command]
fn save_changes(
    app: AppHandle,
    state: State<'_, AppState>,
    changes: changes::StoreChanges,
) -> Result<(bool, StoreData), String> {
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    if let Some(next) = changes.apply(&guard)? {
        commit(&app, &state, &mut guard, next)?;
        Ok((true, guard.clone()))
    } else {
        Ok((false, guard.clone()))
    }
}

#[tauri::command]
fn list_backups(state: State<'_, AppState>) -> Result<Vec<storage::BackupInfo>, String> {
    storage::list_backups(&state.data_path)
}

#[tauri::command]
fn restore_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    modified_at: u64,
    revision: u64,
) -> Result<(), String> {
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    if guard.revision != revision
        || !storage::list_backups(&state.data_path)?
            .iter()
            .any(|b| b.name == name && b.modified_at == modified_at)
    {
        return Err("数据或备份已发生变化，请刷新后重试".into());
    }
    let mut next = storage::read_backup(&state.data_path, &name)?;
    next.settings = guard.settings.clone();
    commit(&app, &state, &mut guard, next)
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
    repeat: Option<models::RepeatRule>,
    advance_minutes: Option<Vec<u32>>,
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

    let mut task = ReminderTask {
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
        advance_minutes: advance_minutes.unwrap_or_default(),
        advance_sent: vec![],
        repeat: repeat.unwrap_or_default(),
        repeat_day: None,
        snooze_until: None,
        focus_date: None,
        source_key: None,
        steps: vec![],
    };
    advance::normalize(&mut task, None);

    let mut next = guard.clone();
    next.tasks.insert(0, task.clone());
    commit(&app, &state, &mut guard, next)?;
    Ok(task)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct QuickTaskItemInput {
    title: String,
    notes: String,
    list_id: String,
    due_date: Option<String>,
    due_time: Option<String>,
    flagged: bool,
    priority: u8,
    repeat: Option<models::RepeatRule>,
    advance_minutes: Option<Vec<u32>>,
}

#[tauri::command]
fn add_quick_tasks_batch(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<QuickTaskItemInput>,
) -> Result<usize, String> {
    if items.is_empty() {
        return Err("没有可添加的任务".to_string());
    }
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let base_ts = Local::now().timestamp_millis();
    let mut min_order = guard.tasks.iter().map(|t| t.order).min().unwrap_or(0);
    let fallback_list = guard
        .lists
        .first()
        .map(|l| l.id.clone())
        .unwrap_or_else(|| "inbox".to_string());

    let mut created = Vec::new();
    for (idx, item) in items.into_iter().enumerate() {
        let trimmed = item.title.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        let resolved_list = if guard.lists.iter().any(|l| l.id == item.list_id) {
            item.list_id
        } else {
            fallback_list.clone()
        };
        min_order -= 1;
        let ts = base_ts + idx as i64;
        let mut task = ReminderTask {
            id: format!("task-{ts}-{idx}"),
            list_id: resolved_list,
            title: trimmed,
            notes: item.notes.trim().to_string(),
            completed: false,
            completed_at: None,
            due_date: item.due_date,
            due_time: item.due_time,
            flagged: item.flagged,
            priority: item.priority.min(3),
            order: min_order,
            created_at: ts,
            notified: false,
            advance_minutes: item.advance_minutes.unwrap_or_default(),
            advance_sent: vec![],
            repeat: item.repeat.unwrap_or_default(),
            repeat_day: None,
            snooze_until: None,
            focus_date: None,
            source_key: None,
            steps: vec![],
        };
        advance::normalize(&mut task, None);
        created.push(task);
    }
    if created.is_empty() {
        return Err("任务标题不能为空".to_string());
    }
    let count = created.len();
    let mut next = guard.clone();
    for task in created.into_iter().rev() {
        next.tasks.insert(0, task);
    }
    commit(&app, &state, &mut guard, next)?;
    Ok(count)
}

#[tauri::command]
fn add_quick_ledger(
    app: AppHandle,
    state: State<'_, AppState>,
    entry_type: String,
    amount: f64,
    currency: String,
    category: String,
    title: String,
    date: String,
    notes: String,
) -> Result<LedgerEntry, String> {
    if !amount.is_finite() || amount < 0.0 {
        return Err("记账金额无效".to_string());
    }
    let trimmed = title.trim().to_string();
    if trimmed.is_empty() {
        return Err("账单项目名称不能为空".to_string());
    }
    let normalized_type = if entry_type == "income" {
        "income".to_string()
    } else {
        "expense".to_string()
    };
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let ts = Local::now().timestamp_millis();
    let entry = LedgerEntry {
        id: format!("ledger-{ts}"),
        entry_type: normalized_type,
        amount: (amount * 100.0).round() / 100.0,
        currency,
        category,
        title: trimmed,
        date,
        notes: notes.trim().to_string(),
        subscription_id: None,
        created_at: ts,
    };
    let mut next = guard.clone();
    next.ledger.insert(0, entry.clone());
    commit(&app, &state, &mut guard, next)?;
    Ok(entry)
}

#[tauri::command]
fn add_quick_subscription(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    price: f64,
    currency: String,
    cycle: String,
    next_billing_date: String,
    billing_anchor_day: Option<u8>,
    category: String,
    color: String,
    auto_renew: bool,
    remind_days_before: u32,
    include_first_payment: bool,
    notes: String,
    sync_task: Option<QuickTaskItemInput>,
) -> Result<Subscription, String> {
    let trimmed = name.trim().to_string();
    if trimmed.is_empty() {
        return Err("订阅名称不能为空".to_string());
    }
    if !price.is_finite() || price < 0.0 {
        return Err("订阅价格无效".to_string());
    }
    let rounded = (price * 100.0).round() / 100.0;
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let ts = Local::now().timestamp_millis();
    let sub_id = format!("sub-{ts}");
    let sub = Subscription {
        id: sub_id.clone(),
        name: trimmed.clone(),
        price: rounded,
        currency: currency.clone(),
        cycle,
        next_billing_date: next_billing_date.clone(),
        billing_anchor_day,
        category,
        color,
        auto_renew,
        remind_days_before,
        status: "active".to_string(),
        total_spent: if include_first_payment { rounded } else { 0.0 },
        billing_count: if include_first_payment { 1 } else { 0 },
        notes: notes.trim().to_string(),
        url: None,
        created_at: ts,
    };

    let mut next = guard.clone();
    next.subscriptions.insert(0, sub.clone());

    if include_first_payment && rounded > 0.0 {
        let today = Local::now().format("%Y-%m-%d").to_string();
        next.ledger.insert(
            0,
            LedgerEntry {
                id: format!("ledger-{ts}-sub"),
                entry_type: "expense".to_string(),
                amount: rounded,
                currency,
                category: "subscription".to_string(),
                title: format!("{trimmed}（订阅首期）"),
                date: today,
                notes: notes.trim().to_string(),
                subscription_id: Some(sub_id.clone()),
                created_at: ts,
            },
        );
    }

    if let Some(task_input) = sync_task {
        let min_order = next.tasks.iter().map(|t| t.order).min().unwrap_or(0);
        let fallback_list = next
            .lists
            .first()
            .map(|l| l.id.clone())
            .unwrap_or_else(|| "inbox".to_string());
        let resolved_list = if next.lists.iter().any(|l| l.id == task_input.list_id) {
            task_input.list_id
        } else {
            fallback_list
        };
        let mut task = ReminderTask {
            id: format!("task-{ts}-sub"),
            list_id: resolved_list,
            title: task_input.title.trim().to_string(),
            notes: task_input.notes.trim().to_string(),
            completed: false,
            completed_at: None,
            due_date: task_input.due_date,
            due_time: task_input.due_time,
            flagged: task_input.flagged,
            priority: task_input.priority.min(3),
            order: min_order - 1,
            created_at: ts,
            notified: false,
            advance_minutes: task_input.advance_minutes.unwrap_or_default(),
            advance_sent: vec![],
            repeat: task_input.repeat.unwrap_or_default(),
            repeat_day: None,
            snooze_until: None,
            focus_date: None,
            source_key: Some(format!("sub:{sub_id}")),
            steps: vec![],
        };
        advance::normalize(&mut task, None);
        next.tasks.insert(0, task);
    }

    commit(&app, &state, &mut guard, next)?;
    Ok(sub)
}

#[tauri::command]
fn set_view_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
) -> Result<StoreData, String> {
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let mut next = guard.clone();
    apply_view_mode_internal(&app, &mode, &mut next)?;
    commit(&app, &state, &mut guard, next)?;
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
    let mut next = guard.clone();
    next.settings.pin_mode = normalized;
    commit(&app, &state, &mut guard, next)?;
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
    let mut guard = state.store.lock().map_err(|_| "状态锁异常".to_string())?;
    let mut next = guard.clone();
    next.settings.global_shortcut = trimmed.clone();
    if let Err(err) =
        register_shortcut(&app, &trimmed).and_then(|_| commit(&app, &state, &mut guard, next))
    {
        let _ = register_shortcut(&app, &guard.settings.global_shortcut);
        return Err(err);
    }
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

fn should_notify(task: &ReminderTask, now: chrono::DateTime<Local>) -> bool {
    if task.completed || task.notified {
        return false;
    }
    if let Some(at) = task.snooze_until {
        return (0..=86_400_000).contains(&now.timestamp_millis().saturating_sub(at));
    }
    let Some(due) = advance::deadline(task) else {
        return false;
    };
    due <= now.naive_local() && (now.naive_local() - due).num_seconds() <= 86_400
}

#[derive(Clone, Copy, PartialEq)]
enum Notice {
    Due,
    Advance(u32),
}

fn notice_for(task: &ReminderTask, now: DateTime<Local>) -> Option<Notice> {
    if should_notify(task, now) {
        Some(Notice::Due)
    } else {
        advance::pending(task, now).map(Notice::Advance)
    }
}

struct Delivery {
    task: ReminderTask,
    notice: Notice,
    checked_at: DateTime<Local>,
}

impl Delivery {
    // Recheck the schedule while holding the lock. Completion, rescheduling or
    // disabling this point during the OS call must not consume a new reminder.
    fn applies_to(&self, current: &ReminderTask) -> bool {
        current.id == self.task.id
            && current.created_at == self.task.created_at
            && current.due_date == self.task.due_date
            && current.due_time == self.task.due_time
            && current.snooze_until == self.task.snooze_until
            && notice_for(current, self.checked_at) == Some(self.notice)
    }

    fn record(&self, task: &mut ReminderTask) -> (&'static str, String) {
        match self.notice {
            Notice::Due => {
                task.notified = true;
                task.snooze_until = None;
                ("reminder-triggered", task.id.clone())
            }
            Notice::Advance(minutes) => {
                task.advance_sent.push(minutes);
                ("advance-triggered", advance::message(minutes, &task.title))
            }
        }
    }
}

fn spawn_reminder_checker(app: AppHandle) {
    // Keep successful OS deliveries across failed disk writes. Retry the
    // receipt, not the notification, while the application remains open.
    let mut sent: Vec<Delivery> = Vec::new();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        let state = app.state::<AppState>();
        let now = Local::now();
        // Do not hold the store lock while the OS processes notifications.
        let due: Vec<_> = {
            let Ok(guard) = state.store.lock() else {
                continue;
            };
            guard
                .tasks
                .iter()
                .filter_map(|t| {
                    let notice = notice_for(t, now)?;
                    if sent.iter().any(|d| d.notice == notice && d.applies_to(t)) {
                        return None;
                    }
                    let list = guard
                        .lists
                        .iter()
                        .find(|l| l.id == t.list_id)
                        .map(|l| l.name.as_str())
                        .unwrap_or("提醒事项");
                    let (title, body) = match notice {
                        Notice::Advance(minutes) => {
                            ("提前提醒".to_string(), advance::message(minutes, &t.title))
                        }
                        Notice::Due => {
                            let body = if t.notes.is_empty() {
                                format!(
                                    "{} · {}",
                                    list,
                                    t.due_time.as_deref().unwrap_or("稍后提醒")
                                )
                            } else {
                                format!("{}（{}）", t.notes, list)
                            };
                            (format!("待办提醒：{}", t.title), body)
                        }
                    };
                    Some((
                        Delivery {
                            task: t.clone(),
                            notice,
                            checked_at: now,
                        },
                        title,
                        body,
                    ))
                })
                .collect()
        };
        sent.extend(due.into_iter().filter_map(|(delivery, title, body)| {
            app.notification()
                .builder()
                .title(title)
                .body(body)
                .show()
                .ok()
                .map(|_| delivery)
        }));
        if sent.is_empty() {
            continue;
        }
        if let Ok(mut guard) = state.store.lock() {
            let mut next = guard.clone();
            let mut events = Vec::new();
            for delivery in &sent {
                if let Some(t) = next.tasks.iter_mut().find(|t| delivery.applies_to(t)) {
                    events.push(delivery.record(t));
                }
            }
            if !events.is_empty() {
                if let Err(error) = commit(&app, &state, &mut guard, next) {
                    let _ = app.emit("store-error", error);
                    continue;
                }
                for (event, payload) in events {
                    let _ = app.emit(event, payload);
                }
            }
            sent.clear();
        };
    });
}

#[cfg(test)]
mod reminder_tests {
    use super::*;

    #[test]
    fn advance_delivery_matches_only_the_original_schedule_and_keeps_due_armed() {
        use chrono::{Duration, TimeZone};
        let due = Local
            .with_ymd_and_hms(2027, 1, 5, 15, 0, 0)
            .earliest()
            .unwrap();
        let now = due - Duration::minutes(30);
        let mut task = StoreData::default().tasks.remove(0);
        task.created_at = (due - Duration::hours(1)).timestamp_millis();
        task.due_date = Some("2027-01-05".to_string());
        task.due_time = Some("15:00".to_string());
        task.advance_minutes = vec![30];
        let sent = Delivery {
            task: task.clone(),
            notice: notice_for(&task, now).unwrap(),
            checked_at: now,
        };
        assert!(sent.applies_to(&task));
        task.due_time = Some("15:30".to_string());
        assert!(!sent.applies_to(&task));
        task.due_time = Some("15:00".to_string());
        task.advance_minutes.clear();
        assert!(!sent.applies_to(&task));
        task.advance_minutes.push(30);
        assert_eq!(sent.record(&mut task).0, "advance-triggered");
        assert!(!sent.applies_to(&task));
        assert!(notice_for(&task, now).is_none());
        assert!(matches!(notice_for(&task, due), Some(Notice::Due)));
    }

    #[test]
    fn only_send_when_due_and_respect_snooze() {
        let now = Local::now();
        let mut task = StoreData::default().tasks.remove(0);
        assert!(!should_notify(&task, now));
        task.due_date = Some(now.format("%Y-%m-%d").to_string());
        task.due_time = Some(now.format("%H:%M").to_string());
        assert!(should_notify(&task, now));
        task.snooze_until = Some(now.timestamp_millis() + 60000);
        assert!(!should_notify(&task, now));
        assert!(should_notify(&task, now + chrono::Duration::minutes(1)));
        task.notified = true;
        assert!(!should_notify(&task, now + chrono::Duration::minutes(1)));
        task.notified = false;
        task.completed = true;
        assert!(!should_notify(&task, now + chrono::Duration::minutes(1)));
    }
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
    let pin_desktop =
        MenuItem::with_id(app, "pin_desktop", "层级：贴附桌面底层", true, None::<&str>)?;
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
                    let mut data = guard.clone();
                    let _ = apply_view_mode_internal(app, next, &mut data);
                    let _ = commit(app, &state, &mut guard, data);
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
                    let mut next = guard.clone();
                    next.settings.pin_mode = mode.to_string();
                    let _ = commit(app, &state, &mut guard, next);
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
            let (mut initial_store, startup_error) = match storage::load_from_disk(&data_path) {
                Ok(data) => (data, None),
                Err(error) => (StoreData::default(), Some(error)),
            };
            let ready = startup_error.is_none();

            let initial_shortcut = initial_store.settings.global_shortcut.clone();
            let initial_pin = initial_store.settings.pin_mode.clone();
            let initial_mode = initial_store.settings.view_mode.clone();

            // Register AppState FIRST so frontend load_store() can never race with setup()
            app.manage(AppState {
                store: Mutex::new(initial_store.clone()),
                data_path: data_path.clone(),
                startup_error,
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
            if ready {
                spawn_reminder_checker(handle);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_store,
            save_changes,
            list_backups,
            restore_backup,
            win_desktop::open_widget,
            win_desktop::set_widget_pin,
            win_desktop::set_glass_radius,
            add_quick_task,
            add_quick_tasks_batch,
            add_quick_ledger,
            add_quick_subscription,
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

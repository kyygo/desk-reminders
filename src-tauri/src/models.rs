use chrono::Local;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderList {
    pub id: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub id: String,
    pub title: String,
    pub done: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum RepeatRule {
    #[default]
    None,
    Daily,
    Weekdays,
    Weekly,
    Monthly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderTask {
    pub id: String,
    pub list_id: String,
    pub title: String,
    pub notes: String,
    pub completed: bool,
    pub completed_at: Option<i64>,
    pub due_date: Option<String>, // YYYY-MM-DD
    pub due_time: Option<String>, // HH:mm
    pub flagged: bool,
    pub priority: u8, // 0 = none, 1 = low (!), 2 = medium (!!), 3 = high (!!!)
    pub order: i64,
    pub created_at: i64,
    #[serde(default)]
    pub notified: bool,
    #[serde(default)]
    pub advance_minutes: Vec<u32>,
    #[serde(default)]
    pub advance_sent: Vec<u32>,
    #[serde(default)]
    pub repeat: RepeatRule,
    #[serde(default)]
    pub repeat_day: Option<u8>,
    #[serde(default)]
    pub snooze_until: Option<i64>,
    #[serde(default)]
    pub focus_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_key: Option<String>,
    #[serde(default)]
    pub steps: Vec<Step>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subscription {
    pub id: String,
    pub name: String,
    pub price: f64,
    pub currency: String,
    pub cycle: String,
    pub next_billing_date: String,
    #[serde(default)]
    pub billing_anchor_day: Option<u8>,
    pub category: String,
    pub color: String,
    #[serde(default = "default_true")]
    pub auto_renew: bool,
    #[serde(default)]
    pub remind_days_before: u32,
    #[serde(default = "default_active_status")]
    pub status: String,
    #[serde(default)]
    pub total_spent: f64,
    #[serde(default)]
    pub billing_count: u32,
    #[serde(default)]
    pub notes: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    pub created_at: i64,
}

fn default_true() -> bool {
    true
}

fn default_active_status() -> String {
    "active".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub entry_type: String, // "expense" | "income"
    pub amount: f64,
    pub currency: String,
    pub category: String,
    pub title: String,
    pub date: String, // YYYY-MM-DD
    #[serde(default)]
    pub notes: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subscription_id: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub view_mode: String,       // "widget" | "full"
    pub pin_mode: String,        // "desktop" | "normal" | "top"
    pub theme: String,           // "light" | "dark" | "system"
    pub opacity: f64,            // 0.38 ..= 1.0
    pub global_shortcut: String, // e.g. "Alt+Q"
    pub sound_enabled: bool,
    pub show_completed: bool,
    pub widget_bounds: WindowBounds,
    pub full_bounds: WindowBounds,
    #[serde(default)]
    pub pill_order: Vec<String>,
    #[serde(default)]
    pub exchange_rates: HashMap<String, f64>,
    #[serde(default)]
    pub exchange_rates_updated_at: Option<i64>,
    #[serde(default)]
    pub monthly_budget: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreData {
    #[serde(default)]
    pub revision: u64,
    pub lists: Vec<ReminderList>,
    pub tasks: Vec<ReminderTask>,
    #[serde(default)]
    pub subscriptions: Vec<Subscription>,
    #[serde(default)]
    pub ledger: Vec<LedgerEntry>,
    pub settings: AppSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            view_mode: "widget".to_string(),
            pin_mode: "normal".to_string(),
            theme: "light".to_string(),
            opacity: 0.90,
            global_shortcut: "Alt+Q".to_string(),
            sound_enabled: true,
            show_completed: false,
            widget_bounds: WindowBounds {
                width: 368.0,
                height: 540.0,
            },
            full_bounds: WindowBounds {
                width: 860.0,
                height: 590.0,
            },
            pill_order: Vec::new(),
            exchange_rates: HashMap::new(),
            exchange_rates_updated_at: None,
            monthly_budget: None,
        }
    }
}

impl Default for StoreData {
    fn default() -> Self {
        let now = Local::now();
        let ts = now.timestamp_millis();
        let today = now.format("%Y-%m-%d").to_string();
        let tomorrow = (now + chrono::Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();

        Self {
            revision: 0,
            lists: vec![
                ReminderList {
                    id: "inbox".to_string(),
                    name: "提醒事项".to_string(),
                    color: "#007AFF".to_string(),
                    icon: "list".to_string(),
                    created_at: ts,
                },
                ReminderList {
                    id: "work".to_string(),
                    name: "工作任务".to_string(),
                    color: "#FF9500".to_string(),
                    icon: "briefcase".to_string(),
                    created_at: ts + 1,
                },
                ReminderList {
                    id: "life".to_string(),
                    name: "生活灵感".to_string(),
                    color: "#34C759".to_string(),
                    icon: "sparkles".to_string(),
                    created_at: ts + 2,
                },
            ],
            tasks: vec![
                ReminderTask {
                    id: format!("task-{}", ts),
                    list_id: "inbox".to_string(),
                    title: "按 Alt + Q 体验任意界面快速记录待办".to_string(),
                    notes: "随时呼出迷你速记框，输完回车立刻写入今天列表".to_string(),
                    completed: false,
                    completed_at: None,
                    due_date: Some(today.clone()),
                    due_time: None,
                    flagged: true,
                    priority: 2,
                    order: 0,
                    created_at: ts,
                    notified: false,
                    advance_minutes: vec![],
                    advance_sent: vec![],
                    repeat: RepeatRule::None,
                    repeat_day: None,
                    snooze_until: None,
                    focus_date: None,
                    source_key: None,
                    steps: vec![],
                },
                ReminderTask {
                    id: format!("task-{}", ts + 1),
                    list_id: "inbox".to_string(),
                    title: "点击右上角切换「小组件 / 完整双栏」视图".to_string(),
                    notes: "平时以桌面小组件贴在桌面，整理清单时一键展开双栏".to_string(),
                    completed: false,
                    completed_at: None,
                    due_date: Some(today.clone()),
                    due_time: None,
                    flagged: false,
                    priority: 1,
                    order: 1,
                    created_at: ts + 1,
                    notified: false,
                    advance_minutes: vec![],
                    advance_sent: vec![],
                    repeat: RepeatRule::None,
                    repeat_day: None,
                    snooze_until: None,
                    focus_date: None,
                    source_key: None,
                    steps: vec![],
                },
                ReminderTask {
                    id: format!("task-{}", ts + 2),
                    list_id: "work".to_string(),
                    title: "试试右上角「置顶 / 贴桌面」与透明度调节".to_string(),
                    notes: "贴附桌面模式会保持在普通窗口底层，不打扰日常办公".to_string(),
                    completed: false,
                    completed_at: None,
                    due_date: Some(today),
                    due_time: None,
                    flagged: false,
                    priority: 0,
                    order: 2,
                    created_at: ts + 2,
                    notified: false,
                    advance_minutes: vec![],
                    advance_sent: vec![],
                    repeat: RepeatRule::None,
                    repeat_day: None,
                    snooze_until: None,
                    focus_date: None,
                    source_key: None,
                    steps: vec![],
                },
                ReminderTask {
                    id: format!("task-{}", ts + 3),
                    list_id: "life".to_string(),
                    title: "给重要任务设置具体到期时间，接收 Windows 原生通知".to_string(),
                    notes: "点击右侧详情图标可设置截止时间、优先级与备注".to_string(),
                    completed: false,
                    completed_at: None,
                    due_date: Some(tomorrow),
                    due_time: Some("10:00".to_string()),
                    flagged: false,
                    priority: 0,
                    order: 3,
                    created_at: ts + 3,
                    notified: false,
                    advance_minutes: vec![],
                    advance_sent: vec![],
                    repeat: RepeatRule::None,
                    repeat_day: None,
                    snooze_until: None,
                    focus_date: None,
                    source_key: None,
                    steps: vec![],
                },
            ],
            subscriptions: Vec::new(),
            ledger: Vec::new(),
            settings: AppSettings::default(),
        }
    }
}

export type WidgetLayout = "standard" | "minimal" | "agenda" | "countdown";
export type RepeatRule = "none" | "daily" | "weekdays" | "weekly" | "monthly";
export type ViewMode = "widget" | "full";
export type PinMode = "desktop" | "normal" | "top";
export type ThemeMode = "light" | "dark" | "system";
export type SmartFilter =
  | "today"
  | "scheduled"
  | "calendar"
  | "subscriptions"
  | "ledger"
  | "all"
  | "flagged"
  | "completed";

export type BillingCycle =
  | "weekly"
  | "monthly"
  | "quarterly"
  | "semiannual"
  | "yearly";

export type CurrencyCode =
  | "CNY"
  | "USD"
  | "HKD"
  | "EUR"
  | "JPY"
  | "GBP"
  | "TWD";

export type SubscriptionCategory =
  | "ai"
  | "media"
  | "cloud"
  | "software"
  | "gaming"
  | "reading"
  | "life"
  | "other";

export type SubscriptionStatus = "active" | "paused" | "cancelled";

export interface Subscription {
  id: string;
  name: string;
  price: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  nextBillingDate: string; // YYYY-MM-DD
  billingAnchorDay?: number | null;
  category: SubscriptionCategory;
  color: string;
  autoRenew: boolean;
  remindDaysBefore: number;
  status: SubscriptionStatus;
  totalSpent?: number;
  billingCount?: number;
  notes: string;
  url?: string;
  createdAt: number;
}

export type LedgerType = "expense" | "income";

export type LedgerCategory =
  | "food"
  | "transport"
  | "shopping"
  | "daily"
  | "entertainment"
  | "study"
  | "medical"
  | "housing"
  | "subscription"
  | "other"
  | "salary"
  | "side"
  | "reimburse"
  | "invest"
  | "gift"
  | "other_income";

export interface LedgerEntry {
  id: string;
  type: LedgerType;
  amount: number;
  currency: CurrencyCode;
  category: LedgerCategory;
  title: string;
  date: string; // YYYY-MM-DD
  notes: string;
  subscriptionId?: string | null;
  createdAt: number;
}

export type ActiveSelection =
  | { type: "smart"; id: SmartFilter }
  | { type: "list"; id: string };

export interface ReminderList {
  id: string;
  name: string;
  color: string;
  icon: string;
  createdAt: number;
}

export interface ReminderTask {
  id: string;
  listId: string;
  title: string;
  notes: string;
  completed: boolean;
  completedAt: number | null;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:mm
  flagged: boolean;
  priority: 0 | 1 | 2 | 3;
  order: number;
  createdAt: number;
  notified: boolean;
  advanceMinutes?: number[];
  advanceSent?: number[];
  repeat?: RepeatRule;
  repeatDay?: number | null;
  sourceKey?: string;
  snoozeUntil?: number | null;
  focusDate?: string | null;
  steps?: { id: string; title: string; done: boolean }[];
}

export interface WindowBounds {
  width: number;
  height: number;
}

export interface AppSettings {
  viewMode: ViewMode;
  pinMode: PinMode;
  theme: ThemeMode;
  opacity: number;
  globalShortcut: string;
  soundEnabled: boolean;
  showCompleted: boolean;
  widgetBounds: WindowBounds;
  fullBounds: WindowBounds;
  pillOrder?: string[];
  exchangeRates?: Record<string, number>;
  exchangeRatesUpdatedAt?: number | null;
  monthlyBudget?: number | null;
}

export interface StoreData {
  revision?: number;
  lists: ReminderList[];
  tasks: ReminderTask[];
  subscriptions?: Subscription[];
  ledger?: LedgerEntry[];
  settings: AppSettings;
}

export const APPLE_COLORS = [
  { name: "海蓝", value: "#007AFF" },
  { name: "珊瑚红", value: "#FF3B30" },
  { name: "活力橙", value: "#FF9500" },
  { name: "琥珀黄", value: "#EAB308" },
  { name: "翡翠绿", value: "#34C759" },
  { name: "青碧", value: "#30B0C7" },
  { name: "靛蓝", value: "#5856D6" },
  { name: "优雅紫", value: "#AF52DE" },
  { name: "樱花粉", value: "#FF2D55" },
] as const;

export const LIST_ICONS = [
  "list",
  "briefcase",
  "home",
  "sparkles",
  "shopping-bag",
  "book-open",
  "code",
  "heart",
  "star",
  "target",
  "graduation-cap",
  "music",
  "plane",
  "coffee",
] as const;

export const SHORTCUT_PRESETS = [
  { label: "Alt + Q", value: "Alt+Q" },
  { label: "Ctrl + Shift + T", value: "Ctrl+Shift+T" },
  { label: "Alt + Shift + Space", value: "Alt+Shift+Space" },
  { label: "Ctrl + Alt + N", value: "Ctrl+Alt+N" },
] as const;

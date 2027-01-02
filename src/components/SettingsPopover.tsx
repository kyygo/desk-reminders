import { useEffect, useRef, useState } from "react";
import {
  Bell, BookOpen, ChartNoAxesColumn, Check, ChevronRight, Clock3, Dock, FolderOpen, History,
  Hourglass, ImagePlus, Layers, ListChecks, LockKeyhole, Magnet, Monitor, MonitorDown, Moon,
  MousePointer2, PanelsTopLeft, Pin, Plus, RotateCcw, Rows2, Sun, Trash2, X,
} from "lucide-react";
import * as api from "../lib/tauriApi";
import { SHORTCUT_PRESETS, type AppSettings, type PinMode, type WidgetLayout } from "../types/todo";
import { accents, fonts, layouts, readWallpaper, surfaces, type Appearance } from "../lib/appearance";
import "./settings.css";

interface SettingsPopoverProps {
  open: boolean;
  extra: boolean;
  settings: AppSettings;
  isDark: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSwitchPinMode: (mode: PinMode) => void;
  onChangeShortcut: (shortcut: string) => void;
  onShowBanner: (msg: string) => void;
  onOpenPanel: (panel: "markdown" | "review" | "history") => void;
  onCreateWidget: (layout: WidgetLayout) => void;
  onLayout: (value: WidgetLayout) => void;
  layout: WidgetLayout;
  appearance: Appearance;
  onAppearance: (patch: Partial<Appearance>) => void;
  onReset: () => void;
}

const layoutIcons = { standard: ListChecks, minimal: Rows2, agenda: Clock3, countdown: Hourglass };
type Tab = "desktop" | "look" | "general";

function Toggle({ label, checked, set, icon }: {
  label:string; checked:boolean; set:(next:boolean)=>void; icon?:React.ReactNode;
}) {
  return <button type="button" className="pref-row" role="switch" aria-checked={checked}
    onClick={() => set(!checked)}>{icon}{label}<span className="pref-toggle"/></button>;
}

function Slider({ label, value, min, max, unit, set }: {
  label:string; value:number; min:number; max:number; unit:string; set:(n:number)=>void;
}) {
  return <label className="pref-slider">
    <span>{label}</span>
    <input type="range" min={min} max={max} value={value} aria-label={label}
      onChange={e => set(Number(e.target.value))}/>
    <span className="text-right tabular-nums">{value}{unit}</span>
  </label>;
}

export function SettingsPopover({
  open, extra, settings, isDark, onClose, onUpdateSettings, onSwitchPinMode, onChangeShortcut,
  onShowBanner, onOpenPanel, onCreateWidget, layout, onLayout, appearance: a, onAppearance: apply, onReset,
}: SettingsPopoverProps) {
  const [tab, setTab] = useState<Tab>("desktop");
  const [autostart, setAutostart] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const widget = settings.viewMode === "widget";
  const desktop = api.isTauriEnv();
  const tabs = extra ? (["desktop","look"] as const) : (["desktop","look","general"] as const);

  useEffect(() => {
    if (!open) return;
    const onEscape = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || extra || !desktop) return;
    api.getAutostart().then(setAutostart).catch(() => {});
  }, [open, extra, desktop]);

  if (!open) return null;
  const updateImage = async (image: File) => {
    setBusy(true);
    try { apply({ photo: await readWallpaper(image), surface: "photo" }); }
    catch (err) { onShowBanner(err instanceof Error ? err.message : "无法读取图片"); }
    finally { setBusy(false); }
  };
  const openWidget = (value: WidgetLayout) => onCreateWidget(value);
  const showError = (e: unknown) => onShowBanner(String(e));

  return (
    <div className="absolute inset-0 z-50 flex items-start justify-end p-1.5 bg-black/5"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-label="设置" className={"prefs animate-fade-up " + (isDark ? "prefs-dark" : "")}>
        <header className="flex items-center justify-between mb-2.5">
          <h2 className="font-semibold text-[14px]">{extra ? "小组件设置" : "桌面与待办设置"}</h2>
          <button type="button" autoFocus onClick={onClose} className="pref-close" aria-label="关闭设置"><X size={14}/></button>
        </header>
        <div className="pref-segment" aria-label="设置分类">
          {tabs.map(t => <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {{desktop:"桌面", look:"外观", general:"通用"}[t]}
          </button>)}
        </div>
        <div key={tab} className="pref-scroll">
          {tab === "desktop" && <>
            {widget && <>
              <h3>小组件布局</h3>
              <div className="pref-grid grid-cols-4">
                {(Object.keys(layouts) as WidgetLayout[]).map(k => {
                  const Icon = layoutIcons[k];
                  return <button type="button" key={k} aria-pressed={layout === k} onClick={() => onLayout(k)}>
                    <Icon size={17} strokeWidth={1.8}/>{layouts[k]}
                  </button>;
                })}
              </div>
            </>}
            {desktop && <div className="pref-block mt-2">
              <button type="button" className="pref-row" onClick={() => openWidget("countdown")}>
                <Hourglass size={15} className="text-orange-500"/>新建独立 DDL 倒计时<Plus size={14} className="ml-auto"/>
              </button>
              {(!widget || layout !== "countdown") && <button type="button" className="pref-row"
                onClick={() => openWidget(widget ? layout : "standard")}>
                <PanelsTopLeft size={15} className="text-blue-500"/>将当前视图放到新小组件<Plus size={14} className="ml-auto"/>
              </button>}
            </div>}
            <h3>窗口层级</h3>
            <div className="pref-segment">
              {([["desktop","贴桌面",MonitorDown],["normal","普通",Layers],["top","置顶",Pin]] as const).map(([key,label,Icon]) =>
                <button type="button" key={key} onClick={() => onSwitchPinMode(key)} aria-pressed={settings.pinMode === key}>
                  <Icon size={13}/>{label}
                </button>)}
            </div>
            {widget && <>
              <h3>窗口交互</h3>
              <div className="pref-block">
                <Toggle icon={<Dock size={14}/>} label="自动隐藏工具栏" checked={a.autoHide} set={autoHide => apply({autoHide})}/>
                <Toggle icon={<MousePointer2 size={14}/>} label="鼠标移开时淡化" checked={a.fade} set={fade => apply({fade})}/>
                {a.fade && <Slider label="移开后可见度" min={25} max={95} unit="%" value={a.idleOpacity}
                  set={idleOpacity => apply({idleOpacity})}/>}
                <Toggle icon={<Magnet size={14}/>} label="边缘吸附" checked={a.snap} set={snap => apply({snap})}/>
                <Toggle icon={<LockKeyhole size={14}/>} label="锁定位置和大小" checked={a.locked} set={locked => apply({locked})}/>
              </div>
              <p className="pref-note">各小组件独立保存。将鼠标移入窗口即可显示工具栏。</p>
            </>}
            {!widget && <p className="pref-note">切换到小组件后可设置边缘吸附、自动淡化和锁定。</p>}
          </>}

          {tab === "look" && <>
            {!extra && <>
              <h3>主题 · 所有窗口</h3>
              <div className="pref-segment">
                {([["light","浅色",Sun],["dark","深色",Moon],["system","自动",Monitor]] as const).map(([key,label,Icon]) =>
                  <button type="button" key={key} aria-pressed={settings.theme === key} onClick={() => onUpdateSettings({theme:key})}>
                    <Icon size={13}/>{label}
                  </button>)}
              </div>
            </>}
            {widget && <>
              <h3>背景 · 当前小组件</h3>
              <div className="pref-grid grid-cols-3">
                {(Object.keys(surfaces) as Appearance["surface"][]).map(surface =>
                  <button type="button" key={surface} aria-pressed={a.surface === surface}
                    onClick={() => surface === "photo" && !a.photo ? file.current?.click() : apply({surface})}>
                    {surfaces[surface]}
                  </button>)}
              </div>
              <input type="file" hidden aria-label="选择背景图片" ref={file} accept="image/jpeg,image/png,image/webp"
                onChange={e => {
                  const selected = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (selected) void updateImage(selected);
                }}/>
              {a.surface === "acrylic" && <p className="pref-note">使用系统磨砂效果，显示效果取决于 Windows 版本和透明效果设置。</p>}
              {a.surface === "photo" && <div className="pref-block mt-2 flex">
                <button type="button" className="pref-row" disabled={busy} onClick={() => file.current?.click()}>
                  <ImagePlus size={14}/>{busy ? "正在处理…" : "更换本地图片"}
                </button>
                <button type="button" aria-label="移除背景图片" className="p-2" onClick={() => apply({photo:"",surface:"plain"})}><Trash2 size={14}/></button>
              </div>}
              {(a.surface === "solid" || a.surface === "gradient") &&
                <label className="pref-row mt-1">背景色<input type="color" value={a.background} aria-label="背景色"
                  className="ml-auto" onChange={e => apply({background:e.target.value})}/></label>}
              <h3>文字配色</h3>
              <div className="pref-segment">
                {([["system","跟随主题"],["dark","深色文字"],["light","浅色文字"]] as const).map(([ink,label]) =>
                  <button type="button" key={ink} aria-pressed={a.ink === ink} onClick={() => apply({ink})}>{label}</button>)}
              </div>
            </>}
            <div className="pref-block mt-3">
              {(!widget || a.surface !== "clear") &&
                <Slider label="背景不透明度" min={38} max={100} unit="%" value={Math.round(settings.opacity * 100)}
                  set={v => onUpdateSettings({opacity:v/100})}/>}
              {widget && a.surface !== "clear" && <Slider label="圆角" min={0} max={32} unit=" px" value={a.radius} set={radius => apply({radius})}/>}
            </div>
            {widget && <>
              <h3>强调色</h3>
              <div className="flex justify-between items-center">
                {accents.map((color,i) => <button key={color} type="button" aria-label={["海蓝","靛蓝","紫色","玫红","橙色","青色","绿色"][i]}
                  aria-pressed={a.accent === color} className="pref-dot" style={{background:color}} onClick={() => apply({accent:color})}>
                  {a.accent === color && <Check size={14} strokeWidth={2.7}/>}
                </button>)}
                <input type="color" aria-label="自定义强调色" value={a.accent} onChange={e => apply({accent:e.target.value})}/>
              </div>
              <h3>任务文字</h3>
              <div className="pref-block">
                <div className="flex gap-2 p-2">
                  <select value={a.font} aria-label="字体" onChange={e => apply({font:e.target.value as Appearance["font"]})}>
                    {Object.entries(fonts).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                  <select value={a.weight} aria-label="字重" onChange={e => apply({weight:Number(e.target.value)})}>
                    {[400,500,600,700].map((v,i) => <option key={v} value={v}>{["常规","适中","半粗","粗体"][i]}</option>)}
                  </select>
                </div>
                <Slider label="字号" value={a.size} min={12} max={19} unit=" px" set={size => apply({size})}/>
              </div>
              <button type="button" className="pref-row mt-2 opacity-80" onClick={onReset}>
                <RotateCcw size={13}/>恢复当前组件默认外观与交互
              </button>
            </>}
          </>}

          {tab === "general" && <>
            <h3>任务与数据</h3>
            <div className="pref-block">
              {([["markdown","Obsidian 笔记同步",BookOpen],["review","完成统计",ChartNoAxesColumn],["history","备份与恢复",History]] as const)
                .filter(([k]) => k !== "history" || desktop)
                .map(([k,name,Icon]) => <button type="button" key={k} className="pref-row" onClick={() => onOpenPanel(k)}>
                  <Icon size={15}/>{name}<ChevronRight size={13} className="ml-auto opacity-50"/>
                </button>)}
            </div>
            <h3>全局速记快捷键</h3>
            <div className="pref-grid grid-cols-2">
              {SHORTCUT_PRESETS.map(preset => <button type="button" key={preset.value}
                aria-pressed={settings.globalShortcut === preset.value} onClick={() => onChangeShortcut(preset.value)}>
                {preset.label}
              </button>)}
            </div>
            <h3>系统</h3>
            <div className="pref-block">
              <Toggle label="完成与提醒提示音" checked={settings.soundEnabled} set={soundEnabled => onUpdateSettings({soundEnabled})}/>
              {desktop && <>
                <Toggle label="开机自动启动" checked={autostart} set={v => {
                  api.setAutostart(v).then(setAutostart).catch(showError);
                }}/>
                <button type="button" className="pref-row" onClick={() => api.sendTestNotification().catch(showError)}><Bell size={14}/>测试通知</button>
                <button type="button" className="pref-row" onClick={() => api.openDataFolder().catch(showError)}><FolderOpen size={14}/>数据目录</button>
              </>}
            </div>
          </>}
        </div>
      </section>
    </div>
  );
}

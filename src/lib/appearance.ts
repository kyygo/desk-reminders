import type { WidgetLayout } from "../types/todo";

export const layouts: Record<WidgetLayout,string> = {
  standard: "标准", minimal: "极简", agenda: "日程", countdown: "倒计时",
};
export const surfaces = {
  plain: "默认", clear: "全透明", acrylic: "磨砂", solid: "纯色", gradient: "渐变", photo: "图片",
};
export const fonts = {
  system: "跟随系统", yahei: "微软雅黑", deng: "等线", song: "宋体", kai: "楷体",
};
export const fontStacks: Record<keyof typeof fonts, string> = {
  system: "inherit", yahei: '"Microsoft YaHei", sans-serif', deng: 'DengXian, sans-serif',
  song: 'SimSun, serif', kai: 'KaiTi, serif',
};
export const accents = ["#007AFF", "#6154DA", "#A348C0", "#D34274", "#D26917", "#07867E", "#30784A"];
export interface Appearance {
  surface: keyof typeof surfaces;
  ink: "system" | "light" | "dark";
  accent: string;
  background: string;
  photo: string;
  font: keyof typeof fonts;
  size: number;
  weight: number;
  radius: number;
  autoHide: boolean;
  fade: boolean;
  idleOpacity: number;
  snap: boolean;
  locked: boolean;
}

export const defaults: Appearance = {
  surface: "plain", ink: "system", accent: accents[0], background: "#CDE1FF", photo: "",
  font: "system", size: 14, weight: 400, radius: 20, autoHide: true,
  fade: false, idleOpacity: 65, snap: true, locked: false,
};

export function readLayout(value: string | null): WidgetLayout {
  return value && Object.prototype.hasOwnProperty.call(layouts, value) ? value as WidgetLayout : "standard";
}

function validColor(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function readAppearance(raw: string | null): Appearance {
  const fallback = { ...defaults };
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object") return fallback;
    const value = (key: "size" | "radius" | "idleOpacity", min: number, max: number) =>
      Number.isFinite(v[key]) ? Math.min(max, Math.max(min, Math.round(v[key]))) : defaults[key];
    const photo = typeof v.photo === "string" && v.photo.length < 200000 &&
      /^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(v.photo) ? v.photo : "";
    const surface = typeof v.surface === "string" && Object.prototype.hasOwnProperty.call(surfaces, v.surface) ? v.surface : "plain";
    return {
      surface: surface === "photo" && !photo ? "plain" : surface, photo,
      accent: validColor(v.accent, defaults.accent), background: validColor(v.background, defaults.background),
      ink: v.ink === "dark" || v.ink === "light" ? v.ink : "system",
      font: typeof v.font === "string" && Object.prototype.hasOwnProperty.call(fonts, v.font) ? v.font : "system",
      size: value("size", 12, 19), radius: value("radius", 0, 32),
      weight: [400,500,600,700].includes(v.weight) ? v.weight : 400,
      idleOpacity: value("idleOpacity", 25, 95),
      autoHide: v.autoHide !== false, snap: v.snap !== false, locked: v.locked === true, fade: v.fade === true,
    };
  } catch { return fallback; }
}

export function widgetBackground(p: Appearance, dark: boolean, opacity: number) {
  const base = dark ? "#1A1A20" : "#FFFFFF";
  const alpha = (n: number) => Math.round(255 * n).toString(16).padStart(2,"0");
  if (p.surface === "clear") return "transparent";
  if (p.surface === "acrylic") return base + alpha(opacity * 0.55);
  if (p.surface === "photo" && p.photo) {
    const tint = base + alpha(dark ? .63 : .71);
    return "linear-gradient(" + tint + "," + tint + "),url(" + p.photo + ") center/cover no-repeat";
  }
  if (p.surface === "solid") return p.background + alpha(opacity);
  if (p.surface === "gradient") {
    const tint = "color-mix(in srgb, " + p.background + " 42%, " + base + " 58%)";
    return "linear-gradient(145deg, " + tint + ", " + base + " 75%)";
  }
  return base + alpha(opacity);
}

// Keep only a bounded, re-encoded preview in this widget's local preferences.
// The original image is never overwritten, linked to a task or sent over IPC.
export async function readWallpaper(file: File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 16 * 1024 * 1024) {
    throw new Error("请选择不超过 16 MB 的 JPG、PNG 或 WebP 图片");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("此设备无法处理背景图片");
    for (const edge of [1200, 900, 680, 480, 320]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/webp", .82);
      if (data.startsWith("data:image/webp;base64,") && data.length < 200000) return data;
    }
    throw new Error("图片处理失败，请更换一张图片");
  } finally { bitmap.close(); }
}

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  APPLE_COLORS,
  LIST_ICONS,
  type ReminderList,
} from "../types/todo";
import { IconGlyph } from "./IconGlyph";

interface ListModalProps {
  open: boolean;
  editingList: ReminderList | null;
  isDark: boolean;
  onClose: () => void;
  onSave: (name: string, color: string, icon: string) => void;
  onDelete?: (id: string) => void;
  canDelete?: boolean;
}

export function ListModal({
  open,
  editingList,
  isDark,
  onClose,
  onSave,
  onDelete,
  canDelete = false,
}: ListModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(APPLE_COLORS[0].value);
  const [icon, setIcon] = useState<string>("list");

  useEffect(() => {
    if (!open) return;
    if (editingList) {
      setName(editingList.name);
      setColor(editingList.color);
      setIcon(editingList.icon);
    } else {
      setName("");
      setColor(APPLE_COLORS[0].value);
      setIcon("list");
    }
  }, [open, editingList]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim(), color, icon);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/28 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className={`w-full max-w-[330px] rounded-2xl border p-4 shadow-2xl animate-fade-up space-y-4 ${
          isDark
            ? "bg-[#252529] border-white/12 text-zinc-100"
            : "bg-white border-black/10 text-zinc-800"
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] font-semibold">
            {editingList ? "编辑列表" : "新建列表"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
              isDark ? "hover:bg-white/10" : "hover:bg-black/6"
            }`}
          >
            <X size={14} />
          </button>
        </div>

        {/* Live Apple Badge Preview */}
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-white shadow-lg transition-colors"
            style={{
              backgroundColor: color,
              boxShadow: `0 8px 22px ${color}55`,
            }}
          >
            <IconGlyph name={icon} size={30} strokeWidth={2} />
          </div>

          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="列表名称，例如：学习计划"
            className={`w-full text-center text-[14px] font-medium px-3 py-2 rounded-xl border outline-none transition-colors ${
              isDark
                ? "bg-white/8 border-white/10 focus:border-[#007AFF] text-white placeholder:text-zinc-500"
                : "bg-zinc-100/90 border-black/6 focus:border-[#007AFF] text-zinc-900 placeholder:text-zinc-400"
            }`}
          />
        </div>

        {/* Color Swatches */}
        <div className="flex items-center justify-between px-1">
          {APPLE_COLORS.map((c) => {
            const selected = color === c.value;
            return (
              <button
                key={c.value}
                type="button"
                title={c.name}
                onClick={() => setColor(c.value)}
                className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                  selected ? "scale-115 ring-2 ring-offset-2 ring-[#007AFF]" : "hover:scale-110"
                } ${isDark ? "ring-offset-[#252529]" : "ring-offset-white"}`}
                style={{ backgroundColor: c.value }}
              />
            );
          })}
        </div>

        {/* Icon Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {LIST_ICONS.map((iconName) => {
            const selected = icon === iconName;
            return (
              <button
                key={iconName}
                type="button"
                onClick={() => setIcon(iconName)}
                className={`h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  selected
                    ? "text-white shadow-sm"
                    : isDark
                    ? "bg-white/6 text-zinc-300 hover:bg-white/12"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/70"
                }`}
                style={selected ? { backgroundColor: color } : undefined}
              >
                <IconGlyph name={iconName} size={15} />
              </button>
            );
          })}
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-between pt-1">
          {editingList && canDelete && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(editingList.id);
                onClose();
              }}
              className="px-3 py-1.5 rounded-xl text-[12px] font-medium text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors cursor-pointer"
            >
              删除列表
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer ${
                isDark
                  ? "bg-white/8 hover:bg-white/14 text-zinc-300"
                  : "bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700"
              }`}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 rounded-xl text-[12px] font-medium text-white bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-40 transition-colors cursor-pointer"
            >
              保存
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

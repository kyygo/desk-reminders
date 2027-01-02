import type { ViewMode } from "../types/todo";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Area = { position: Point; size: Size };
export type Display = Area & { scaleFactor: number; workArea: Area };
export type Rect = Point & Size;
// Stored positions are physical, sizes are logical. Snap targets are entirely physical.
export type Bounds = Rect & { scale?: number };
type NativeBounds = Rect & { scale: number };

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function intersection(a: Rect, b: Rect) {
  const dx = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const dy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, dx) * Math.max(0, dy);
}

function displayFor(bounds: Bounds, displays: Display[]) {
  let selected = displays.find(d => d.position.x === 0 && d.position.y === 0) ?? displays[0];
  let largest = 0;
  for (const d of displays) {
    const scale = bounds.scale ?? d.scaleFactor;
    const area = intersection({ x: bounds.x, y: bounds.y,
      width: bounds.width * scale, height: bounds.height * scale }, { ...d.position, ...d.size });
    if (area > largest) {
      selected = d;
      largest = area;
    }
  }
  return selected;
}

export function logicalBounds(rect: NativeBounds): Bounds {
  return { x: rect.x, y: rect.y, width: rect.width / rect.scale, height: rect.height / rect.scale, scale: rect.scale };
}

function fitOnDisplay(bounds: Bounds, monitor: Display, mode: ViewMode): NativeBounds {
  const scale = monitor.scaleFactor;
  const { position: p, size } = monitor.workArea;
  const width = clamp(Math.round(bounds.width * scale), Math.ceil((mode === "full" ? 660 : 300) * scale), size.width);
  const height = clamp(Math.round(bounds.height * scale), Math.ceil((mode === "full" ? 440 : 360) * scale), size.height);
  return {
    x: clamp(Math.round(bounds.x), p.x, p.x + size.width - width),
    y: clamp(Math.round(bounds.y), p.y, p.y + size.height - height),
    width, height, scale,
  };
}

export function fitBounds(bounds: Bounds, displays: Display[], mode: ViewMode, snap = false, peers: Rect[] = []) {
  const monitor = displayFor(bounds, displays);
  const rect = fitOnDisplay(bounds, monitor, mode);
  if (!snap) return rect;
  const { position: p, size } = monitor.workArea;
  const { x, y, width, height } = rect;
  const maxX = p.x + size.width - width;
  const maxY = p.y + size.height - height;
  const threshold = Math.round(12 * rect.scale);
  const xs = [p.x, maxX], ys = [p.y, maxY];
  for (const peer of peers) {
    const right = peer.x + peer.width;
    const bottom = peer.y + peer.height;
    const nearSide = Math.min(Math.abs(x - right), Math.abs(x + width - peer.x)) <= threshold;
    const nearEnd = Math.min(Math.abs(y - bottom), Math.abs(y + height - peer.y)) <= threshold;
    if (nearSide && y <= bottom + threshold && y + height >= peer.y - threshold) {
      xs.push(right, peer.x - width);
      ys.push(peer.y, bottom - height);
    }
    if (nearEnd && x <= right + threshold && x + width >= peer.x - threshold) {
      ys.push(bottom, peer.y - height);
      xs.push(peer.x, right - width);
    }
  }
  const closest = (origin: number, edges: number[], low: number, high: number) => {
    let target = origin, distance = threshold + 1;
    for (const edge of edges) {
      const delta = Math.abs(edge - origin);
      if (edge >= low && edge <= high && delta < distance) {
        target = edge;
        distance = delta;
      }
    }
    return target;
  };
  return { ...rect, x: closest(x, xs, p.x, maxX), y: closest(y, ys, p.y, maxY) };
}

// Prefer the free space beside the originating widget, then try edges of
// existing widgets. If the desktop is full, cascade with its title visible.
export function placeWidget(source: Bounds, size: Size, displays: Display[], peers: Rect[], slot: number): Bounds {
  const monitor = displayFor(source, displays);
  const scale = source.scale ?? monitor.scaleFactor;
  const origin = { x: source.x, y: source.y, width: Math.round(source.width * scale), height: Math.round(source.height * scale) };
  const occupied = [origin, ...peers];
  const { position: p, size: screen } = monitor.workArea;
  const base = fitOnDisplay({ x: source.x, y: source.y, ...size }, monitor, "widget");
  const maxX = p.x + screen.width - base.width;
  const maxY = p.y + screen.height - base.height;
  const xs = new Set([base.x, p.x, maxX]), ys = new Set([base.y, p.y, maxY]);
  for (const other of occupied) {
    xs.add(other.x + other.width).add(other.x - base.width);
    ys.add(other.y + other.height).add(other.y - base.height);
  }
  let nearest: NativeBounds | undefined;
  let distance = Infinity;
  for (const x of xs) {
    if (x < p.x || x > maxX) continue;
    for (const y of ys) {
      if (y < p.y || y > maxY) continue;
      const candidate = { ...base, x, y };
      const d = Math.hypot(x - source.x, y - source.y);
      if (d < distance && !occupied.some(other => intersection(candidate, other) > 0)) {
        nearest = candidate;
        distance = d;
      }
    }
  }
  if (nearest) return logicalBounds(nearest);
  const offset = Math.round(32 * base.scale * slot);
  const cascade = (start: number, min: number, max: number) =>
    clamp(start + (max - start >= start - min ? offset : -offset), min, max);
  return logicalBounds({ ...base, x: cascade(base.x, p.x, maxX), y: cascade(base.y, p.y, maxY) });
}

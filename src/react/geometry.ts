import type { NodeOutline, Point } from '../core';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** SVG path through `points` with corners rounded by `radius`. */
export function roundedPolylinePath(points: readonly Point[], radius = 6): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const r = Math.min(radius, dist(prev, curr) / 2, dist(curr, next) / 2);
    if (r <= 0.5) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const a = towards(curr, prev, r);
    const b = towards(curr, next, r);
    d += ` L ${a.x} ${a.y} Q ${curr.x} ${curr.y} ${b.x} ${b.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

/** Point halfway along the polyline (by length). */
export function polylineMidpoint(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const total = points.slice(1).reduce((sum, p, i) => sum + dist(points[i], p), 0);
  let remaining = total / 2;
  for (let i = 1; i < points.length; i++) {
    const seg = dist(points[i - 1], points[i]);
    if (remaining <= seg && seg > 0) return towards(points[i - 1], points[i], remaining);
    remaining -= seg;
  }
  return points[points.length - 1];
}

/**
 * Where the segment from the centre of `rect` towards `target` leaves the
 * rectangle. Used for "floating" edges once a node has been moved by hand.
 */
export function rectBorderPoint(rect: Rect, target: Point): Point {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const scale = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  return { x: cx + dx * scale, y: cy + dy * scale };
}

export type Side = 'left' | 'right' | 'top' | 'bottom';

/**
 * Exit/entry sides for an elbow between two rectangles: they face each other
 * along the dominant axis (normalised by the node sizes).
 */
export function chooseSides(source: Rect, target: Rect): { source: Side; target: Side } {
  const sc = rectCenter(source);
  const tc = rectCenter(target);
  const dx = tc.x - sc.x;
  const dy = tc.y - sc.y;
  const horizontal =
    Math.abs(dx) / ((source.width + target.width) / 2 || 1) >= Math.abs(dy) / ((source.height + target.height) / 2 || 1);
  if (horizontal) return dx >= 0 ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' };
  return dy >= 0 ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' };
}

/** Point on `side` of `rect`, `fraction` (0..1) along it (left→right / top→bottom). */
export function sidePoint(rect: Rect, side: Side, fraction = 0.5): Point {
  switch (side) {
    case 'left':
      return { x: rect.x, y: rect.y + rect.height * fraction };
    case 'right':
      return { x: rect.x + rect.width, y: rect.y + rect.height * fraction };
    case 'top':
      return { x: rect.x + rect.width * fraction, y: rect.y };
    default:
      return { x: rect.x + rect.width * fraction, y: rect.y + rect.height };
  }
}

export interface ElbowOptions {
  /** Where along each side the edge attaches (0..1). Default 0.5. */
  sourceFraction?: number;
  targetFraction?: number;
  /** Shift of the middle segment from halfway, in canvas pixels. */
  offset?: number;
}

/**
 * Orthogonal "elbow" route between two rectangles, used once a node has been
 * moved by hand and the layout route no longer applies. It bends halfway
 * (plus `offset`): ─┐ / └─ style, like the layered layout.
 */
export function elbowRoute(source: Rect, target: Rect, options: ElbowOptions = {}): Point[] {
  const { sourceFraction = 0.5, targetFraction = 0.5, offset = 0 } = options;
  const sides = chooseSides(source, target);
  const start = sidePoint(source, sides.source, sourceFraction);
  const end = sidePoint(target, sides.target, targetFraction);
  if (sides.source === 'left' || sides.source === 'right') {
    if (Math.abs(start.y - end.y) < 1 && offset === 0) return [start, { x: end.x, y: start.y }];
    const midX = (start.x + end.x) / 2 + offset;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }
  if (Math.abs(start.x - end.x) < 1 && offset === 0) return [start, { x: start.x, y: end.y }];
  const midY = (start.y + end.y) / 2 + offset;
  return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
}

/**
 * Fractions along a side for `count` edges sharing it, ordered by the
 * position of their other ends (so they do not cross). Kept within the
 * middle 80% of the side.
 */
export function spreadFraction(index: number, count: number): number {
  if (count <= 1) return 0.5;
  return 0.1 + (0.8 * (index + 1)) / (count + 1);
}

/**
 * Unit vector pointing from an edge end away from its node, along the route.
 * Used to orient end markers (arrowheads, crow's feet).
 */
export function endDirection(points: readonly Point[], end: 'source' | 'target'): Point {
  if (points.length < 2) return { x: 0, y: 1 };
  const [a, b] = end === 'source' ? [points[0], points[1]] : [points[points.length - 1], points[points.length - 2]];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len === 0 ? { x: 0, y: 1 } : { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

/** Is `p` inside the shape outline drawn in `rect`? (hexagon: 12% insets, as drawn) */
export function insideOutline(p: Point, rect: Rect, outline: NodeOutline): boolean {
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const dx = Math.abs(p.x - (rect.x + hw));
  const dy = Math.abs(p.y - (rect.y + hh));
  if (hw <= 0 || hh <= 0) return false;
  switch (outline) {
    case 'diamond':
      return dx / hw + dy / hh <= 1;
    case 'ellipse':
      return (dx / hw) ** 2 + (dy / hh) ** 2 <= 1;
    case 'hexagon':
      return dy <= hh && dx <= hw * (1 - 0.24 * (dy / hh));
    default:
      return dx <= hw && dy <= hh;
  }
}

/**
 * Move an edge end from the node's box border inwards, along its end segment,
 * until it touches the drawn outline (diamond tip, circle, ...). Returns the
 * points unchanged for rectangles or when the segment misses the shape.
 */
export function clipEndToOutline(
  points: readonly Point[],
  end: 'source' | 'target',
  rect: Rect,
  outline: NodeOutline | undefined,
): Point[] {
  if (!outline || outline === 'rect' || points.length < 2) return [...points];
  const i = end === 'source' ? 0 : points.length - 1;
  const p = points[i];
  const next = points[end === 'source' ? 1 : points.length - 2];
  const len = Math.hypot(p.x - next.x, p.y - next.y);
  if (len === 0 || insideOutline(p, rect, outline)) return [...points];
  const inward = { x: (p.x - next.x) / len, y: (p.y - next.y) / len };
  const at = (t: number) => ({ x: p.x + inward.x * t, y: p.y + inward.y * t });

  const max = rect.width + rect.height;
  let hit = -1;
  for (let t = 1; t <= max; t += 1) {
    if (insideOutline(at(t), rect, outline)) {
      hit = t;
      break;
    }
  }
  if (hit < 0) return [...points];
  let lo = hit - 1;
  let hi = hit;
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    if (insideOutline(at(mid), rect, outline)) hi = mid;
    else lo = mid;
  }
  const out = [...points];
  out[i] = at(hi);
  return out;
}

export function rectCenter(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function towards(from: Point, to: Point, length: number): Point {
  const d = dist(from, to);
  if (d === 0) return { ...from };
  return { x: from.x + ((to.x - from.x) * length) / d, y: from.y + ((to.y - from.y) * length) / d };
}

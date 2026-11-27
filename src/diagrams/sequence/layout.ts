import type { LayoutInput, LayoutResult, Point, PositionedNode, RoutedEdge, Size } from '../../core/layout/types';
import type { SequenceEvent } from './model';

/** What `toGraph` stores in `CanvasGraph.data` for this layout. */
export interface SequenceLayoutData {
  participants: Array<{ id: string; created: boolean; footer?: string; destroyMarker?: string }>;
  boxes: Array<{ id: string; participants: string[] }>;
  events: SequenceEvent[];
}

const GAP = 72; // minimum free space between participant boxes (layout.nodeSpacing overrides)
const LABEL_PAD = 64; // horizontal room around a message label (32px each side)
const ROW = 18; // space after each row
const BAR = 10; // activation bar width
const BAR_SHIFT = 5; // nested bars shift right
const SELF_W = 30; // self-message loop width
const SELF_H = 18;
const BLOCK_TITLE = 26;
const DIVIDER_H = 22;
const BLOCK_PAD = 12;
const BOX_TITLE = 26;

interface OpenBlock {
  id: string;
  top: number;
  minX: number;
  maxX: number;
  dividers: Array<{ id: string; y: number }>;
}

/**
 * Deterministic sequence layout: participants are columns, events are rows.
 * Returns absolute positions (sequence nodes have no parents).
 */
export async function layoutSequence(input: LayoutInput): Promise<LayoutResult> {
  const data = input.graph.data as SequenceLayoutData;
  const size = (id: string): Size => input.nodeSizes.get(id) ?? { width: 100, height: 36 };
  const labelSize = (id: string): Size => input.edgeLabelSizes?.get(id) ?? { width: 0, height: 0 };
  const index = new Map(data.participants.map((p, i) => [p.id, i]));
  const n = data.participants.length;
  const half = (i: number) => size(data.participants[i].id).width / 2;

  // ---------------------------------------------------------------- columns
  const gap = input.options?.nodeSpacing ?? GAP;
  const minGap = (i: number) => half(i) + half(i + 1) + gap; // centre distance i → i+1
  const need = Array.from({ length: Math.max(n - 1, 0) }, (_, i) => minGap(i));
  const spans: Array<{ a: number; b: number; d: number }> = [];
  let leftMargin = 0;
  for (const e of data.events) {
    if (e.type === 'message') {
      const a = index.get(e.from)!;
      const b = index.get(e.to)!;
      const w = labelSize(e.id).width;
      if (a === b) {
        if (a < n - 1) need[a] = Math.max(need[a], w + SELF_W + BAR * 2 + 32 + half(a + 1));
      } else spans.push({ a: Math.min(a, b), b: Math.max(a, b), d: w + LABEL_PAD });
    } else if (e.type === 'note') {
      const w = size(e.id).width;
      const i = index.get(e.actors[0])!;
      if (e.placement === 'right' && i < n - 1) need[i] = Math.max(need[i], w + half(i + 1) + 32);
      if (e.placement === 'left' && i > 0) need[i - 1] = Math.max(need[i - 1], w + half(i - 1) + 32);
      if (e.placement === 'left' && i === 0) leftMargin = Math.max(leftMargin, w + 16 - half(0));
    }
  }
  const centers: number[] = [];
  for (let i = 0; i < n; i++) centers.push(i === 0 ? half(0) : centers[i - 1] + need[i - 1]);
  // Widen the last gap of a span when a message label needs more room.
  for (const s of spans.sort((x, y) => x.b - y.b)) {
    const deficit = s.d - (centers[s.b] - centers[s.a]);
    if (deficit > 0) for (let i = s.b; i < n; i++) centers[i] += deficit;
  }
  const cx = (id: string) => centers[index.get(id)!];

  // ---------------------------------------------------------------- rows
  const nodes = new Map<string, PositionedNode>();
  const edges = new Map<string, RoutedEdge>();
  const place = (id: string, x: number, y: number, width: number, height: number) =>
    nodes.set(id, { id, x, y, absX: x, absY: y, width, height });

  const top = data.boxes.length > 0 ? BOX_TITLE : 0;
  const headerH = Math.max(0, ...data.participants.filter((p) => !p.created).map((p) => size(p.id).height));
  const headerBottom = top + headerH;
  const lifelineTop = new Map<string, number>();
  for (const p of data.participants) {
    if (p.created) continue;
    const s = size(p.id);
    place(p.id, cx(p.id) - s.width / 2, headerBottom - s.height, s.width, s.height);
    lifelineTop.set(p.id, headerBottom);
  }

  let y = headerBottom + 24;
  let lastLine = y;
  const active = new Map<string, Array<{ id: string; top: number }>>();
  const blocks: OpenBlock[] = [];
  const destroyedAt = new Map<string, number>();
  let pendingCreate: string[] = [];

  const depth = (id: string) => active.get(id)?.length ?? 0;
  /** x where a message leaves/enters `id`'s lifeline, facing `towards`. */
  const attach = (id: string, towards: number): number => {
    const d = depth(id);
    const c = cx(id);
    if (d === 0) return c;
    const barLeft = c - BAR / 2 + (d - 1) * BAR_SHIFT;
    return towards >= c ? barLeft + BAR : barLeft;
  };
  const touch = (minX: number, maxX: number) => {
    for (const b of blocks) {
      b.minX = Math.min(b.minX, minX);
      b.maxX = Math.max(b.maxX, maxX);
    }
  };

  for (const e of data.events) {
    switch (e.type) {
      case 'create':
        pendingCreate.push(e.actor);
        break;
      case 'message': {
        const label = labelSize(e.id);
        const lineY = y + label.height + 4;
        // A participant created by this message appears on its line.
        for (const actor of pendingCreate) {
          const s = size(actor);
          place(actor, cx(actor) - s.width / 2, lineY - s.height / 2, s.width, s.height);
          lifelineTop.set(actor, lineY + s.height / 2);
        }
        const created = new Set(pendingCreate);
        pendingCreate = [];

        let points: Point[];
        let labelBox: Point & Size;
        if (e.from === e.to) {
          const x = attach(e.from, Number.POSITIVE_INFINITY);
          points = [
            { x, y: lineY },
            { x: x + SELF_W, y: lineY },
            { x: x + SELF_W, y: lineY + SELF_H },
            { x, y: lineY + SELF_H },
          ];
          labelBox = { x: x + 6, y: lineY - label.height - 2, ...label };
          y = lineY + SELF_H + ROW;
          touch(cx(e.from) - BAR, x + SELF_W + label.width + 8);
        } else {
          const fx = cx(e.from);
          const tx = cx(e.to);
          const x1 = attach(e.from, tx);
          const x2 = created.has(e.to) ? tx - Math.sign(tx - fx) * (size(e.to).width / 2) : attach(e.to, fx);
          points = [
            { x: x1, y: lineY },
            { x: x2, y: lineY },
          ];
          labelBox = { x: (x1 + x2) / 2 - label.width / 2, y: lineY - label.height - 2, ...label };
          y = lineY + ROW;
          touch(Math.min(x1, x2), Math.max(x1, x2));
        }
        edges.set(e.id, { id: e.id, source: e.from, target: e.to, points, label: label.width > 0 ? labelBox : undefined });
        lastLine = lineY;
        break;
      }
      case 'activate': {
        const stack = active.get(e.actor) ?? [];
        stack.push({ id: e.id, top: lastLine });
        active.set(e.actor, stack);
        break;
      }
      case 'deactivate': {
        const stack = active.get(e.actor) ?? [];
        const i = stack.findIndex((s) => s.id === e.id);
        if (i < 0) break;
        const [bar] = stack.splice(i, 1);
        const d = i; // nesting level of this bar
        const x = cx(e.actor) - BAR / 2 + d * BAR_SHIFT;
        place(e.id, x, bar.top, BAR, Math.max(lastLine - bar.top, 12));
        break;
      }
      case 'note': {
        const s = size(e.id);
        const xs = e.actors.map(cx);
        let x: number;
        let width = s.width;
        if (e.placement === 'right') x = Math.max(...xs) + BAR + 4;
        else if (e.placement === 'left') x = Math.min(...xs) - BAR - 4 - s.width;
        else if (xs.length > 1) {
          const lo = Math.min(...xs);
          const hi = Math.max(...xs);
          width = Math.max(s.width, hi - lo + 40);
          x = (lo + hi) / 2 - width / 2;
        } else x = xs[0] - s.width / 2;
        place(e.id, x, y, width, s.height);
        touch(x, x + width);
        y += s.height + ROW;
        break;
      }
      case 'block-start':
        blocks.push({ id: e.id, top: y, minX: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, dividers: [] });
        y += BLOCK_TITLE;
        break;
      case 'block-divider': {
        const b = blocks.find((x) => x.id === e.block);
        b?.dividers.push({ id: e.id, y });
        y += DIVIDER_H;
        break;
      }
      case 'block-end': {
        const b = blocks.pop();
        if (!b) break;
        const titleW = size(b.id).width;
        if (!Number.isFinite(b.minX)) {
          b.minX = centers[0] ?? 0;
          b.maxX = centers[n - 1] ?? 0;
        }
        const x0 = b.minX - BLOCK_PAD;
        const x1 = Math.max(
          b.maxX + BLOCK_PAD,
          x0 + titleW + 24,
          ...b.dividers.map((dv) => x0 + size(dv.id).width + 24),
        );
        const bottom = y + 4;
        place(b.id, x0, b.top, x1 - x0, bottom - b.top);
        for (const dv of b.dividers) place(dv.id, x0, dv.y, x1 - x0, DIVIDER_H);
        y = bottom + ROW;
        // The enclosing block must wrap this one.
        touch(x0 - 4, x1 + 4);
        break;
      }
      case 'destroy':
        // Just below the last message, so the cross does not cover it.
        destroyedAt.set(e.actor, lastLine + 16);
        y = Math.max(y, lastLine + 16 + 9 + ROW);
        break;
    }
  }

  // Bars never deactivated run to the end.
  for (const [actor, stack] of active) {
    stack.forEach((bar, d) => {
      place(bar.id, cx(actor) - BAR / 2 + d * BAR_SHIFT, bar.top, BAR, Math.max(y - bar.top, 12));
    });
  }

  // ---------------------------------------------------------------- footers & lifelines
  const footerTop = y + 12;
  let bottom = footerTop;
  for (const p of data.participants) {
    let end: number;
    let endId: string | undefined;
    if (p.destroyMarker) {
      end = destroyedAt.get(p.id) ?? footerTop;
      place(p.destroyMarker, cx(p.id) - 9, end - 9, 18, 18);
      endId = p.destroyMarker;
    } else if (p.footer) {
      const s = size(p.footer);
      place(p.footer, cx(p.id) - s.width / 2, footerTop, s.width, s.height);
      bottom = Math.max(bottom, footerTop + s.height);
      end = footerTop;
      endId = p.footer;
    } else continue;
    if (!nodes.has(p.id)) {
      // Created but never used: put it at the top.
      const s = size(p.id);
      place(p.id, cx(p.id) - s.width / 2, headerBottom - s.height, s.width, s.height);
      lifelineTop.set(p.id, headerBottom);
    }
    edges.set(`life:${p.id}`, {
      id: `life:${p.id}`,
      source: p.id,
      target: endId,
      points: [
        { x: cx(p.id), y: lifelineTop.get(p.id) ?? headerBottom },
        { x: cx(p.id), y: end },
      ],
    });
  }

  // ---------------------------------------------------------------- boxes
  for (const b of data.boxes) {
    const members = b.participants.filter((id) => index.has(id));
    if (members.length === 0) continue;
    const lo = Math.min(...members.map((id) => cx(id) - size(id).width / 2));
    const hi = Math.max(...members.map((id) => cx(id) + size(id).width / 2));
    const titleW = size(b.id).width;
    place(b.id, lo - 10, 0, Math.max(hi - lo + 20, titleW + 16), bottom + 10);
  }

  return normalize(nodes, edges, leftMargin);
}

/** Shift everything so the top-left corner is (0, 0). */
function normalize(nodes: Map<string, PositionedNode>, edges: Map<string, RoutedEdge>, leftMargin: number): LayoutResult {
  let minX = -leftMargin;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;
  for (const p of nodes.values()) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + p.width);
    maxY = Math.max(maxY, p.y + p.height);
  }
  for (const e of edges.values()) {
    for (const pt of e.points) {
      minX = Math.min(minX, pt.x);
      maxX = Math.max(maxX, pt.x);
    }
    if (e.label) {
      minX = Math.min(minX, e.label.x);
      maxX = Math.max(maxX, e.label.x + e.label.width);
    }
  }
  const dx = -minX;
  const dy = -minY;
  for (const p of nodes.values()) {
    p.x += dx;
    p.absX += dx;
    p.y += dy;
    p.absY += dy;
  }
  for (const e of edges.values()) {
    e.points = e.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
    if (e.label) e.label = { ...e.label, x: e.label.x + dx, y: e.label.y + dy };
  }
  return { nodes, edges, width: maxX - minX, height: maxY - minY };
}

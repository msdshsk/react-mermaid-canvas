import type { LayoutInput, LayoutResult, Point, PositionedNode, RoutedEdge, Size } from '../../core/layout/types';
import type { Direction } from '../../core/types';

/** What `toGraph` stores in `CanvasGraph.data.swimlanes` for this layout. */
export interface SwimlaneLayoutData {
  direction: Direction;
  pools: Array<{ id: string; title: string; lanes: string[] }>;
  lanes: Array<{ id: string; title: string; pool?: string }>;
  /** Flow node ids in definition order. */
  order: string[];
  /** Flow node id → lane id. */
  membership: Record<string, string>;
}

/** Sizes along the flow axis (header bands) and across it (padding, gutters). */
export const LANE_HEADER = 36;
export const POOL_HEADER = 30;
const LANE_PAD = 20;
const SLOT_GAP = 24;
const RANK_GAP = 48;
const TRACK = 10;
const GUTTER_BASE = 16;
const MARGIN = 24;
const SELF_LOOP = 18;

/** Abstract box: f = flow axis (down in TB), c = cross axis (lanes side by side). */
interface ABox {
  f0: number;
  f1: number;
  c0: number;
  c1: number;
}
/** Abstract point. */
interface AP {
  f: number;
  c: number;
}

type Kind = 'adjacent' | 'direct' | 'long' | 'back' | 'self';
type Side = 'head' | 'tail' | 'end'; // head = flow start (top in TB), tail = flow end, end = cross end

interface EdgeInfo {
  id: string;
  s: string;
  t: string;
  kind: Kind;
  visible: boolean;
  label?: Size;
  /** Track indices, assigned per channel. */
  gap1?: number;
  gap2?: number;
  gutterS?: number;
  gutterT?: number;
  sFrac: number;
  tFrac: number;
}

/**
 * Swimlane layout for flowcharts: top-level subgraphs become bands across the
 * whole diagram (columns for TB/BT, rows for LR/RL); nodes keep their lane and
 * are ranked along the flow, aligned across lanes. Edges only run in the free
 * space between ranks and in gutters at the end of each lane, so they do not
 * cross nodes.
 */
export async function layoutSwimlanes(input: LayoutInput): Promise<LayoutResult> {
  const data = (input.graph.data as { swimlanes: SwimlaneLayoutData }).swimlanes;
  const vertical = data.direction === 'TB' || data.direction === 'BT';
  const size = (id: string): Size => input.nodeSizes.get(id) ?? { width: 120, height: 40 };
  const flowSize = (id: string) => (vertical ? size(id).height : size(id).width);
  const crossSize = (id: string) => (vertical ? size(id).width : size(id).height);
  const labelOf = (id: string): Size | undefined => {
    const s = input.edgeLabelSizes?.get(id);
    return s && s.width > 0 ? s : undefined;
  };
  const labelFlow = (s: Size) => (vertical ? s.height : s.width);

  const nodes = data.order.filter((id) => data.membership[id] !== undefined);
  const nodeSet = new Set(nodes);
  const laneIds = data.lanes.map((l) => l.id);
  const laneOf = (id: string) => data.membership[id];

  // ---------------------------------------------------------------- ranks
  const links = input.graph.edges
    .filter((e) => nodeSet.has(e.source) && nodeSet.has(e.target))
    .map((e) => {
      const d = e.data as { length?: number; stroke?: string } | undefined;
      return { id: e.id, s: e.source, t: e.target, len: Math.max(1, d?.length ?? 1), visible: d?.stroke !== 'invisible', label: e.label };
    });
  const out = new Map<string, typeof links>();
  for (const l of links) out.set(l.s, [...(out.get(l.s) ?? []), l]);

  // Back edges: DFS in definition order; an edge to a node on the stack closes a loop.
  const back = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const visit = (n: string) => {
    state.set(n, 1);
    for (const l of out.get(n) ?? []) {
      const st = state.get(l.t);
      if (st === 1) back.add(l.id);
      else if (st === undefined) visit(l.t);
    }
    state.set(n, 2);
  };
  for (const n of nodes) if (!state.has(n)) visit(n);

  const forward = links.filter((l) => !back.has(l.id) && l.s !== l.t);
  const rank = new Map(nodes.map((n) => [n, 0]));
  // Longest path in topological order (Kahn, ties by definition order).
  const indeg = new Map(nodes.map((n) => [n, 0]));
  for (const l of forward) indeg.set(l.t, (indeg.get(l.t) ?? 0) + 1);
  const queue = nodes.filter((n) => indeg.get(n) === 0);
  const topo: string[] = [];
  while (queue.length > 0) {
    const n = queue.shift()!;
    topo.push(n);
    for (const l of forward.filter((x) => x.s === n)) {
      rank.set(l.t, Math.max(rank.get(l.t)!, rank.get(n)! + l.len));
      indeg.set(l.t, indeg.get(l.t)! - 1);
      if (indeg.get(l.t) === 0) queue.push(l.t);
    }
  }
  // Pull sources down next to their first successor (keeps them near their flow).
  for (const n of [...topo].reverse()) {
    if (forward.some((l) => l.t === n)) continue;
    const succ = forward.filter((l) => l.s === n);
    if (succ.length === 0) continue;
    rank.set(n, Math.max(rank.get(n)!, Math.min(...succ.map((l) => rank.get(l.t)! - l.len))));
  }
  const maxRank = Math.max(0, ...rank.values());

  // ---------------------------------------------------------------- slots inside lanes
  // cell = (lane, rank) → nodes in definition order.
  const cell = new Map<string, string[]>();
  const cellKey = (lane: string, r: number) => `${lane}\u0000${r}`;
  for (const n of nodes) {
    const k = cellKey(laneOf(n), rank.get(n)!);
    cell.set(k, [...(cell.get(k) ?? []), n]);
  }
  const cellWidth = (lane: string, r: number) => {
    const ns = cell.get(cellKey(lane, r)) ?? [];
    return ns.reduce((s, n) => s + crossSize(n), 0) + SLOT_GAP * Math.max(ns.length - 1, 0);
  };
  const laneContent = new Map(
    laneIds.map((lane) => [lane, Math.max(80, ...Array.from({ length: maxRank + 1 }, (_, r) => cellWidth(lane, r)))]),
  );
  // Lane-relative cross range of each node (from the content start).
  const relC = new Map<string, [number, number]>();
  for (const lane of laneIds) {
    for (let r = 0; r <= maxRank; r++) {
      const ns = cell.get(cellKey(lane, r)) ?? [];
      let c = (laneContent.get(lane)! - cellWidth(lane, r)) / 2;
      for (const n of ns) {
        relC.set(n, [c, c + crossSize(n)]);
        c += crossSize(n) + SLOT_GAP;
      }
    }
  }

  // ---------------------------------------------------------------- classify edges, count tracks
  const gapTracks = new Map<number, number>(); // gap g lies after rank g (g = -1: before rank 0)
  const gapLabel = new Map<number, number>();
  const gutterTracks = new Map<string, number>();
  const take = (m: Map<number, number>, k: number) => {
    const v = m.get(k) ?? 0;
    m.set(k, v + 1);
    return v;
  };
  const takeGutter = (lane: string) => {
    const v = gutterTracks.get(lane) ?? 0;
    gutterTracks.set(lane, v + 1);
    return v;
  };
  const noteLabel = (g: number, s: Size | undefined) => {
    if (s) gapLabel.set(g, Math.max(gapLabel.get(g) ?? 0, labelFlow(s)));
  };

  const infos: EdgeInfo[] = [];
  for (const l of links) {
    const rs = rank.get(l.s)!;
    const rt = rank.get(l.t)!;
    const label = l.label ? labelOf(l.id) : undefined;
    const info: EdgeInfo = { id: l.id, s: l.s, t: l.t, kind: 'adjacent', visible: l.visible, label, sFrac: 0.5, tFrac: 0.5 };
    if (l.s === l.t) {
      info.kind = 'self';
      info.gutterS = takeGutter(laneOf(l.s));
    } else if (back.has(l.id) || rt <= rs) {
      info.kind = 'back';
      info.gap1 = take(gapTracks, rt - 1);
      noteLabel(rt - 1, label);
      info.gutterS = takeGutter(laneOf(l.s));
      if (laneOf(l.t) !== laneOf(l.s)) info.gutterT = takeGutter(laneOf(l.t));
    } else if (rt === rs + 1) {
      info.kind = 'adjacent';
      info.gap1 = take(gapTracks, rs);
      noteLabel(rs, label);
    } else {
      // Is the target's column free in the ranks in between (only its own lane can overlap)?
      const [t0, t1] = relC.get(l.t)!;
      let clear = true;
      for (let r = rs + 1; r < rt && clear; r++) {
        for (const n of cell.get(cellKey(laneOf(l.t), r)) ?? []) {
          const [c0, c1] = relC.get(n)!;
          if (c0 < t1 && t0 < c1) clear = false;
        }
      }
      info.gap1 = take(gapTracks, rs);
      noteLabel(rs, label);
      if (clear) info.kind = 'direct';
      else {
        info.kind = 'long';
        info.gap2 = take(gapTracks, rt - 1);
        info.gutterT = takeGutter(laneOf(l.t));
      }
    }
    infos.push(info);
  }

  // ---------------------------------------------------------------- cross positions
  const gutterWidth = (lane: string) => {
    const n = gutterTracks.get(lane) ?? 0;
    return n === 0 ? 0 : GUTTER_BASE + TRACK * n;
  };
  const laneStart = new Map<string, number>();
  const laneEnd = new Map<string, number>();
  let c = 0;
  for (const lane of laneIds) {
    laneStart.set(lane, c);
    c += LANE_PAD * 2 + laneContent.get(lane)! + gutterWidth(lane);
    laneEnd.set(lane, c);
  }
  const totalCross = c;
  const gutterC = (lane: string, track: number) => laneEnd.get(lane)! - gutterWidth(lane) + GUTTER_BASE / 2 + track * TRACK;

  // ---------------------------------------------------------------- flow positions
  const pooled = data.pools.length > 0;
  const headerEnd = (pooled ? POOL_HEADER : 0) + LANE_HEADER;
  const gapSize = (g: number) => {
    const tracks = gapTracks.get(g) ?? 0;
    const base = g === -1 ? MARGIN : RANK_GAP;
    return Math.max(base, (tracks + 1) * TRACK + (gapLabel.get(g) ?? 0) + 8);
  };
  const rankSize = Array.from({ length: maxRank + 1 }, (_, r) =>
    Math.max(0, ...nodes.filter((n) => rank.get(n) === r).map(flowSize)),
  );
  const rankStart: number[] = [];
  let f = headerEnd + gapSize(-1);
  for (let r = 0; r <= maxRank; r++) {
    rankStart.push(f);
    f += rankSize[r] + (r < maxRank ? gapSize(r) : 0);
  }
  const totalFlow = f + MARGIN;
  const gapStart = (g: number) => (g === -1 ? headerEnd : rankStart[g] + rankSize[g]);
  const gapF = (g: number, track: number) => {
    const n = gapTracks.get(g) ?? 1;
    const free = (g === -1 ? rankStart[0] : rankStart[g + 1]) - gapStart(g);
    return gapStart(g) + (free * (track + 1)) / (n + 1);
  };

  const box = new Map<string, ABox>();
  for (const n of nodes) {
    const lane = laneOf(n);
    const r = rank.get(n)!;
    const [rc0, rc1] = relC.get(n)!;
    const c0 = laneStart.get(lane)! + LANE_PAD + rc0;
    const f0 = rankStart[r] + (rankSize[r] - flowSize(n)) / 2;
    box.set(n, { f0, f1: f0 + flowSize(n), c0, c1: c0 + (rc1 - rc0) });
  }

  // ---------------------------------------------------------------- ports: spread ends sharing a side
  const sideEnds = new Map<string, Array<{ info: EdgeInfo; end: 's' | 't'; key: number }>>();
  const addEnd = (node: string, side: Side, info: EdgeInfo, end: 's' | 't', other: string) => {
    const ob = box.get(other)!;
    const key = side === 'end' ? (ob.f0 + ob.f1) / 2 : (ob.c0 + ob.c1) / 2;
    const k = `${node}\u0000${side}`;
    sideEnds.set(k, [...(sideEnds.get(k) ?? []), { info, end, key }]);
  };
  for (const info of infos) {
    if (!info.visible) continue;
    if (info.kind === 'self') continue;
    if (info.kind === 'back') {
      addEnd(info.s, 'end', info, 's', info.t);
      addEnd(info.t, 'end', info, 't', info.s);
    } else {
      addEnd(info.s, 'tail', info, 's', info.t);
      addEnd(info.t, 'head', info, 't', info.s);
    }
  }
  for (const list of sideEnds.values()) {
    list.sort((a, b) => a.key - b.key || a.info.id.localeCompare(b.info.id));
    list.forEach((x, i) => {
      const frac = list.length <= 1 ? 0.5 : 0.15 + (0.7 * (i + 1)) / (list.length + 1);
      if (x.end === 's') x.info.sFrac = frac;
      else x.info.tFrac = frac;
    });
  }
  const port = (n: string, side: Side, frac: number): AP => {
    const b = box.get(n)!;
    if (side === 'head') return { f: b.f0, c: b.c0 + (b.c1 - b.c0) * frac };
    if (side === 'tail') return { f: b.f1, c: b.c0 + (b.c1 - b.c0) * frac };
    return { f: b.f0 + (b.f1 - b.f0) * frac, c: b.c1 };
  };

  // ---------------------------------------------------------------- routes
  const routes = new Map<string, { pts: AP[]; label?: { at: AP; size: Size } }>();
  for (const info of infos) {
    if (!info.visible) continue;
    let pts: AP[];
    let labelSeg: [AP, AP] | undefined;
    if (info.kind === 'self') {
      const b = box.get(info.s)!;
      const x = Math.max(b.c1 + SELF_LOOP, gutterC(laneOf(info.s), info.gutterS!));
      const a = port(info.s, 'end', 0.3);
      const z = port(info.s, 'end', 0.7);
      pts = [a, { f: a.f, c: x }, { f: z.f, c: x }, z];
      labelSeg = [pts[1], pts[2]];
    } else if (info.kind === 'back') {
      const p0 = port(info.s, 'end', info.sFrac);
      const p3 = port(info.t, 'end', info.tFrac);
      const gs = gutterC(laneOf(info.s), info.gutterS!);
      if (info.gutterT === undefined) {
        pts = [p0, { f: p0.f, c: gs }, { f: p3.f, c: gs }, p3];
        labelSeg = [pts[1], pts[2]];
      } else {
        const gt = gutterC(laneOf(info.t), info.gutterT);
        const y = gapF(rank.get(info.t)! - 1, info.gap1!);
        pts = [p0, { f: p0.f, c: gs }, { f: y, c: gs }, { f: y, c: gt }, { f: p3.f, c: gt }, p3];
        labelSeg = [pts[2], pts[3]];
      }
    } else {
      const p0 = port(info.s, 'tail', info.sFrac);
      const p3 = port(info.t, 'head', info.tFrac);
      const y1 = gapF(rank.get(info.s)!, info.gap1!);
      if (info.kind === 'long') {
        const gx = gutterC(laneOf(info.t), info.gutterT!);
        const y2 = gapF(rank.get(info.t)! - 1, info.gap2!);
        pts = [p0, { f: y1, c: p0.c }, { f: y1, c: gx }, { f: y2, c: gx }, { f: y2, c: p3.c }, p3];
        labelSeg = [pts[1], pts[2]];
      } else if (Math.abs(p0.c - p3.c) < 1) {
        pts = [p0, { f: p3.f, c: p0.c }];
        labelSeg = [p0, pts[1]];
      } else {
        pts = [p0, { f: y1, c: p0.c }, { f: y1, c: p3.c }, p3];
        labelSeg = [pts[1], pts[2]];
      }
    }
    const route: { pts: AP[]; label?: { at: AP; size: Size } } = { pts };
    if (info.label && labelSeg) {
      route.label = { at: { f: (labelSeg[0].f + labelSeg[1].f) / 2, c: (labelSeg[0].c + labelSeg[1].c) / 2 }, size: info.label };
    }
    routes.set(info.id, route);
  }

  // ---------------------------------------------------------------- map to x / y
  // BT / RL mirror the content between the header band and the far end.
  const flip = data.direction === 'BT' || data.direction === 'RL';
  const mapF = (v: number) => (flip ? headerEnd + totalFlow - v : v);
  const toXY = (p: AP): Point => (vertical ? { x: p.c, y: mapF(p.f) } : { x: mapF(p.f), y: p.c });
  const rectOf = (b: ABox) => {
    const f0 = flip ? mapF(b.f1) : b.f0;
    const f1 = flip ? mapF(b.f0) : b.f1;
    return vertical
      ? { x: b.c0, y: f0, width: b.c1 - b.c0, height: f1 - f0 }
      : { x: f0, y: b.c0, width: f1 - f0, height: b.c1 - b.c0 };
  };
  const positioned = new Map<string, PositionedNode>();
  const put = (id: string, b: ABox) => {
    const r = rectOf(b);
    positioned.set(id, { id, absX: r.x, absY: r.y, ...r });
  };
  for (const [id, b] of box) put(id, b);
  // Lanes keep their header at the top / left even when the flow is reversed
  // (BT / RL): the header band is not mirrored, only the nodes and edges are.
  for (const lane of laneIds) {
    const f0 = pooled ? POOL_HEADER : 0;
    const c0 = laneStart.get(lane)!;
    const c1 = laneEnd.get(lane)!;
    const r = vertical
      ? { x: c0, y: f0, width: c1 - c0, height: totalFlow - f0 }
      : { x: f0, y: c0, width: totalFlow - f0, height: c1 - c0 };
    positioned.set(lane, { id: lane, absX: r.x, absY: r.y, ...r });
  }
  for (const pool of data.pools) {
    const ls = pool.lanes.filter((l) => laneStart.has(l));
    if (ls.length === 0) continue;
    const c0 = Math.min(...ls.map((l) => laneStart.get(l)!));
    const c1 = Math.max(...ls.map((l) => laneEnd.get(l)!));
    const r = vertical
      ? { x: c0, y: 0, width: c1 - c0, height: POOL_HEADER }
      : { x: 0, y: c0, width: POOL_HEADER, height: c1 - c0 };
    positioned.set(pool.id, { id: pool.id, absX: r.x, absY: r.y, ...r });
  }

  const edges = new Map<string, RoutedEdge>();
  for (const [id, r] of routes) {
    const info = infos.find((x) => x.id === id)!;
    const label = r.label
      ? (() => {
          const p = toXY(r.label.at);
          return { x: p.x - r.label.size.width / 2, y: p.y - r.label.size.height / 2, ...r.label.size };
        })()
      : undefined;
    edges.set(id, { id, source: info.s, target: info.t, points: r.pts.map(toXY), label });
  }

  return {
    nodes: positioned,
    edges,
    width: vertical ? totalCross : totalFlow,
    height: vertical ? totalFlow : totalCross,
  };
}

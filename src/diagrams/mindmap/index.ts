import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasGraph, CanvasNode, NodeOutline } from '../../core/graph';
import type { LayoutInput, LayoutResult, PositionedNode, RoutedEdge, Size } from '../../core/layout/types';
import type { MindmapModel, MindmapShape } from './model';
import { parseMindmap } from './parser';

export type { MindmapModel, MindmapNode, MindmapShape } from './model';

/** Payload of `mindmap.node` nodes. */
export interface MindmapNodeData {
  text: string;
  markdown: boolean;
  shape: MindmapShape;
  icon?: string;
  classes: string[];
  depth: number;
  /** Top-level branch index (colour); -1 for the root. */
  branch: number;
}

/** Payload of `mindmap.link` edges. */
export interface MindmapLinkData {
  branch: number;
  depth: number;
}

const OUTLINE: Partial<Record<MindmapShape, NodeOutline>> = { circle: 'ellipse', hexagon: 'hexagon' };

const H_GAP = 56;
const V_GAP = 14;

/**
 * Two-sided tidy tree: the root in the middle, top-level branches split
 * between the right and the left so both sides have a similar height.
 */
export async function layoutMindmap(input: LayoutInput): Promise<LayoutResult> {
  const { graph } = input;
  const size = (id: string): Size => input.nodeSizes.get(id) ?? { width: 80, height: 30 };
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of graph.edges) {
    children.set(e.source, [...(children.get(e.source) ?? []), e.target]);
    hasParent.add(e.target);
  }
  const root = graph.nodes.find((n) => !hasParent.has(n.id))?.id;
  const nodes = new Map<string, PositionedNode>();
  const edges = new Map<string, RoutedEdge>();
  if (!root) return { nodes, edges, width: 0, height: 0 };

  const heightCache = new Map<string, number>();
  const subtreeHeight = (id: string): number => {
    const cached = heightCache.get(id);
    if (cached !== undefined) return cached;
    const kids = children.get(id) ?? [];
    const kidsH = kids.reduce((s, k) => s + subtreeHeight(k), 0) + V_GAP * Math.max(kids.length - 1, 0);
    const h = Math.max(size(id).height, kidsH);
    heightCache.set(id, h);
    return h;
  };
  const place = (id: string, x: number, y: number) => {
    const s = size(id);
    nodes.set(id, { id, x, y, absX: x, absY: y, width: s.width, height: s.height });
  };

  /** Lay out `id`'s subtree in a block starting at `top`; `anchor` is the edge nearest the root. */
  const layoutSide = (id: string, anchor: number, top: number, dir: 1 | -1) => {
    const s = size(id);
    const h = subtreeHeight(id);
    const x = dir === 1 ? anchor : anchor - s.width;
    place(id, x, top + h / 2 - s.height / 2);
    const kids = children.get(id) ?? [];
    const kidsH = kids.reduce((sum, k) => sum + subtreeHeight(k), 0) + V_GAP * Math.max(kids.length - 1, 0);
    let y = top + (h - kidsH) / 2;
    const nextAnchor = dir === 1 ? x + s.width + H_GAP : x - H_GAP;
    for (const k of kids) {
      layoutSide(k, nextAnchor, y, dir);
      y += subtreeHeight(k) + V_GAP;
    }
  };

  // Split the root's children: greedy by height, keeping source order per side.
  const kids = children.get(root) ?? [];
  const right: string[] = [];
  const left: string[] = [];
  let rightH = 0;
  let leftH = 0;
  for (const k of kids) {
    if (rightH <= leftH) {
      right.push(k);
      rightH += subtreeHeight(k) + V_GAP;
    } else {
      left.push(k);
      leftH += subtreeHeight(k) + V_GAP;
    }
  }
  const rs = size(root);
  place(root, -rs.width / 2, -rs.height / 2);
  const stack = (list: string[], dir: 1 | -1) => {
    const total = list.reduce((s, k) => s + subtreeHeight(k), 0) + V_GAP * Math.max(list.length - 1, 0);
    let y = -total / 2;
    const anchor = dir === 1 ? rs.width / 2 + H_GAP : -rs.width / 2 - H_GAP;
    for (const k of list) {
      layoutSide(k, anchor, y, dir);
      y += subtreeHeight(k) + V_GAP;
    }
  };
  stack(right, 1);
  stack(left, -1);

  // Edges: from the parent's side facing the child to the child's near side.
  for (const e of graph.edges) {
    const p = nodes.get(e.source);
    const c = nodes.get(e.target);
    if (!p || !c) continue;
    const toRight = c.x + c.width / 2 >= p.x + p.width / 2;
    edges.set(e.id, {
      id: e.id,
      source: e.source,
      target: e.target,
      points: [
        { x: toRight ? p.x + p.width : p.x, y: p.y + p.height / 2 },
        { x: toRight ? c.x : c.x + c.width, y: c.y + c.height / 2 },
      ],
    });
  }

  // Shift to positive coordinates.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of nodes.values()) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + p.width);
    maxY = Math.max(maxY, p.y + p.height);
  }
  for (const p of nodes.values()) {
    p.x -= minX;
    p.absX -= minX;
    p.y -= minY;
    p.absY -= minY;
  }
  for (const e of edges.values()) e.points = e.points.map((pt) => ({ x: pt.x - minX, y: pt.y - minY }));
  return { nodes, edges, width: maxX - minX, height: maxY - minY };
}

export const mindmapDiagram: DiagramDefinition<MindmapModel> = {
  kind: 'mindmap',
  parse: parseMindmap,
  toGraph(model): CanvasGraph {
    const nodes: CanvasNode<MindmapNodeData>[] = model.nodes.map((n) => ({
      id: n.id,
      type: 'mindmap.node',
      label: n.text,
      outline: OUTLINE[n.shape],
      data: {
        text: n.text,
        markdown: n.markdown,
        shape: n.shape,
        icon: n.icon,
        classes: n.classes,
        depth: n.depth,
        branch: n.branch,
      },
    }));
    return {
      kind: 'mindmap',
      direction: 'LR',
      nodes,
      edges: model.nodes
        .filter((n) => n.parent)
        .map((n) => ({
          id: `${n.parent}->${n.id}`,
          source: n.parent!,
          target: n.id,
          type: 'mindmap.link',
          // Drawn as a curve: there is no middle segment to drag.
          adjustable: false,
          data: { branch: n.branch, depth: n.depth } satisfies MindmapLinkData,
        })),
    };
  },
  layout: layoutMindmap,
};

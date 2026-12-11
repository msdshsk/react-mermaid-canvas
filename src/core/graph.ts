import type { Diagnostic, DiagramKind, Direction } from './types';

/**
 * Diagram-independent intermediate representation. Every diagram parser
 * converts its own model into this shape; layout and rendering only see this.
 */
export interface CanvasGraph {
  kind: DiagramKind;
  direction: Direction;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  /** Diagram title: the diagram's own `title` statement, else the frontmatter `title`. */
  title?: string;
  /**
   * Diagram-wide payload for custom layout functions (e.g. the event order of
   * a sequence diagram). Generic code ignores it.
   */
  data?: unknown;
}

export interface CanvasNode<D = unknown> {
  /**
   * Node id. Diagram plugins use the identifier written in the Mermaid source
   * (flowchart node id, ER entity name, subgraph id, ...) so that `%% @meta`
   * and consumer callbacks can refer to it.
   */
  id: string;
  /**
   * Rendering type, namespaced by diagram, e.g. `flowchart.node`,
   * `er.entity`. This is the key used to replace node components.
   */
  type: string;
  /** Plain-text label, used by generic components and for accessibility. */
  label?: string;
  /** Id of the enclosing group node. */
  parentId?: string;
  /** Group nodes contain other nodes and are sized by the layout. */
  isGroup?: boolean;
  /** Diagram-specific payload for the node component. */
  data: D;
  /** Metadata attached by `%% @meta <id> key=value`. */
  meta?: Record<string, string>;
  /**
   * Outline of the drawn shape inside the node box. Edge ends are extended
   * from the box border to this outline (e.g. to the tip of a diamond).
   * Default `rect`.
   */
  outline?: NodeOutline;
  /** Fixed size. When set the node is not measured in the DOM. */
  size?: { width: number; height: number };
  /** Per-node ELK layout options (e.g. a subgraph's own direction). */
  layoutOptions?: Record<string, string>;
  /** Override `MermaidCanvas.nodesDraggable` (e.g. sequence lifelines must stay put). */
  draggable?: boolean;
  /** Stacking order; negative values draw behind edges (e.g. sequence loop boxes). */
  zIndex?: number;
  /**
   * Whether the node can be selected. Backgrounds (lanes, sequence blocks)
   * set `false`: React Flow raises selected nodes above everything else.
   */
  selectable?: boolean;
  /**
   * `false` for pure backgrounds (swimlane bands, sequence boxes and blocks):
   * pointer events pass through to the canvas (so it pans), and the node is
   * never selected, dragged, focused or reported to `onNodeClick`.
   * Default true.
   */
  interactive?: boolean;
  /**
   * The layout decides this node's size (like groups do), instead of the
   * measured size. Its component must fill 100% of the box.
   */
  sizedByLayout?: boolean;
}

/** Side of a node an edge must attach to (architecture `db:L -- R:server`). */
export type EdgeSide = 'top' | 'bottom' | 'left' | 'right';

export type NodeOutline = 'rect' | 'diamond' | 'ellipse' | 'hexagon';

export interface CanvasEdge<D = unknown> {
  id: string;
  source: string;
  target: string;
  /** Rendering type, e.g. `flowchart.link`, `er.relationship`. */
  type: string;
  label?: string;
  data: D;
  /** Force the side the edge leaves the source from (laid out with ELK ports). */
  sourceSide?: EdgeSide;
  /** Force the side the edge enters the target from. */
  targetSide?: EdgeSide;
  /** Stacking order; positive values draw above nodes (e.g. sequence messages over activation bars). */
  zIndex?: number;
  /**
   * Whether the middle segment can be dragged once nodes were moved by hand.
   * Default true; edges drawn as curves (mindmap) turn it off.
   */
  adjustable?: boolean;
}

/**
 * Remove structural problems that would break layout or React Flow and report
 * them as diagnostics: duplicate ids, dangling edges, unknown or cyclic parents.
 * Returns a new graph; the input is not modified.
 */
export function sanitizeGraph(graph: CanvasGraph, diagnostics: Diagnostic[]): CanvasGraph {
  const nodes: CanvasNode[] = [];
  const seen = new Set<string>();
  for (const n of graph.nodes) {
    if (seen.has(n.id)) {
      diagnostics.push({
        severity: 'warning',
        code: 'graph.duplicate-node',
        message: `Duplicate node id \`${n.id}\`; the later definition is ignored.`,
      });
      continue;
    }
    seen.add(n.id);
    nodes.push({ ...n });
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    if (n.parentId === undefined) continue;
    const parent = byId.get(n.parentId);
    if (!parent) {
      diagnostics.push({
        severity: 'warning',
        code: 'graph.unknown-parent',
        message: `Node \`${n.id}\` refers to unknown parent \`${n.parentId}\`; placed at top level.`,
      });
      n.parentId = undefined;
      continue;
    }
    parent.isGroup = true;
  }
  for (const n of nodes) {
    if (hasParentCycle(n, byId)) {
      diagnostics.push({
        severity: 'warning',
        code: 'graph.parent-cycle',
        message: `Node \`${n.id}\` is part of a parent cycle; placed at top level.`,
      });
      n.parentId = undefined;
    }
  }

  const edges: CanvasEdge[] = [];
  const edgeIds = new Set<string>();
  for (const e of graph.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) {
      diagnostics.push({
        severity: 'warning',
        code: 'graph.dangling-edge',
        message: `Edge \`${e.id}\` connects unknown node \`${byId.has(e.source) ? e.target : e.source}\`; it is ignored.`,
      });
      continue;
    }
    let id = e.id;
    for (let i = 1; edgeIds.has(id); i++) id = `${e.id}#${i}`;
    edgeIds.add(id);
    edges.push(id === e.id ? e : { ...e, id });
  }

  return { ...graph, nodes: sortParentsFirst(nodes), edges };
}

function hasParentCycle(node: CanvasNode, byId: Map<string, CanvasNode>): boolean {
  const visited = new Set<string>([node.id]);
  let current = node.parentId;
  while (current !== undefined) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = byId.get(current)?.parentId;
  }
  return false;
}

/** React Flow requires parent nodes to appear before their children. */
function sortParentsFirst(nodes: CanvasNode[]): CanvasNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = (n: CanvasNode): number => {
    let d = 0;
    let p = n.parentId;
    while (p !== undefined) {
      d++;
      p = byId.get(p)?.parentId;
    }
    return d;
  };
  return nodes
    .map((n, i) => ({ n, i, d: depth(n) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.n);
}

/** Absolute ancestry chain of a node, nearest parent first. */
export function ancestorsOf(id: string, byId: ReadonlyMap<string, CanvasNode>): string[] {
  const chain: string[] = [];
  let p = byId.get(id)?.parentId;
  while (p !== undefined) {
    chain.push(p);
    p = byId.get(p)?.parentId;
  }
  return chain;
}

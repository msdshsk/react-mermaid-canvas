import type { DiagramDefinition, ParseContext } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode, NodeOutline } from '../../core/graph';
import { layoutWithElk } from '../../core/layout/elk';
import { LANE_HEADER, POOL_HEADER, layoutSwimlanes, type SwimlaneLayoutData } from './swimlanes';
import { resolveStyle, type StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';
import type { ArrowHead, FlowModel, FlowShape, LinkStroke } from './model';
import { parseFlowchart } from './parser';

export type { FlowModel, FlowNode, FlowLink, FlowSubgraph, FlowShape, ArrowHead, LinkStroke } from './model';

/** Payload of `flowchart.node` nodes. */
export interface FlowNodeData {
  shape: FlowShape;
  label: string;
  markdown: boolean;
  classes: string[];
  style: StyleDeclarations;
}

/** Payload of `flowchart.subgraph` group nodes. */
export interface FlowSubgraphData {
  title: string;
  markdown: boolean;
  direction?: Direction;
  classes: string[];
  style: StyleDeclarations;
}

/** Payload of `flowchart.link` edges. */
export interface FlowLinkData {
  start: ArrowHead;
  end: ArrowHead;
  stroke: LinkStroke;
  length: number;
  markdown: boolean;
  style: StyleDeclarations;
  animate: boolean;
}

const OUTLINE: Partial<Record<FlowShape, NodeOutline>> = {
  diamond: 'diamond',
  circle: 'ellipse',
  'double-circle': 'ellipse',
  'small-circle': 'ellipse',
  'filled-circle': 'ellipse',
  hexagon: 'hexagon',
};

/** Payload of `flowchart.lane` / `flowchart.pool` nodes (swimlane layout). */
export interface FlowLaneData {
  title: string;
  markdown: boolean;
  /** `columns` (TB / BT: lanes side by side) or `rows` (LR / RL: lanes stacked). */
  orientation: 'columns' | 'rows';
  /** Lane position, for alternating backgrounds. */
  index: number;
  /** Size of the title band at the head of the lane / pool. */
  headerSize: number;
  classes: string[];
  style: StyleDeclarations;
}

const ELK_DEFAULTS = { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 60 } as const;

export const flowchartDiagram: DiagramDefinition<FlowModel> = {
  kind: 'flowchart',
  parse: parseFlowchart,
  toGraph(model, ctx): CanvasGraph {
    if (model.swimlanes) return swimlaneGraph(model, ctx);
    const styleCtx = { classDefs: model.classDefs };
    // `classDef default` applies to nodes only, not to subgraphs.
    const groupStyleCtx = { classDefs: new Map([...model.classDefs].filter(([k]) => k !== 'default')) };
    const parentOf = new Map<string, string>();
    for (const sg of model.subgraphs) for (const m of sg.members) parentOf.set(m, sg.id);

    const groups: CanvasNode<FlowSubgraphData>[] = model.subgraphs.map((sg) => ({
      id: sg.id,
      type: 'flowchart.subgraph',
      label: sg.title,
      parentId: parentOf.get(sg.id),
      isGroup: true,
      data: {
        title: sg.title,
        markdown: sg.markdown,
        direction: sg.direction,
        classes: sg.classes,
        style: resolveStyle(sg.classes, sg.style, groupStyleCtx),
      },
    }));
    const nodes: CanvasNode<FlowNodeData>[] = model.nodes.map((n) => ({
      id: n.id,
      type: 'flowchart.node',
      label: n.label,
      parentId: parentOf.get(n.id),
      outline: OUTLINE[n.shape],
      data: {
        shape: n.shape,
        label: n.label,
        markdown: n.markdown,
        classes: n.classes,
        style: resolveStyle(n.classes, n.style, styleCtx),
      },
    }));
    return { kind: 'flowchart', direction: model.direction, nodes: [...groups, ...nodes], edges: toEdges(model.links) };
  },
  // Swimlanes use their own layout; everything else is ELK layered.
  layout: (input) =>
    (input.graph.data as { swimlanes?: unknown } | undefined)?.swimlanes
      ? layoutSwimlanes(input)
      : layoutWithElk({ ...input, options: { ...ELK_DEFAULTS, ...input.options } }),
};

function toEdges(links: FlowModel['links']): CanvasEdge<FlowLinkData>[] {
  return links.map((l) => ({
    id: l.id,
    source: l.source,
    target: l.target,
    type: 'flowchart.link',
    label: l.label,
    data: {
      start: l.start,
      end: l.end,
      stroke: l.stroke,
      length: l.length,
      markdown: l.markdown,
      style: l.style ?? {},
      animate: l.animate ?? false,
    },
  }));
}

const IMPLICIT_LANE = '@lane:rest';

/**
 * Swimlane graph: top-level subgraphs are lanes, or pools when they contain
 * subgraphs (their child subgraphs are then the lanes). Nodes stay top-level
 * (the layout places them inside their lane's band); deeper subgraphs are
 * flattened into their lane.
 */
function swimlaneGraph(model: FlowModel, ctx: ParseContext): CanvasGraph {
  const styleCtx = { classDefs: model.classDefs };
  const groupStyleCtx = { classDefs: new Map([...model.classDefs].filter(([k]) => k !== 'default')) };
  const orientation = model.direction === 'TB' || model.direction === 'BT' ? 'columns' : 'rows';
  const byId = new Map(model.subgraphs.map((sg) => [sg.id, sg]));
  const parentOf = new Map<string, string>();
  for (const sg of model.subgraphs) for (const m of sg.members) parentOf.set(m, sg.id);
  const topLevel = model.subgraphs.filter((sg) => !parentOf.has(sg.id)).sort((a, b) => a.line - b.line);

  const pools: SwimlaneLayoutData['pools'] = [];
  const lanes: SwimlaneLayoutData['lanes'] = [];
  for (const sg of topLevel) {
    const childGroups = sg.members.filter((m) => byId.has(m)).map((m) => byId.get(m)!).sort((a, b) => a.line - b.line);
    if (childGroups.length > 0) {
      pools.push({ id: sg.id, title: sg.title, lanes: childGroups.map((g) => g.id) });
      for (const g of childGroups) lanes.push({ id: g.id, title: g.title, pool: sg.id });
    } else lanes.push({ id: sg.id, title: sg.title });
  }
  const laneIds = new Set(lanes.map((l) => l.id));
  const poolIds = new Set(pools.map((p) => p.id));

  // Each node's lane: the nearest enclosing subgraph that is a lane.
  const membership: Record<string, string> = {};
  let flattened = false;
  for (const n of model.nodes) {
    let p = parentOf.get(n.id);
    while (p !== undefined && !laneIds.has(p)) {
      if (!poolIds.has(p)) flattened = true;
      p = parentOf.get(p);
    }
    membership[n.id] = p ?? IMPLICIT_LANE;
  }
  if (Object.values(membership).includes(IMPLICIT_LANE)) lanes.push({ id: IMPLICIT_LANE, title: '' });
  if (flattened) {
    ctx.diagnostics.push({
      severity: 'info',
      code: 'flowchart.swimlane-nested-subgraph',
      category: 'ignored',
      message: 'Subgraphs inside a lane are not drawn as boxes in the swimlane layout; their nodes stay in the lane.',
    });
  }

  const laneNode = (id: string, title: string, index: number, kind: 'lane' | 'pool'): CanvasNode<FlowLaneData> => {
    const sg = byId.get(id);
    return {
      id,
      type: `flowchart.${kind}`,
      label: title,
      // A background: the canvas pans over it and clicks are not reported.
      interactive: false,
      draggable: false,
      selectable: false,
      sizedByLayout: true,
      zIndex: kind === 'lane' ? -2 : -1,
      data: {
        title,
        markdown: sg?.markdown ?? false,
        orientation,
        index,
        headerSize: kind === 'lane' ? LANE_HEADER : POOL_HEADER,
        classes: sg?.classes ?? [],
        style: sg ? resolveStyle(sg.classes, sg.style, groupStyleCtx) : {},
      },
    };
  };

  // Edges to or from a lane / pool itself cannot be routed between bands.
  const groupIds = new Set(model.subgraphs.map((sg) => sg.id));
  const links = model.links.filter((l) => {
    if (!groupIds.has(l.source) && !groupIds.has(l.target)) return true;
    ctx.diagnostics.push({
      severity: 'warning',
      code: 'flowchart.swimlane-group-edge',
      message: `Link \`${l.id}\` connects a subgraph; it is not drawn in the swimlane layout.`,
      line: l.line,
    });
    return false;
  });

  const layoutData: SwimlaneLayoutData = {
    direction: model.direction,
    pools,
    lanes,
    order: model.nodes.map((n) => n.id),
    membership,
  };
  return {
    kind: 'flowchart',
    direction: model.direction,
    nodes: [
      ...lanes.map((l, i) => laneNode(l.id, l.title, i, 'lane')),
      ...pools.map((p, i) => laneNode(p.id, p.title, i, 'pool')),
      ...model.nodes.map(
        (n): CanvasNode<FlowNodeData> => ({
          id: n.id,
          type: 'flowchart.node',
          label: n.label,
          outline: OUTLINE[n.shape],
          data: {
            shape: n.shape,
            label: n.label,
            markdown: n.markdown,
            classes: n.classes,
            style: resolveStyle(n.classes, n.style, styleCtx),
          },
        }),
      ),
    ],
    edges: toEdges(links),
    data: { swimlanes: layoutData },
  };
}

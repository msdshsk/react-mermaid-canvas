import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkLabel, ElkNode } from 'elkjs/lib/elk-api';
import type { CanvasNode, EdgeSide } from '../graph';
import { ancestorsOf } from '../graph';
import type { Direction } from '../types';
import type {
  LayoutAlgorithm,
  LayoutInput,
  LayoutResult,
  Point,
  PositionedNode,
  RoutedEdge,
  Size,
} from './types';

const ROOT_ID = '__rmc_root__';
const DEFAULT_NODE_SIZE: Size = { width: 150, height: 40 };

const PORT_SIDE: Record<EdgeSide, string> = {
  top: 'NORTH',
  bottom: 'SOUTH',
  left: 'WEST',
  right: 'EAST',
};

const ELK_DIRECTION: Record<Direction, string> = {
  TB: 'DOWN',
  BT: 'UP',
  LR: 'RIGHT',
  RL: 'LEFT',
};

export function buildElkLayoutOptions(opts: {
  algorithm: LayoutAlgorithm;
  direction: Direction;
  aspectRatio?: number;
  nodeSpacing: number;
  rankSpacing: number;
  hierarchical: boolean;
  raw?: Record<string, string>;
}): Record<string, string> {
  const out: Record<string, string> = {
    'elk.algorithm': opts.algorithm,
    'elk.spacing.nodeNode': String(opts.nodeSpacing),
    // Edge coordinates relative to the root regardless of where an edge is
    // declared, so the renderer can draw them without walking the hierarchy.
    'elk.json.edgeCoords': 'ROOT',
  };
  if (opts.aspectRatio !== undefined) out['elk.aspectRatio'] = String(opts.aspectRatio);

  switch (opts.algorithm) {
    case 'layered':
      out['elk.direction'] = ELK_DIRECTION[opts.direction];
      out['elk.layered.spacing.nodeNodeBetweenLayers'] = String(opts.rankSpacing);
      out['elk.edgeRouting'] = 'ORTHOGONAL';
      out['elk.edgeLabels.placement'] = 'CENTER';
      // Keep the order nodes were written in when it does not cost crossings:
      // diagrams written by people/AI usually list things in reading order.
      out['elk.layered.considerModelOrder.strategy'] = 'NODES_AND_EDGES';
      out['elk.spacing.edgeNode'] = String(Math.round(opts.nodeSpacing / 2));
      out['elk.spacing.edgeEdge'] = '12';
      out['elk.layered.spacing.edgeNodeBetweenLayers'] = String(Math.round(opts.rankSpacing / 3));
      if (opts.hierarchical) out['elk.hierarchyHandling'] = 'INCLUDE_CHILDREN';
      if (opts.aspectRatio !== undefined) out['elk.layered.wrapping.strategy'] = 'MULTI_EDGE';
      break;
    case 'mrtree':
      out['elk.direction'] = ELK_DIRECTION[opts.direction];
      break;
    case 'stress':
      out['elk.stress.desiredEdgeLength'] = String(opts.nodeSpacing * 4);
      break;
    case 'force':
      out['elk.force.repulsivePower'] = '1';
      break;
    case 'rectpacking':
      out['elk.rectpacking.packing.strategy'] = 'SIMPLE';
      break;
    case 'radial':
      break;
  }
  return { ...out, ...opts.raw };
}

// One engine instance for the whole module: constructing ELK is expensive.
const elk = new ELK();

/** Layout a CanvasGraph with ELK. Groups become ELK compound nodes. */
export async function layoutWithElk(input: LayoutInput): Promise<LayoutResult> {
  const { graph, nodeSizes, edgeLabelSizes, groupHeaderHeight = 28, options = {} } = input;
  const {
    algorithm = 'layered',
    direction = graph.direction,
    aspectRatio,
    nodeSpacing = 50,
    rankSpacing = 70,
    groupPadding = 16,
    raw,
  } = options;

  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const hierarchical = graph.nodes.some((n) => n.parentId !== undefined);

  const root: ElkNode = {
    id: ROOT_ID,
    layoutOptions: buildElkLayoutOptions({
      algorithm,
      direction,
      aspectRatio,
      nodeSpacing,
      rankSpacing,
      hierarchical,
      raw,
    }),
    children: [],
    edges: [],
  };

  const elkNodes = new Map<string, ElkNode>([[ROOT_ID, root]]);
  for (const n of graph.nodes) elkNodes.set(n.id, toElkNode(n, nodeSizes, groupHeaderHeight, groupPadding));
  // graph.nodes is parents-first after sanitizeGraph, but do not rely on it.
  for (const n of graph.nodes) {
    const container = elkNodes.get(n.parentId ?? ROOT_ID) ?? root;
    (container.children ??= []).push(elkNodes.get(n.id)!);
  }

  // Fixed attachment sides (architecture `a:R -- L:b`) become ELK ports.
  const port = (nodeId: string, edgeId: string, end: 'src' | 'dst', side: EdgeSide | undefined): string => {
    const node = elkNodes.get(nodeId);
    if (!side || !node) return nodeId;
    const id = `${edgeId}__${end}`;
    (node.ports ??= []).push({ id, width: 1, height: 1, layoutOptions: { 'elk.port.side': PORT_SIDE[side] } });
    node.layoutOptions = { ...node.layoutOptions, 'elk.portConstraints': 'FIXED_SIDE' };
    return id;
  };

  for (const e of graph.edges) {
    const container = elkNodes.get(edgeContainer(e.source, e.target, byId)) ?? root;
    const edge: ElkExtendedEdge = {
      id: e.id,
      sources: [port(e.source, e.id, 'src', e.sourceSide)],
      targets: [port(e.target, e.id, 'dst', e.targetSide)],
    };
    const labelSize = edgeLabelSizes?.get(e.id);
    if (e.label && labelSize) {
      const label: ElkLabel = {
        id: `${e.id}__label`,
        text: e.label,
        width: labelSize.width,
        height: labelSize.height,
        // Label-level option: sit on the line (Mermaid style), not beside it.
        layoutOptions: { 'elk.edgeLabels.inline': 'true' },
      };
      edge.labels = [label];
    }
    (container.edges ??= []).push(edge);
  }

  const laidOut = await elk.layout(root);

  const nodes = new Map<string, PositionedNode>();
  const edges = new Map<string, RoutedEdge>();
  const walk = (container: ElkNode, offset: Point) => {
    for (const child of container.children ?? []) {
      const x = child.x ?? 0;
      const y = child.y ?? 0;
      const abs = { x: offset.x + x, y: offset.y + y };
      nodes.set(child.id, {
        id: child.id,
        x,
        y,
        absX: abs.x,
        absY: abs.y,
        width: child.width ?? DEFAULT_NODE_SIZE.width,
        height: child.height ?? DEFAULT_NODE_SIZE.height,
      });
      walk(child, abs);
    }
    for (const e of (container.edges ?? []) as ElkExtendedEdge[]) {
      const section = e.sections?.[0];
      if (!section) continue;
      const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((p) => ({
        x: p.x,
        y: p.y,
      }));
      const l = e.labels?.[0];
      const original = edgeById.get(e.id);
      edges.set(e.id, {
        id: e.id,
        // ELK reports port ids for ported ends; report the nodes.
        source: original?.source ?? e.sources[0],
        target: original?.target ?? e.targets[0],
        points,
        label:
          l && l.x !== undefined && l.y !== undefined
            ? { x: l.x, y: l.y, width: l.width ?? 0, height: l.height ?? 0 }
            : undefined,
      });
    }
  };
  walk(laidOut, { x: 0, y: 0 });

  return { nodes, edges, width: laidOut.width ?? 0, height: laidOut.height ?? 0 };
}

function toElkNode(
  n: CanvasNode,
  nodeSizes: ReadonlyMap<string, Size>,
  groupHeaderHeight: number,
  groupPadding: number,
): ElkNode {
  const size = n.size ?? nodeSizes.get(n.id) ?? DEFAULT_NODE_SIZE;
  if (n.isGroup) {
    return {
      id: n.id,
      layoutOptions: {
        'elk.padding': `[top=${groupHeaderHeight + groupPadding},left=${groupPadding},bottom=${groupPadding},right=${groupPadding}]`,
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': `(${Math.ceil(size.width)}, ${Math.ceil(size.height)})`,
        ...n.layoutOptions,
      },
      children: [],
      edges: [],
    };
  }
  return {
    id: n.id,
    width: Math.ceil(size.width),
    height: Math.ceil(size.height),
    layoutOptions: n.layoutOptions,
  };
}

/**
 * ELK wants an edge declared in the lowest common ancestor of its endpoints.
 * An edge from a group to one of its own descendants belongs to that group.
 */
function edgeContainer(source: string, target: string, byId: ReadonlyMap<string, CanvasNode>): string {
  const sourceChain = [source, ...ancestorsOf(source, byId)];
  const targetChain = [target, ...ancestorsOf(target, byId)];
  if (targetChain.includes(source)) return byId.get(source)?.isGroup ? source : (byId.get(source)?.parentId ?? ROOT_ID);
  if (sourceChain.includes(target)) return byId.get(target)?.isGroup ? target : (byId.get(target)?.parentId ?? ROOT_ID);
  const targetAncestors = new Set(ancestorsOf(target, byId));
  for (const a of ancestorsOf(source, byId)) {
    if (targetAncestors.has(a)) return a;
  }
  return ROOT_ID;
}

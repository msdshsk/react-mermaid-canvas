import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasGraph, CanvasNode, NodeOutline } from '../../core/graph';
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

export const flowchartDiagram: DiagramDefinition<FlowModel> = {
  kind: 'flowchart',
  parse: parseFlowchart,
  toGraph(model): CanvasGraph {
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
    return {
      kind: 'flowchart',
      direction: model.direction,
      nodes: [...groups, ...nodes],
      edges: model.links.map((l) => ({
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
        } satisfies FlowLinkData,
      })),
    };
  },
  layout: { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 60 },
};

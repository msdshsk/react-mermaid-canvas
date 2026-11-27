import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode, EdgeSide } from '../../core/graph';
import type { ArchModel, ArchSide } from './model';
import { parseArchitecture } from './parser';

export type { ArchModel, ArchService, ArchJunction, ArchGroup, ArchEdge, ArchSide } from './model';

/** Payload of `architecture.service` / `architecture.group` nodes. */
export interface ArchNodeData {
  icon?: string;
  title?: string;
}

/** Payload of `architecture.edge` edges. */
export interface ArchEdgeData {
  sourceArrow: boolean;
  targetArrow: boolean;
}

const SIDE: Record<ArchSide, EdgeSide> = { L: 'left', R: 'right', T: 'top', B: 'bottom' };

export const architectureDiagram: DiagramDefinition<ArchModel> = {
  kind: 'architecture',
  parse: parseArchitecture,
  toGraph(model): CanvasGraph {
    const groupOf = new Map<string, string | undefined>([
      ...model.services.map((s) => [s.id, s.group] as const),
      ...model.junctions.map((j) => [j.id, j.group] as const),
    ]);
    const nodes: CanvasNode[] = [
      ...model.groups.map(
        (g): CanvasNode<ArchNodeData> => ({
          id: g.id,
          type: 'architecture.group',
          label: g.title ?? g.id,
          parentId: g.parent,
          isGroup: true,
          data: { icon: g.icon, title: g.title },
        }),
      ),
      ...model.services.map(
        (s): CanvasNode<ArchNodeData> => ({
          id: s.id,
          type: 'architecture.service',
          label: s.title ?? s.id,
          parentId: s.group,
          data: { icon: s.icon, title: s.title },
        }),
      ),
      ...model.junctions.map(
        (j): CanvasNode<ArchNodeData> => ({
          id: j.id,
          type: 'architecture.junction',
          parentId: j.group,
          outline: 'ellipse',
          data: {},
        }),
      ),
    ];
    const edges: CanvasEdge<ArchEdgeData>[] = model.edges.map((e) => ({
      id: e.id,
      // `{group}` ends attach to the enclosing group instead of the service.
      source: e.sourceGroup ? (groupOf.get(e.source) ?? e.source) : e.source,
      target: e.targetGroup ? (groupOf.get(e.target) ?? e.target) : e.target,
      sourceSide: SIDE[e.sourceSide],
      targetSide: SIDE[e.targetSide],
      type: 'architecture.edge',
      label: e.label,
      data: { sourceArrow: e.sourceArrow, targetArrow: e.targetArrow },
    }));
    return { kind: 'architecture', direction: 'LR', nodes, edges };
  },
  layout: { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 80 },
};

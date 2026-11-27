import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode, NodeOutline } from '../../core/graph';
import { resolveStyle, type StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';
import type { StateKind, StateModel } from './model';
import { parseStateDiagram } from './parser';

export type { StateModel, StateNode, StateKind, StateTransition, StateNoteLink } from './model';

/** Payload of every `state.*` node. */
export interface StateNodeData {
  kind: StateKind;
  label: string;
  descriptions: string[];
  /** Diagram direction (fork/join bars are drawn across it). */
  direction: Direction;
  classes: string[];
  style: StyleDeclarations;
}

const TYPE: Record<StateKind, string> = {
  state: 'state.state',
  start: 'state.start',
  end: 'state.end',
  fork: 'state.fork',
  join: 'state.fork',
  choice: 'state.choice',
  composite: 'state.composite',
  region: 'state.region',
  note: 'state.note',
};

const OUTLINE: Partial<Record<StateKind, NodeOutline>> = {
  start: 'ellipse',
  end: 'ellipse',
  choice: 'diamond',
};

export const stateDiagram: DiagramDefinition<StateModel> = {
  kind: 'state',
  parse: parseStateDiagram,
  toGraph(model): CanvasGraph {
    const styleCtx = { classDefs: model.classDefs };
    const nodes: CanvasNode<StateNodeData>[] = model.states.map((s) => ({
      id: s.id,
      type: TYPE[s.kind],
      label: s.label,
      parentId: s.parent,
      isGroup: s.kind === 'composite' || s.kind === 'region' ? true : undefined,
      outline: OUTLINE[s.kind],
      // Regions have no title bar.
      layoutOptions: s.kind === 'region' ? { 'elk.padding': '[top=12,left=12,bottom=12,right=12]' } : undefined,
      data: {
        kind: s.kind,
        label: s.label,
        descriptions: s.descriptions,
        direction: model.direction,
        classes: s.classes,
        style: resolveStyle(s.classes, s.style, styleCtx),
      },
    }));
    const edges: CanvasEdge[] = [
      ...model.transitions.map((t) => ({
        id: t.id,
        source: t.source,
        target: t.target,
        type: 'state.transition',
        label: t.label,
        data: {},
      })),
      ...model.noteLinks.map((l) => ({
        id: `${l.state}-${l.note}`,
        // Left notes point at the state; right notes hang off it.
        source: l.position === 'left' ? l.note : l.state,
        target: l.position === 'left' ? l.state : l.note,
        type: 'state.note-link',
        data: { position: l.position },
      })),
    ];
    return { kind: 'state', direction: model.direction, nodes, edges };
  },
  layout: { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 60 },
};

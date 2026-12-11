import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode } from '../../core/graph';
import { layoutSequence, type SequenceLayoutData } from './layout';
import type { BlockKind, MessageHead, ParticipantKind, SequenceModel } from './model';
import { parseSequence } from './parser';

export type { SequenceModel, Participant, ParticipantKind, SequenceBox, SequenceEvent, MessageHead, BlockKind } from './model';
export type { SequenceLayoutData } from './layout';

/** Payload of `sequence.participant` nodes (header and footer). */
export interface ParticipantData {
  kind: ParticipantKind;
  label: string;
  position: 'header' | 'footer';
}

/** Payload of `sequence.message` edges. */
export interface MessageData {
  dotted: boolean;
  head: MessageHead;
  bidirectional: boolean;
  number?: number;
  self: boolean;
}

/** Payload of `sequence.block` / `sequence.divider` nodes. */
export interface BlockData {
  kind?: BlockKind;
  label: string;
}

/** Payload of `sequence.box` nodes. */
export interface BoxData {
  title?: string;
  color?: string;
}

/** Sequence nodes are placed by meaning (time, participant order): no dragging. */
const fixed = { draggable: false } as const;
/**
 * Backgrounds drawn behind messages (boxes, loop/alt frames, dividers): the
 * canvas pans over them and clicks are not reported.
 */
const background = { interactive: false, draggable: false, selectable: false } as const;

export const sequenceDiagram: DiagramDefinition<SequenceModel> = {
  kind: 'sequence',
  parse: parseSequence,
  toGraph(model): CanvasGraph {
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];
    const layoutData: SequenceLayoutData = { participants: [], boxes: [], events: model.events };

    model.boxes.forEach((b, i) => {
      const id = `box${i}`;
      nodes.push({ id, type: 'sequence.box', label: b.title, sizedByLayout: true, zIndex: -2, ...background, data: { title: b.title, color: b.color } satisfies BoxData });
      layoutData.boxes.push({ id, participants: b.participants });
    });

    for (const p of model.participants) {
      nodes.push({ id: p.id, type: 'sequence.participant', label: p.label, ...fixed, data: { kind: p.kind, label: p.label, position: 'header' } satisfies ParticipantData });
      const footer = p.destroyed ? undefined : `${p.id}::footer`;
      const destroyMarker = p.destroyed ? `${p.id}::destroy` : undefined;
      if (footer) {
        nodes.push({ id: footer, type: 'sequence.participant', label: p.label, ...fixed, data: { kind: p.kind, label: p.label, position: 'footer' } satisfies ParticipantData });
      }
      if (destroyMarker) nodes.push({ id: destroyMarker, type: 'sequence.destroy', size: { width: 18, height: 18 }, ...fixed, data: {} });
      edges.push({ id: `life:${p.id}`, source: p.id, target: (footer ?? destroyMarker)!, type: 'sequence.lifeline', data: {} });
      layoutData.participants.push({ id: p.id, created: p.created, footer, destroyMarker });
    }

    for (const e of model.events) {
      switch (e.type) {
        case 'message':
          edges.push({
            id: e.id,
            source: e.from,
            target: e.to,
            type: 'sequence.message',
            // Above activation bars so arrow tips and autonumbers stay visible.
            zIndex: 1,
            label: e.text || undefined,
            data: {
              dotted: e.dotted,
              head: e.head,
              bidirectional: e.bidirectional,
              number: e.number,
              self: e.from === e.to,
            } satisfies MessageData,
          });
          break;
        case 'activate':
          nodes.push({ id: e.id, type: 'sequence.activation', sizedByLayout: true, ...fixed, data: { actor: e.actor } });
          break;
        case 'note':
          nodes.push({ id: e.id, type: 'sequence.note', label: e.text, sizedByLayout: true, ...fixed, data: { text: e.text } });
          break;
        case 'block-start':
          nodes.push({ id: e.id, type: 'sequence.block', label: e.label, sizedByLayout: true, zIndex: -1, ...background, data: { kind: e.kind, label: e.label } satisfies BlockData });
          break;
        case 'block-divider':
          nodes.push({ id: e.id, type: 'sequence.divider', label: e.label, sizedByLayout: true, zIndex: -1, ...background, data: { label: e.label } satisfies BlockData });
          break;
        default:
          break;
      }
    }
    return { kind: 'sequence', direction: 'TB', nodes, edges, data: layoutData, title: model.title };
  },
  layout: layoutSequence,
};

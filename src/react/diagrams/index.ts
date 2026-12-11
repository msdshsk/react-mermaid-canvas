import type { CanvasComponents } from '../types';
import { ArchEdge, ArchGroupNode, ArchJunctionNode, ArchServiceNode } from './architecture';
import { C4BoundaryNode, C4ElementNode, C4RelEdge } from './c4';
import { ClassNode, ClassRelationEdge, InterfaceNode } from './class';
import { MindmapLinkEdge, MindmapNode } from './mindmap';
import { RequirementNode, RequirementRelationEdge } from './requirement';
import { LaneNode, PoolNode } from './swimlanes';
import {
  ActivationNode,
  BlockNode,
  BoxNode,
  DestroyNode,
  DividerNode,
  LifelineEdge,
  MessageEdge,
  ParticipantNode,
  SequenceNoteNode,
} from './sequence';
import { NoteLinkEdge, NoteNode } from './common';
import { EntityNode, RelationshipEdge } from './er';
import { FlowLinkEdge, FlowNode, FlowSubgraphNode } from './flowchart';
import {
  ChoiceNode,
  CompositeStateNode,
  EndNode,
  ForkNode,
  RegionNode,
  StartNode,
  StateNode,
  TransitionEdge,
} from './state';

export { EntityNode, RelationshipEdge } from './er';
export { FlowNode, FlowLinkEdge, FlowSubgraphNode } from './flowchart';
export { ClassNode, ClassRelationEdge, InterfaceNode } from './class';
export {
  StateNode,
  StartNode,
  EndNode,
  ForkNode,
  ChoiceNode,
  CompositeStateNode,
  RegionNode,
  TransitionEdge,
} from './state';
export { NoteNode, NoteLinkEdge } from './common';
export {
  ParticipantNode,
  ActivationNode,
  SequenceNoteNode,
  BlockNode,
  DividerNode,
  BoxNode,
  DestroyNode,
  LifelineEdge,
  MessageEdge,
} from './sequence';
export { RequirementNode, RequirementRelationEdge } from './requirement';
export { MindmapNode, MindmapLinkEdge } from './mindmap';
export { ArchServiceNode, ArchJunctionNode, ArchGroupNode, ArchEdge } from './architecture';
export { C4ElementNode, C4BoundaryNode, C4RelEdge } from './c4';
export { LaneNode, PoolNode, StickyLaneHeaders } from './swimlanes';

/** Components for the built-in diagrams. Entries in MermaidCanvas `components` override these by type. */
export const builtInComponents = {
  nodes: {
    'er.entity': EntityNode,
    'flowchart.node': FlowNode,
    'flowchart.subgraph': FlowSubgraphNode,
    'flowchart.lane': LaneNode,
    'flowchart.pool': PoolNode,
    'class.class': ClassNode,
    'class.interface': InterfaceNode,
    'class.note': NoteNode,
    'state.state': StateNode,
    'state.start': StartNode,
    'state.end': EndNode,
    'state.fork': ForkNode,
    'state.choice': ChoiceNode,
    'state.composite': CompositeStateNode,
    'state.region': RegionNode,
    'state.note': NoteNode,
    'sequence.participant': ParticipantNode,
    'sequence.activation': ActivationNode,
    'sequence.note': SequenceNoteNode,
    'sequence.block': BlockNode,
    'sequence.divider': DividerNode,
    'sequence.box': BoxNode,
    'sequence.destroy': DestroyNode,
    'requirement.requirement': RequirementNode,
    'requirement.element': RequirementNode,
    'mindmap.node': MindmapNode,
    'architecture.service': ArchServiceNode,
    'architecture.junction': ArchJunctionNode,
    'architecture.group': ArchGroupNode,
    'c4.element': C4ElementNode,
    'c4.boundary': C4BoundaryNode,
  },
  edges: {
    'er.relationship': RelationshipEdge,
    'flowchart.link': FlowLinkEdge,
    'class.relation': ClassRelationEdge,
    'class.note-link': NoteLinkEdge,
    'state.transition': TransitionEdge,
    'state.note-link': NoteLinkEdge,
    'sequence.lifeline': LifelineEdge,
    'sequence.message': MessageEdge,
    'requirement.relation': RequirementRelationEdge,
    'mindmap.link': MindmapLinkEdge,
    'architecture.edge': ArchEdge,
    'c4.rel': C4RelEdge,
  },
} satisfies CanvasComponents;

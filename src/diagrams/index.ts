import type { DiagramDefinition } from '../core/diagram';
import { architectureDiagram } from './architecture';
import { c4Diagram } from './c4';
import { classDiagram } from './class';
import { erDiagram } from './er';
import { flowchartDiagram } from './flowchart';
import { mindmapDiagram } from './mindmap';
import { requirementDiagram } from './requirement';
import { sequenceDiagram } from './sequence';
import { stateDiagram } from './state';

export { erDiagram, erGroupId } from './er';
export type { ErEntityData, ErRelationshipData } from './er';
export { flowchartDiagram } from './flowchart';
export type { FlowNodeData, FlowSubgraphData, FlowLinkData, FlowLaneData } from './flowchart';
export { layoutSwimlanes } from './flowchart/swimlanes';
export type { SwimlaneLayoutData } from './flowchart/swimlanes';
export { classDiagram } from './class';
export type { ClassNodeData, ClassRelationData, NoteData } from './class';
export { stateDiagram } from './state';
export type { StateNodeData } from './state';
export { sequenceDiagram } from './sequence';
export type { ParticipantData, MessageData, BlockData, BoxData, SequenceLayoutData } from './sequence';
export { requirementDiagram } from './requirement';
export type { RequirementNodeData, RequirementRelationData } from './requirement';
export { mindmapDiagram, layoutMindmap } from './mindmap';
export type { MindmapNodeData, MindmapLinkData } from './mindmap';
export { architectureDiagram } from './architecture';
export type { ArchNodeData, ArchEdgeData } from './architecture';
export { c4Diagram } from './c4';
export type { C4ElementData, C4BoundaryData, C4RelData } from './c4';

/** Diagram definitions enabled by default (every kind drawn on the canvas). */
export const builtInDiagrams: readonly DiagramDefinition<any>[] = [
  erDiagram,
  flowchartDiagram,
  classDiagram,
  stateDiagram,
  sequenceDiagram,
  requirementDiagram,
  mindmapDiagram,
  architectureDiagram,
  c4Diagram,
];

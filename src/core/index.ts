export type { DiagramKind, Diagnostic, DiagnosticSeverity, DiagnosticCategory, Direction } from './types';
export { categorize } from './diagnostics';
export { CANVAS_DIAGRAM_KINDS, normalizeDirection } from './types';

export type {
  PreprocessResult,
  Frontmatter,
  InitDirective,
  ExtensionDirective,
} from './preprocess';
export { preprocess } from './preprocess';

export type { DetectedHeader } from './detect';
export { detectHeader } from './detect';

export type { MetaDirective } from './directives';
export { parseMetaDirectives, tokenizeDirectiveArgs } from './directives';

export type { CanvasGraph, CanvasNode, CanvasEdge, NodeOutline, EdgeSide } from './graph';
export { sanitizeGraph } from './graph';

export type {
  DiagramDefinition,
  ParseContext,
  ParsedDiagram,
  ParseStatus,
  ParseDiagramOptions,
} from './diagram';
export { parseDiagram, layoutGraph } from './diagram';

export type {
  LayoutAlgorithm,
  LayoutOptions,
  LayoutInput,
  LayoutResult,
  LayoutFunction,
  PositionedNode,
  RoutedEdge,
  Point,
  Size,
} from './layout/types';
export { layoutWithElk, buildElkLayoutOptions } from './layout/elk';

export type { StyleDeclarations } from './syntax/style';

// Built-in diagram definitions (no React), so headless users (e.g. a server
// validating diagrams) get exactly the same parsers as the canvas.
export {
  builtInDiagrams,
  erDiagram,
  erGroupId,
  flowchartDiagram,
  classDiagram,
  stateDiagram,
  sequenceDiagram,
  requirementDiagram,
  mindmapDiagram,
  layoutMindmap,
  layoutSwimlanes,
  architectureDiagram,
  c4Diagram,
} from '../diagrams';
export type {
  ParticipantData,
  MessageData,
  BlockData,
  BoxData,
  SequenceLayoutData,
  RequirementNodeData,
  RequirementRelationData,
  MindmapNodeData,
  MindmapLinkData,
  ArchNodeData,
  ArchEdgeData,
  C4ElementData,
  C4BoundaryData,
  C4RelData,
} from '../diagrams';
export type {
  SequenceModel,
  Participant,
  ParticipantKind,
  SequenceBox,
  SequenceEvent,
  MessageHead,
  BlockKind,
} from '../diagrams/sequence';
export type {
  RequirementModel,
  Requirement,
  RequirementElement,
  RequirementRelation,
  RequirementKind,
  RequirementRelationType,
} from '../diagrams/requirement';
export type { MindmapModel, MindmapNode, MindmapShape } from '../diagrams/mindmap';
export type { ArchModel, ArchService, ArchJunction, ArchGroup, ArchEdge, ArchSide } from '../diagrams/architecture';
export type { C4Model, C4Element, C4Boundary, C4Rel, C4ElementKind, C4Variant, C4RelKind } from '../diagrams/c4';
export type {
  ErEntityData,
  ErRelationshipData,
  FlowNodeData,
  FlowSubgraphData,
  FlowLinkData,
  FlowLaneData,
  SwimlaneLayoutData,
  ClassNodeData,
  ClassRelationData,
  NoteData,
  StateNodeData,
} from '../diagrams';
export type {
  ClassModel,
  ClassDef,
  ClassAttribute,
  ClassMethod,
  ClassRelation,
  ClassNote,
  ClassNamespace,
  ClassInterface,
  RelationHead,
  Visibility,
  Classifier,
} from '../diagrams/class';
export type { StateModel, StateNode, StateKind, StateTransition, StateNoteLink } from '../diagrams/state';
export type {
  ErModel,
  ErEntity,
  ErAttribute,
  ErAttributeKey,
  ErRelationship,
  ErCardinality,
  ErGroup,
} from '../diagrams/er';
export type {
  FlowModel,
  FlowNode,
  FlowLink,
  FlowSubgraph,
  FlowShape,
  ArrowHead,
  LinkStroke,
} from '../diagrams/flowchart';

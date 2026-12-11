import type { StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';

export type FlowShape =
  | 'rect'
  | 'round'
  | 'stadium'
  | 'subroutine'
  | 'cylinder'
  | 'circle'
  | 'double-circle'
  | 'small-circle'
  | 'filled-circle'
  | 'asymmetric'
  | 'diamond'
  | 'hexagon'
  | 'lean-right'
  | 'lean-left'
  | 'trapezoid'
  | 'inv-trapezoid'
  | 'text'
  | 'fork';

export type ArrowHead = 'none' | 'arrow' | 'circle' | 'cross';
export type LinkStroke = 'normal' | 'dotted' | 'thick' | 'invisible';

export interface FlowNode {
  id: string;
  label: string;
  markdown: boolean;
  shape: FlowShape;
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

export interface FlowLink {
  id: string;
  source: string;
  target: string;
  label?: string;
  markdown: boolean;
  start: ArrowHead;
  end: ArrowHead;
  stroke: LinkStroke;
  /** Extra length requested by `--->` etc. (1 = normal). */
  length: number;
  style?: StyleDeclarations;
  animate?: boolean;
  line: number;
}

export interface FlowSubgraph {
  id: string;
  title: string;
  markdown: boolean;
  direction?: Direction;
  /** Ids of nodes and subgraphs directly inside (Mermaid's membership rule applied). */
  members: string[];
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

export interface FlowModel {
  direction: Direction;
  /**
   * Lay top-level subgraphs out as swimlanes: the `swimlane-beta` header, or
   * `config: layout: swimlanes` (frontmatter / `%%{init}%%`) on a flowchart.
   */
  swimlanes: boolean;
  nodes: FlowNode[];
  links: FlowLink[];
  subgraphs: FlowSubgraph[];
  classDefs: Map<string, StyleDeclarations>;
}

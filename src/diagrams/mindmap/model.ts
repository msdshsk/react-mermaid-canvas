export type MindmapShape = 'default' | 'rounded' | 'rect' | 'circle' | 'cloud' | 'bang' | 'hexagon';

export interface MindmapNode {
  /** Unique id: the written id, suffixed `#n` when repeated. */
  id: string;
  /** Id as written (Mermaid `nodeId`). */
  nodeId: string;
  text: string;
  markdown: boolean;
  shape: MindmapShape;
  icon?: string;
  classes: string[];
  parent?: string;
  depth: number;
  /** Index of the top-level branch this node belongs to (root: -1). */
  branch: number;
  line: number;
}

export interface MindmapModel {
  nodes: MindmapNode[];
}

import type { CanvasGraph } from '../graph';
import type { Direction } from '../types';

export type LayoutAlgorithm = 'layered' | 'mrtree' | 'radial' | 'force' | 'stress' | 'rectpacking';

export interface LayoutOptions {
  algorithm?: LayoutAlgorithm;
  /** Overrides the direction written in the diagram. */
  direction?: Direction;
  /** Target width / height ratio. With `layered`, long chains are wrapped to fit. */
  aspectRatio?: number;
  /** Space between sibling nodes. */
  nodeSpacing?: number;
  /** Space between layers (ranks). */
  rankSpacing?: number;
  /** Inner padding of group nodes (subgraphs etc.). */
  groupPadding?: number;
  /** Raw ELK options merged last on the root graph. */
  raw?: Record<string, string>;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface LayoutInput {
  graph: CanvasGraph;
  /** Measured or fixed size per node id (groups: minimum size, e.g. title width). */
  nodeSizes: ReadonlyMap<string, Size>;
  /** Measured size of each edge label, keyed by edge id. */
  edgeLabelSizes?: ReadonlyMap<string, Size>;
  /** Height reserved at the top of each group for its title. */
  groupHeaderHeight?: number;
  options?: LayoutOptions;
}

export interface PositionedNode {
  id: string;
  /** Position relative to the parent group (React Flow convention). */
  x: number;
  y: number;
  /** Absolute position on the canvas. */
  absX: number;
  absY: number;
  width: number;
  height: number;
}

export interface RoutedEdge {
  id: string;
  source: string;
  target: string;
  /** Absolute polyline from the source border to the target border. */
  points: Point[];
  /** Absolute top-left of the label box, when the edge has a label. */
  label?: Point & Size;
}

export interface LayoutResult {
  nodes: Map<string, PositionedNode>;
  edges: Map<string, RoutedEdge>;
  width: number;
  height: number;
}

export type LayoutFunction = (input: LayoutInput) => Promise<LayoutResult>;

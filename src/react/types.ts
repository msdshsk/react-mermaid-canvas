import type { ComponentType } from 'react';
import type { Edge, EdgeProps, Node, NodeProps } from '@xyflow/react';
import type { CanvasEdge, CanvasNode, DiagramKind, Point, Size } from '../core';

export interface RmcNodeData extends Record<string, unknown> {
  node: CanvasNode;
  kind: DiagramKind;
}
export type RmcNode = Node<RmcNodeData>;

export interface RmcEdgeData extends Record<string, unknown> {
  edge: CanvasEdge;
  /** Absolute ELK route at layout time. */
  route?: Point[];
  /** Absolute label box at layout time. */
  labelBox?: Point & Size;
  /** Absolute positions of the endpoints at layout time; used to detect manual moves. */
  sourceAtLayout?: Point;
  targetAtLayout?: Point;
  /** Manual shift of the elbow's middle segment (see `edgeOffsets`). */
  bendOffset?: number;
  /** Whether the middle segment can be dragged. Default true. */
  adjustable?: boolean;
}
export type RmcEdge = Edge<RmcEdgeData>;

export type RmcNodeProps = NodeProps<RmcNode>;
export type RmcEdgeProps = EdgeProps<RmcEdge>;

/** Node components keyed by `CanvasNode.type` (e.g. `er.entity`). */
export type NodeComponents = Record<string, ComponentType<RmcNodeProps>>;
/** Edge components keyed by `CanvasEdge.type` (e.g. `er.relationship`). */
export type EdgeComponents = Record<string, ComponentType<RmcEdgeProps>>;

export interface CanvasComponents {
  nodes?: NodeComponents;
  edges?: EdgeComponents;
}

export interface NodePosition {
  x: number;
  y: number;
}
/** Manual positions keyed by node id, relative to the parent group (React Flow convention). */
export type NodePositions = Record<string, NodePosition>;

/** Manual shifts of edges' middle segments (px), keyed by edge id. */
export type EdgeOffsets = Record<string, number>;

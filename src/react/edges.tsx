import {
  createContext,
  memo,
  useCallback,
  useContext,
  useRef,
  useState,
  type ComponentType,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  useInternalNode,
  useStore,
  type InternalNode,
  type ReactFlowState,
} from '@xyflow/react';
import type { Point } from '../core';
import {
  chooseSides,
  clipEndToOutline,
  elbowRoute,
  endDirection,
  polylineMidpoint,
  rectCenter,
  roundedPolylinePath,
  spreadFraction,
  type Rect,
  type Side,
} from './geometry';
import type { RmcEdgeData, RmcEdgeProps, RmcNodeData } from './types';

const MOVE_TOLERANCE = 0.5;

export interface EdgeGeometry {
  /** SVG path. */
  path: string;
  /** Absolute polyline the path follows. */
  points: Point[];
  /** Centre of the label. */
  labelX: number;
  labelY: number;
  /**
   * `routed`: the layout route (translated if both ends moved together).
   * `floating`: an orthogonal elbow between the node borders, after a manual move.
   */
  mode: 'routed' | 'floating';
  /** Unit vectors pointing away from the source / target node along the route (for end markers). */
  sourceDir: Point;
  targetDir: Point;
  /**
   * Middle segment of a floating elbow, which can be dragged along `axis`
   * (`x`: a vertical segment moved left/right; `y`: horizontal, moved up/down).
   */
  bend?: { axis: 'x' | 'y'; from: Point; to: Point };
}

function nodeRect(node: InternalNode | undefined): Rect | undefined {
  if (!node) return undefined;
  const { x, y } = node.internals.positionAbsolute;
  const width = node.measured.width ?? node.width ?? 0;
  const height = node.measured.height ?? node.height ?? 0;
  return { x, y, width, height };
}

/** True when the layout route still applies (both ends unmoved, or moved together). */
function isRouted(data: RmcEdgeData | undefined, s: Rect | undefined, t: Rect | undefined): Point | undefined {
  if (!data?.route || data.route.length < 2 || !data.sourceAtLayout || !data.targetAtLayout || !s || !t) return undefined;
  const ds = { x: s.x - data.sourceAtLayout.x, y: s.y - data.sourceAtLayout.y };
  const dt = { x: t.x - data.targetAtLayout.x, y: t.y - data.targetAtLayout.y };
  if (Math.abs(ds.x - dt.x) < MOVE_TOLERANCE && Math.abs(ds.y - dt.y) < MOVE_TOLERANCE) return ds;
  return undefined;
}

/**
 * Where a floating edge attaches along its sides. Edges that share a node side
 * are spread along it, ordered by their other ends so they do not cross.
 * Returns `"sourceFraction|targetFraction"` (a string keeps the selector cheap).
 */
function slotSelector(edgeId: string) {
  return (state: ReactFlowState): string => {
    const lookup = state.nodeLookup;
    const rect = (id: string) => nodeRect(lookup.get(id));
    type End = { edge: string; node: string; side: Side; other: Point };
    const ends: End[] = [];
    let mine: { s?: End; t?: End } = {};
    for (const e of state.edges) {
      const s = rect(e.source);
      const t = rect(e.target);
      if (!s || !t || isRouted(e.data as RmcEdgeData | undefined, s, t)) continue;
      const sides = chooseSides(s, t);
      const se: End = { edge: e.id, node: e.source, side: sides.source, other: rectCenter(t) };
      const te: End = { edge: e.id, node: e.target, side: sides.target, other: rectCenter(s) };
      ends.push(se, te);
      if (e.id === edgeId) mine = { s: se, t: te };
    }
    const fraction = (end: End | undefined) => {
      if (!end) return 0.5;
      const sharing = ends.filter((x) => x.node === end.node && x.side === end.side);
      const vertical = end.side === 'left' || end.side === 'right';
      sharing.sort((a, b) => (vertical ? a.other.y - b.other.y : a.other.x - b.other.x) || a.edge.localeCompare(b.edge));
      return spreadFraction(sharing.indexOf(end), sharing.length);
    };
    return `${fraction(mine.s)}|${fraction(mine.t)}`;
  };
}

/**
 * Geometry for a canvas edge. Custom edge components should use this so that
 * they follow the layout route and degrade gracefully when nodes are dragged.
 */
export function useEdgeGeometry(props: RmcEdgeProps): EdgeGeometry {
  const { id, source, target, data, sourceX, sourceY, targetX, targetY } = props;
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const s = nodeRect(sourceNode);
  const t = nodeRect(targetNode);
  const selector = useCallback(slotSelector(id), [id]);
  const slots = useStore(selector);

  // Extend the ends from the box border to the drawn outline (diamond, circle, ...).
  const clip = (points: Point[]): Point[] => {
    if (!s || !t) return points;
    const so = (sourceNode?.data as RmcNodeData | undefined)?.node.outline;
    const to = (targetNode?.data as RmcNodeData | undefined)?.node.outline;
    return clipEndToOutline(clipEndToOutline(points, 'source', s, so), 'target', t, to);
  };

  const ds = isRouted(data, s, t);
  if (ds && data?.route) {
    const points = clip(data.route.map((p) => ({ x: p.x + ds.x, y: p.y + ds.y })));
    const label = data.labelBox
      ? { x: data.labelBox.x + data.labelBox.width / 2 + ds.x, y: data.labelBox.y + data.labelBox.height / 2 + ds.y }
      : polylineMidpoint(points);
    return finish(points, label, 'routed');
  }

  if (!s || !t) {
    const points = [
      { x: sourceX, y: sourceY },
      { x: targetX, y: targetY },
    ];
    return finish(points, polylineMidpoint(points), 'floating');
  }
  const [sourceFraction, targetFraction] = slots.split('|').map(Number);
  const raw = elbowRoute(s, t, { sourceFraction, targetFraction, offset: data?.bendOffset ?? 0 });
  const points = clip(raw);
  const geometry = finish(points, polylineMidpoint(points), 'floating');
  if (raw.length === 4) {
    geometry.bend = { axis: raw[1].x === raw[2].x ? 'x' : 'y', from: raw[1], to: raw[2] };
  }
  return geometry;
}

function finish(points: Point[], label: Point, mode: EdgeGeometry['mode']): EdgeGeometry {
  return {
    path: roundedPolylinePath(points),
    points,
    labelX: label.x,
    labelY: label.y,
    mode,
    sourceDir: endDirection(points, 'source'),
    targetDir: endDirection(points, 'target'),
  };
}

/** Edge label positioned in canvas coordinates. */
export function EdgeLabel({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <EdgeLabelRenderer>
      <div
        className="rmc-edge-label nodrag nopan"
        style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
      >
        {children}
      </div>
    </EdgeLabelRenderer>
  );
}

/** Generic edge: follows the layout route, arrow at the end, optional label. */
export const RoutedEdge = memo(function RoutedEdge(props: RmcEdgeProps) {
  const geometry = useEdgeGeometry(props);
  const label = props.data?.edge.label;
  return (
    <>
      <BaseEdge id={props.id} path={geometry.path} markerEnd={props.markerEnd} markerStart={props.markerStart} className="rmc-edge" />
      {label ? <EdgeLabel x={geometry.labelX} y={geometry.labelY}>{label}</EdgeLabel> : null}
    </>
  );
});

// ---------------------------------------------------------------- bend dragging

/** Receives the final offset when a middle-segment drag ends. Provided by MermaidCanvas. */
export const BendCommitContext = createContext<((edgeId: string, offset: number) => void) | undefined>(undefined);

const zoomSelector = (s: ReactFlowState) => s.transform[2];

/**
 * Wraps an edge component so the middle segment of a floating elbow can be
 * dragged. While dragging, the inner component is rendered with the live
 * offset; on release the offset is committed (and reported via
 * `onEdgeOffsetsChange`).
 */
export function withBendHandle(Component: ComponentType<RmcEdgeProps>): ComponentType<RmcEdgeProps> {
  const Wrapped = (props: RmcEdgeProps) => {
    const commit = useContext(BendCommitContext);
    const zoom = useStore(zoomSelector);
    const [drag, setDrag] = useState<number | undefined>(undefined);
    const start = useRef<{ x: number; y: number; base: number; axis: 'x' | 'y' } | undefined>(undefined);
    const base = props.data?.bendOffset ?? 0;
    const live: RmcEdgeProps =
      drag === undefined || !props.data ? props : { ...props, data: { ...props.data, bendOffset: drag } };
    const geometry = useEdgeGeometry(live);
    const bend = props.data?.adjustable === false ? undefined : geometry.bend;

    const onPointerDown = (e: PointerEvent<SVGElement>) => {
      if (!bend) return;
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, y: e.clientY, base, axis: bend.axis };
      setDrag(base);
    };
    const onPointerMove = (e: PointerEvent<SVGElement>) => {
      const s = start.current;
      if (!s) return;
      const delta = (s.axis === 'x' ? e.clientX - s.x : e.clientY - s.y) / (zoom || 1);
      setDrag(Math.round(s.base + delta));
    };
    const onPointerUp = (e: PointerEvent<SVGElement>) => {
      const s = start.current;
      if (!s) return;
      start.current = undefined;
      (e.target as Element).releasePointerCapture(e.pointerId);
      const final = drag ?? s.base;
      setDrag(undefined);
      if (final !== s.base) commit?.(props.id, final);
    };

    return (
      <>
        <Component {...live} />
        {bend ? (
          <g className={`rmc-bend nodrag nopan${drag !== undefined ? ' rmc-bend--dragging' : ''}`}>
            <path
              className="rmc-bend__hit"
              d={`M ${bend.from.x} ${bend.from.y} L ${bend.to.x} ${bend.to.y}`}
              style={{ cursor: bend.axis === 'x' ? 'ew-resize' : 'ns-resize' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            />
            <circle
              className="rmc-bend__handle"
              cx={(bend.from.x + bend.to.x) / 2}
              cy={(bend.from.y + bend.to.y) / 2}
              r={4.5}
            />
          </g>
        ) : null}
      </>
    );
  };
  Wrapped.displayName = `withBendHandle(${Component.displayName ?? Component.name ?? 'Edge'})`;
  return memo(Wrapped);
}

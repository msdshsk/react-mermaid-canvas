import type { Point } from '../core';

export type EndMarkerKind =
  | 'none'
  // flowchart heads
  | 'arrow'
  | 'circle'
  | 'cross'
  // ER cardinalities (crow's foot notation)
  | 'one'
  | 'zero-or-one'
  | 'one-or-many'
  | 'zero-or-many'
  // UML class relations
  | 'extension'
  | 'composition'
  | 'aggregation'
  | 'dependency'
  // requirement `contains` (circle with a cross)
  | 'contains';

/**
 * Marker drawn at an edge end. `at` is on the node border and `dir` points
 * from the node outwards along the edge (see `useEdgeGeometry`), so markers
 * follow the route in any direction — including after a node is dragged.
 */
export function EdgeEndMarker({
  kind,
  at,
  dir,
  color = 'var(--rmc-edge)',
}: {
  kind: EndMarkerKind;
  at: Point;
  dir: Point;
  color?: string;
}) {
  if (kind === 'none') return null;
  const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  const stroke = { stroke: color, strokeWidth: 1.5, fill: 'none' } as const;
  const hollow = { stroke: color, strokeWidth: 1.5, fill: 'var(--rmc-node-bg)' } as const;
  return (
    <g transform={`translate(${at.x} ${at.y}) rotate(${angle})`} className={`rmc-marker rmc-marker--${kind}`}>
      {kind === 'arrow' ? <path d="M 0 0 L 11 -5 L 11 5 Z" fill={color} stroke={color} strokeWidth={1} /> : null}
      {kind === 'circle' ? <circle cx={5} cy={0} r={4.5} {...hollow} /> : null}
      {kind === 'cross' ? <path d="M 3 -4 L 11 4 M 3 4 L 11 -4" {...stroke} strokeWidth={2} /> : null}

      {kind === 'one' ? <path d="M 8 -7 L 8 7 M 14 -7 L 14 7" {...stroke} /> : null}
      {kind === 'zero-or-one' ? (
        <>
          <path d="M 8 -7 L 8 7" {...stroke} />
          <circle cx={18} cy={0} r={4.5} {...hollow} />
        </>
      ) : null}
      {kind === 'one-or-many' ? <path d="M 0 -7 L 12 0 L 0 7 M 0 0 L 12 0 M 16 -7 L 16 7" {...stroke} /> : null}
      {kind === 'zero-or-many' ? (
        <>
          <path d="M 0 -7 L 12 0 L 0 7 M 0 0 L 12 0" {...stroke} />
          <circle cx={18} cy={0} r={4.5} {...hollow} />
        </>
      ) : null}

      {kind === 'extension' ? <path d="M 0 0 L 14 -8 L 14 8 Z" {...hollow} strokeLinejoin="round" /> : null}
      {kind === 'composition' ? <path d="M 0 0 L 9 -6 L 18 0 L 9 6 Z" fill={color} stroke={color} strokeWidth={1.5} /> : null}
      {kind === 'aggregation' ? <path d="M 0 0 L 9 -6 L 18 0 L 9 6 Z" {...hollow} /> : null}
      {kind === 'dependency' ? <path d="M 12 -6 L 0 0 L 12 6" {...stroke} /> : null}
      {kind === 'contains' ? (
        <>
          <circle cx={7} cy={0} r={7} {...hollow} />
          <path d="M 0 0 L 14 0 M 7 -7 L 7 7" {...stroke} />
        </>
      ) : null}
    </g>
  );
}

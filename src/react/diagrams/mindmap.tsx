import { memo, type CSSProperties } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { MindmapLinkData, MindmapNodeData } from '../../core';
import { useEdgeGeometry } from '../edges';
import { renderLabel } from '../label';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** Branch colours cycle through `--rmc-mm-<n>` / `--rmc-mm-<n>-line` (n = 0..7). */
const branchVars = (branch: number): CSSProperties =>
  branch < 0
    ? {}
    : ({
        '--rmc-mm-fill': `var(--rmc-mm-${branch % 8})`,
        '--rmc-mm-line': `var(--rmc-mm-${branch % 8}-line)`,
      } as CSSProperties);

/** `mindmap.node`: Mermaid's mindmap shapes, coloured per top-level branch. */
export const MindmapNode = memo(function MindmapNode({ data }: RmcNodeProps) {
  const n = data.node.data as MindmapNodeData;
  const classes = n.classes.map((c) => `rmc-class-${c}`).join(' ');
  const root = n.depth === 0 ? ' rmc-mm-node--root' : '';
  return (
    <div className={`rmc-mm-node rmc-mm-node--${n.shape}${root} ${classes}`} style={branchVars(n.branch)}>
      {n.shape === 'hexagon' ? (
        <svg className="rmc-mm-node__outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points="12,0 88,0 100,50 88,100 12,100 0,50" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : null}
      <span className="rmc-mm-node__text">{renderLabel(n.text, n.markdown)}</span>
    </div>
  );
});

/** `mindmap.link`: smooth curve in the branch colour, thinner further from the root. */
export const MindmapLinkEdge = memo(function MindmapLinkEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const link = props.data?.edge.data as MindmapLinkData | undefined;
  const a = g.points[0];
  const b = g.points[g.points.length - 1];
  const mx = (a.x + b.x) / 2;
  const path = `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
  const width = Math.max(1.5, 4 - (link?.depth ?? 1));
  return (
    <BaseEdge
      id={props.id}
      path={path}
      className="rmc-mm-link"
      style={{ ...branchVars(link?.branch ?? 0), strokeWidth: width }}
    />
  );
});

import { memo, type CSSProperties } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';
import type { FlowLaneData, SwimlaneLayoutData } from '../../core';
import { renderLabel } from '../label';
import { boxStyle } from '../style';
import type { RmcNodeProps } from '../types';

function headerStyle(d: FlowLaneData): CSSProperties {
  return d.orientation === 'columns' ? { height: d.headerSize } : { width: d.headerSize };
}

/** `flowchart.lane`: a band across the whole diagram with its title at the head. */
export const LaneNode = memo(function LaneNode({ data }: RmcNodeProps) {
  const d = data.node.data as FlowLaneData;
  const classes = d.classes.map((c) => `rmc-class-${c}`).join(' ');
  return (
    <div
      className={`rmc-lane rmc-lane--${d.orientation} ${d.index % 2 === 1 ? 'rmc-lane--alt' : ''} ${classes}`}
      style={boxStyle(d.style)}
    >
      <div className="rmc-lane__header" style={headerStyle(d)}>
        <span className="rmc-lane__title">{renderLabel(d.title, d.markdown)}</span>
      </div>
    </div>
  );
});

/** `flowchart.pool`: title band spanning the lanes of a pool. */
export const PoolNode = memo(function PoolNode({ data }: RmcNodeProps) {
  const d = data.node.data as FlowLaneData;
  return (
    <div className={`rmc-pool rmc-pool--${d.orientation}`} style={boxStyle(d.style)}>
      <span className="rmc-lane__title">{renderLabel(d.title, d.markdown)}</span>
    </div>
  );
});

/**
 * Keeps lane titles visible: when a lane's own header has scrolled out of view
 * (above the canvas for columns, left of it for rows), its title is pinned to
 * that edge of the canvas, within the lane's band.
 */
export function StickyLaneHeaders({ data, topOffset = 0 }: { data: SwimlaneLayoutData; topOffset?: number }) {
  const rf = useReactFlow();
  const { x: vx, y: vy, zoom } = useViewport();
  const columns = data.direction === 'TB' || data.direction === 'BT';
  return (
    <div className="rmc-lane-sticky-layer" aria-hidden>
      {data.lanes.map((lane) => {
        const node = rf.getInternalNode(lane.id);
        if (!node || !lane.title) return null;
        const { x, y } = node.internals.positionAbsolute;
        const w = node.measured.width ?? node.width ?? 0;
        const h = node.measured.height ?? node.height ?? 0;
        const headSize = 36 * zoom;
        if (columns) {
          const top = y * zoom + vy;
          // Pinned only while the band is on screen but its header is not.
          if (top >= topOffset || top + h * zoom <= topOffset + headSize) return null;
          return (
            <div
              key={lane.id}
              className="rmc-lane-sticky rmc-lane-sticky--columns"
              style={{ top: topOffset, left: x * zoom + vx, width: w * zoom, height: Math.min(headSize, 36) }}
            >
              {lane.title}
            </div>
          );
        }
        const left = x * zoom + vx;
        if (left >= 0 || left + w * zoom <= headSize) return null;
        return (
          <div
            key={lane.id}
            className="rmc-lane-sticky rmc-lane-sticky--rows"
            style={{ top: y * zoom + vy, height: h * zoom, width: Math.min(headSize, 36) }}
          >
            {lane.title}
          </div>
        );
      })}
    </div>
  );
}

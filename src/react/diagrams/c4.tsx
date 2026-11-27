import { memo, type CSSProperties } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { C4BoundaryData, C4ElementData, C4RelData } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { GROUP_HEADER_HEIGHT } from '../nodes';
import { EdgeEndMarker } from '../markers';
import { boxStyle, svgStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

const TYPE_NAME = { person: 'Person', system: 'Software System', container: 'Container', component: 'Component' } as const;

/** `c4.element`: person / system / container / component, with db and queue variants. */
export const C4ElementNode = memo(function C4ElementNode({ data }: RmcNodeProps) {
  const e = data.node.data as C4ElementData;
  const type = `[${TYPE_NAME[e.kind]}${e.techn ? `: ${e.techn}` : ''}]`;
  const cls = `rmc-c4 rmc-c4--${e.kind} rmc-c4--${e.variant}${e.external ? ' rmc-c4--external' : ''}`;
  const custom = boxStyle(e.style);
  return (
    <div className={cls} style={e.variant === 'default' ? custom : { color: custom.color }}>
      {e.variant === 'db' ? (
        <svg className="rmc-c4__shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M0 8 V92 A50 8 0 0 0 100 92 V8" vectorEffect="non-scaling-stroke" style={svgStyle(e.style)} />
          <ellipse cx="50" cy="8" rx="50" ry="8" vectorEffect="non-scaling-stroke" style={svgStyle(e.style)} />
        </svg>
      ) : null}
      {e.variant === 'queue' ? (
        <svg className="rmc-c4__shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M8 0 H92 A8 50 0 0 1 92 100 H8 A8 50 0 0 1 8 0 Z" vectorEffect="non-scaling-stroke" style={svgStyle(e.style)} />
          <path d="M92 0 A8 50 0 0 0 92 100" vectorEffect="non-scaling-stroke" fill="none" style={svgStyle(e.style)} />
        </svg>
      ) : null}
      <div className="rmc-c4__body">
        {e.kind === 'person' ? (
          <svg className="rmc-c4__person" width="34" height="30" viewBox="0 0 34 30" aria-hidden>
            <circle cx="17" cy="8" r="7" />
            <path d="M3 30 A14 12 0 0 1 31 30 Z" />
          </svg>
        ) : null}
        <div className="rmc-c4__label">{e.label}</div>
        <div className="rmc-c4__type">{type}</div>
        {e.descr ? <div className="rmc-c4__descr">{e.descr}</div> : null}
      </div>
    </div>
  );
});

/** `c4.boundary`: dashed frame with `label [type]`. */
export const C4BoundaryNode = memo(function C4BoundaryNode({ data }: RmcNodeProps) {
  const b = data.node.data as C4BoundaryData;
  return (
    <div className="rmc-group rmc-c4-boundary">
      <div className="rmc-group__title rmc-c4-boundary__title" style={{ height: GROUP_HEADER_HEIGHT }}>
        <strong>{b.label}</strong>
        <span className="rmc-c4-boundary__type">[{b.type.charAt(0) + b.type.slice(1).toLowerCase()}]</span>
      </div>
    </div>
  );
});

/** `c4.rel`: arrow (both ends for BiRel) with label and `[technology]`. */
export const C4RelEdge = memo(function C4RelEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const rel = props.data?.edge.data as C4RelData | undefined;
  const label = props.data?.edge.label;
  if (!rel) return null;
  const color = rel.style.stroke;
  const style: CSSProperties | undefined = color ? { stroke: color } : undefined;
  return (
    <>
      <BaseEdge id={props.id} path={g.path} className="rmc-edge rmc-c4-rel" style={style} />
      <EdgeEndMarker kind="arrow" at={g.points[g.points.length - 1]} dir={g.targetDir} color={color} />
      {rel.kind === 'birel' ? <EdgeEndMarker kind="arrow" at={g.points[0]} dir={g.sourceDir} color={color} /> : null}
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          <span style={rel.style.color ? { color: rel.style.color } : undefined}>{label}</span>
        </EdgeLabel>
      ) : null}
    </>
  );
});

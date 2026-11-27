import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { FlowLinkData, FlowNodeData, FlowShape, FlowSubgraphData } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { renderLabel } from '../label';
import { EdgeEndMarker } from '../markers';
import { GROUP_HEADER_HEIGHT } from '../nodes';
import { boxStyle, svgStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** Outline polygons in a 0..100 box, stretched to the node size. */
const POLYGONS: Partial<Record<FlowShape, string>> = {
  diamond: '50,0 100,50 50,100 0,50',
  hexagon: '12,0 88,0 100,50 88,100 12,100 0,50',
  'lean-right': '14,0 100,0 86,100 0,100',
  'lean-left': '0,0 86,0 100,100 14,100',
  trapezoid: '14,0 86,0 100,100 0,100',
  'inv-trapezoid': '0,0 100,0 86,100 14,100',
  asymmetric: '0,0 100,0 100,100 0,100 12,50',
};

function ShapeOutline({ shape, style }: { shape: FlowShape; style: CSSProperties }) {
  const common = { vectorEffect: 'non-scaling-stroke' as const, style };
  let body: ReactNode = null;
  if (POLYGONS[shape]) body = <polygon points={POLYGONS[shape]} {...common} />;
  else if (shape === 'cylinder') {
    body = (
      <>
        <path d="M 0 10 L 0 90 A 50 10 0 0 0 100 90 L 100 10" {...common} />
        <ellipse cx={50} cy={10} rx={50} ry={10} {...common} />
      </>
    );
  } else if (shape === 'subroutine') {
    body = (
      <>
        <rect x={0} y={0} width={100} height={100} {...common} />
        <path d="M 7 0 L 7 100 M 93 0 L 93 100" {...common} style={{ ...style, fill: 'none' }} />
      </>
    );
  }
  if (!body) return null;
  return (
    <svg className="rmc-flow-node__outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {body}
    </svg>
  );
}

const SVG_SHAPES: ReadonlySet<FlowShape> = new Set([...Object.keys(POLYGONS), 'cylinder', 'subroutine'] as FlowShape[]);

/**
 * A diamond fits its label when it is a square with side = label width +
 * label height (as Mermaid does). Measure the label, then size the box.
 */
function useDiamondSize(enabled: boolean, label: ReactNode) {
  const ref = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<number>();
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return;
    const { width, height } = ref.current.getBoundingClientRect();
    setSide(Math.ceil(width + height + 16));
  }, [enabled, label]);
  return { ref, side };
}

/** `flowchart.node`: every Mermaid flowchart shape. */
export const FlowNode = memo(function FlowNode({ data }: RmcNodeProps) {
  const node = data.node.data as FlowNodeData;
  const label = renderLabel(node.label, node.markdown);
  const isSvg = SVG_SHAPES.has(node.shape);
  const diamond = useDiamondSize(node.shape === 'diamond', label);
  const classes = node.classes.map((c) => `rmc-class-${c}`).join(' ');
  const textStyle: CSSProperties = node.style.color ? { color: node.style.color } : {};
  const sizeStyle: CSSProperties =
    node.shape === 'diamond' && diamond.side ? { width: diamond.side, height: diamond.side } : {};
  const box = isSvg ? textStyle : boxStyle(node.style);
  const noLabel = node.shape === 'small-circle' || node.shape === 'filled-circle' || node.shape === 'fork';

  return (
    <div
      className={`rmc-flow-node rmc-flow-node--${node.shape} ${isSvg ? 'rmc-flow-node--svg' : ''} ${classes}`}
      style={{ ...box, ...sizeStyle }}
    >
      {isSvg ? <ShapeOutline shape={node.shape} style={svgStyle(node.style)} /> : null}
      {noLabel ? null : (
        <div ref={diamond.ref} className="rmc-flow-node__label">
          {label}
        </div>
      )}
    </div>
  );
});

/** `flowchart.subgraph`: titled group, styled by `style` / `class`. */
export const FlowSubgraphNode = memo(function FlowSubgraphNode({ data }: RmcNodeProps) {
  const sg = data.node.data as FlowSubgraphData;
  const classes = sg.classes.map((c) => `rmc-class-${c}`).join(' ');
  return (
    <div className={`rmc-group rmc-flow-subgraph ${classes}`} style={boxStyle(sg.style)}>
      <div className="rmc-group__title" style={{ height: GROUP_HEADER_HEIGHT }}>
        {renderLabel(sg.title, sg.markdown)}
      </div>
    </div>
  );
});

/** `flowchart.link`: normal / dotted / thick / invisible, with arrow, circle or cross heads. */
export const FlowLinkEdge = memo(function FlowLinkEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const link = props.data?.edge.data as FlowLinkData | undefined;
  const label = props.data?.edge.label;
  if (!link || link.stroke === 'invisible') return null;

  const css = svgStyle(link.style);
  const color = (css.stroke as string | undefined) ?? 'var(--rmc-edge)';
  const style: CSSProperties = {
    ...(link.stroke === 'dotted' ? { strokeDasharray: '3 4' } : {}),
    ...(link.stroke === 'thick' ? { strokeWidth: 3.5 } : {}),
    ...css,
  };
  const first = g.points[0];
  const last = g.points[g.points.length - 1];
  return (
    <>
      <BaseEdge
        id={props.id}
        path={g.path}
        className={`rmc-edge rmc-flow-link ${link.animate ? 'rmc-edge--animated' : ''}`}
        style={style}
      />
      <EdgeEndMarker kind={link.start} at={first} dir={g.sourceDir} color={color} />
      <EdgeEndMarker kind={link.end} at={last} dir={g.targetDir} color={color} />
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {renderLabel(label, link.markdown)}
        </EdgeLabel>
      ) : null}
    </>
  );
});

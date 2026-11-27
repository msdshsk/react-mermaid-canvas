import { memo } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { StateNodeData } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker } from '../markers';
import { GROUP_HEADER_HEIGHT } from '../nodes';
import { boxStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

const classNames = (d: StateNodeData) => d.classes.map((c) => `rmc-class-${c}`).join(' ');

/** `state.state`: rounded box; a title bar plus lines when it has descriptions. */
export const StateNode = memo(function StateNode({ data }: RmcNodeProps) {
  const s = data.node.data as StateNodeData;
  return (
    <div className={`rmc-state ${classNames(s)}`} style={boxStyle(s.style)}>
      <div className={s.descriptions.length > 0 ? 'rmc-state__title rmc-state__title--ruled' : 'rmc-state__title'}>
        {s.label}
      </div>
      {s.descriptions.length > 0 ? (
        <div className="rmc-state__descriptions">
          {s.descriptions.map((d, i) => (
            <div key={i}>{d}</div>
          ))}
        </div>
      ) : null}
    </div>
  );
});

/** `state.start`: filled dot. */
export const StartNode = memo(function StartNode() {
  return <div className="rmc-state-start" />;
});

/** `state.end`: bull's eye. */
export const EndNode = memo(function EndNode() {
  return (
    <div className="rmc-state-end">
      <div className="rmc-state-end__dot" />
    </div>
  );
});

/** `state.fork` (fork / join): a bar across the flow direction. */
export const ForkNode = memo(function ForkNode({ data }: RmcNodeProps) {
  const s = data.node.data as StateNodeData;
  const vertical = s.direction === 'LR' || s.direction === 'RL';
  return <div className={vertical ? 'rmc-state-fork rmc-state-fork--vertical' : 'rmc-state-fork'} />;
});

/** `state.choice`: small diamond. */
export const ChoiceNode = memo(function ChoiceNode() {
  return (
    <svg className="rmc-state-choice" viewBox="0 0 24 24" aria-hidden>
      <polygon points="12,1 23,12 12,23 1,12" />
    </svg>
  );
});

/** `state.composite`: titled group. */
export const CompositeStateNode = memo(function CompositeStateNode({ data }: RmcNodeProps) {
  const s = data.node.data as StateNodeData;
  return (
    <div className={`rmc-group rmc-state-composite ${classNames(s)}`} style={boxStyle(s.style)}>
      <div className="rmc-group__title rmc-state-composite__title" style={{ height: GROUP_HEADER_HEIGHT }}>
        {s.label}
      </div>
    </div>
  );
});

/** `state.region`: one concurrent region (dashed, no title). */
export const RegionNode = memo(function RegionNode() {
  return <div className="rmc-state-region" />;
});

/** `state.transition`: arrow with an optional label. */
export const TransitionEdge = memo(function TransitionEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const label = props.data?.edge.label;
  return (
    <>
      <BaseEdge id={props.id} path={g.path} className="rmc-edge rmc-state-transition" />
      <EdgeEndMarker kind="arrow" at={g.points[g.points.length - 1]} dir={g.targetDir} />
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

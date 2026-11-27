import { memo } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { RequirementNodeData, RequirementRelationData } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker } from '../markers';
import { boxStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** `requirement.requirement` / `requirement.element`: stereotype, name and fields. */
export const RequirementNode = memo(function RequirementNode({ data }: RmcNodeProps) {
  const r = data.node.data as RequirementNodeData;
  const classes = r.classes.map((c) => `rmc-class-${c}`).join(' ');
  return (
    <div className={`rmc-req ${classes}`} style={boxStyle(r.style)}>
      <div className="rmc-req__header">
        <div className="rmc-req__stereotype">«{r.stereotype}»</div>
        <div className="rmc-req__name">{r.name}</div>
      </div>
      {r.fields.length > 0 ? (
        <div className="rmc-req__fields">
          {r.fields.map(([k, v]) => (
            <div key={k} className="rmc-req__field">
              <span className="rmc-req__key">{k}:</span> {v}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
});

/** `requirement.relation`: dashed with an arrow; `contains` is solid with ⊕ at the container. */
export const RequirementRelationEdge = memo(function RequirementRelationEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const rel = props.data?.edge.data as RequirementRelationData | undefined;
  const label = props.data?.edge.label;
  if (!rel) return null;
  const contains = rel.type === 'contains';
  return (
    <>
      <BaseEdge
        id={props.id}
        path={g.path}
        className="rmc-edge rmc-req-relation"
        style={contains ? undefined : { strokeDasharray: '6 4' }}
      />
      {contains ? (
        <EdgeEndMarker kind="contains" at={g.points[0]} dir={g.sourceDir} />
      ) : (
        <EdgeEndMarker kind="dependency" at={g.points[g.points.length - 1]} dir={g.targetDir} />
      )}
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

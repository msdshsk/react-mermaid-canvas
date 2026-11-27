import { memo } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { ErEntityData, ErRelationshipData } from '../../diagrams';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker } from '../markers';
import { boxStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** `er.entity`: a table card with typed attributes, key badges and comments. */
export const EntityNode = memo(function EntityNode({ data }: RmcNodeProps) {
  const entity = data.node.data as ErEntityData;
  const hasComments = entity.attributes.some((a) => a.comment);
  const style = boxStyle(entity.style);
  const classes = entity.classes.map((c) => `rmc-class-${c}`).join(' ');
  return (
    <div className={`rmc-er-entity ${classes}`} style={style}>
      <div className="rmc-er-entity__header" style={entity.style.fill ? { background: 'transparent' } : undefined}>
        {entity.alias ?? entity.name}
        {entity.alias ? <span className="rmc-er-entity__name">{entity.name}</span> : null}
      </div>
      {entity.attributes.length > 0 ? (
        <table className="rmc-er-entity__attrs">
          <tbody>
            {entity.attributes.map((a, i) => (
              <tr key={i}>
                <td className="rmc-er-attr__type">{a.type}</td>
                <td className="rmc-er-attr__name">{a.name}</td>
                <td className="rmc-er-attr__keys">
                  {a.keys.map((k) => (
                    <span key={k} className={`rmc-er-key rmc-er-key--${k.toLowerCase()}`}>
                      {k}
                    </span>
                  ))}
                </td>
                {hasComments ? <td className="rmc-er-attr__comment">{a.comment}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
});

/** `er.relationship`: crow's-foot ends; dashed when non-identifying. */
export const RelationshipEdge = memo(function RelationshipEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const rel = props.data?.edge.data as ErRelationshipData | undefined;
  const label = props.data?.edge.label;
  if (!rel) return null;
  const first = g.points[0];
  const last = g.points[g.points.length - 1];
  return (
    <>
      <BaseEdge
        id={props.id}
        path={g.path}
        className="rmc-edge rmc-er-relationship"
        style={rel.identifying ? undefined : { strokeDasharray: '6 4' }}
      />
      <EdgeEndMarker kind={rel.fromCardinality} at={first} dir={g.sourceDir} />
      <EdgeEndMarker kind={rel.toCardinality} at={last} dir={g.targetDir} />
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

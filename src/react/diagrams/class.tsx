import { memo, type ReactNode } from 'react';
import { BaseEdge, EdgeLabelRenderer } from '@xyflow/react';
import type { ClassAttribute, ClassMethod, ClassNodeData, ClassRelationData, Point } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker } from '../markers';
import { boxStyle } from '../style';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** `~T~` → `<T>` (Mermaid's generic notation). */
const generics = (s: string) => s.replace(/~([^~]+)~/g, '<$1>');

function classifierClass(c: '$' | '*' | undefined) {
  return c === '$' ? 'rmc-class-member--static' : c === '*' ? 'rmc-class-member--abstract' : '';
}

function Attribute({ a }: { a: ClassAttribute }) {
  return (
    <div className={`rmc-class-member ${classifierClass(a.classifier)}`}>
      {a.visibility ? <span className="rmc-class-member__vis">{a.visibility}</span> : null}
      {generics(a.text)}
    </div>
  );
}

function Method({ m }: { m: ClassMethod }) {
  return (
    <div className={`rmc-class-member ${classifierClass(m.classifier)}`}>
      {m.visibility ? <span className="rmc-class-member__vis">{m.visibility}</span> : null}
      {m.name}({generics(m.parameters)})
      {m.returnType ? <span className="rmc-class-member__type"> {generics(m.returnType)}</span> : null}
    </div>
  );
}

/** `class.class`: UML class box with annotation, name, attributes and methods. */
export const ClassNode = memo(function ClassNode({ data }: RmcNodeProps) {
  const c = data.node.data as ClassNodeData;
  const classes = c.classes.map((x) => `rmc-class-${x}`).join(' ');
  return (
    <div className={`rmc-class-box ${classes}`} style={boxStyle(c.style)}>
      <div className="rmc-class-box__header">
        {c.annotations.map((a) => (
          <div key={a} className="rmc-class-box__annotation">
            «{a}»
          </div>
        ))}
        <div className="rmc-class-box__name">
          {c.label}
          {c.generic ? `<${generics(c.generic)}>` : ''}
        </div>
      </div>
      {c.attributes.length > 0 || c.methods.length > 0 ? (
        <>
          <div className="rmc-class-box__section">
            {c.attributes.map((a, i) => (
              <Attribute key={i} a={a} />
            ))}
          </div>
          <div className="rmc-class-box__section">
            {c.methods.map((m, i) => (
              <Method key={i} m={m} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
});

/** `class.interface`: lollipop interface (`A --() IName`). */
export const InterfaceNode = memo(function InterfaceNode({ data }: RmcNodeProps) {
  return (
    <div className="rmc-class-interface">
      <span className="rmc-class-interface__circle" />
      <span className="rmc-class-interface__label">{data.node.label}</span>
    </div>
  );
});

/** Small label next to an edge end (cardinality). */
function EndLabel({ at, dir, children }: { at: Point; dir: Point; children: ReactNode }) {
  // 18px along the edge, 10px to its side.
  const x = at.x + dir.x * 18 - dir.y * 10;
  const y = at.y + dir.y * 18 + dir.x * 10;
  return (
    <EdgeLabelRenderer>
      <div className="rmc-edge-end-label nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>
        {children}
      </div>
    </EdgeLabelRenderer>
  );
}

/** `class.relation`: inheritance, composition, aggregation, dependency, association. */
export const ClassRelationEdge = memo(function ClassRelationEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const rel = props.data?.edge.data as ClassRelationData | undefined;
  const label = props.data?.edge.label;
  if (!rel) return null;
  const first = g.points[0];
  const last = g.points[g.points.length - 1];
  return (
    <>
      <BaseEdge
        id={props.id}
        path={g.path}
        className="rmc-edge rmc-class-relation"
        style={rel.line === 'dashed' ? { strokeDasharray: '6 4' } : undefined}
      />
      {rel.fromHead !== 'none' ? <EdgeEndMarker kind={rel.fromHead} at={first} dir={g.sourceDir} /> : null}
      {rel.toHead !== 'none' ? <EdgeEndMarker kind={rel.toHead} at={last} dir={g.targetDir} /> : null}
      {rel.fromCardinality ? <EndLabel at={first} dir={g.sourceDir}>{rel.fromCardinality}</EndLabel> : null}
      {rel.toCardinality ? <EndLabel at={last} dir={g.targetDir}>{rel.toCardinality}</EndLabel> : null}
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

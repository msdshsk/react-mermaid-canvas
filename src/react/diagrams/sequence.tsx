import { memo, type ReactNode } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { BlockData, BoxData, MessageData, ParticipantData, ParticipantKind } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker, type EndMarkerKind } from '../markers';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

const ICON_PROPS = { fill: 'var(--rmc-node-bg)', stroke: 'var(--rmc-text)', strokeWidth: 1.4 } as const;

/** Small UML-ish symbols for non-box participants. */
function ParticipantIcon({ kind }: { kind: ParticipantKind }): ReactNode {
  switch (kind) {
    case 'actor':
      return (
        <svg width="26" height="36" viewBox="0 0 26 36" aria-hidden>
          <circle cx="13" cy="6" r="5" {...ICON_PROPS} />
          <path d="M13 11 V24 M3 16 H23 M13 24 L5 34 M13 24 L21 34" {...ICON_PROPS} fill="none" />
        </svg>
      );
    case 'boundary':
      return (
        <svg width="40" height="28" viewBox="0 0 40 28" aria-hidden>
          <path d="M2 4 V24 M2 14 H12" {...ICON_PROPS} fill="none" />
          <circle cx="25" cy="14" r="11" {...ICON_PROPS} />
        </svg>
      );
    case 'control':
      return (
        <svg width="28" height="30" viewBox="0 0 28 30" aria-hidden>
          <circle cx="14" cy="16" r="11" {...ICON_PROPS} />
          <path d="M16 2 L11 5 L16 8" {...ICON_PROPS} fill="none" />
        </svg>
      );
    case 'entity':
      return (
        <svg width="28" height="30" viewBox="0 0 28 30" aria-hidden>
          <circle cx="14" cy="13" r="11" {...ICON_PROPS} />
          <path d="M3 28 H25" {...ICON_PROPS} fill="none" />
        </svg>
      );
    case 'database':
      return (
        <svg width="34" height="36" viewBox="0 0 34 36" aria-hidden>
          <path d="M2 6 V30 A15 5 0 0 0 32 30 V6" {...ICON_PROPS} />
          <ellipse cx="17" cy="6" rx="15" ry="5" {...ICON_PROPS} />
        </svg>
      );
    case 'collections':
      return (
        <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden>
          <rect x="6" y="2" width="26" height="18" {...ICON_PROPS} />
          <rect x="2" y="6" width="26" height="18" {...ICON_PROPS} />
        </svg>
      );
    case 'queue':
      return (
        <svg width="44" height="24" viewBox="0 0 44 24" aria-hidden>
          <path d="M6 2 H38 A5 10 0 0 1 38 22 H6 A5 10 0 0 1 6 2 Z" {...ICON_PROPS} />
          <path d="M38 2 A5 10 0 0 0 38 22" {...ICON_PROPS} fill="none" />
        </svg>
      );
    default:
      return null;
  }
}

/** `sequence.participant`: header and footer of a lifeline. */
export const ParticipantNode = memo(function ParticipantNode({ data }: RmcNodeProps) {
  const p = data.node.data as ParticipantData;
  if (p.kind === 'participant') return <div className="rmc-seq-participant">{p.label}</div>;
  return (
    <div className="rmc-seq-actor">
      {p.position === 'footer' ? <div className="rmc-seq-actor__label">{p.label}</div> : null}
      <ParticipantIcon kind={p.kind} />
      {p.position === 'header' ? <div className="rmc-seq-actor__label">{p.label}</div> : null}
    </div>
  );
});

/** `sequence.activation`: activation bar on a lifeline. */
export const ActivationNode = memo(function ActivationNode() {
  return <div className="rmc-seq-activation" />;
});

/** `sequence.note` */
export const SequenceNoteNode = memo(function SequenceNoteNode({ data }: RmcNodeProps) {
  return (
    <div className="rmc-seq-note">
      <div className="rmc-seq-note__text">{data.node.label}</div>
    </div>
  );
});

/** `sequence.block`: loop / alt / opt / par / critical / break frame, or a `rect` highlight. */
export const BlockNode = memo(function BlockNode({ data }: RmcNodeProps) {
  const b = data.node.data as BlockData;
  if (b.kind === 'rect') return <div className="rmc-seq-rect" style={{ background: b.label || undefined }} />;
  return (
    <div className="rmc-seq-block">
      <div className="rmc-seq-block__tab">
        <strong>{b.kind}</strong>
        {b.label ? <span className="rmc-seq-block__label">[{b.label}]</span> : null}
      </div>
    </div>
  );
});

/** `sequence.divider`: `else` / `and` / `option` line inside a block. */
export const DividerNode = memo(function DividerNode({ data }: RmcNodeProps) {
  const b = data.node.data as BlockData;
  return <div className="rmc-seq-divider">{b.label ? `[${b.label}]` : ''}</div>;
});

/** `sequence.box`: background grouping participants. */
export const BoxNode = memo(function BoxNode({ data }: RmcNodeProps) {
  const b = data.node.data as BoxData;
  return (
    <div className="rmc-seq-box" style={b.color ? { background: b.color } : undefined}>
      {b.title ? <div className="rmc-seq-box__title">{b.title}</div> : null}
    </div>
  );
});

/** `sequence.destroy`: the cross that ends a destroyed lifeline. */
export const DestroyNode = memo(function DestroyNode() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="rmc-seq-destroy">
      <path d="M2 2 L16 16 M16 2 L2 16" />
    </svg>
  );
});

/** `sequence.lifeline` */
export const LifelineEdge = memo(function LifelineEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  return <BaseEdge id={props.id} path={g.path} className="rmc-seq-lifeline" />;
});

const HEAD: Record<MessageData['head'], EndMarkerKind> = {
  arrow: 'arrow',
  none: 'none',
  cross: 'cross',
  async: 'dependency',
};

/** `sequence.message`: solid / dotted, arrow / open / cross / async heads, autonumber. */
export const MessageEdge = memo(function MessageEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const m = props.data?.edge.data as MessageData | undefined;
  const label = props.data?.edge.label;
  if (!m) return null;
  const first = g.points[0];
  const last = g.points[g.points.length - 1];
  return (
    <>
      <BaseEdge
        id={props.id}
        path={g.path}
        className="rmc-edge rmc-seq-message"
        style={m.dotted ? { strokeDasharray: '4 3' } : undefined}
      />
      <EdgeEndMarker kind={HEAD[m.head]} at={last} dir={g.targetDir} />
      {m.bidirectional ? <EdgeEndMarker kind={HEAD[m.head]} at={first} dir={g.sourceDir} /> : null}
      {m.number !== undefined ? (
        <g className="rmc-seq-number">
          <circle cx={first.x} cy={first.y} r={9} />
          <text x={first.x} y={first.y} dy="0.35em" textAnchor="middle">
            {m.number}
          </text>
        </g>
      ) : null}
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

import { memo, type ReactNode } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { ArchEdgeData, ArchNodeData } from '../../core';
import { EdgeLabel, useEdgeGeometry } from '../edges';
import { EdgeEndMarker } from '../markers';
import { GROUP_HEADER_HEIGHT } from '../nodes';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' } as const;

/** Mermaid's built-in architecture icons, drawn as simple line glyphs. */
const ICONS: Record<string, ReactNode> = {
  database: (
    <>
      <ellipse cx="16" cy="7" rx="11" ry="4" {...P} />
      <path d="M5 7 V25 A11 4 0 0 0 27 25 V7 M5 13 A11 4 0 0 0 27 13 M5 19 A11 4 0 0 0 27 19" {...P} />
    </>
  ),
  server: (
    <>
      <rect x="5" y="4" width="22" height="10" rx="2" {...P} />
      <rect x="5" y="18" width="22" height="10" rx="2" {...P} />
      <path d="M9 9 H11 M9 23 H11" {...P} />
    </>
  ),
  disk: (
    <>
      <rect x="5" y="5" width="22" height="22" rx="3" {...P} />
      <circle cx="16" cy="16" r="6" {...P} />
      <circle cx="16" cy="16" r="1.5" {...P} />
    </>
  ),
  cloud: <path d="M9 24 A6 6 0 0 1 9 12 A8 8 0 0 1 24 11 A6.5 6.5 0 0 1 24 24 Z" {...P} />,
  internet: (
    <>
      <circle cx="16" cy="16" r="11" {...P} />
      <path d="M5 16 H27 M16 5 A16 16 0 0 1 16 27 M16 5 A16 16 0 0 0 16 27" {...P} />
    </>
  ),
};

function ArchIcon({ icon }: { icon?: string }) {
  const glyph = icon ? ICONS[icon] : undefined;
  if (glyph) {
    return (
      <svg className="rmc-arch-icon" width="40" height="40" viewBox="0 0 32 32" aria-hidden>
        {glyph}
      </svg>
    );
  }
  // Iconify names (`logos:aws-s3`) cannot be drawn without the icon pack: show the name.
  return <div className="rmc-arch-icon rmc-arch-icon--unknown">{icon ? icon.split(':').pop() : '?'}</div>;
}

/** `architecture.service`: icon with its title below. */
export const ArchServiceNode = memo(function ArchServiceNode({ data }: RmcNodeProps) {
  const s = data.node.data as ArchNodeData;
  return (
    <div className="rmc-arch-service">
      <ArchIcon icon={s.icon} />
      {s.title ? <div className="rmc-arch-service__title">{s.title}</div> : null}
    </div>
  );
});

/** `architecture.junction`: a small dot where edges meet. */
export const ArchJunctionNode = memo(function ArchJunctionNode() {
  return <div className="rmc-arch-junction" />;
});

/** `architecture.group`: dashed frame with icon and title. */
export const ArchGroupNode = memo(function ArchGroupNode({ data }: RmcNodeProps) {
  const g = data.node.data as ArchNodeData;
  const glyph = g.icon ? ICONS[g.icon] : undefined;
  return (
    <div className="rmc-group rmc-arch-group">
      <div className="rmc-group__title rmc-arch-group__title" style={{ height: GROUP_HEADER_HEIGHT }}>
        {glyph ? (
          <svg width="18" height="18" viewBox="0 0 32 32" aria-hidden>
            {glyph}
          </svg>
        ) : null}
        {g.title ?? data.node.id}
      </div>
    </div>
  );
});

/** `architecture.edge`: plain line, arrows where `<` / `>` were written. */
export const ArchEdge = memo(function ArchEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  const e = props.data?.edge.data as ArchEdgeData | undefined;
  const label = props.data?.edge.label;
  return (
    <>
      <BaseEdge id={props.id} path={g.path} className="rmc-edge rmc-arch-edge" />
      {e?.targetArrow ? <EdgeEndMarker kind="arrow" at={g.points[g.points.length - 1]} dir={g.targetDir} /> : null}
      {e?.sourceArrow ? <EdgeEndMarker kind="arrow" at={g.points[0]} dir={g.sourceDir} /> : null}
      {label ? (
        <EdgeLabel x={g.labelX} y={g.labelY}>
          {label}
        </EdgeLabel>
      ) : null}
    </>
  );
});

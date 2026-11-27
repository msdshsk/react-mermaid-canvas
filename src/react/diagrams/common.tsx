import { memo } from 'react';
import { BaseEdge } from '@xyflow/react';
import type { NoteData } from '../../core';
import { useEdgeGeometry } from '../edges';
import type { RmcEdgeProps, RmcNodeProps } from '../types';

/** Sticky note (`class.note`, `state.note`). */
export const NoteNode = memo(function NoteNode({ data }: RmcNodeProps) {
  const text = (data.node.data as Partial<NoteData>).text ?? data.node.label ?? '';
  return <div className="rmc-note">{text}</div>;
});

/** Dotted connector between a note and what it annotates. */
export const NoteLinkEdge = memo(function NoteLinkEdge(props: RmcEdgeProps) {
  const g = useEdgeGeometry(props);
  return <BaseEdge id={props.id} path={g.path} className="rmc-edge rmc-note-link" style={{ strokeDasharray: '3 3' }} />;
});

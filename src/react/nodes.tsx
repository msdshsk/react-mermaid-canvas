import { memo, type ComponentType } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { RmcNodeProps } from './types';

/** Height reserved for a group's title; shared with the layout. */
export const GROUP_HEADER_HEIGHT = 28;

const HANDLE_STYLE = { top: '50%', left: '50%' } as const;

/**
 * React Flow only draws an edge when both nodes expose a handle. Edges here
 * are drawn from the layout route (or from the node borders once moved), so a
 * single invisible handle pair at the centre is enough. Every node component —
 * built-in or consumer-provided — is wrapped with this.
 */
export function withHandles(Component: ComponentType<RmcNodeProps>): ComponentType<RmcNodeProps> {
  const Wrapped = (props: RmcNodeProps) => (
    <>
      <Component {...props} />
      <Handle type="target" position={Position.Top} className="rmc-handle" style={HANDLE_STYLE} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="rmc-handle" style={HANDLE_STYLE} isConnectable={false} />
    </>
  );
  Wrapped.displayName = `withHandles(${Component.displayName ?? Component.name ?? 'Node'})`;
  return memo(Wrapped);
}

/** Generic node: a box with the node label. */
export const DefaultNode = memo(function DefaultNode({ data }: RmcNodeProps) {
  return <div className="rmc-node">{data.node.label ?? data.node.id}</div>;
});

/**
 * Generic group (subgraph, namespace, boundary, ...). Its size is set by the
 * layout; before that it renders only its title so the title width is measured.
 */
export const GroupNode = memo(function GroupNode({ data }: RmcNodeProps) {
  return (
    <div className="rmc-group">
      <div className="rmc-group__title" style={{ height: GROUP_HEADER_HEIGHT }}>
        {data.node.label ?? data.node.id}
      </div>
    </div>
  );
});

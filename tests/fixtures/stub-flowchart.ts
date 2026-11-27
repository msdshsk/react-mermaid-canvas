import type { CanvasGraph, DiagramDefinition } from '../../src/core';
import { normalizeDirection } from '../../src/core';

/**
 * Minimal line-based `flowchart` definition that exercises the generic
 * pipeline (parse → sanitize → meta → ELK layout) independently of the real
 * flowchart parser. Supports only:
 *   A --> B, A -->|label| B, A[label], subgraph id [title] ... end
 */
interface StubModel {
  direction?: string;
  nodes: Map<string, { label: string; parent?: string }>;
  groups: Map<string, { label: string; parent?: string }>;
  edges: Array<{ source: string; target: string; label?: string }>;
}

const NODE = /^([\p{L}\p{N}_]+)(?:\[([^\]]*)\])?$/u;

export const stubFlowchart: DiagramDefinition<StubModel> = {
  kind: 'flowchart',
  parse(body, ctx) {
    const model: StubModel = {
      direction: ctx.header.rest.split(/\s|;/)[0] || undefined,
      nodes: new Map(),
      groups: new Map(),
      edges: [],
    };
    const stack: string[] = [];
    const ensure = (token: string, line: number) => {
      const m = NODE.exec(token.trim());
      if (!m) {
        ctx.diagnostics.push({ severity: 'warning', code: 'stub.bad-node', message: token, line });
        return undefined;
      }
      const [, id, label] = m;
      if (model.groups.has(id)) return id;
      const existing = model.nodes.get(id);
      if (!existing) model.nodes.set(id, { label: label ?? id, parent: stack[stack.length - 1] });
      else if (label) existing.label = label;
      return id;
    };
    body.split('\n').forEach((raw, i) => {
      const line = i + 1;
      const text = raw.trim();
      if (!text || line === ctx.header.line) return;
      const sub = /^subgraph\s+([\p{L}\p{N}_]+)(?:\s*\[([^\]]*)\])?$/u.exec(text);
      if (sub) {
        model.groups.set(sub[1], { label: sub[2] ?? sub[1], parent: stack[stack.length - 1] });
        stack.push(sub[1]);
        return;
      }
      if (text === 'end') {
        stack.pop();
        return;
      }
      const edge = /^(.+?)\s*-->\s*(?:\|([^|]*)\|\s*)?(.+)$/.exec(text);
      if (edge) {
        const s = ensure(edge[1], line);
        const t = ensure(edge[3], line);
        if (s && t) model.edges.push({ source: s, target: t, label: edge[2] });
        return;
      }
      ensure(text, line);
    });
    return model;
  },
  toGraph(model): CanvasGraph {
    return {
      kind: 'flowchart',
      direction: normalizeDirection(model.direction) ?? 'TB',
      nodes: [
        ...[...model.groups].map(([id, g]) => ({
          id,
          type: 'flowchart.subgraph',
          label: g.label,
          parentId: g.parent,
          isGroup: true,
          data: { label: g.label },
        })),
        ...[...model.nodes].map(([id, n]) => ({
          id,
          type: 'flowchart.node',
          label: n.label,
          parentId: n.parent,
          data: { label: n.label },
        })),
      ],
      edges: model.edges.map((e, i) => ({
        id: `${e.source}->${e.target}#${i}`,
        source: e.source,
        target: e.target,
        type: 'flowchart.link',
        label: e.label,
        data: {},
      })),
    };
  },
};

import { describe, expect, it } from 'vitest';
import { layoutGraph, parseDiagram, type DiagramDefinition, type Size } from '../src/core';
import { stubFlowchart } from './fixtures/stub-flowchart';

const diagrams = [stubFlowchart];

describe('parseDiagram', () => {
  it('produces a sanitised graph with meta attached', () => {
    const parsed = parseDiagram(
      [
        '---',
        'title: 受注フロー',
        '---',
        'flowchart LR',
        '  %% @meta 受注 spec=SPEC-001',
        '  %% @meta Missing spec=X',
        '  subgraph S [販売]',
        '    受注[受注を登録] --> 出荷',
        '  end',
        '  出荷 -->|完了| 請求',
      ].join('\n'),
      { diagrams },
    );
    expect(parsed.status).toBe('ok');
    expect(parsed.title).toBe('受注フロー');
    expect(parsed.graph?.direction).toBe('LR');
    const nodes = parsed.graph!.nodes;
    expect(nodes[0].id).toBe('S'); // parents first
    expect(nodes.find((n) => n.id === '受注')).toMatchObject({ parentId: 'S', meta: { spec: 'SPEC-001' } });
    expect(parsed.diagnostics).toEqual([
      expect.objectContaining({ code: 'meta.unknown-node', line: 6 }),
    ]);
  });

  it.each([
    ['', 'empty'],
    ['%% nothing', 'empty'],
    ['notADiagram', 'unknown'],
    ['pie title x', 'unsupported'],
  ] as const)('%j → %s', (src, status) => {
    expect(parseDiagram(src, { diagrams }).status).toBe(status);
  });

  it('turns a throwing definition into status=error instead of throwing', () => {
    const broken: DiagramDefinition = {
      kind: 'er',
      parse() {
        throw new Error('boom');
      },
      toGraph() {
        throw new Error('unreachable');
      },
    };
    const parsed = parseDiagram('erDiagram', { diagrams: [broken] });
    expect(parsed.status).toBe('error');
    expect(parsed.diagnostics).toContainEqual(expect.objectContaining({ code: 'diagram.parse-failed', message: 'boom' }));
  });
});

describe('layoutGraph (ELK)', () => {
  const src = [
    'flowchart TB',
    '  subgraph Outer [外側]',
    '    subgraph Inner [内側]',
    '      A --> B',
    '    end',
    '    C',
    '  end',
    '  B -->|ラベル| C',
    '  C --> D',
    '  D --> A',
  ].join('\n');

  async function run() {
    const parsed = parseDiagram(src, { diagrams });
    const graph = parsed.graph!;
    const nodeSizes = new Map<string, Size>(
      graph.nodes.map((n) => [n.id, n.isGroup ? { width: 60, height: 20 } : { width: 120, height: 40 }]),
    );
    const edgeLabelSizes = new Map<string, Size>(
      graph.edges.filter((e) => e.label).map((e) => [e.id, { width: 50, height: 18 }]),
    );
    const result = await layoutGraph({ graph, nodeSizes, edgeLabelSizes }, parsed.definition?.layout);
    return { graph, result };
  }

  it('positions children relative to their parent and keeps them inside it', async () => {
    const { result } = await run();
    const outer = result.nodes.get('Outer')!;
    const inner = result.nodes.get('Inner')!;
    const a = result.nodes.get('A')!;
    expect(inner.absX).toBeCloseTo(outer.absX + inner.x);
    expect(a.absY).toBeCloseTo(inner.absY + a.y);
    expect(a.absX).toBeGreaterThanOrEqual(inner.absX);
    expect(a.absX + a.width).toBeLessThanOrEqual(inner.absX + inner.width);
    expect(a.absY + a.height).toBeLessThanOrEqual(inner.absY + inner.height);
    expect(inner.absY + inner.height).toBeLessThanOrEqual(outer.absY + outer.height);
  });

  it('returns absolute edge routes that start and end on the node borders', async () => {
    const { graph, result } = await run();
    for (const e of graph.edges) {
      const route = result.edges.get(e.id);
      expect(route, e.id).toBeDefined();
      const s = result.nodes.get(e.source)!;
      const t = result.nodes.get(e.target)!;
      const first = route!.points[0];
      const last = route!.points[route!.points.length - 1];
      expect(onBorder(first, s), `${e.id} start ${JSON.stringify(first)} vs ${JSON.stringify(s)}`).toBe(true);
      expect(onBorder(last, t), `${e.id} end ${JSON.stringify(last)} vs ${JSON.stringify(t)}`).toBe(true);
    }
  });

  it('places edge labels in absolute coordinates near the route', async () => {
    const { graph, result } = await run();
    const labelled = graph.edges.find((e) => e.label)!;
    const route = result.edges.get(labelled.id)!;
    expect(route.label).toBeDefined();
    const xs = route.points.map((p) => p.x);
    const ys = route.points.map((p) => p.y);
    const cx = route.label!.x + route.label!.width / 2;
    const cy = route.label!.y + route.label!.height / 2;
    expect(cx).toBeGreaterThan(Math.min(...xs) - 60);
    expect(cx).toBeLessThan(Math.max(...xs) + 60);
    expect(cy).toBeGreaterThan(Math.min(...ys) - 60);
    expect(cy).toBeLessThan(Math.max(...ys) + 60);
  });
});

function onBorder(p: { x: number; y: number }, n: { absX: number; absY: number; width: number; height: number }) {
  const eps = 1.5;
  const insideX = p.x >= n.absX - eps && p.x <= n.absX + n.width + eps;
  const insideY = p.y >= n.absY - eps && p.y <= n.absY + n.height + eps;
  const onVertical = Math.abs(p.x - n.absX) < eps || Math.abs(p.x - (n.absX + n.width)) < eps;
  const onHorizontal = Math.abs(p.y - n.absY) < eps || Math.abs(p.y - (n.absY + n.height)) < eps;
  return insideX && insideY && (onVertical || onHorizontal);
}

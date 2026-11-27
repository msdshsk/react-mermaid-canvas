import { describe, expect, it } from 'vitest';
import {
  architectureDiagram,
  layoutGraph,
  mindmapDiagram,
  parseDiagram,
  sequenceDiagram,
  type DiagramDefinition,
  type LayoutResult,
  type Size,
} from '../src/core';

async function layout(src: string, def: DiagramDefinition<any>, sizeOf: (id: string) => Size = () => ({ width: 80, height: 32 })) {
  const parsed = parseDiagram(src, { diagrams: [def] });
  expect(parsed.status).toBe('ok');
  const graph = parsed.graph!;
  const nodeSizes = new Map(graph.nodes.map((n) => [n.id, sizeOf(n.id)]));
  const edgeLabelSizes = new Map(graph.edges.filter((e) => e.label).map((e) => [e.id, { width: e.label!.length * 7, height: 16 }]));
  const result = await layoutGraph({ graph, nodeSizes, edgeLabelSizes }, def.layout);
  return { parsed, graph, result };
}

const node = (r: LayoutResult, id: string) => {
  const n = r.nodes.get(id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};

describe('sequence layout', () => {
  const src = `sequenceDiagram
    participant A
    participant B
    participant C
    A->>B: first message with a long label
    activate B
    B->>B: self
    loop every minute
      B->>C: ping
      Note right of C: note
    end
    deactivate B
    create participant D
    C->>D: make
    destroy D
    D-->>A: bye`;

  it('places participants left to right and rows top to bottom', async () => {
    const { result } = await layout(src, sequenceDiagram);
    const [a, b, c] = ['A', 'B', 'C'].map((id) => node(result, id));
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    // Ids share one counter: msg0, act1, msg2, block3, msg4, note5, msg6, msg7.
    const ys = ['msg0', 'msg2', 'msg4', 'msg6', 'msg7'].map((id) => result.edges.get(id)!.points[0].y);
    expect([...ys].sort((p, q) => p - q)).toEqual(ys);
  });

  it('makes room for message labels between columns', async () => {
    const { result } = await layout(src, sequenceDiagram);
    const label = result.edges.get('msg0')!.label!;
    const route = result.edges.get('msg0')!.points;
    expect(label.width).toBeLessThanOrEqual(Math.abs(route[1].x - route[0].x));
  });

  it('draws self messages as a loop and activation bars around them', async () => {
    const { result } = await layout(src, sequenceDiagram);
    const self = result.edges.get('msg2')!.points;
    expect(self).toHaveLength(4);
    const bar = node(result, 'act1');
    expect(bar.width).toBe(10);
    expect(bar.y).toBeLessThanOrEqual(self[0].y);
    expect(bar.y + bar.height).toBeGreaterThanOrEqual(result.edges.get('msg4')!.points[0].y);
  });

  it('wraps block contents, including notes', async () => {
    const { result } = await layout(src, sequenceDiagram);
    const block = node(result, 'block3');
    const note = node(result, 'note5');
    const ping = result.edges.get('msg4')!.points;
    expect(block.y).toBeLessThan(ping[0].y);
    expect(block.y + block.height).toBeGreaterThan(note.y + note.height);
    expect(block.x + block.width).toBeGreaterThanOrEqual(note.x + note.width);
  });

  it('creates participants on their message line and ends destroyed lifelines with a cross', async () => {
    const { result } = await layout(src, sequenceDiagram);
    const make = result.edges.get('msg6')!.points;
    const d = node(result, 'D');
    expect(d.y).toBeLessThan(make[0].y);
    expect(d.y + d.height).toBeGreaterThan(make[0].y);
    const cross = node(result, 'D::destroy');
    // The cross sits just below the last message of the destroyed participant.
    expect(cross.y + 9).toBeCloseTo(result.edges.get('msg7')!.points[0].y + 16, 0);
    expect(result.nodes.has('D::footer')).toBe(false);
  });
});

describe('sequence autonumber', () => {
  it('starts at 1 by default and honours start / step', () => {
    const numbers = (src: string) =>
      (parseDiagram(src, { diagrams: [sequenceDiagram] }).model as { events: Array<{ type: string; number?: number }> }).events
        .filter((e) => e.type === 'message')
        .map((e) => e.number);
    expect(numbers('sequenceDiagram\n autonumber\n A->>B: a\n B->>A: b')).toEqual([1, 2]);
    expect(numbers('sequenceDiagram\n autonumber 10 5\n A->>B: a\n B->>A: b\n autonumber off\n A->>B: c')).toEqual([10, 15, undefined]);
  });
});

describe('mindmap layout', () => {
  it('puts branches on both sides of the root without overlaps', async () => {
    const { result } = await layout(
      'mindmap\n root\n  a\n   a1\n   a2\n  b\n   b1\n  c\n  d',
      mindmapDiagram,
    );
    const root = node(result, 'root');
    const rootCx = root.x + root.width / 2;
    const sides = ['a', 'b', 'c', 'd'].map((id) => Math.sign(node(result, id).x + 40 - rootCx));
    expect(sides).toContain(1);
    expect(sides).toContain(-1);
    const boxes = [...result.nodes.values()];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const p = boxes[i];
        const q = boxes[j];
        const overlap = p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
        expect(overlap, `${p.id} / ${q.id}`).toBe(false);
      }
    }
  });
});

describe('architecture ports', () => {
  it('attaches edges to the requested sides', async () => {
    const { result } = await layout(
      'architecture-beta\n service a(server)[A]\n service b(database)[B]\n a:R --> L:b\n a:B -- T:b',
      architectureDiagram,
    );
    const a = node(result, 'a');
    const b = node(result, 'b');
    // Ports are 1px wide, so allow 1.5px.
    const near = (p: number, q: number) => expect(Math.abs(p - q)).toBeLessThanOrEqual(1.5);
    const rl = result.edges.get('a:R-L:b#0')!.points;
    near(rl[0].x, a.absX + a.width);
    near(rl[rl.length - 1].x, b.absX);
    const bt = result.edges.get('a:B-T:b#1')!.points;
    near(bt[0].y, a.absY + a.height);
    near(bt[bt.length - 1].y, b.absY);
  });
});

import { describe, expect, it } from 'vitest';
import { builtInDiagrams, layoutGraph, parseDiagram, type LayoutResult, type Size } from '../src/core';

/** A 17-step business flow over five lanes, with a decision and two loops. */
export const BUSINESS_FLOW = (dir: string, header = 'flowchart') => `---
config:
  layout: swimlanes
---
${header} ${dir}
  subgraph author["著者"]
    s1["書誌を入力"] --> s2["PDF を入稿"]
    s9["修正版を入稿"]
  end
  subgraph system["システム"]
    s3["受付番号を発行"]
    s10["差分を記録"]
    s16["公開ページを生成"]
  end
  subgraph batch["バッチ"]
    s4["PDF を検証"] --> s5{"形式 OK?"}
    s11["再検証"]
  end
  subgraph admin["管理者"]
    s6["内容を確認"] --> s7{"受理?"}
    s12["差戻理由を記入"]
    s13["最終承認"]
  end
  subgraph ext["外部"]
    s8["DOI を申請"]
    s14["DOI を受領"]
    s15["索引サービスへ登録"]
    s17["完了を通知"]
  end
  s2 --> s3 --> s4
  s5 -- "OK" --> s6
  s5 -- "NG" --> s12
  s7 -- "受理" --> s13
  s7 -- "差戻" --> s12
  s12 --> s9 --> s10 --> s11 --> s5
  s13 --> s8 --> s14 --> s15 --> s16 --> s17
  classDef warn fill:#fff7ed,stroke:#ea580c
  class s12 warn`;

async function layout(src: string) {
  const parsed = parseDiagram(src, { diagrams: builtInDiagrams });
  expect(parsed.status).toBe('ok');
  expect(parsed.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  const graph = parsed.graph!;
  const nodeSizes = new Map<string, Size>(graph.nodes.map((n) => [n.id, { width: 110 + (n.label?.length ?? 0) * 4, height: 40 }]));
  const edgeLabelSizes = new Map(graph.edges.filter((e) => e.label).map((e) => [e.id, { width: e.label!.length * 13 + 12, height: 18 }]));
  const result = await layoutGraph({ graph, nodeSizes, edgeLabelSizes }, parsed.definition!.layout);
  return { parsed, graph, result };
}

const LANES = ['author', 'system', 'batch', 'admin', 'ext'];
const MEMBERS: Record<string, string[]> = {
  author: ['s1', 's2', 's9'],
  system: ['s3', 's10', 's16'],
  batch: ['s4', 's5', 's11'],
  admin: ['s6', 's7', 's12', 's13'],
  ext: ['s8', 's14', 's15', 's17'],
};

function checkLayout(result: LayoutResult, vertical: boolean) {
  const n = (id: string) => result.nodes.get(id)!;
  const cross = (id: string) => (vertical ? [n(id).x, n(id).x + n(id).width] : [n(id).y, n(id).y + n(id).height]);
  const flow = (id: string) => (vertical ? [n(id).y, n(id).y + n(id).height] : [n(id).x, n(id).x + n(id).width]);

  // Lanes: side by side without overlap, all spanning the same flow extent.
  const laneCross = LANES.map(cross);
  for (let i = 1; i < laneCross.length; i++) expect(laneCross[i][0]).toBeGreaterThanOrEqual(laneCross[i - 1][1] - 0.5);
  const laneFlows = LANES.map(flow);
  for (const f of laneFlows) expect(f).toEqual(laneFlows[0]);

  // Nodes: inside their lane's band, after the lane header.
  for (const lane of LANES) {
    const [l0, l1] = cross(lane);
    const [f0] = flow(lane);
    for (const id of MEMBERS[lane]) {
      const [c0, c1] = cross(id);
      expect(c0, `${id} in ${lane}`).toBeGreaterThanOrEqual(l0);
      expect(c1, `${id} in ${lane}`).toBeLessThanOrEqual(l1);
      expect(flow(id)[0], `${id} below header`).toBeGreaterThan(f0 + 30);
    }
  }

  // No edge segment runs through a node (touching the border at its own ends is fine).
  const flowNodes = Object.values(MEMBERS).flat();
  for (const e of result.edges.values()) {
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1];
      const b = e.points[i];
      for (const id of flowNodes) {
        const r = n(id);
        const x0 = Math.min(a.x, b.x);
        const x1 = Math.max(a.x, b.x);
        const y0 = Math.min(a.y, b.y);
        const y1 = Math.max(a.y, b.y);
        const hit = x0 < r.x + r.width - 1 && x1 > r.x + 1 && y0 < r.y + r.height - 1 && y1 > r.y + 1;
        expect(hit, `${e.id} segment ${i} crosses ${id}`).toBe(false);
      }
    }
    // Orthogonal routes only.
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1];
      const b = e.points[i];
      expect(Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01, `${e.id} segment ${i} is orthogonal`).toBe(true);
    }
  }

  // Labels do not overlap nodes.
  for (const e of result.edges.values()) {
    if (!e.label) continue;
    for (const id of flowNodes) {
      const r = n(id);
      const l = e.label;
      const overlap = l.x < r.x + r.width && r.x < l.x + l.width && l.y < r.y + r.height && r.y < l.y + l.height;
      expect(overlap, `label of ${e.id} overlaps ${id}`).toBe(false);
    }
  }
}

describe('swimlane layout', () => {
  it('lays out a 17-step TB flow in columns without edges crossing nodes', async () => {
    const { result, graph } = await layout(BUSINESS_FLOW('TB'));
    expect(graph.nodes.filter((x) => x.type === 'flowchart.lane').map((x) => x.id)).toEqual(LANES);
    checkLayout(result, true);
    // Flow goes down: each step below the previous along the main path.
    const y = (id: string) => result.nodes.get(id)!.y;
    for (const [a, b] of [['s1', 's2'], ['s2', 's3'], ['s3', 's4'], ['s13', 's8'], ['s16', 's17']]) expect(y(a)).toBeLessThan(y(b));
  });

  it('lays out the same flow LR in rows', async () => {
    const { result } = await layout(BUSINESS_FLOW('LR'));
    checkLayout(result, false);
    const x = (id: string) => result.nodes.get(id)!.x;
    expect(x('s1')).toBeLessThan(x('s2'));
    expect(x('s16')).toBeLessThan(x('s17'));
  });

  it('aligns ranks across lanes', async () => {
    const { result } = await layout('---\nconfig:\n  layout: swimlanes\n---\nflowchart TB\n subgraph a\n  A1 --> A2\n end\n subgraph b\n  B1 --> B2\n end\n A1 --> B1');
    const cy = (id: string) => result.nodes.get(id)!.y + result.nodes.get(id)!.height / 2;
    // A1 → B1 makes B1 rank 1, the same rank as A2.
    expect(cy('B1')).toBeCloseTo(cy('A2'), 5);
  });

  it('routes loops back through the lane gutters', async () => {
    const { result } = await layout(BUSINESS_FLOW('TB'));
    const loop = [...result.edges.values()].find((e) => e.source === 's11' && e.target === 's5')!;
    expect(loop.points.length).toBeGreaterThanOrEqual(4);
    const s11 = result.nodes.get('s11')!;
    // Leaves sideways (from the end side of the node), not downwards.
    expect(loop.points[0].x).toBeCloseTo(s11.x + s11.width, 5);
  });

  it('accepts the swimlane-beta header and mirrors BT', async () => {
    const tb = await layout(BUSINESS_FLOW('TB', 'swimlane-beta'));
    expect(tb.graph.data).toHaveProperty('swimlanes');
    const bt = await layout(BUSINESS_FLOW('BT'));
    const y = (id: string) => bt.result.nodes.get(id)!.y;
    expect(y('s1')).toBeGreaterThan(y('s2'));
    // Lane headers stay at the top.
    expect(bt.result.nodes.get('author')!.y).toBe(0);
    expect(y('s2')).toBeGreaterThan(36);
  });

  it('treats a top-level subgraph that contains subgraphs as a pool', async () => {
    const { graph, result } = await layout(
      '---\nconfig:\n  layout: swimlanes\n---\nflowchart LR\n subgraph co["会社"]\n  subgraph sales["営業"]\n   x --> y\n  end\n  subgraph acc["経理"]\n   z\n  end\n end\n y --> z',
    );
    expect(graph.nodes.filter((n) => n.type === 'flowchart.pool').map((n) => n.id)).toEqual(['co']);
    expect(graph.nodes.filter((n) => n.type === 'flowchart.lane').map((n) => n.id)).toEqual(['sales', 'acc']);
    const pool = result.nodes.get('co')!;
    const acc = result.nodes.get('acc')!;
    expect(pool.y + pool.height).toBeGreaterThanOrEqual(acc.y + acc.height - 0.5);
  });

  it('marks lanes, pools and sequence backgrounds as non-interactive (the canvas pans over them)', () => {
    const lanes = parseDiagram(BUSINESS_FLOW('TB'), { diagrams: builtInDiagrams }).graph!;
    for (const n of lanes.nodes.filter((x) => x.type === 'flowchart.lane' || x.type === 'flowchart.pool')) {
      expect(n.interactive, n.id).toBe(false);
    }
    expect(lanes.nodes.filter((x) => x.type === 'flowchart.node').every((n) => n.interactive !== false)).toBe(true);

    const seq = parseDiagram('sequenceDiagram\n box 社内\n  participant A\n end\n loop x\n  A->>B: m\n else\n  B->>A: n\n end', {
      diagrams: builtInDiagrams,
    }).graph!;
    const backgrounds = seq.nodes.filter((n) => ['sequence.box', 'sequence.block', 'sequence.divider'].includes(n.type));
    expect(backgrounds.length).toBeGreaterThan(0);
    expect(backgrounds.every((n) => n.interactive === false)).toBe(true);
    expect(seq.nodes.filter((n) => n.type === 'sequence.participant').every((n) => n.interactive !== false)).toBe(true);
  });

  it('keeps plain flowcharts on ELK', async () => {
    const parsed = parseDiagram('flowchart TB\n subgraph a\n  A --> B\n end', { diagrams: builtInDiagrams });
    expect(parsed.graph!.data).toBeUndefined();
    expect(parsed.graph!.nodes.find((n) => n.id === 'A')?.parentId).toBe('a');
  });
});

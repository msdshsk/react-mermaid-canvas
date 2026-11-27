import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../core';
import { flowchartDiagram, type FlowModel } from './index';
import { parseLinkToken } from './parser';

function parse(src: string) {
  const parsed = parseDiagram(src, { diagrams: [flowchartDiagram] });
  return { parsed, model: parsed.model as FlowModel, codes: parsed.diagnostics.map((d) => d.code) };
}

describe('flowchart links', () => {
  it.each([
    ['-->', { start: 'none', end: 'arrow', stroke: 'normal', length: 1 }],
    ['--->', { start: 'none', end: 'arrow', stroke: 'normal', length: 2 }],
    ['---', { start: 'none', end: 'none', stroke: 'normal', length: 1 }],
    ['-.->', { start: 'none', end: 'arrow', stroke: 'dotted', length: 1 }],
    ['-..->', { start: 'none', end: 'arrow', stroke: 'dotted', length: 2 }],
    ['-.-', { start: 'none', end: 'none', stroke: 'dotted', length: 1 }],
    ['==>', { start: 'none', end: 'arrow', stroke: 'thick', length: 1 }],
    ['===', { start: 'none', end: 'none', stroke: 'thick', length: 1 }],
    ['~~~', { start: 'none', end: 'none', stroke: 'invisible' }],
    ['--o', { end: 'circle' }],
    ['--x', { end: 'cross' }],
    ['<-->', { start: 'arrow', end: 'arrow' }],
    ['o--o', { start: 'circle', end: 'circle' }],
    ['x--x', { start: 'cross', end: 'cross' }],
  ])('%s', (raw, expected) => {
    expect(parseLinkToken(raw)).toMatchObject(expected);
  });

  it('reads text forms', () => {
    expect(parseLinkToken('-- text -->')).toMatchObject({ end: 'arrow', stroke: 'normal', text: { text: 'text' } });
    expect(parseLinkToken('-. dotted .->')).toMatchObject({ stroke: 'dotted', text: { text: 'dotted' } });
    expect(parseLinkToken('== thick ==>')).toMatchObject({ stroke: 'thick', text: { text: 'thick' } });
    expect(parseLinkToken('-- "q -- t" ---')).toMatchObject({ end: 'none', text: { text: 'q -- t' } });
  });
});

describe('flowchart parser', () => {
  it('reads shapes, labels and unicode ids', () => {
    const { model, codes } = parse(String.raw`flowchart TB
      A["quoted ; text"] --> B(round) --> C([stadium]) --> D[[sub]] --> E[(cyl)]
      F((circle)) --> G>asym] --> H{diamond} --> I{{hex}} --> J[/para/]
      K[\alt\] --> L[/trap\] --> M[\trapalt/] --> N(((dbl)))
      受注[受注を<br>登録] --> 出荷
      O@{ shape: diam, label: "決定" } --> P@{ shape: nope }`);
    expect(codes).toEqual(['flowchart.unsupported-shape']);
    const shapes = Object.fromEntries(model.nodes.map((n) => [n.id, [n.shape, n.label]]));
    expect(shapes).toMatchObject({
      A: ['rect', 'quoted ; text'],
      B: ['round', 'round'],
      C: ['stadium', 'stadium'],
      D: ['subroutine', 'sub'],
      E: ['cylinder', 'cyl'],
      F: ['circle', 'circle'],
      G: ['asymmetric', 'asym'],
      H: ['diamond', 'diamond'],
      I: ['hexagon', 'hex'],
      J: ['lean-right', 'para'],
      K: ['lean-left', 'alt'],
      L: ['trapezoid', 'trap'],
      M: ['inv-trapezoid', 'trapalt'],
      N: ['double-circle', 'dbl'],
      受注: ['rect', '受注を\n登録'],
      出荷: ['rect', '出荷'],
      O: ['diamond', '決定'],
      P: ['rect', 'P'],
    });
  });

  it('expands chains and & groups, with Mermaid-style edge ids', () => {
    const { model } = parse('flowchart TB\n A & B --> C & D --> E\n A --> C');
    // Mermaid numbers the second A→C link `_2`, not `_1`.
    expect(model.links.map((l) => l.id)).toEqual(['L_A_C_0', 'L_A_D_0', 'L_B_C_0', 'L_B_D_0', 'L_C_E_0', 'L_D_E_0', 'L_A_C_2']);
  });

  it('reads link labels, edge ids, semicolons and the header line', () => {
    const { model } = parse('graph LR;A-->|pipe|B;B-- "text" -->C\n C e1@==> D\n e1@{ animate: true }');
    expect(model.direction).toBe('LR');
    expect(model.links.map((l) => [l.id, l.label, l.stroke, l.animate])).toEqual([
      ['L_A_B_0', 'pipe', 'normal', undefined],
      ['L_B_C_0', 'text', 'normal', undefined],
      ['e1', undefined, 'thick', true],
    ]);
  });

  it('assigns subgraph membership like Mermaid (first to close wins)', () => {
    const { model, parsed } = parse(`flowchart TB
      X --> A
      subgraph outer [外側]
        subgraph inner
          direction LR
          A --> B
        end
        B --> C
      end
      subgraph "quoted title"
        D
      end
      inner --> D`);
    const byId = Object.fromEntries(model.subgraphs.map((s) => [s.id, s]));
    expect(byId.inner.members.sort()).toEqual(['A', 'B']);
    expect(byId.inner.direction).toBe('LR');
    expect(byId.outer.members.sort()).toEqual(['C', 'inner']);
    expect(byId.subGraph2).toMatchObject({ title: 'quoted title', members: ['D'] });
    expect(model.nodes.map((n) => n.id)).not.toContain('inner');
    const g = parsed.graph!;
    expect(g.nodes.find((n) => n.id === 'A')?.parentId).toBe('inner');
    expect(g.nodes.find((n) => n.id === 'inner')?.parentId).toBe('outer');
    expect(g.edges.find((e) => e.source === 'inner')?.target).toBe('D');
  });

  it('applies classDef / class / ::: / style / linkStyle', () => {
    const { parsed, codes } = parse(`flowchart TB
      A:::hot --> B
      B --> C
      classDef hot fill:#f99,stroke:#900
      classDef default color:#123
      class B,C cold
      classDef cold fill:#99f
      style C fill:#ff0
      linkStyle 1 stroke:#f00,stroke-width:3px
      linkStyle default stroke-dasharray:4
      click A callback`);
    expect(codes).toEqual(['flowchart.click-ignored']);
    const data = (id: string) => parsed.graph!.nodes.find((n) => n.id === id)!.data;
    expect(data('A')).toMatchObject({ classes: ['hot'], style: { fill: '#f99', stroke: '#900', color: '#123' } });
    expect(data('C')).toMatchObject({ classes: ['cold'], style: { fill: '#ff0', color: '#123' } });
    const edges = parsed.graph!.edges.map((e) => (e.data as { style: object }).style);
    expect(edges).toEqual([{ 'stroke-dasharray': '4' }, { stroke: '#f00', 'stroke-width': '3px', 'stroke-dasharray': '4' }]);
  });

  it('skips broken statements and reports them with positions', () => {
    const { model, parsed } = parse('flowchart TB\n A --> B\n C -- oops\n D --> E\n end');
    expect(model.links.map((l) => l.id)).toEqual(['L_A_B_0', 'L_D_E_0']);
    expect(parsed.diagnostics.map((d) => [d.code, d.line])).toEqual([
      ['flowchart.syntax', 3],
      ['flowchart.unmatched-end', 5],
    ]);
  });

  it('closes unclosed subgraphs with a warning', () => {
    const { model, codes } = parse('flowchart TB\n subgraph S\n A');
    expect(model.subgraphs[0].members).toEqual(['A']);
    expect(codes).toEqual(['flowchart.unclosed-subgraph']);
  });

  it('keeps markdown labels', () => {
    const { model } = parse('flowchart TB\n A["`**太字** text`"] -- "`*it*`" --> B');
    expect(model.nodes[0]).toMatchObject({ label: '**太字** text', markdown: true });
    expect(model.links[0]).toMatchObject({ label: '*it*', markdown: true });
  });
});

import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../core';
import { stateDiagram, type StateModel } from './index';

function parse(src: string) {
  const parsed = parseDiagram(src, { diagrams: [stateDiagram] });
  return { parsed, model: parsed.model as StateModel, codes: parsed.diagnostics.map((d) => d.code) };
}

const byId = (m: StateModel) => Object.fromEntries(m.states.map((s) => [s.id, s]));

describe('state parser', () => {
  it('creates start/end pseudo states per scope', () => {
    const { model } = parse(`stateDiagram-v2
      [*] --> Still
      Still --> [*]
      state Comp {
        [*] --> Inner
        Inner --> [*]
      }`);
    const s = byId(model);
    expect(s.root_start.kind).toBe('start');
    expect(s.root_end.kind).toBe('end');
    expect(s.Comp_start).toMatchObject({ kind: 'start', parent: 'Comp' });
    expect(s.Inner.parent).toBe('Comp');
    expect(model.transitions.map((t) => [t.source, t.target])).toEqual([
      ['root_start', 'Still'],
      ['Still', 'root_end'],
      ['Comp_start', 'Inner'],
      ['Inner', 'Comp_end'],
    ]);
  });

  it('derives titles and descriptions like Mermaid', () => {
    const { model } = parse(`stateDiagram-v2
      state "長い説明" as Long
      Long : line1
      Long : line2
      s2 : desc only
      s3 : d1
      s3 : d2
      plain`);
    const s = byId(model);
    expect(s.Long).toMatchObject({ label: '長い説明', descriptions: ['line1', 'line2'] });
    expect(s.s2).toMatchObject({ label: 'desc only', descriptions: [] });
    expect(s.s3).toMatchObject({ label: 'd1', descriptions: ['d2'] });
    expect(s.plain).toMatchObject({ label: 'plain', descriptions: [] });
  });

  it('reads fork / join / choice, transition labels and :::classes', () => {
    const { model } = parse(`stateDiagram-v2
      state f <<fork>>
      state j <<join>>
      state c <<choice>>
      A:::hot --> f : 開始
      classDef hot fill:#f00
      class j,c hot`);
    const s = byId(model);
    expect([s.f.kind, s.j.kind, s.c.kind]).toEqual(['fork', 'join', 'choice']);
    expect(s.A.classes).toEqual(['hot']);
    expect(s.j.classes).toEqual(['hot']);
    expect(model.transitions[0].label).toBe('開始');
  });

  it('claims states for the composite that mentions them, including nested ones', () => {
    const { model } = parse(`stateDiagram-v2
      X --> B
      state A {
        B --> C
        state D {
          E
        }
      }`);
    const s = byId(model);
    expect([s.B.parent, s.C.parent, s.D.parent, s.E.parent, s.X.parent]).toEqual(['A', 'A', 'A', 'D', undefined]);
  });

  it('splits concurrent regions on --', () => {
    const { model, parsed } = parse(`stateDiagram-v2
      state Conc {
        [*] --> C1
        --
        [*] --> C2
        --
        C3
      }`);
    const s = byId(model);
    expect([s.Conc_region0.parent, s.Conc_region1.parent, s.Conc_region2.parent]).toEqual(['Conc', 'Conc', 'Conc']);
    expect([s.C1.parent, s.C2.parent, s.C3.parent]).toEqual(['Conc_region0', 'Conc_region1', 'Conc_region2']);
    expect(s.Conc_start.parent).toBe('Conc_region0');
    expect(s.Conc_region1_start.parent).toBe('Conc_region1');
    expect(parsed.graph!.nodes.find((n) => n.id === 'Conc_region1')?.isGroup).toBe(true);
  });

  it('reads single and multi-line notes', () => {
    const { model, parsed } = parse(`stateDiagram-v2
      A --> B
      note right of A : 右
      note left of B
        複数
        行
      end note
      B --> C`);
    const notes = model.states.filter((s) => s.kind === 'note');
    expect(notes.map((n) => n.label)).toEqual(['右', '複数\n行']);
    expect(model.noteLinks).toEqual([
      { note: 'note-0', state: 'A', position: 'right' },
      { note: 'note-1', state: 'B', position: 'left' },
    ]);
    expect(model.transitions).toHaveLength(2);
    expect(parsed.graph!.edges.filter((e) => e.type === 'state.note-link')).toHaveLength(2);
  });

  it('reports bad lines and unclosed blocks', () => {
    const { model, codes } = parse('stateDiagram-v2\n A --> B\n A -> C\n state X {\n  Y');
    expect(model.transitions).toHaveLength(1);
    expect(codes).toEqual(['state.syntax', 'state.unclosed-composite']);
  });

  it('reads direction', () => {
    expect(parse('stateDiagram-v2\n direction LR\n A --> B').model.direction).toBe('LR');
  });
});

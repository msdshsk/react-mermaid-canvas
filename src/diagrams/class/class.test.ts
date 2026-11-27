import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../core';
import { classDiagram, type ClassModel } from './index';
import { parseMember } from './parser';

function parse(src: string) {
  const parsed = parseDiagram(src, { diagrams: [classDiagram] });
  return { parsed, model: parsed.model as ClassModel, codes: parsed.diagnostics.map((d) => d.code) };
}

describe('class members', () => {
  it.each([
    ['+String name', { visibility: '+', text: 'String name' }],
    ['-int age$', { visibility: '-', text: 'int age', classifier: '$' }],
    ['#List~int~ ids', { visibility: '#', text: 'List~int~ ids' }],
    ['field', { text: 'field' }],
    ['+eat(food) bool*', { visibility: '+', name: 'eat', parameters: 'food', returnType: 'bool', classifier: '*' }],
    ['+get(int i)$ T', { visibility: '+', name: 'get', parameters: 'int i', returnType: 'T', classifier: '$' }],
    ['method()', { name: 'method', parameters: '' }],
  ])('%s', (raw, expected) => {
    expect(parseMember(raw)).toMatchObject(expected);
  });
});

describe('class parser', () => {
  it('reads class blocks, generics, labels, annotations and members', () => {
    const { model, codes } = parse(`classDiagram
      class Animal~T~ {
        <<interface>>
        +String name
        +eat(food) bool
      }
      Animal : +move(int dist) void
      class 注文["注文 Order"]
      class \`Weird Name\`
      <<abstract>> 注文`);
    expect(codes).toEqual([]);
    const byId = Object.fromEntries(model.classes.map((c) => [c.id, c]));
    expect(byId.Animal).toMatchObject({ generic: 'T', annotations: ['interface'] });
    expect(byId.Animal.attributes).toHaveLength(1);
    expect(byId.Animal.methods.map((m) => m.name)).toEqual(['eat', 'move']);
    expect(byId['注文']).toMatchObject({ label: '注文 Order', annotations: ['abstract'] });
    expect(byId['Weird Name']).toBeDefined();
  });

  it('reads every relation kind, cardinalities and labels', () => {
    const { model } = parse(`classDiagram
      Animal <|-- Dog : extends
      Dog "1" *-- "many" Leg : has
      Dog o-- Tail
      A --> B
      C -- D
      E ..> F
      G ..|> H
      I .. J
      K <|--|> L`);
    expect(model.relations.map((r) => [r.id, r.fromHead, r.toHead, r.line, r.label, r.fromCardinality, r.toCardinality])).toEqual([
      ['id_Animal_Dog_1', 'extension', 'none', 'solid', 'extends', undefined, undefined],
      ['id_Dog_Leg_2', 'composition', 'none', 'solid', 'has', '1', 'many'],
      ['id_Dog_Tail_3', 'aggregation', 'none', 'solid', undefined, undefined, undefined],
      ['id_A_B_4', 'none', 'dependency', 'solid', undefined, undefined, undefined],
      ['id_C_D_5', 'none', 'none', 'solid', undefined, undefined, undefined],
      ['id_E_F_6', 'none', 'dependency', 'dashed', undefined, undefined, undefined],
      ['id_G_H_7', 'none', 'extension', 'dashed', undefined, undefined, undefined],
      ['id_I_J_8', 'none', 'none', 'dashed', undefined, undefined, undefined],
      ['id_K_L_9', 'extension', 'extension', 'solid', undefined, undefined, undefined],
    ]);
  });

  it('turns lollipops into interface nodes', () => {
    const { model, parsed } = parse('classDiagram\n M --() N');
    expect(model.classes.map((c) => c.id)).toEqual(['M']);
    expect(model.interfaces).toEqual([{ id: 'interface0', label: 'N' }]);
    expect(parsed.graph!.edges[0]).toMatchObject({ id: 'id_M_interface0_1', source: 'M', target: 'interface0' });
  });

  it('reads namespaces, notes, cssClass, style and direction', () => {
    const { model, parsed } = parse(`classDiagram
      direction LR
      namespace Shapes {
        class Square
        class Circle
      }
      note "global"
      note for Square "line1\\nline2"
      cssClass "Square,Circle" round
      classDef round fill:#eef
      style Circle stroke:#f00`);
    expect(model.direction).toBe('LR');
    expect(model.namespaces).toEqual([{ name: 'Shapes', parent: undefined }]);
    expect(model.classes.every((c) => c.namespace === 'Shapes')).toBe(true);
    expect(model.notes).toEqual([
      { id: 'note0', text: 'global' },
      { id: 'note1', text: 'line1\nline2', for: 'Square' },
    ]);
    const g = parsed.graph!;
    expect(g.nodes.find((n) => n.id === 'Circle')?.data).toMatchObject({ style: { fill: '#eef', stroke: '#f00' } });
    expect(g.edges).toContainEqual(expect.objectContaining({ id: 'edgeNote1', source: 'note1', target: 'Square' }));
  });

  it('reports unreadable statements and keeps going', () => {
    const { model, parsed } = parse('classDiagram\n A <|-- B\n A <~~ C\n B --> D');
    expect(model.relations).toHaveLength(2);
    expect(parsed.diagnostics).toEqual([expect.objectContaining({ code: 'class.syntax', line: 3 })]);
  });
});

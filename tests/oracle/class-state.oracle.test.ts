// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../src/core';
import { classDiagram, type ClassModel } from '../../src/diagrams/class';
import { stateDiagram, type StateModel } from '../../src/diagrams/state';
import { mermaidClass, mermaidParse, mermaidState } from './mermaid-oracle';

const CLASS_CORPUS: Record<string, string> = {
  'members and relations': `classDiagram
    class Animal~T~ {
      <<interface>>
      +String name
      -int age$
      +eat(food) bool*
      #List~int~ ids
    }
    Animal : +move(int dist) void
    Animal : someMethod()
    Animal <|-- Dog : extends
    Dog "1" *-- "many" Leg : has
    Dog o-- Tail
    A --> B
    C -- D
    E ..> F
    G ..|> H
    I .. J
    K <|--|> L
    B "1" <-- "*" A`,
  'labels, namespaces, notes, lollipops': `classDiagram
    class 注文["注文 Order"] {
      +注文ID int
      +合計() decimal
    }
    class \`Weird Name\`
    注文 --> 顧客 : 発注者
    namespace Shapes {
      class Square
      class Circle
    }
    note "global note"
    note for 注文 "line1\\nline2"
    M --() N
    <<abstract>> 顧客
    cssClass "Square,Circle" round`,
  'direction and styles': `classDiagram
    direction LR
    class A:::hot
    A <|.. B
    style B fill:#f9f`,
};

describe('class parser agrees with Mermaid', () => {
  it.each(Object.entries(CLASS_CORPUS))('%s', async (_name, src) => {
    const accepted = await mermaidParse(src);
    expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);
    const ours = parseDiagram(src, { diagrams: [classDiagram] });
    expect(ours.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const model = ours.model as ClassModel;
    const theirs = await mermaidClass(src);

    expect(
      sortById(
        model.classes.map((c) => ({
          id: c.id,
          label: c.label,
          generic: c.generic,
          annotations: c.annotations,
          attributes: c.attributes.map((a) => ({ visibility: a.visibility, text: a.text, classifier: a.classifier })),
          methods: c.methods.map((m) => ({
            visibility: m.visibility,
            name: m.name,
            parameters: m.parameters,
            returnType: m.returnType,
            classifier: m.classifier,
          })),
          namespace: c.namespace,
        })),
      ),
    ).toEqual(sortById(theirs.classes));
    expect(
      model.relations.map(({ id, from, to, fromHead, toHead, line, label, fromCardinality, toCardinality }) => ({
        id,
        from,
        to,
        fromHead,
        toHead,
        line,
        label,
        fromCardinality,
        toCardinality,
      })),
    ).toEqual(theirs.relations);
    expect(model.notes.map(({ id, text }) => ({ id, text }))).toEqual(theirs.notes);
    expect(model.interfaces).toEqual(theirs.interfaces);
    const noteEdges = ours.graph!.edges.filter((e) => e.type === 'class.note-link');
    expect(noteEdges.map(({ id, source, target }) => ({ id, source, target }))).toEqual(theirs.noteEdges);
  });
});

const STATE_CORPUS: Record<string, string> = {
  'basic transitions and pseudo states': `stateDiagram-v2
    [*] --> Still
    Still --> [*]
    Still --> Moving : push
    Moving --> Still
    Moving --> Crash
    Crash --> [*]`,
  'descriptions, aliases, unicode': `stateDiagram-v2
    state "長い説明" as Long
    Long : line1
    Long : line2
    s2 : desc only
    s3 : d1
    s3 : d2
    受付 --> 出荷済 : 出荷する`,
  'composites, fork/join/choice, notes, classes': `stateDiagram-v2
    [*] --> Still
    state Comp {
      [*] --> Inner1
      Inner1 --> Inner2
      Inner2 --> [*]
      state Nested {
        Deep
      }
    }
    state fork_state <<fork>>
    state join_state <<join>>
    state if_state <<choice>>
    Still --> fork_state
    fork_state --> Comp
    fork_state --> Long
    Comp --> join_state
    Long --> join_state
    join_state --> if_state
    if_state --> Crash : bad
    note right of Crash : boom
    note left of Still
      multi
      line
    end note
    classDef hot fill:#f00
    class Crash hot
    Moving:::hot --> Still
    X --> Inner1`,
  'concurrency (no pseudo states inside regions)': `stateDiagram-v2
    state Conc {
      C1 --> C1b
      --
      C2
    }`,
  'direction': `stateDiagram-v2
    direction LR
    A --> B`,
};

describe('state parser agrees with Mermaid', () => {
  it.each(Object.entries(STATE_CORPUS))('%s', async (_name, src) => {
    const accepted = await mermaidParse(src);
    expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);
    const ours = parseDiagram(src, { diagrams: [stateDiagram] });
    expect(ours.diagnostics).toEqual([]);
    const model = ours.model as StateModel;
    const theirs = await mermaidState(src);

    const regionParent = new Map(model.states.filter((s) => s.kind === 'region').map((s) => [s.id, s.parent]));
    expect(
      sortById(
        model.states
          .filter((s) => s.kind !== 'note' && s.kind !== 'region')
          .map((s) => ({
            id: s.id,
            kind: s.kind,
            label: s.label,
            descriptions: s.descriptions,
            parent: s.parent !== undefined ? (regionParent.get(s.parent) ?? s.parent) : undefined,
            classes: s.classes,
          })),
      ),
    ).toEqual(sortById(theirs.states));
    expect(model.transitions.map(({ source, target, label }) => ({ source, target, label }))).toEqual(theirs.transitions);
    expect(model.direction).toBe(theirs.direction ?? 'TB');
  });
});

function sortById<T extends { id: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => a.id.localeCompare(b.id));
}

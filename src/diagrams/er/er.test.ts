import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { layoutGraph, parseDiagram, type Size } from '../../core';
import { erDiagram, type ErModel } from './index';

function parse(src: string) {
  const parsed = parseDiagram(src, { diagrams: [erDiagram] });
  return { parsed, model: parsed.model as ErModel, codes: parsed.diagnostics.map((d) => d.code) };
}

describe('ER parser — entities and attributes', () => {
  it('parses an empty diagram', () => {
    const { parsed, model } = parse('erDiagram');
    expect(parsed.status).toBe('ok');
    expect(model.entities).toEqual([]);
  });

  it('reads types, keys, comments, unicode names and aliases', () => {
    const { model, codes } = parse(`erDiagram
      顧客["顧客マスタ"] {
        bigint id PK "顧客ID"
        varchar(255) email UK
        string[] tags
        int 担当者ID FK
        bigint pair_id PK, FK
        bigint other PK FK
        *int star
      }`);
    // `PK FK` is read, but reported because Mermaid wants `PK, FK`.
    expect(codes).toEqual(['er.space-separated-keys']);
    const e = model.entities[0];
    expect(e).toMatchObject({ name: '顧客', alias: '顧客マスタ' });
    expect(e.attributes).toEqual([
      { type: 'bigint', name: 'id', keys: ['PK'], comment: '顧客ID' },
      { type: 'varchar(255)', name: 'email', keys: ['UK'], comment: undefined },
      { type: 'string[]', name: 'tags', keys: [], comment: undefined },
      { type: 'int', name: '担当者ID', keys: ['FK'], comment: undefined },
      { type: 'bigint', name: 'pair_id', keys: ['PK', 'FK'], comment: undefined },
      { type: 'bigint', name: 'other', keys: ['PK', 'FK'], comment: undefined },
      { type: '*int', name: 'star', keys: [], comment: undefined },
    ]);
  });

  it('skips a broken attribute line and keeps the others', () => {
    const { model, parsed } = parse('erDiagram\n A {\n  int x PK "a" extra\n  int y\n }');
    expect(model.entities[0].attributes.map((a) => a.name)).toEqual(['y']);
    expect(parsed.diagnostics[0]).toMatchObject({ code: 'er.syntax', line: 3 });
  });

  it('accepts quoted entity names and empty blocks', () => {
    const { model } = parse('erDiagram\n "Customer Account" ||--o{ B : x\n C { }\n D {\n }');
    expect(model.entities.map((e) => e.name)).toEqual(['Customer Account', 'B', 'C', 'D']);
  });
});

describe('ER parser — relationships', () => {
  it('maps all symbol cardinalities (left symbol = from end)', () => {
    const { model } = parse(`erDiagram
      A ||--|| B : a
      A |o--o| B : b
      A }|--|{ B : c
      A }o..o{ B : d`);
    expect(
      model.relationships.map((r) => [r.fromCardinality, r.toCardinality, r.identifying, r.label]),
    ).toEqual([
      ['one', 'one', true, 'a'],
      ['zero-or-one', 'zero-or-one', true, 'b'],
      ['one-or-many', 'one-or-many', true, 'c'],
      ['zero-or-many', 'zero-or-many', false, 'd'],
    ]);
  });

  it('maps word cardinalities and `optionally to`', () => {
    const { model } = parse(`erDiagram
      CAR 1 to zero or more NAMED-DRIVER : allows
      A only one optionally to one or more B : x
      C many(0) to 1+ D : "two words"`);
    expect(model.relationships.map((r) => [r.from, r.to, r.fromCardinality, r.toCardinality, r.identifying, r.label])).toEqual([
      ['CAR', 'NAMED-DRIVER', 'one', 'zero-or-many', true, 'allows'],
      ['A', 'B', 'one', 'one-or-many', false, 'x'],
      ['C', 'D', 'zero-or-many', 'one-or-many', true, 'two words'],
    ]);
  });

  it('warns (but draws) when the label is missing, as Mermaid would reject it', () => {
    const { model, codes } = parse('erDiagram\n A ||--o{ B');
    expect(model.relationships).toHaveLength(1);
    expect(codes).toEqual(['er.missing-label']);
  });

  it('supports self references and forward declarations', () => {
    const { model } = parse('erDiagram\n A ||--o{ A : parent\n B ||--o{ C : x\n C {\n int id\n }');
    expect(model.entities.map((e) => e.name)).toEqual(['A', 'B', 'C']);
    expect(model.relationships[0]).toMatchObject({ from: 'A', to: 'A' });
  });

  it('skips a broken statement and keeps the rest', () => {
    const { model, parsed } = parse('erDiagram\n A ||--o{ B : ok\n A |x--o{ C : broken\n B ||--|| D : ok2');
    expect(model.relationships.map((r) => r.label)).toEqual(['ok', 'ok2']);
    expect(parsed.diagnostics).toEqual([expect.objectContaining({ code: 'er.syntax', line: 3 })]);
  });
});

describe('ER parser — direction, styles and directives', () => {
  it('reads direction, classDef, class, ::: and style', () => {
    const { model, parsed } = parse(`erDiagram
      direction LR
      A:::hot ||--o{ B : x
      classDef hot fill:#f99,stroke:#900
      classDef default stroke:#333
      class A,B cold
      style B fill:#ff0`);
    expect(model.direction).toBe('LR');
    expect(model.entities.find((e) => e.name === 'A')?.classes).toEqual(['hot', 'cold']);
    expect(model.entities.find((e) => e.name === 'B')?.style).toEqual({ fill: '#ff0' });
    const nodes = parsed.graph!.nodes;
    expect(nodes.find((n) => n.id === 'A')?.data).toMatchObject({ style: { fill: '#f99', stroke: '#900' } });
    expect(nodes.find((n) => n.id === 'B')?.data).toMatchObject({ style: { fill: '#ff0', stroke: '#333' } });
  });

  it('groups entities with %% @group and makes group nodes', () => {
    const { model, parsed } = parse(`erDiagram
      %% @group "販売 管理"
      orders { int id PK }
      orders ||--o{ items : has
      %% @endgroup
      items { int id PK }
      users ||--o{ orders : places`);
    expect(model.groups).toEqual([{ name: '販売 管理', entities: ['orders', 'items'] }]);
    expect(model.entities.find((e) => e.name === 'users')?.group).toBeUndefined();
    const items = parsed.graph!.nodes.find((n) => n.id === 'items');
    expect(items?.parentId).toBe('@group:販売 管理');
  });

  it('warns about an unclosed group', () => {
    const { codes } = parse('erDiagram\n %% @group g\n A { int id }');
    expect(codes).toContain('er.unclosed-group');
  });
});

describe('ER attribute resolution', () => {
  const rel = (src: string, i = 0) => parse(src).model.relationships[i];

  it('single FK candidate, both directions', () => {
    expect(rel('erDiagram\n users ||--o{ blogs : x\n users {\n bigint id PK\n }\n blogs {\n bigint id PK\n bigint user_id FK\n }')).toMatchObject({
      fromAttribute: 'id',
      toAttribute: 'user_id',
    });
    expect(rel('erDiagram\n blogs }o--|| users : x\n blogs {\n bigint id PK\n bigint user_id FK\n }\n users {\n bigint id PK\n }')).toMatchObject({
      fromAttribute: 'user_id',
      toAttribute: 'id',
    });
  });

  it('Laravel `_foreign` labels disambiguate multiple FKs', () => {
    const src = `erDiagram
      users ||--o{ comments : "comments_user_id_foreign"
      users ||--o{ comments : "comments_replied_user_id_foreign"
      comments ||--o{ comments : "comments_parent_id_foreign"
      users {
        bigint id PK
      }
      comments {
        bigint id PK
        bigint user_id FK
        bigint replied_user_id FK
        bigint parent_id FK
      }`;
    expect(parse(src).model.relationships.map((r) => r.toAttribute)).toEqual(['user_id', 'replied_user_id', 'parent_id']);
  });

  it('naming convention fallback and junction tables', () => {
    expect(
      rel('erDiagram\n users ||--o{ comments : x\n users {\n bigint id PK\n }\n comments {\n bigint id PK\n bigint user_id FK\n bigint other_id FK\n }')
        .toAttribute,
    ).toBe('user_id');
    const junction = parse(`erDiagram
      events ||--o{ event_taxonomy : "event_taxonomy_event_id_foreign"
      taxonomies ||--o{ event_taxonomy : "event_taxonomy_taxonomy_id_foreign"
      events {
        bigint id PK
      }
      taxonomies {
        bigint id PK
      }
      event_taxonomy {
        bigint event_id PK,FK
        bigint taxonomy_id PK,FK
      }`).model.relationships;
    expect(junction.map((r) => [r.fromAttribute, r.toAttribute])).toEqual([
      ['id', 'event_id'],
      ['id', 'taxonomy_id'],
    ]);
  });

  it('%% @ref wins over inference, in either order, and checks attributes', () => {
    const src = (ref: string) => `erDiagram
      users ||--o{ comments : "comments_user_id_foreign"
      %% @ref ${ref}
      users {
        bigint id PK
      }
      comments {
        bigint id PK
        bigint user_id FK
        bigint replied_user_id FK
      }`;
    expect(rel(src('users.id -> comments.replied_user_id')).toAttribute).toBe('replied_user_id');
    expect(rel(src('comments.replied_user_id -> users.id')).toAttribute).toBe('replied_user_id');
    expect(parse(src('users.id -> comments.nope')).codes).toContain('er.unknown-attribute');
  });
});

describe('ER integration — 18-entity Laravel schema', () => {
  const src = readFileSync(resolve(import.meta.dirname, '../../../tests/fixtures/laravel-schema.mmd'), 'utf8');
  const { parsed, model } = parse(src);

  it('parses every entity and relationship without diagnostics', () => {
    expect(parsed.diagnostics).toEqual([]);
    expect(model.entities).toHaveLength(18);
    expect(model.relationships).toHaveLength(22);
    expect(model.relationships.filter((r) => !r.fromAttribute || !r.toAttribute)).toEqual([]);
  });

  it('keeps group membership', () => {
    const byName = Object.fromEntries(model.entities.map((e) => [e.name, e]));
    expect(byName.brands.group).toBe('catalog');
    expect(byName.orders.group).toBe('sales');
    expect(byName.comments.group).toBe('content');
    expect(byName.media.group).toBeUndefined();
    expect(model.groups.map((g) => g.name)).toEqual(['catalog', 'sales', 'content']);
  });

  it('lays out with groups as compound nodes', async () => {
    const graph = parsed.graph!;
    const nodeSizes = new Map<string, Size>(graph.nodes.map((n) => [n.id, { width: 220, height: 40 + 20 * 5 }]));
    const result = await layoutGraph({ graph, nodeSizes }, erDiagram.layout);
    expect(result.nodes.size).toBe(18 + 3);
    expect(result.edges.size).toBe(22);
    expect(Math.max(result.width, result.height)).toBeGreaterThan(800);
  });
});

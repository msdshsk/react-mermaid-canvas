// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../src/core';
import { erDiagram, type ErModel } from '../../src/diagrams/er';
import { mermaidEr, mermaidParse } from './mermaid-oracle';

const CORPUS: Record<string, string> = {
  'laravel schema (18 entities)': readFileSync(resolve(import.meta.dirname, '../fixtures/laravel-schema.mmd'), 'utf8'),
  'mermaid docs example': `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE-ITEM : contains
    CUSTOMER }|..|{ DELIVERY-ADDRESS : uses`,
  'attributes, aliases, comments': `erDiagram
    CAR ||--o{ NAMED-DRIVER : allows
    CAR {
        string registrationNumber PK
        string make
        string model
        string[] parts
    }
    PERSON ||--o{ NAMED-DRIVER : is
    PERSON {
        string driversLicense PK "The license #"
        string(99) firstName "Only 99 characters are allowed"
        string lastName
        string phone UK
        int age
    }
    NAMED-DRIVER {
        string carRegistrationNumber PK, FK
        string driverLicence PK, FK
    }
    MANUFACTURER only one to zero or more CAR : makes
    p["Person Alias"] {
        string name
    }`,
  'japanese names': `erDiagram
    顧客 ||--o{ 注文 : "発注する"
    顧客 {
        bigint 顧客ID PK "顧客の識別子"
        string 氏名
    }
    注文 {
        bigint 注文ID PK
        bigint 顧客ID FK
    }`,
  'word cardinalities': `erDiagram
    A one or zero to one or more B : a
    C zero or many optionally to only one D : b
    E 1+ to many(0) F : c
    G }o..o| H : d`,
  'direction and styles': `erDiagram
    direction LR
    A:::hot ||--o{ B : x
    classDef hot fill:#f99
    style B fill:#ff0`,
};

describe('ER parser agrees with Mermaid', () => {
  it.each(Object.entries(CORPUS))('%s', async (_name, src) => {
    const accepted = await mermaidParse(src);
    expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);

    const ours = parseDiagram(src, { diagrams: [erDiagram] });
    expect(ours.diagnostics).toEqual([]);
    const model = ours.model as ErModel;
    const theirs = await mermaidEr(src);

    expect(sortByName(model.entities.map(({ name, alias, attributes }) => ({ name, alias, attributes })))).toEqual(
      sortByName(theirs.entities),
    );
    expect(
      model.relationships.map(({ from, to, fromCardinality, toCardinality, identifying, label }) => ({
        from,
        to,
        fromCardinality,
        toCardinality,
        identifying,
        label,
      })),
    ).toEqual(theirs.relationships);
  });

  it('Mermaid rejects a missing label, and we warn about it', async () => {
    const src = 'erDiagram\n A ||--o{ B';
    expect((await mermaidParse(src)).ok).toBe(false);
    expect(parseDiagram(src, { diagrams: [erDiagram] }).diagnostics.map((d) => d.code)).toEqual(['er.missing-label']);
  });
});

function sortByName<T extends { name: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => a.name.localeCompare(b.name));
}

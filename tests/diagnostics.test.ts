import { describe, expect, it } from 'vitest';
import { builtInDiagrams, parseDiagram } from '../src/core';

const parse = (src: string, strict = false) => parseDiagram(src, { diagrams: builtInDiagrams, strict });
const summary = (src: string, strict = false) =>
  parse(src, strict).diagnostics.map((d) => [d.code, d.severity, d.category, d.line, d.column]);

describe('diagnostic positions', () => {
  it('points just after the last token when a flowchart statement ends early', () => {
    expect(summary('flowchart LR\n  A[投稿] -->\n  B -->> C')).toEqual([
      // `  A[投稿] -->`: the arrow ends at column 11, so the statement ends at 12.
      ['flowchart.syntax', 'warning', 'skipped', 2, 12],
      ['flowchart.syntax', 'warning', 'skipped', 3, 8],
    ]);
    expect(parse('flowchart LR\n  A[投稿] -->').diagnostics[0].message).toContain('ends unexpectedly');
  });

  it('points just after the last token when an ER statement or attribute ends early', () => {
    expect(summary('erDiagram\n  A ||--o{\n  A ||--o{ B : x')).toEqual([['er.syntax', 'warning', 'skipped', 2, 11]]);
    expect(summary('erDiagram\n  A {\n    int\n  }')).toEqual([['er.syntax', 'warning', 'skipped', 3, 8]]);
  });

  it('never reports NaN positions for broken statements', () => {
    const sources = [
      'flowchart TD\n A -->',
      'flowchart TD\n A & -->',
      'graph TD;A-->',
      'erDiagram\n A ||--',
      'erDiagram\n A {\n int id PK,\n }',
      'erDiagram\n A only one to',
    ];
    for (const src of sources) {
      for (const d of parse(src).diagnostics) {
        expect(Number.isNaN(d.line), `${src} → ${d.code}`).toBe(false);
        expect(Number.isNaN(d.column), `${src} → ${d.code}`).toBe(false);
      }
    }
  });
});

describe('diagnostic categories and strict mode', () => {
  it('categorises skipped, incompatible and ignored diagnostics', () => {
    expect(summary('erDiagram\n A ||--o{ B')).toEqual([['er.missing-label', 'warning', 'incompatible', 2, 2]]);
    expect(summary('erDiagram\n A {\n  int id PK FK\n }')).toEqual([
      ['er.space-separated-keys', 'warning', 'incompatible', 3, 10],
    ]);
    expect(summary('flowchart LR\n A --> B\n click A callback')).toEqual([
      ['flowchart.click-ignored', 'info', 'ignored', 3, undefined],
    ]);
    expect(summary('flowchart LR\n subgraph S\n A')[0]).toEqual(['flowchart.unclosed-subgraph', 'warning', 'skipped', 2, undefined]);
  });

  it('raises skipped and incompatible to errors in strict mode, keeping the drawing', () => {
    const src = 'flowchart LR\n A --> B\n C -- oops\n click A callback';
    const strict = parse(src, true);
    expect(strict.status).toBe('ok');
    expect(strict.graph?.nodes.map((n) => n.id)).toEqual(['A', 'B']);
    expect(strict.diagnostics.map((d) => [d.code, d.severity])).toEqual([
      ['flowchart.syntax', 'error'],
      ['flowchart.click-ignored', 'info'],
    ]);
    expect(parse('erDiagram\n A ||--o{ B', true).diagnostics[0]).toMatchObject({ severity: 'error', category: 'incompatible' });
  });

  it('leaves clean sources without diagnostics in strict mode', () => {
    expect(parse('erDiagram\n A ||--o{ B : has\n A {\n  int id PK, FK\n }', true).diagnostics).toEqual([]);
  });
});

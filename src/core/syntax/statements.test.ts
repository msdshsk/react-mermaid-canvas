import { describe, expect, it } from 'vitest';
import { splitStatements } from './statements';

describe('splitStatements', () => {
  it('splits on newlines and reports positions past indentation', () => {
    expect(splitStatements('flowchart LR\n\n   A --> B\n')).toEqual([
      { text: 'flowchart LR', line: 1, column: 1 },
      { text: 'A --> B', line: 3, column: 4 },
    ]);
  });

  it('splits on semicolons outside quotes and brackets when enabled', () => {
    expect(splitStatements('A-->B; B["x;y"] --> C[a;b];C-->D', { semicolons: true }).map((s) => s.text)).toEqual([
      'A-->B',
      'B["x;y"] --> C[a;b]',
      'C-->D',
    ]);
  });

  it('keeps multi-line blocks together', () => {
    const s = splitStatements('erDiagram\n  A {\n    int id PK\n    string name\n  }\n  A ||--o{ B : x', {
      multilineOpeners: ['{'],
    });
    expect(s.map((x) => [x.text, x.line])).toEqual([
      ['erDiagram', 1],
      ['A {\n    int id PK\n    string name\n  }', 2],
      ['A ||--o{ B : x', 6],
    ]);
  });

  it('does not let an unterminated quote swallow later lines', () => {
    expect(splitStatements('A["oops --> B\nC --> D').map((s) => s.text)).toEqual(['A["oops --> B', 'C --> D']);
  });

  it('treats only the configured openers as multi-line', () => {
    const s = splitStatements('A{diamond} --> B\nC@{ shape: rect,\n label: "x" } --> D', { multilineOpeners: ['@{'] });
    expect(s.map((x) => x.text)).toEqual(['A{diamond} --> B', 'C@{ shape: rect,\n label: "x" } --> D']);
  });
});

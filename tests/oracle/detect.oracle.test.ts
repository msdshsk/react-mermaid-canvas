// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { detectHeader, preprocess } from '../../src/core';
import { mermaidParse } from './mermaid-oracle';

/**
 * Our header detection must agree with Mermaid on every source Mermaid accepts,
 * including frontmatter, init directives, comments and code fences around it.
 */
const SOURCES = [
  'flowchart LR\n A-->B',
  'graph TD\n A-->B',
  'graph TD;A-->B',
  'swimlane-beta TB\n subgraph a\n A-->B\n end',
  'erDiagram\n A ||--o{ B : x',
  'classDiagram\n class A',
  'classDiagram-v2\n class A',
  'stateDiagram-v2\n [*] --> A',
  'stateDiagram\n [*] --> A',
  'sequenceDiagram\n A->>B: hi',
  'requirementDiagram\n requirement r {\n id: 1\n text: t\n }',
  'mindmap\n root',
  'architecture-beta\n service a(server)[A]',
  'C4Context\n Person(a, "A")',
  'pie\n "a": 1',
  'gantt\n title t',
  '---\ntitle: 受注\nconfig:\n  theme: forest\n---\nflowchart LR\n A-->B',
  "%%{init: {'theme': 'dark'}}%%\nsequenceDiagram\n A->>B: hi",
  '%% leading comment\n\nerDiagram\n A ||--o{ B : x',
];

describe('header detection agrees with Mermaid', () => {
  it.each(SOURCES)('%j', async (src) => {
    const oracle = await mermaidParse(src);
    expect(oracle.ok, oracle.ok ? '' : oracle.error).toBe(true);
    if (!oracle.ok) return;
    expect(detectHeader(preprocess(src).body).kind).toBe(oracle.kind);
  });
});

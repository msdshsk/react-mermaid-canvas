import { describe, expect, it } from 'vitest';
import { detectHeader } from './detect';
import { preprocess } from './preprocess';

const detect = (src: string) => detectHeader(preprocess(src).body);

describe('detectHeader', () => {
  it.each([
    ['flowchart LR', 'flowchart', 'LR'],
    ['graph TD', 'flowchart', 'TD'],
    ['graph TD;A-->B', 'flowchart', 'TD;A-->B'],
    ['graph;A-->B', 'flowchart', ';A-->B'],
    ['flowchart', 'flowchart', ''],
    ['erDiagram', 'er', ''],
    ['classDiagram-v2', 'class', ''],
    ['stateDiagram-v2', 'state', ''],
    ['sequenceDiagram', 'sequence', ''],
    ['requirementDiagram', 'requirement', ''],
    ['mindmap', 'mindmap', ''],
    ['architecture-beta', 'architecture', ''],
    ['architecture', 'architecture', ''],
    ['C4Container', 'c4', ''],
    ['pie title Pets', 'pie', 'title Pets'],
    ['xychart-beta', 'xychart', ''],
    ['gantt', 'gantt', ''],
  ])('%s → %s', (src, kind, rest) => {
    const h = detect(src);
    expect(h.kind).toBe(kind);
    expect(h.rest).toBe(rest);
  });

  it('skips frontmatter, init directives and comments', () => {
    const h = detect(['---', 'title: t', '---', '%%{init: {}}%%', '%% note', '', 'erDiagram'].join('\n'));
    expect(h).toMatchObject({ kind: 'er', line: 7 });
  });

  it('is case-sensitive like Mermaid', () => {
    expect(detect('ERDiagram').kind).toBe('unknown');
  });

  it('does not match keyword prefixes', () => {
    expect(detect('graphs TD').kind).toBe('unknown');
    expect(detect('flowchartX').kind).toBe('unknown');
  });

  it('returns line 0 for empty bodies', () => {
    expect(detect('%% only a comment\n\n').line).toBe(0);
  });
});

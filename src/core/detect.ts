import type { DiagramKind } from './types';

/**
 * Header keywords for each diagram kind. Matching is case-sensitive, as in
 * Mermaid. `-beta` suffixes are optional because Mermaid drops them when a
 * diagram graduates from beta.
 */
const HEADER_PATTERNS: ReadonlyArray<readonly [DiagramKind, RegExp]> = [
  // `swimlane-beta` is Mermaid's swimlane diagram: flowchart syntax, lane layout.
  ['flowchart', /^(?:flowchart-elk|flowchart|graph|swimlane-beta)$/],
  ['sequence', /^sequenceDiagram$/],
  ['class', /^classDiagram(?:-v2)?$/],
  ['state', /^stateDiagram(?:-v2)?$/],
  ['er', /^erDiagram$/],
  ['requirement', /^requirementDiagram$/],
  ['mindmap', /^mindmap$/],
  ['architecture', /^architecture(?:-beta)?$/],
  ['c4', /^C4(?:Context|Container|Component|Dynamic|Deployment)$/],
  ['gantt', /^gantt$/],
  ['pie', /^pie$/],
  ['gitGraph', /^gitGraph$/],
  ['journey', /^journey$/],
  ['quadrant', /^quadrantChart$/],
  ['xychart', /^xychart(?:-beta)?$/],
  ['timeline', /^timeline$/],
  ['sankey', /^sankey(?:-beta)?$/],
  ['block', /^block(?:-beta)?$/],
  ['packet', /^packet(?:-beta)?$/],
  ['kanban', /^kanban$/],
  ['radar', /^radar(?:-beta)?$/],
  ['treemap', /^treemap(?:-beta)?$/],
  ['zenuml', /^zenuml$/],
  ['info', /^info$/],
];

export interface DetectedHeader {
  kind: DiagramKind | 'unknown';
  /** The header keyword as written, e.g. `graph`, `classDiagram-v2`. */
  keyword: string;
  /** Text following the keyword on the header line, e.g. `TD` for `graph TD`. */
  rest: string;
  /** 1-based line of the header. 0 when the body is empty. */
  line: number;
}

/**
 * Detect the diagram kind from a preprocessed body (frontmatter, `%%{}%%`
 * directives and comments already blanked out — see `preprocess`).
 */
export function detectHeader(body: string): DetectedHeader {
  const lines = body.split('\n');
  const index = lines.findIndex((l) => l.trim() !== '');
  if (index < 0) return { kind: 'unknown', keyword: '', rest: '', line: 0 };

  const text = lines[index].trim();
  const m = /^([A-Za-z0-9-]+)(.*)$/.exec(text);
  if (!m) return { kind: 'unknown', keyword: text, rest: '', line: index + 1 };

  const [, keyword, rest] = m;
  // `graph TD;A-->B` style: the keyword must be followed by space, `;` or EOL.
  if (rest !== '' && !/^[\s;]/.test(rest)) {
    return { kind: 'unknown', keyword: text, rest: '', line: index + 1 };
  }
  for (const [kind, pattern] of HEADER_PATTERNS) {
    if (pattern.test(keyword)) return { kind, keyword, rest: rest.trim(), line: index + 1 };
  }
  return { kind: 'unknown', keyword, rest: rest.trim(), line: index + 1 };
}

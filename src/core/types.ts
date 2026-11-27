/**
 * Every diagram kind Mermaid knows about. Only some of them are rendered on
 * React Flow (see `CANVAS_DIAGRAM_KINDS`); the rest are detected so that the
 * consumer can route them to a fallback renderer.
 */
export type DiagramKind =
  // graph-shaped kinds rendered on the canvas
  | 'flowchart'
  | 'er'
  | 'class'
  | 'state'
  | 'sequence'
  | 'requirement'
  | 'mindmap'
  | 'architecture'
  | 'c4'
  // chart / special kinds (detected only)
  | 'gantt'
  | 'pie'
  | 'gitGraph'
  | 'journey'
  | 'quadrant'
  | 'xychart'
  | 'timeline'
  | 'sankey'
  | 'block'
  | 'packet'
  | 'kanban'
  | 'radar'
  | 'treemap'
  | 'zenuml'
  | 'info';

/** Kinds this library aims to render on React Flow. */
export const CANVAS_DIAGRAM_KINDS: readonly DiagramKind[] = [
  'flowchart',
  'er',
  'class',
  'state',
  'sequence',
  'requirement',
  'mindmap',
  'architecture',
  'c4',
];

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

/**
 * A problem found while processing a diagram. Parsers are expected to be
 * tolerant: anything they cannot interpret becomes a diagnostic and the rest
 * of the diagram is still rendered.
 */
export interface Diagnostic {
  severity: DiagnosticSeverity;
  /** Stable machine-readable code, e.g. `frontmatter.unsupported-yaml`. */
  code: string;
  message: string;
  /** 1-based line in the original source. */
  line?: number;
  /** 1-based column in the original source. */
  column?: number;
}

/** Layout direction, normalised from Mermaid's `TD` / `TB` / `LR` / ... */
export type Direction = 'TB' | 'BT' | 'LR' | 'RL';

export function normalizeDirection(raw: string | undefined): Direction | undefined {
  switch (raw?.toUpperCase()) {
    case 'TB':
    case 'TD':
      return 'TB';
    case 'BT':
      return 'BT';
    case 'LR':
      return 'LR';
    case 'RL':
      return 'RL';
    default:
      return undefined;
  }
}

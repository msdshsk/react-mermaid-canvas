import { detectHeader, type DetectedHeader } from './detect';
import { finalizeDiagnostics } from './diagnostics';
import { parseMetaDirectives } from './directives';
import { sanitizeGraph, type CanvasGraph } from './graph';
import { layoutWithElk } from './layout/elk';
import type { LayoutFunction, LayoutInput, LayoutOptions, LayoutResult } from './layout/types';
import { preprocess, type PreprocessResult } from './preprocess';
import type { Diagnostic, DiagramKind } from './types';

export interface ParseContext {
  header: DetectedHeader;
  /** Frontmatter, merged `init` config and `%% @...` directives. */
  pre: PreprocessResult;
  /** Push problems here instead of throwing; throw only when nothing can be drawn. */
  diagnostics: Diagnostic[];
}

/**
 * Plugin describing how one diagram kind is parsed and laid out. The React
 * side registers the node/edge components for the `type`s it produces.
 */
export interface DiagramDefinition<M = unknown> {
  kind: DiagramKind;
  /**
   * Parse the preprocessed body (same line count as the original source, with
   * comments and directives blanked out). The header line is included.
   */
  parse(body: string, ctx: ParseContext): M;
  toGraph(model: M, ctx: ParseContext): CanvasGraph;
  /** Default ELK options for this kind, or a custom layout function (e.g. sequence). */
  layout?: LayoutOptions | LayoutFunction;
}

export type ParseStatus =
  /** A graph was produced (it may still carry warnings). */
  | 'ok'
  /** The source has no diagram. */
  | 'empty'
  /** The header is not a Mermaid diagram keyword. */
  | 'unknown'
  /** A known Mermaid kind with no registered definition (e.g. `pie`). */
  | 'unsupported'
  /** The definition failed to produce a graph. */
  | 'error';

export interface ParsedDiagram<M = unknown> {
  status: ParseStatus;
  kind: DiagramKind | 'unknown';
  header: DetectedHeader;
  title?: string;
  /** Mermaid configuration from frontmatter `config:` and `%%{init}%%`. */
  config: Record<string, unknown>;
  model?: M;
  graph?: CanvasGraph;
  definition?: DiagramDefinition<M>;
  diagnostics: Diagnostic[];
}

export interface ParseDiagramOptions {
  diagrams: readonly DiagramDefinition<any>[];
  /**
   * Raise `skipped` and `incompatible` diagnostics to `error` (see
   * `DiagnosticCategory`). The diagram is still parsed and drawn as usual;
   * use this to reject sources that would not be drawn as written or that
   * standard Mermaid would refuse.
   */
  strict?: boolean;
}

/**
 * Parse a Mermaid source into a `CanvasGraph`. Never throws: problems are
 * reported as diagnostics, each with a `category`.
 */
export function parseDiagram(source: string, options: ParseDiagramOptions): ParsedDiagram {
  const parsed = parseUnchecked(source, options);
  finalizeDiagnostics(parsed.diagnostics, options.strict ?? false);
  return parsed;
}

function parseUnchecked(source: string, { diagrams }: ParseDiagramOptions): ParsedDiagram {
  const pre = preprocess(source);
  const diagnostics: Diagnostic[] = [...pre.diagnostics];
  const header = detectHeader(pre.body);
  const base = {
    kind: header.kind,
    header,
    title: pre.frontmatter?.title,
    config: pre.config,
    diagnostics,
  };

  if (header.line === 0) return { ...base, status: 'empty' };
  if (header.kind === 'unknown') {
    diagnostics.push({
      severity: 'error',
      code: 'diagram.unknown-type',
      message: `\`${header.keyword}\` is not a known Mermaid diagram type.`,
      line: header.line,
    });
    return { ...base, status: 'unknown' };
  }

  const definition = diagrams.find((d) => d.kind === header.kind);
  if (!definition) {
    diagnostics.push({
      severity: 'info',
      code: 'diagram.unsupported-type',
      message: `\`${header.keyword}\` diagrams are not rendered on the canvas.`,
      line: header.line,
    });
    return { ...base, status: 'unsupported' };
  }

  const ctx: ParseContext = { header, pre, diagnostics };
  try {
    const model = definition.parse(pre.body, ctx);
    const graph = attachMeta(sanitizeGraph(definition.toGraph(model, ctx), diagnostics), ctx);
    graph.title ??= pre.frontmatter?.title;
    return { ...base, title: graph.title, status: 'ok', model, graph, definition };
  } catch (e) {
    diagnostics.push({
      severity: 'error',
      code: 'diagram.parse-failed',
      message: e instanceof Error ? e.message : String(e),
    });
    return { ...base, status: 'error', definition };
  }
}

function attachMeta(graph: CanvasGraph, ctx: ParseContext): CanvasGraph {
  const metas = parseMetaDirectives(ctx.pre.directives, ctx.diagnostics);
  if (metas.size === 0) return graph;
  const ids = new Set(graph.nodes.map((n) => n.id));
  for (const m of metas.values()) {
    if (!ids.has(m.nodeId)) {
      ctx.diagnostics.push({
        severity: 'warning',
        code: 'meta.unknown-node',
        message: `\`%% @meta\` refers to unknown node \`${m.nodeId}\`.`,
        line: m.line,
      });
    }
  }
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      const m = metas.get(n.id);
      return m ? { ...n, meta: { ...n.meta, ...m.values } } : n;
    }),
  };
}

/**
 * Run the layout for a graph: the definition's custom function if it has one,
 * otherwise ELK with the definition defaults overridden by `input.options`.
 */
export function layoutGraph(
  input: LayoutInput,
  definitionLayout?: DiagramDefinition['layout'],
): Promise<LayoutResult> {
  if (typeof definitionLayout === 'function') return definitionLayout(input);
  return layoutWithElk({ ...input, options: { ...definitionLayout, ...input.options } });
}

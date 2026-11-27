import type { Diagnostic, DiagnosticCategory } from './types';

/** Drawn as written, but standard Mermaid rejects the source. */
const INCOMPATIBLE: ReadonlySet<string> = new Set([
  'er.missing-label',
  'er.space-separated-keys',
  'requirement.unquoted-name',
  'requirement.unquoted-text',
  'state.non-ascii-statement',
]);

/** Valid syntax the canvas deliberately does not draw. */
const IGNORED: ReadonlySet<string> = new Set([
  'diagram.unsupported-type',
  'directive.invalid-config',
  'directive.unrecognized',
  'frontmatter.unsupported-yaml',
  'flowchart.click-ignored',
  'flowchart.unsupported-prop',
  'flowchart.unsupported-shape',
  'class.click-ignored',
  'sequence.ignored',
  'c4.ignored',
]);

/**
 * Category of a diagnostic. Producers may set it themselves; otherwise known
 * codes are looked up, and any other warning or error means something in the
 * source was not drawn as written (`skipped`).
 */
export function categorize(d: Diagnostic): DiagnosticCategory | undefined {
  if (d.category) return d.category;
  if (INCOMPATIBLE.has(d.code)) return 'incompatible';
  if (IGNORED.has(d.code)) return 'ignored';
  return d.severity === 'info' ? undefined : 'skipped';
}

/**
 * Fill in categories and, in strict mode, raise `skipped` and `incompatible`
 * diagnostics to `error` — for callers that must reject diagrams that would
 * not be drawn as written, or that standard Mermaid would refuse.
 */
export function finalizeDiagnostics(diagnostics: Diagnostic[], strict: boolean): void {
  for (const d of diagnostics) {
    d.category = categorize(d);
    if (strict && (d.category === 'skipped' || d.category === 'incompatible')) d.severity = 'error';
  }
}

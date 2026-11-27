import type { Diagnostic, ParsedDiagram } from '../core';

export interface FallbackProps {
  source: string;
  parsed: ParsedDiagram;
}

const STATUS_MESSAGE: Record<ParsedDiagram['status'], string> = {
  ok: '',
  empty: 'No diagram.',
  unknown: 'Unknown diagram type.',
  unsupported: 'This diagram type is not rendered on the canvas.',
  error: 'The diagram could not be rendered.',
};

/** Shown when the source cannot be drawn on the canvas and no `fallback` is given. */
export function DefaultFallback({ parsed }: FallbackProps) {
  return (
    <div className="rmc-fallback">
      <p className="rmc-fallback__title">
        {STATUS_MESSAGE[parsed.status]}
        {parsed.header.keyword ? <code> {parsed.header.keyword}</code> : null}
      </p>
      <DiagnosticList diagnostics={parsed.diagnostics.filter((d) => d.severity !== 'info')} />
    </div>
  );
}

export function DiagnosticList({ diagnostics }: { diagnostics: readonly Diagnostic[] }) {
  if (diagnostics.length === 0) return null;
  return (
    <ul className="rmc-diagnostics">
      {diagnostics.map((d, i) => (
        <li key={i} className={`rmc-diagnostics__item rmc-diagnostics__item--${d.severity}`}>
          {d.line !== undefined ? <span className="rmc-diagnostics__line">L{d.line}</span> : null}
          {d.message}
        </li>
      ))}
    </ul>
  );
}

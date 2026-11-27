/**
 * Mermaid `classDef` / `style` / `linkStyle` declarations, e.g.
 * `fill:#f9f,stroke:#333,stroke-width:4px`. Kept as CSS-like key/value pairs;
 * the React components map them to CSS or SVG attributes.
 */
export type StyleDeclarations = Record<string, string>;

export function parseStyleDeclarations(text: string): StyleDeclarations {
  const out: StyleDeclarations = {};
  // Commas inside parentheses (rgb(…)) are not separators.
  const parts = text.split(/,(?![^(]*\))/);
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part
      .slice(idx + 1)
      .trim()
      .replace(/\s*!important$/, '');
    if (key && value) out[key] = value;
  }
  return out;
}

export interface StyleContext {
  classDefs: ReadonlyMap<string, StyleDeclarations>;
}

/** Merge `classDef default`, the element's classes in order, then its inline style. */
export function resolveStyle(
  classes: readonly string[],
  inline: StyleDeclarations | undefined,
  ctx: StyleContext,
): StyleDeclarations {
  const out: StyleDeclarations = { ...ctx.classDefs.get('default') };
  for (const c of classes) Object.assign(out, ctx.classDefs.get(c));
  return Object.assign(out, inline);
}

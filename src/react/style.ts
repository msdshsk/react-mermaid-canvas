import type { CSSProperties } from 'react';
import type { StyleDeclarations } from '../core';

function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;
}

/** Mermaid `fill` / `stroke` / `color` ... as CSS for HTML boxes. */
export function boxStyle(decl: StyleDeclarations | undefined): CSSProperties {
  if (!decl) return {};
  return compact({
    background: decl.fill,
    borderColor: decl.stroke,
    borderWidth: decl['stroke-width'],
    borderStyle: decl['stroke-dasharray'] ? 'dashed' : undefined,
    color: decl.color,
    fontWeight: decl['font-weight'],
    fontSize: decl['font-size'],
    fontStyle: decl['font-style'],
    fontFamily: decl['font-family'],
  } as CSSProperties);
}

/** The same declarations as SVG presentation attributes (shapes, edges). */
export function svgStyle(decl: StyleDeclarations | undefined): CSSProperties {
  if (!decl) return {};
  return compact({
    fill: decl.fill,
    stroke: decl.stroke,
    strokeWidth: decl['stroke-width'],
    strokeDasharray: decl['stroke-dasharray'],
  } as CSSProperties);
}

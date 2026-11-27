import type { StyleDeclarations } from '../../core/syntax/style';

export type C4ElementKind = 'person' | 'system' | 'container' | 'component';
export type C4Variant = 'default' | 'db' | 'queue';
export type C4RelKind = 'rel' | 'birel' | 'rel_u' | 'rel_d' | 'rel_l' | 'rel_r' | 'rel_b';

export interface C4Element {
  /** Alias (first argument); used as the node id. */
  id: string;
  kind: C4ElementKind;
  variant: C4Variant;
  external: boolean;
  label: string;
  /** Technology (containers / components). */
  techn?: string;
  descr?: string;
  boundary?: string;
  /** `UpdateElementStyle` overrides, as Mermaid style declarations. */
  style?: StyleDeclarations;
  line: number;
}

export interface C4Boundary {
  id: string;
  label: string;
  /** `ENTERPRISE`, `SYSTEM`, `CONTAINER`, `NODE` or a custom type. */
  type: string;
  descr?: string;
  parent?: string;
  line: number;
}

export interface C4Rel {
  id: string;
  kind: C4RelKind;
  from: string;
  to: string;
  label?: string;
  techn?: string;
  descr?: string;
  style?: StyleDeclarations;
  line: number;
}

export interface C4Model {
  /** `C4Context`, `C4Container`, ... */
  type: string;
  title?: string;
  elements: C4Element[];
  boundaries: C4Boundary[];
  rels: C4Rel[];
}

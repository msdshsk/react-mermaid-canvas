import type { StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';

export type Visibility = '+' | '-' | '#' | '~';
/** `$` static, `*` abstract. */
export type Classifier = '$' | '*';

export interface ClassAttribute {
  visibility?: Visibility;
  /** Text after the visibility, e.g. `String name` (generics kept as `~T~`). */
  text: string;
  classifier?: Classifier;
}

export interface ClassMethod {
  visibility?: Visibility;
  name: string;
  parameters: string;
  returnType?: string;
  classifier?: Classifier;
}

export interface ClassDef {
  id: string;
  label: string;
  /** Generic parameter from `Name~T~`. */
  generic?: string;
  annotations: string[];
  attributes: ClassAttribute[];
  methods: ClassMethod[];
  namespace?: string;
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

/** End of a relation (Mermaid: aggregation, extension, composition, dependency, lollipop). */
export type RelationHead = 'none' | 'extension' | 'composition' | 'aggregation' | 'dependency' | 'lollipop';

export interface ClassRelation {
  id: string;
  from: string;
  to: string;
  /** Lollipops become `ClassInterface` nodes, so they never appear here. */
  fromHead: Exclude<RelationHead, 'lollipop'>;
  toHead: Exclude<RelationHead, 'lollipop'>;
  line: 'solid' | 'dashed';
  label?: string;
  fromCardinality?: string;
  toCardinality?: string;
  lineNumber: number;
}

/** `M --() N` : N is an interface drawn as a lollipop attached to M. */
export interface ClassInterface {
  id: string;
  label: string;
}

export interface ClassNote {
  id: string;
  text: string;
  /** Class the note is attached to (`note for X "..."`). */
  for?: string;
}

export interface ClassNamespace {
  name: string;
  parent?: string;
}

export interface ClassModel {
  direction: Direction;
  classes: ClassDef[];
  relations: ClassRelation[];
  interfaces: ClassInterface[];
  notes: ClassNote[];
  namespaces: ClassNamespace[];
  classDefs: Map<string, StyleDeclarations>;
}

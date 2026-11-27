import type { StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';

export type StateKind =
  | 'state'
  | 'start'
  | 'end'
  | 'fork'
  | 'join'
  | 'choice'
  /** `state X { ... }` */
  | 'composite'
  /** One concurrent region of a composite split by `--`. */
  | 'region'
  | 'note';

export interface StateNode {
  id: string;
  kind: StateKind;
  /** Title: `state "…" as X`, else the first description, else the id. */
  label: string;
  /** Description lines shown under the title. */
  descriptions: string[];
  /** Enclosing composite or region. */
  parent?: string;
  /** `direction` inside a composite. */
  direction?: Direction;
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

export interface StateTransition {
  id: string;
  source: string;
  target: string;
  label?: string;
  line: number;
}

export interface StateNoteLink {
  note: string;
  state: string;
  position: 'left' | 'right';
}

export interface StateModel {
  direction: Direction;
  states: StateNode[];
  transitions: StateTransition[];
  noteLinks: StateNoteLink[];
  classDefs: Map<string, StyleDeclarations>;
}

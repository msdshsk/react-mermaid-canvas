import type { StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';

/** Cardinality at one end of a relationship (Mermaid: ONLY_ONE, ZERO_OR_ONE, ...). */
export type ErCardinality = 'one' | 'zero-or-one' | 'one-or-many' | 'zero-or-many';

export type ErAttributeKey = 'PK' | 'FK' | 'UK';

export interface ErAttribute {
  type: string;
  name: string;
  keys: ErAttributeKey[];
  comment?: string;
}

export interface ErEntity {
  /** Name as written (quotes removed). Used as the node id. */
  name: string;
  /** Display name from `name["Alias"]`. */
  alias?: string;
  attributes: ErAttribute[];
  /** Classes from `:::cls` and `class A cls`, in order. */
  classes: string[];
  /** Inline `style A ...`. */
  style?: StyleDeclarations;
  /** Group from `%% @group` (library extension). */
  group?: string;
  /** Line of the first mention. */
  line: number;
}

export interface ErRelationship {
  id: string;
  /** Left entity. */
  from: string;
  /** Right entity. */
  to: string;
  /** Cardinality at the `from` end (left symbol, e.g. `||` in `A ||--o{ B`). */
  fromCardinality: ErCardinality;
  /** Cardinality at the `to` end (right symbol, e.g. `o{`). */
  toCardinality: ErCardinality;
  /** `--` / `to` (solid) vs `..` / `optionally to` (dashed). */
  identifying: boolean;
  label?: string;
  /** Attribute on `from` taking part in the relationship (inferred or `%% @ref`). */
  fromAttribute?: string;
  /** Attribute on `to` taking part in the relationship (inferred or `%% @ref`). */
  toAttribute?: string;
  line: number;
}

export interface ErGroup {
  name: string;
  entities: string[];
}

export interface ErModel {
  direction?: Direction;
  entities: ErEntity[];
  relationships: ErRelationship[];
  groups: ErGroup[];
  classDefs: Map<string, StyleDeclarations>;
}

import type { StyleDeclarations } from '../../core/syntax/style';
import type { Direction } from '../../core/types';

export type RequirementKind =
  | 'requirement'
  | 'functionalRequirement'
  | 'interfaceRequirement'
  | 'performanceRequirement'
  | 'physicalRequirement'
  | 'designConstraint';

export type RequirementRelationType =
  | 'contains'
  | 'copies'
  | 'derives'
  | 'satisfies'
  | 'verifies'
  | 'refines'
  | 'traces';

export interface Requirement {
  name: string;
  kind: RequirementKind;
  /** `id:` field. */
  reqId?: string;
  text?: string;
  risk?: string;
  verifyMethod?: string;
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

export interface RequirementElement {
  name: string;
  type?: string;
  docRef?: string;
  classes: string[];
  style?: StyleDeclarations;
  line: number;
}

export interface RequirementRelation {
  id: string;
  source: string;
  target: string;
  type: RequirementRelationType;
  line: number;
}

export interface RequirementModel {
  direction: Direction;
  requirements: Requirement[];
  elements: RequirementElement[];
  relations: RequirementRelation[];
  classDefs: Map<string, StyleDeclarations>;
}

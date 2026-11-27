export type ArchSide = 'L' | 'R' | 'T' | 'B';

export interface ArchService {
  id: string;
  /** `database`, `server`, `disk`, `cloud`, `internet`, or an iconify name (`logos:aws-s3`). */
  icon?: string;
  /** Text in `[...]`. */
  title?: string;
  group?: string;
  line: number;
}

export interface ArchJunction {
  id: string;
  group?: string;
  line: number;
}

export interface ArchGroup {
  id: string;
  icon?: string;
  title?: string;
  parent?: string;
  line: number;
}

export interface ArchEdge {
  id: string;
  source: string;
  sourceSide: ArchSide;
  /** Arrow head at the source (`<--`). */
  sourceArrow: boolean;
  /** `a{group}:R` — the edge leaves from the group that contains `a`. */
  sourceGroup: boolean;
  target: string;
  targetSide: ArchSide;
  targetArrow: boolean;
  targetGroup: boolean;
  label?: string;
  line: number;
}

export interface ArchModel {
  services: ArchService[];
  junctions: ArchJunction[];
  groups: ArchGroup[];
  edges: ArchEdge[];
}

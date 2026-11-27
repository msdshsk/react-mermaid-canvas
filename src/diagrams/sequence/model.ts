export type ParticipantKind =
  | 'participant'
  | 'actor'
  | 'boundary'
  | 'control'
  | 'entity'
  | 'database'
  | 'collections'
  | 'queue';

export interface Participant {
  id: string;
  label: string;
  kind: ParticipantKind;
  /** Index into `boxes`. */
  box?: number;
  /** Created by `create participant X` (drawn where it is created). */
  created: boolean;
  /** Destroyed by `destroy X` (lifeline ends with a cross, no footer). */
  destroyed: boolean;
  line: number;
}

export interface SequenceBox {
  title?: string;
  color?: string;
  participants: string[];
}

/** Line: `-` solid / `--` dotted. Head: `>>` arrow, `>` none, `x` cross, `)` async. */
export type MessageHead = 'arrow' | 'none' | 'cross' | 'async';

export type BlockKind = 'loop' | 'alt' | 'opt' | 'par' | 'critical' | 'break' | 'rect';

export type SequenceEvent =
  | {
      type: 'message';
      id: string;
      from: string;
      to: string;
      text: string;
      dotted: boolean;
      head: MessageHead;
      /** `<<->>` / `<<-->>` */
      bidirectional: boolean;
      /** Autonumber value, if numbering is on. */
      number?: number;
      line: number;
    }
  | { type: 'note'; id: string; placement: 'left' | 'right' | 'over'; actors: string[]; text: string; line: number }
  /** Start of an activation bar; `id` names the bar. */
  | { type: 'activate'; id: string; actor: string; line: number }
  | { type: 'deactivate'; id: string; actor: string; line: number }
  | { type: 'block-start'; id: string; kind: BlockKind; label: string; line: number }
  /** `else` / `and` / `option` inside the current block. */
  | { type: 'block-divider'; id: string; block: string; label: string; line: number }
  | { type: 'block-end'; id: string; line: number }
  /** `create participant X`: X appears at the next message. */
  | { type: 'create'; actor: string; line: number }
  /** `destroy X`: X's lifeline ends at the next message that involves it. */
  | { type: 'destroy'; actor: string; line: number };

export interface SequenceModel {
  title?: string;
  participants: Participant[];
  boxes: SequenceBox[];
  events: SequenceEvent[];
}

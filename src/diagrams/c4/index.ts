import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode } from '../../core/graph';
import type { StyleDeclarations } from '../../core/syntax/style';
import type { C4ElementKind, C4Model, C4RelKind, C4Variant } from './model';
import { parseC4 } from './parser';

export type { C4Model, C4Element, C4Boundary, C4Rel, C4ElementKind, C4Variant, C4RelKind } from './model';

/** Payload of `c4.element` nodes. */
export interface C4ElementData {
  kind: C4ElementKind;
  variant: C4Variant;
  external: boolean;
  label: string;
  techn?: string;
  descr?: string;
  style: StyleDeclarations;
}

/** Payload of `c4.boundary` group nodes. */
export interface C4BoundaryData {
  label: string;
  type: string;
  descr?: string;
}

/** Payload of `c4.rel` edges. */
export interface C4RelData {
  kind: C4RelKind;
  techn?: string;
  style: StyleDeclarations;
}

export const c4Diagram: DiagramDefinition<C4Model> = {
  kind: 'c4',
  parse: parseC4,
  toGraph(model): CanvasGraph {
    const nodes: CanvasNode[] = [
      ...model.boundaries.map(
        (b): CanvasNode<C4BoundaryData> => ({
          id: b.id,
          type: 'c4.boundary',
          label: b.label,
          parentId: b.parent,
          isGroup: true,
          data: { label: b.label, type: b.type, descr: b.descr },
        }),
      ),
      ...model.elements.map(
        (e): CanvasNode<C4ElementData> => ({
          id: e.id,
          type: 'c4.element',
          label: e.label,
          parentId: e.boundary,
          data: {
            kind: e.kind,
            variant: e.variant,
            external: e.external,
            label: e.label,
            techn: e.techn,
            descr: e.descr,
            style: e.style ?? {},
          },
        }),
      ),
    ];
    const edges: CanvasEdge<C4RelData>[] = model.rels.map((r) => ({
      id: r.id,
      // Rel_Back(a, b) reads "b → a": draw the arrow towards `from`.
      source: r.kind === 'rel_b' ? r.to : r.from,
      target: r.kind === 'rel_b' ? r.from : r.to,
      type: 'c4.rel',
      // The technology is a second label line, so it is measured with the label.
      label: [r.label, r.techn ? `[${r.techn}]` : undefined].filter(Boolean).join('\n') || undefined,
      data: { kind: r.kind, techn: r.techn, style: r.style ?? {} },
    }));
    return { kind: 'c4', direction: 'TB', nodes, edges, title: model.title };
  },
  layout: { algorithm: 'layered', nodeSpacing: 60, rankSpacing: 90 },
};

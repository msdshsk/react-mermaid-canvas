import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode } from '../../core/graph';
import { resolveStyle, type StyleDeclarations } from '../../core/syntax/style';
import type { ClassAttribute, ClassMethod, ClassModel, RelationHead } from './model';
import { parseClassDiagram } from './parser';

export type {
  ClassModel,
  ClassDef,
  ClassAttribute,
  ClassMethod,
  ClassRelation,
  ClassNote,
  ClassNamespace,
  ClassInterface,
  RelationHead,
  Visibility,
  Classifier,
} from './model';

/** Payload of `class.class` nodes. */
export interface ClassNodeData {
  label: string;
  generic?: string;
  annotations: string[];
  attributes: ClassAttribute[];
  methods: ClassMethod[];
  classes: string[];
  style: StyleDeclarations;
}

/** Payload of `class.relation` edges. */
export interface ClassRelationData {
  fromHead: Exclude<RelationHead, 'lollipop'>;
  toHead: Exclude<RelationHead, 'lollipop'>;
  line: 'solid' | 'dashed';
  fromCardinality?: string;
  toCardinality?: string;
}

/** Payload of note nodes (`class.note`, `state.note`). */
export interface NoteData {
  text: string;
}

export const classDiagram: DiagramDefinition<ClassModel> = {
  kind: 'class',
  parse: parseClassDiagram,
  toGraph(model): CanvasGraph {
    const styleCtx = { classDefs: model.classDefs };
    const nodes: CanvasNode[] = [
      ...model.namespaces.map((ns) => ({
        id: ns.name,
        type: 'class.namespace',
        label: ns.name,
        parentId: ns.parent,
        isGroup: true,
        data: { name: ns.name },
      })),
      ...model.classes.map(
        (c): CanvasNode<ClassNodeData> => ({
          id: c.id,
          type: 'class.class',
          label: c.label,
          parentId: c.namespace,
          data: {
            label: c.label,
            generic: c.generic,
            annotations: c.annotations,
            attributes: c.attributes,
            methods: c.methods,
            classes: c.classes,
            style: resolveStyle(c.classes, c.style, styleCtx),
          },
        }),
      ),
      ...model.interfaces.map((i) => ({
        id: i.id,
        type: 'class.interface',
        label: i.label,
        data: { label: i.label },
      })),
      ...model.notes.map(
        (n): CanvasNode<NoteData> => ({ id: n.id, type: 'class.note', label: n.text, data: { text: n.text } }),
      ),
    ];
    const edges: CanvasEdge[] = [
      ...model.notes
        .filter((n) => n.for)
        .map((n) => ({
          id: `edgeNote${n.id.slice(4)}`,
          source: n.id,
          target: n.for!,
          type: 'class.note-link',
          data: {},
        })),
      ...model.relations.map(
        (r): CanvasEdge<ClassRelationData> => ({
          id: r.id,
          source: r.from,
          target: r.to,
          type: 'class.relation',
          label: r.label,
          data: {
            fromHead: r.fromHead,
            toHead: r.toHead,
            line: r.line,
            fromCardinality: r.fromCardinality,
            toCardinality: r.toCardinality,
          },
        }),
      ),
    ];
    return { kind: 'class', direction: model.direction, nodes, edges };
  },
  layout: { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 70 },
};

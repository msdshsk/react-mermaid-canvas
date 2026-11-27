import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasEdge, CanvasGraph, CanvasNode } from '../../core/graph';
import { resolveStyle, type StyleDeclarations } from '../../core/syntax/style';
import type { RequirementKind, RequirementModel, RequirementRelationType } from './model';
import { parseRequirementDiagram } from './parser';

export type {
  RequirementModel,
  Requirement,
  RequirementElement,
  RequirementRelation,
  RequirementKind,
  RequirementRelationType,
} from './model';

/** Payload of `requirement.requirement` and `requirement.element` nodes. */
export interface RequirementNodeData {
  /** Stereotype shown above the name, e.g. `Functional Requirement`, `Element`. */
  stereotype: string;
  name: string;
  /** Rows shown under the name, in order (label → value). */
  fields: Array<[string, string]>;
  classes: string[];
  style: StyleDeclarations;
}

/** Payload of `requirement.relation` edges. */
export interface RequirementRelationData {
  type: RequirementRelationType;
}

const STEREOTYPE: Record<RequirementKind, string> = {
  requirement: 'Requirement',
  functionalRequirement: 'Functional Requirement',
  interfaceRequirement: 'Interface Requirement',
  performanceRequirement: 'Performance Requirement',
  physicalRequirement: 'Physical Requirement',
  designConstraint: 'Design Constraint',
};

export const requirementDiagram: DiagramDefinition<RequirementModel> = {
  kind: 'requirement',
  parse: parseRequirementDiagram,
  toGraph(model): CanvasGraph {
    const styleCtx = { classDefs: model.classDefs };
    const field = (label: string, v: string | undefined): Array<[string, string]> => (v ? [[label, v]] : []);
    const nodes: CanvasNode<RequirementNodeData>[] = [
      ...model.requirements.map((r) => ({
        id: r.name,
        type: 'requirement.requirement',
        label: r.name,
        data: {
          stereotype: STEREOTYPE[r.kind],
          name: r.name,
          fields: [
            ...field('ID', r.reqId),
            ...field('Text', r.text),
            ...field('Risk', r.risk),
            ...field('Verification', r.verifyMethod),
          ],
          classes: r.classes,
          style: resolveStyle(r.classes, r.style, styleCtx),
        },
      })),
      ...model.elements.map((e) => ({
        id: e.name,
        type: 'requirement.element',
        label: e.name,
        data: {
          stereotype: 'Element',
          name: e.name,
          fields: [...field('Type', e.type), ...field('Doc Ref', e.docRef)],
          classes: e.classes,
          style: resolveStyle(e.classes, e.style, styleCtx),
        },
      })),
    ];
    const edges: CanvasEdge<RequirementRelationData>[] = model.relations.map((r) => ({
      id: r.id,
      source: r.source,
      target: r.target,
      type: 'requirement.relation',
      label: `«${r.type}»`,
      data: { type: r.type },
    }));
    return { kind: 'requirement', direction: model.direction, nodes, edges };
  },
  layout: { algorithm: 'layered', nodeSpacing: 50, rankSpacing: 80 },
};

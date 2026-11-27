import type { DiagramDefinition } from '../../core/diagram';
import type { CanvasGraph, CanvasNode } from '../../core/graph';
import { resolveStyle, type StyleDeclarations } from '../../core/syntax/style';
import type { ErAttribute, ErCardinality, ErModel } from './model';
import { parseEr } from './parser';

export type { ErModel, ErEntity, ErAttribute, ErAttributeKey, ErRelationship, ErCardinality, ErGroup } from './model';

/** Payload of `er.entity` nodes. */
export interface ErEntityData {
  name: string;
  alias?: string;
  attributes: ErAttribute[];
  classes: string[];
  style: StyleDeclarations;
}

/** Payload of `er.relationship` edges. */
export interface ErRelationshipData {
  fromCardinality: ErCardinality;
  toCardinality: ErCardinality;
  identifying: boolean;
  fromAttribute?: string;
  toAttribute?: string;
}

/** Id of the group node created for `%% @group <name>`. */
export const erGroupId = (name: string) => `@group:${name}`;

export const erDiagram: DiagramDefinition<ErModel> = {
  kind: 'er',
  parse: parseEr,
  toGraph(model): CanvasGraph {
    const groupNodes: CanvasNode[] = model.groups.map((g) => ({
      id: erGroupId(g.name),
      type: 'er.group',
      label: g.name,
      isGroup: true,
      data: { name: g.name },
    }));
    const entityNodes: CanvasNode<ErEntityData>[] = model.entities.map((e) => ({
      id: e.name,
      type: 'er.entity',
      label: e.alias ?? e.name,
      parentId: e.group ? erGroupId(e.group) : undefined,
      data: {
        name: e.name,
        alias: e.alias,
        attributes: e.attributes,
        classes: e.classes,
        style: resolveStyle(e.classes, e.style, { classDefs: model.classDefs }),
      },
    }));
    return {
      kind: 'er',
      direction: model.direction ?? 'TB',
      nodes: [...groupNodes, ...entityNodes],
      edges: model.relationships.map((r) => ({
        id: r.id,
        source: r.from,
        target: r.to,
        type: 'er.relationship',
        label: r.label,
        data: {
          fromCardinality: r.fromCardinality,
          toCardinality: r.toCardinality,
          identifying: r.identifying,
          fromAttribute: r.fromAttribute,
          toAttribute: r.toAttribute,
        } satisfies ErRelationshipData,
      })),
    };
  },
  layout: { algorithm: 'layered', nodeSpacing: 60, rankSpacing: 90 },
};

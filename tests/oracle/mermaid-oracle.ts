/**
 * Dev-only bridge to the real Mermaid parser. Tests use it as an oracle to
 * catch drift between our parsers and Mermaid's grammar. Mermaid is a
 * devDependency only; nothing under src/ may import it.
 *
 * Requires the jsdom test environment (`// @vitest-environment jsdom`).
 * `getDiagramFromText` and the `db` getters are Mermaid internals: if a
 * Mermaid upgrade breaks them, only these tests need updating.
 */
import mermaid from 'mermaid';
import type { DiagramKind } from '../../src/core';

let initialized = false;
function init() {
  if (!initialized) {
    mermaid.initialize({ startOnLoad: false });
    initialized = true;
  }
}

const MERMAID_TYPE_TO_KIND: Record<string, DiagramKind> = {
  'flowchart-v2': 'flowchart',
  // Mermaid's swimlane diagram (`swimlane-beta`) is flowchart syntax.
  swimlane: 'flowchart',
  flowchart: 'flowchart',
  'flowchart-elk': 'flowchart',
  er: 'er',
  classDiagram: 'class',
  class: 'class',
  stateDiagram: 'state',
  state: 'state',
  sequence: 'sequence',
  requirement: 'requirement',
  mindmap: 'mindmap',
  architecture: 'architecture',
  c4: 'c4',
  pie: 'pie',
  gantt: 'gantt',
};

export type OracleResult = { ok: true; kind: DiagramKind | string } | { ok: false; error: string };

export async function mermaidParse(source: string): Promise<OracleResult> {
  init();
  try {
    const r = (await mermaid.parse(source)) as { diagramType: string };
    return { ok: true, kind: MERMAID_TYPE_TO_KIND[r.diagramType] ?? r.diagramType };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function mermaidDb(source: string): Promise<any> {
  init();
  const api = (mermaid as unknown as { mermaidAPI: { getDiagramFromText: (t: string) => Promise<{ db: unknown }> } })
    .mermaidAPI;
  return (await api.getDiagramFromText(source)).db;
}

const FLOW_SHAPE: Record<string, string> = {
  square: 'rect',
  rect: 'rect',
  round: 'round',
  stadium: 'stadium',
  subroutine: 'subroutine',
  cylinder: 'cylinder',
  circle: 'circle',
  doublecircle: 'double-circle',
  odd: 'asymmetric',
  diamond: 'diamond',
  hexagon: 'hexagon',
  lean_right: 'lean-right',
  lean_left: 'lean-left',
  trapezoid: 'trapezoid',
  inv_trapezoid: 'inv-trapezoid',
};

const FLOW_HEADS: Record<string, [string, string]> = {
  arrow_point: ['none', 'arrow'],
  arrow_open: ['none', 'none'],
  arrow_circle: ['none', 'circle'],
  arrow_cross: ['none', 'cross'],
  double_arrow_point: ['arrow', 'arrow'],
  double_arrow_circle: ['circle', 'circle'],
  double_arrow_cross: ['cross', 'cross'],
};

/** Mermaid's flowchart db, normalised to our model's vocabulary. */
export async function mermaidFlowchart(source: string) {
  const db = await mermaidDb(source);
  const subgraphs = (db.getSubGraphs() as any[]).map((s) => ({
    id: s.id as string,
    title: s.title as string,
    members: [...(s.nodes as string[])].sort(),
    direction: s.dir ?? undefined,
  }));
  const subgraphIds = new Set(subgraphs.map((s) => s.id));
  return {
    nodes: [...(db.getVertices() as Map<string, any>).values()]
      .filter((v) => !subgraphIds.has(v.id))
      .map((v) => ({
        id: v.id as string,
        label: v.text as string,
        shape: v.type ? (FLOW_SHAPE[v.type] ?? v.type) : 'rect',
        classes: (v.classes as string[]).filter((c) => c !== 'clickable'),
      })),
    links: (db.getEdges() as any[]).map((e) => ({
      id: e.id as string,
      source: e.start as string,
      target: e.end as string,
      start: FLOW_HEADS[e.type]?.[0] ?? e.type,
      end: FLOW_HEADS[e.type]?.[1] ?? e.type,
      stroke: e.stroke as string,
      label: (e.text as string) || undefined,
      length: e.length as number,
    })),
    subgraphs,
  };
}

const CLASS_HEAD: Record<string, string> = {
  '0': 'aggregation',
  '1': 'extension',
  '2': 'composition',
  '3': 'dependency',
  '4': 'lollipop',
  none: 'none',
};

/** Mermaid's class db, normalised to our model's vocabulary. */
export async function mermaidClass(source: string) {
  const db = await mermaidDb(source);
  const data = db.getData();
  const opt = (s: string | null | undefined) => (s ? s : undefined);
  return {
    classes: [...(db.getClasses() as Map<string, any>).values()].map((c) => ({
      id: c.id as string,
      label: c.label as string,
      generic: opt(c.type),
      annotations: c.annotations as string[],
      attributes: (c.members as any[]).map((m) => ({
        visibility: opt(m.visibility),
        text: m.id as string,
        classifier: opt(m.classifier),
      })),
      methods: (c.methods as any[]).map((m) => ({
        visibility: opt(m.visibility),
        name: m.id as string,
        parameters: (m.parameters as string) ?? '',
        returnType: opt(m.returnType),
        classifier: opt(m.classifier),
      })),
      namespace: opt(c.parent),
    })),
    relations: (db.getRelations() as any[]).map((r, i) => ({
      id: data.edges.filter((e: any) => !String(e.id).startsWith('edgeNote'))[i]?.id as string,
      from: r.id1 as string,
      to: r.id2 as string,
      // Lollipop ends are modelled as interface nodes on our side.
      fromHead: CLASS_HEAD[String(r.relation.type1)] === 'lollipop' ? 'none' : CLASS_HEAD[String(r.relation.type1)],
      toHead: CLASS_HEAD[String(r.relation.type2)] === 'lollipop' ? 'none' : CLASS_HEAD[String(r.relation.type2)],
      line: r.relation.lineType === 1 ? 'dashed' : 'solid',
      label: opt(r.title),
      fromCardinality: r.relationTitle1 === 'none' ? undefined : r.relationTitle1,
      toCardinality: r.relationTitle2 === 'none' ? undefined : r.relationTitle2,
    })),
    notes: (data.nodes as any[])
      .filter((n) => n.shape === 'note')
      .map((n) => ({ id: n.id as string, text: (n.label as string).replace(/\\n/g, '\n') })),
    noteEdges: (data.edges as any[])
      .filter((e) => String(e.id).startsWith('edgeNote'))
      .map((e) => ({ id: e.id as string, source: e.start as string, target: e.end as string })),
    interfaces: (data.nodes as any[])
      .filter((n) => String(n.id).startsWith('interface'))
      .map((n) => ({ id: n.id as string, label: n.label as string })),
  };
}

const STATE_SHAPE: Record<string, string> = {
  stateStart: 'start',
  stateEnd: 'end',
  rect: 'state',
  rectWithTitle: 'state',
  roundedWithTitle: 'composite',
  fork: 'fork',
  join: 'join',
  choice: 'choice',
};

/**
 * Mermaid's state layout data, normalised. Notes (noteGroup/note) and
 * concurrency dividers are left out: Mermaid wraps them in synthetic groups
 * with random ids. Parents inside a divider are mapped to the composite.
 */
export async function mermaidState(source: string) {
  const db = await mermaidDb(source);
  const data = db.getData();
  const nodes = data.nodes as any[];
  const dividers = new Map(nodes.filter((n) => n.shape === 'divider').map((n) => [n.id as string, n.parentId as string]));
  return {
    direction: db.getDirection?.() as string | undefined,
    states: nodes
      .filter((n) => STATE_SHAPE[n.shape])
      .map((n) => ({
        id: n.id as string,
        kind: STATE_SHAPE[n.shape],
        label: n.label as string,
        descriptions: (n.description as string[] | undefined) ?? [],
        parent: (dividers.get(n.parentId) ?? n.parentId ?? undefined) as string | undefined,
        classes: String(n.cssClasses ?? '')
          .split(/\s+/)
          .filter((c) => c && !c.startsWith('statediagram')),
      })),
    transitions: (data.edges as any[])
      .filter((e) => !String(e.classes ?? '').includes('note-edge'))
      .map((e) => ({ source: e.start as string, target: e.end as string, label: (e.label as string) || undefined })),
  };
}

const SEQ_MESSAGE: Record<number, { dotted: boolean; head: string; bidirectional: boolean }> = {
  0: { dotted: false, head: 'arrow', bidirectional: false },
  1: { dotted: true, head: 'arrow', bidirectional: false },
  3: { dotted: false, head: 'cross', bidirectional: false },
  4: { dotted: true, head: 'cross', bidirectional: false },
  5: { dotted: false, head: 'none', bidirectional: false },
  6: { dotted: true, head: 'none', bidirectional: false },
  24: { dotted: false, head: 'async', bidirectional: false },
  25: { dotted: true, head: 'async', bidirectional: false },
  33: { dotted: false, head: 'arrow', bidirectional: true },
  34: { dotted: true, head: 'arrow', bidirectional: true },
};
const SEQ_BLOCK_START: Record<number, string> = { 10: 'loop', 12: 'alt', 15: 'opt', 19: 'par', 22: 'rect', 27: 'critical', 30: 'break', 32: 'par' };
const SEQ_BLOCK_END = new Set([11, 14, 16, 21, 23, 29, 31]);
const SEQ_DIVIDER = new Set([13, 20, 28]);

/** Mermaid's sequence db as a comparable event list (ids and line numbers dropped). */
export async function mermaidSequence(source: string) {
  const db = await mermaidDb(source);
  const strip = (s: string) => s.replace(/^"(.*)"$/, '$1');
  const events: unknown[] = [];
  for (const m of db.getMessages() as any[]) {
    const t = m.type as number;
    if (SEQ_MESSAGE[t]) events.push({ type: 'message', from: m.from, to: m.to, text: m.message, ...SEQ_MESSAGE[t] });
    else if (t === 2) {
      events.push({
        type: 'note',
        placement: ['left', 'right', 'over'][m.placement],
        actors: m.from === m.to ? [m.from] : [m.from, m.to],
        text: m.message,
      });
    } else if (t === 17) events.push({ type: 'activate', actor: m.from });
    else if (t === 18) events.push({ type: 'deactivate', actor: m.from });
    else if (SEQ_BLOCK_START[t]) events.push({ type: 'block-start', kind: SEQ_BLOCK_START[t], label: m.message });
    else if (SEQ_DIVIDER.has(t)) events.push({ type: 'block-divider', label: m.message });
    else if (SEQ_BLOCK_END.has(t)) events.push({ type: 'block-end' });
  }
  const actors = db.getActors() as Map<string, any>;
  return {
    participants: [...actors.values()].map((a) => ({ id: a.name as string, label: strip(a.description as string), kind: a.type as string })),
    boxes: (db.getBoxes() as any[]).map((b) => ({ title: b.name || undefined, participants: b.actorKeys as string[] })),
    created: Object.keys(Object.fromEntries(db.getCreatedActors() as Map<string, number>)),
    destroyed: Object.keys(Object.fromEntries(db.getDestroyedActors() as Map<string, number>)),
    events,
  };
}

/** Mermaid's requirement db, normalised. */
export async function mermaidRequirement(source: string) {
  const db = await mermaidDb(source);
  const opt = (s: string | undefined) => (s ? s : undefined);
  return {
    direction: db.getDirection?.() as string | undefined,
    requirements: [...(db.getRequirements() as Map<string, any>).values()].map((r) => ({
      name: r.name as string,
      type: r.type as string,
      reqId: opt(r.requirementId),
      text: opt(r.text),
      risk: opt(r.risk),
      verifyMethod: opt(r.verifyMethod),
      classes: (r.classes as string[]).filter((c) => c !== 'default'),
    })),
    elements: [...(db.getElements() as Map<string, any>).values()].map((e) => ({
      name: e.name as string,
      type: opt(e.type),
      docRef: opt(e.docRef),
      classes: (e.classes as string[]).filter((c) => c !== 'default'),
    })),
    relations: (db.getRelationships() as any[]).map((r) => ({ source: r.src, target: r.dst, type: r.type })),
  };
}

const MINDMAP_SHAPE = ['default', 'rounded', 'rect', 'circle', 'cloud', 'bang', 'hexagon'];

/** Mermaid's mindmap tree, flattened depth-first. */
export async function mermaidMindmap(source: string) {
  const db = await mermaidDb(source);
  const out: Array<{ nodeId: string; text: string; shape: string; parent?: string; icon?: string; classes: string[] }> = [];
  const walk = (n: any, parent?: string) => {
    out.push({
      nodeId: n.nodeId,
      text: n.descr,
      shape: MINDMAP_SHAPE[n.type] ?? String(n.type),
      parent,
      icon: n.icon || undefined,
      classes: n.class ? String(n.class).split(/\s+/).filter(Boolean) : [],
    });
    for (const c of n.children ?? []) walk(c, n.nodeId);
  };
  walk(db.getMindmap());
  return out;
}

/** Mermaid's architecture db, normalised. */
export async function mermaidArchitecture(source: string) {
  const db = await mermaidDb(source);
  return {
    services: (db.getServices() as any[]).map((s) => ({ id: s.id, icon: s.icon, title: s.title, group: s.in })),
    junctions: (db.getJunctions() as any[]).map((j) => ({ id: j.id, group: j.in })),
    groups: (db.getGroups() as any[]).map((g) => ({ id: g.id, icon: g.icon, title: g.title, parent: g.in })),
    edges: (db.getEdges() as any[]).map((e) => ({
      source: e.lhsId,
      sourceSide: e.lhsDir,
      sourceArrow: e.lhsInto,
      sourceGroup: e.lhsGroup,
      target: e.rhsId,
      targetSide: e.rhsDir,
      targetArrow: e.rhsInto,
      targetGroup: e.rhsGroup,
      label: e.title || undefined,
    })),
  };
}

/** Mermaid's C4 db, normalised. */
export async function mermaidC4(source: string) {
  const db = await mermaidDb(source);
  const txt = (v: any) => (v?.text ? (v.text as string) : undefined);
  const parent = (p: string) => (p && p !== 'global' ? p : undefined);
  return {
    elements: (db.getC4ShapeArray() as any[]).map((s) => ({
      id: s.alias,
      type: s.typeC4Shape.text,
      label: txt(s.label),
      techn: txt(s.techn),
      descr: txt(s.descr),
      boundary: parent(s.parentBoundary),
    })),
    boundaries: ((db.getBoundaries?.() ?? db.getBoundarys?.()) as any[])
      .filter((b) => b.alias !== 'global')
      .map((b) => ({ id: b.alias, label: txt(b.label), type: txt(b.type), parent: parent(b.parentBoundary) })),
    rels: (db.getRels() as any[]).map((r) => ({ kind: r.type, from: r.from, to: r.to, label: txt(r.label), techn: txt(r.techn) })),
  };
}

const CARD: Record<string, string> = {
  ONLY_ONE: 'one',
  ZERO_OR_ONE: 'zero-or-one',
  ONE_OR_MORE: 'one-or-many',
  ZERO_OR_MORE: 'zero-or-many',
};

/** Mermaid's ER db, normalised to our model's vocabulary. */
export async function mermaidEr(source: string) {
  const db = await mermaidDb(source);
  const entities = [...(db.getEntities() as Map<string, any>).entries()];
  const idToName = new Map(entities.map(([name, e]) => [e.id as string, name]));
  return {
    entities: entities.map(([name, e]) => ({
      name,
      alias: e.alias || undefined,
      attributes: (e.attributes ?? []).map((a: any) => ({
        type: a.type,
        name: a.name,
        keys: a.keys ?? [],
        comment: a.comment || undefined,
      })),
    })),
    // Mermaid's cardA is the cardinality next to entityB and vice versa.
    relationships: (db.getRelationships() as any[]).map((r) => ({
      from: idToName.get(r.entityA),
      to: idToName.get(r.entityB),
      fromCardinality: CARD[r.relSpec.cardB],
      toCardinality: CARD[r.relSpec.cardA],
      identifying: r.relSpec.relType === 'IDENTIFYING',
      label: r.roleA,
    })),
  };
}

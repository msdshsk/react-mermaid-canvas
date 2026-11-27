// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  architectureDiagram,
  c4Diagram,
  mindmapDiagram,
  parseDiagram,
  requirementDiagram,
  sequenceDiagram,
  type ArchModel,
  type C4Model,
  type DiagramDefinition,
  type MindmapModel,
  type RequirementModel,
  type SequenceModel,
} from '../../src/core';
import {
  mermaidArchitecture,
  mermaidC4,
  mermaidMindmap,
  mermaidParse,
  mermaidRequirement,
  mermaidSequence,
} from './mermaid-oracle';

async function ours<M>(src: string, def: DiagramDefinition<M>) {
  const accepted = await mermaidParse(src);
  expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);
  const parsed = parseDiagram(src, { diagrams: [def] });
  expect(parsed.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  return parsed.model as M;
}

const SEQUENCE: Record<string, string> = {
  'messages, activations, notes': `sequenceDiagram
    participant A as Alice
    actor B as 利用者
    participant DB@{ "type": "database" }
    participant Q@{ "type": "queue" }
    A->>B: Hello
    B-->>A: Hi
    A-)DB: async
    A-xDB: cross
    A--)B: dotted async
    A->B: open
    A-->B: dotted open
    A<<->>B: both
    A<<-->>B: both dotted
    A--xB: dotted cross
    activate A
    A->>+DB: activate DB
    DB-->>-A: done
    deactivate A
    A->>A: self
    Note right of A: note1
    Note left of B: left
    Note over A,B: shared
    B->>Q: enqueue`,
  'blocks': `sequenceDiagram
    A->>B: start
    loop 毎分
      A->>B: ping
    end
    alt 成功
      B->>A: ok
    else 失敗
      B->>A: ng
    else
      B->>A: other
    end
    opt 任意
      A->>B: maybe
    end
    par 並行1
      A->>B: p1
    and 並行2
      A->>B: p2
    end
    critical 重要
      A->>B: c
    option 代替
      A->>B: d
    end
    break 中断
      A->>B: e
    end
    rect rgb(200,220,255)
      loop nested
        A->>B: in rect
      end
    end`,
  'boxes, create, destroy, autonumber': `sequenceDiagram
    autonumber
    box 社内
      participant A
      participant B
    end
    participant C
    A->>B: x
    create participant D
    A->>D: create
    destroy D
    D->>A: bye
    B->>C: y; C->>A: z`,
};

describe('sequence parser agrees with Mermaid', () => {
  it.each(Object.entries(SEQUENCE))('%s', async (_n, src) => {
    const model = await ours<SequenceModel>(src, sequenceDiagram);
    const theirs = await mermaidSequence(src);
    expect(model.participants.map(({ id, label, kind }) => ({ id, label, kind }))).toEqual(theirs.participants);
    expect(model.boxes.map(({ title, participants }) => ({ title, participants }))).toEqual(theirs.boxes);
    expect(model.participants.filter((p) => p.created).map((p) => p.id)).toEqual(theirs.created);
    expect(model.participants.filter((p) => p.destroyed).map((p) => p.id)).toEqual(theirs.destroyed);
    const events = model.events
      .filter((e) => e.type !== 'create' && e.type !== 'destroy')
      .map((e) => {
        switch (e.type) {
          case 'message':
            return { type: e.type, from: e.from, to: e.to, text: e.text, dotted: e.dotted, head: e.head, bidirectional: e.bidirectional };
          case 'note':
            return { type: e.type, placement: e.placement, actors: e.actors, text: e.text };
          case 'activate':
          case 'deactivate':
            return { type: e.type, actor: e.actor };
          case 'block-start':
            return { type: e.type, kind: e.kind, label: e.label };
          case 'block-divider':
            return { type: e.type, label: e.label };
          default:
            return { type: e.type };
        }
      });
    expect(events).toEqual(theirs.events);
  });
});

const REQUIREMENT: Record<string, string> = {
  'requirements, elements, relations': `requirementDiagram
    requirement test_req {
      id: 1
      text: the test text.
      risk: high
      verifymethod: test
    }
    functionalRequirement func_req {
      id: 1.1
      text: "quoted text"
      risk: low
      verifymethod: inspection
    }
    performanceRequirement perf_req {
      id: 2
    }
    designConstraint dc {
      id: 3
    }
    element test_entity {
      type: simulation
      docref: reqs/test_entity
    }
    test_entity - satisfies -> test_req
    func_req - traces -> test_req
    test_req - contains -> func_req
    test_req <- copies - perf_req
    dc - derives -> test_req
    test_entity - verifies -> perf_req
    perf_req - refines -> func_req`,
  'quoted unicode names, direction, classes': `requirementDiagram
    direction LR
    requirement "機能 要件" {
      id: 1
      text: "日本語の要件"
    }
    element "要素 A" {
      type: "画面"
    }
    "要素 A" - satisfies -> "機能 要件"
    classDef hot fill:#f00
    class "機能 要件" hot`,
};

describe('requirement parser agrees with Mermaid', () => {
  it.each(Object.entries(REQUIREMENT))('%s', async (_n, src) => {
    const model = await ours<RequirementModel>(src, requirementDiagram);
    const theirs = await mermaidRequirement(src);
    const STEREO: Record<string, string> = {
      requirement: 'Requirement',
      functionalRequirement: 'Functional Requirement',
      interfaceRequirement: 'Interface Requirement',
      performanceRequirement: 'Performance Requirement',
      physicalRequirement: 'Physical Requirement',
      designConstraint: 'Design Constraint',
    };
    expect(model.direction).toBe(theirs.direction ?? 'TB');
    expect(
      model.requirements.map((r) => ({
        name: r.name,
        type: STEREO[r.kind],
        reqId: r.reqId,
        text: r.text,
        risk: r.risk,
        verifyMethod: r.verifyMethod,
        classes: r.classes,
      })),
    ).toEqual(theirs.requirements);
    expect(model.elements.map(({ name, type, docRef, classes }) => ({ name, type, docRef, classes }))).toEqual(theirs.elements);
    expect(model.relations.map(({ source, target, type }) => ({ source, target, type }))).toEqual(theirs.relations);
  });

  it('warns about unquoted non-ASCII names, which Mermaid rejects', async () => {
    const src = 'requirementDiagram\n requirement 機能要件 {\n id: 1\n }';
    expect((await mermaidParse(src)).ok).toBe(false);
    const parsed = parseDiagram(src, { diagrams: [requirementDiagram] });
    expect(parsed.diagnostics.map((d) => d.code)).toEqual(['requirement.unquoted-name']);
    expect((parsed.model as RequirementModel).requirements[0].name).toBe('機能要件');
  });
});

const MINDMAP = `mindmap
  root((仕様書))
    要件[要件]
      機能要件
      非機能要件(性能)
    設計{{設計}}
      ::icon(fa fa-book)
      画面))画面((
      DB)DB(
    テスト
      単体
      :::urgent large
      結合
        "\`**markdown**\`"`;

describe('mindmap parser agrees with Mermaid', () => {
  it('tree, shapes, icons, classes', async () => {
    const model = await ours<MindmapModel>(MINDMAP, mindmapDiagram);
    const theirs = await mermaidMindmap(MINDMAP);
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    expect(
      model.nodes.map((n) => ({
        nodeId: n.nodeId,
        text: n.text,
        shape: n.shape,
        parent: n.parent ? byId.get(n.parent)!.nodeId : undefined,
        icon: n.icon,
        classes: n.classes,
      })),
    ).toEqual(theirs);
  });
});

const ARCHITECTURE = `architecture-beta
    group api(cloud)[API]
    group inner(server)[Inner] in api
    service db(database)[Database] in api
    service disk1(disk)[Storage] in inner
    service server(server)[Server] in api
    service gateway(internet)[Gateway]
    service s3(logos:aws-s3)[S3 Bucket]
    junction j1
    junction j2 in api
    db:L -- R:server
    disk1:T -- B:server
    gateway:R --> L:server
    server:B -- T:j1
    j1:R <--> L:s3
    db{group}:B <-- T:s3`;

describe('architecture parser agrees with Mermaid', () => {
  it('groups, services, junctions, edges', async () => {
    const model = await ours<ArchModel>(ARCHITECTURE, architectureDiagram);
    const theirs = await mermaidArchitecture(ARCHITECTURE);
    expect(model.services.map(({ id, icon, title, group }) => ({ id, icon, title, group }))).toEqual(theirs.services);
    expect(model.junctions.map(({ id, group }) => ({ id, group }))).toEqual(theirs.junctions);
    expect(model.groups.map(({ id, icon, title, parent }) => ({ id, icon, title, parent }))).toEqual(theirs.groups);
    expect(
      model.edges.map(({ source, sourceSide, sourceArrow, sourceGroup, target, targetSide, targetArrow, targetGroup, label }) => ({
        source,
        sourceSide,
        sourceArrow,
        sourceGroup,
        target,
        targetSide,
        targetArrow,
        targetGroup,
        label,
      })),
    ).toEqual(theirs.edges);
  });
});

const C4: Record<string, string> = {
  context: `C4Context
    title System Context
    Person(customerA, "Banking Customer A", "A customer of the bank")
    Person_Ext(ext, "External")
    Enterprise_Boundary(b0, "BankBoundary0") {
      System(SystemAA, "Internet Banking System", "Allows customers to view")
      System_Boundary(b1, "Inner") {
        SystemDb(db, "DB", "stores")
        SystemQueue_Ext(q, "Queue")
      }
    }
    System_Ext(mail, "E-mail system", "The internal Microsoft Exchange")
    Rel(customerA, SystemAA, "Uses")
    BiRel(SystemAA, mail, "Sends e-mails", "SMTP")
    Rel_Back(db, SystemAA, "reads")
    Rel_U(q, db, "feeds")`,
  container: `C4Container
    Person(u, "利用者")
    Container_Boundary(c1, "App") {
      Container(spa, "SPA", "JavaScript, React", "UI")
      ContainerDb(db, "DB", "PostgreSQL", "stores")
      ContainerQueue_Ext(q, "Queue", "Kafka")
    }
    Boundary(b2, "Generic", "custom type") {
      Component(c, "Comp", "TS", "does")
      ComponentDb_Ext(cd, "Ext DB")
    }
    Rel_D(u, spa, "Uses", "HTTPS")
    Rel(spa, db, "Reads")
    UpdateRelStyle(u, spa, $textColor="red")`,
};

describe('C4 parser agrees with Mermaid', () => {
  it.each(Object.entries(C4))('%s', async (_n, src) => {
    const model = await ours<C4Model>(src, c4Diagram);
    const theirs = await mermaidC4(src);
    expect(
      model.elements.map((e) => ({
        id: e.id,
        type: `${e.external ? 'external_' : ''}${e.kind}${e.variant !== 'default' ? `_${e.variant}` : ''}`,
        label: e.label,
        techn: e.techn,
        descr: e.descr,
        boundary: e.boundary,
      })),
    ).toEqual(theirs.elements);
    expect(model.boundaries.map(({ id, label, type, parent }) => ({ id, label, type, parent }))).toEqual(theirs.boundaries);
    expect(model.rels.map(({ kind, from, to, label, techn }) => ({ kind, from, to, label, techn }))).toEqual(theirs.rels);
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDiagram } from '../../src/core';
import { flowchartDiagram, type FlowModel } from '../../src/diagrams/flowchart';
import { mermaidFlowchart, mermaidParse } from './mermaid-oracle';

const CORPUS: Record<string, string> = {
  'links and labels': `flowchart LR
    A-- text -->B
    C-. dotted .->D
    E== thick ==>F
    G-->|pipe|H
    I--- J
    K ~~~ L
    M --o N
    O --x P
    Q <--> R
    S ---> T
    U o--o V
    W x--x X
    Y -- "quoted -- text" --> Z
    A2---->B2
    C2-..->D2
    E2====>F2`,
  shapes: String.raw`flowchart TB
    A["quoted ; text"] --> B(round) --> C([stadium]) --> D[[sub]] --> E[(cyl)] --> F((circle))
    F --> G>asym] --> H{diamond} --> I{{hex}} --> J[/para/] --> K[\alt\] --> L[/trap\] --> M[\trapalt/]
    M --> N(((dbl)))
    O@{ shape: rect, label: "props" } --> P`,
  'japanese and markdown': `flowchart TD
    受注[受注を登録する] --> 与信{与信チェック}
    与信 -->|OK| 引当["\`**在庫**を引き当てる\`"]
    与信 -->|NG| 保留(受注保留)`,
  'chains, & and edge ids': `flowchart TB
    A & B --> C & D --> E
    A --> C
    E e1@--> F
    e1@{ animate: true }
    G-->H;H-->I`,
  'nested subgraphs and membership': `flowchart TB
    X --> A
    subgraph outer [外側]
      subgraph inner
        direction LR
        A --> B
      end
      B --> C
    end
    subgraph "quoted title"
      D
    end
    subgraph two words
      E
    end
    inner --> D
    outer --> E`,
  'styles and classes': `flowchart LR
    A:::hot --> B
    B --> C
    classDef hot fill:#f99,stroke:#900
    class B,C cold
    classDef cold fill:#99f
    style C fill:#ff0
    linkStyle 1 stroke:#f00`,
  'header with semicolon': 'graph TD;A-->B;B-->C',
  'swimlane-beta (lanes and a pool)': `swimlane-beta LR
    subgraph co["受注センター"]
      subgraph sales["営業"]
        a1(["注文を受ける"]) --> a2["見積を作る"]
      end
      subgraph acc["経理"]
        b1{"与信 OK?"}
      end
    end
    subgraph cust["顧客"]
      c1["見積を確認"]
    end
    a2 --> c1
    c1 -- "はい" --> b1
    b1 -. "NG" .-> a2`,
  'flowchart with layout: swimlanes': `---
config:
  layout: swimlanes
---
flowchart TB
  subgraph author["著者"]
    s1["書誌を入力"] --> s2["PDF を入稿"]
  end
  subgraph batch["バッチ"]
    s3["PDF を検証"]
  end
  s2 --> s3
  s3 -- "差戻" --> s1`,
};

describe('flowchart parser agrees with Mermaid', () => {
  it.each(Object.entries(CORPUS))('%s', async (_name, src) => {
    const accepted = await mermaidParse(src);
    expect(accepted.ok, accepted.ok ? '' : accepted.error).toBe(true);

    const ours = parseDiagram(src, { diagrams: [flowchartDiagram] });
    expect(ours.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const model = ours.model as FlowModel;
    const theirs = await mermaidFlowchart(src);

    expect(sortById(model.nodes.map(({ id, label, shape, classes }) => ({ id, label, shape, classes })))).toEqual(
      sortById(theirs.nodes),
    );
    expect(
      model.links.map(({ id, source, target, start, end, stroke, label, length }) => ({
        id,
        source,
        target,
        start,
        end,
        stroke,
        label,
        length,
      })),
    ).toEqual(theirs.links);
    expect(
      sortById(
        model.subgraphs.map(({ id, title, members, direction }) => ({ id, title, members: [...members].sort(), direction })),
      ),
    ).toEqual(sortById(theirs.subgraphs));
  });
});

function sortById<T extends { id: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => a.id.localeCompare(b.id));
}

import laravelSchema from '../../../tests/fixtures/laravel-schema.mmd?raw';

export const SAMPLES: Record<string, string> = {
  'flowchart: 受注フロー': `---
title: 受注〜請求フロー
---
flowchart LR
  %% @meta 受注 spec=SPEC-001 owner="販売 チーム"
  %% @meta 請求 spec=SPEC-020
  subgraph 販売 [販売管理]
    受注([受注を登録する]) --> 与信{与信チェック}
    与信 -->|OK| 引当[在庫を引き当てる]
    与信 -->|NG| 保留[/受注保留/]
  end
  subgraph 物流 [物流]
    subgraph 倉庫 [倉庫業務]
      ピッキング --> 梱包
    end
    梱包 --> 出荷[[出荷する]]
  end
  引当 --> ピッキング
  出荷 -- 出荷完了 --> 請求[(請求DB)]
  保留 -.-> 受注
  classDef warn fill:#fff7ed,stroke:#ea580c
  class 保留 warn`,
  // Not String.raw: the markdown label below needs real backticks (\`).
  'flowchart: swimlanes (TB)': `---
title: 論文の投稿と公開
config:
  layout: swimlanes
---
flowchart TB
  subgraph author["著者"]
    s1["書誌を入力"] --> s2["PDF を入稿"]
    s9["修正版を入稿"]
  end
  subgraph system["システム"]
    s3["受付番号を発行"]
    s10["差分を記録"]
    s16["公開ページを生成"]
  end
  subgraph batch["バッチ"]
    s4["PDF を検証"] --> s5{"形式 OK?"}
    s11["再検証"]
  end
  subgraph admin["管理者"]
    s6["内容を確認"] --> s7{"受理?"}
    s12["差戻理由を記入"]
    s13["最終承認"]
  end
  subgraph ext["外部"]
    s8["DOI を申請"]
    s14["DOI を受領"]
    s15["索引サービスへ登録"]
    s17(["完了を通知"])
  end
  s2 --> s3 --> s4
  s5 -- "OK" --> s6
  s5 -- "NG" --> s12
  s7 -- "受理" --> s13
  s7 -- "差戻" --> s12
  s12 --> s9 --> s10 --> s11 --> s5
  s13 --> s8 --> s14 --> s15 --> s16 --> s17
  classDef warn fill:#fff7ed,stroke:#ea580c
  class s12 warn`,
  'flowchart: swimlanes (LR, pool)': `swimlane-beta LR
  subgraph co["受注センター"]
    subgraph sales["営業"]
      a1(["注文を受ける"]) --> a2["見積を作る"]
      a5["契約を結ぶ"]
    end
    subgraph acc["経理"]
      b1{"与信 OK?"}
      b2["請求書を発行"]
    end
  end
  subgraph cust["顧客"]
    c1["見積を確認"] --> c2{"発注する?"}
  end
  a2 --> c1
  c2 -- "はい" --> b1
  c2 -. "いいえ" .-> a2
  b1 -- "OK" --> a5 --> b2
  b1 -- "NG" --> a2`,
  'flowchart: shapes & links': `flowchart TB
  A[rect] --> B(round) --> C([stadium]) --> D[[subroutine]]
  E[(cylinder)] --> F((circle)) --> G>asymmetric] --> H{diamond}
  I{{hexagon}} --> J[/lean right/] --> K[\\lean left\\] --> L[/trapezoid\\]
  M[\\inv trapezoid/] --> N(((double)))
  O@{ shape: sm-circ } --> P@{ shape: fork } --> Q@{ shape: f-circ }
  A ---|open| E
  B -.->|dotted| F
  C ==>|thick| G
  D --o H
  E --x I
  F <--> J
  G o--o K
  H x--x L
  M e1@--> N
  e1@{ animate: true }
  R["\`**markdown** _label_\`"] --> S["multi<br>line"]
  style R fill:#ecfeff,stroke:#0891b2
  linkStyle 0 stroke:#16a34a,stroke-width:2px`,
  'er: 受注スキーマ': `erDiagram
  %% @group "販売"
  顧客["顧客マスタ"] {
    bigint 顧客ID PK "顧客の識別子"
    varchar(100) 氏名
    varchar(255) メール UK
  }
  受注 {
    bigint 受注ID PK
    bigint 顧客ID FK
    date 受注日
    varchar(20) 状態 "受付/出荷済/取消"
  }
  受注明細 {
    bigint 受注ID PK, FK
    int 行番号 PK
    bigint 商品ID FK
    int 数量
  }
  %% @endgroup
  %% @group "商品"
  商品 {
    bigint 商品ID PK
    varchar(200) 商品名
    decimal 単価
  }
  %% @endgroup
  %% @meta 受注 spec=SPEC-030
  顧客 ||--o{ 受注 : "発注する"
  受注 ||--|{ 受注明細 : "含む"
  商品 ||--o{ 受注明細 : "明細になる"
  顧客 |o..o{ 商品 : "お気に入り"`,
  'er: Laravel schema (18 entities)': laravelSchema,
  'class: 受注ドメイン': `classDiagram
  %% @meta 受注 spec=SPEC-030
  class 受注 {
    <<aggregate root>>
    +受注ID id
    +受注日 date
    -状態 受注状態
    +確定() void
    +取消(理由 string) void
    +合計金額()$ decimal
  }
  class 受注明細 {
    +行番号 int
    +数量 int
    +小計() decimal
  }
  class 受注状態 {
    <<enumeration>>
    受付
    出荷済
    取消
  }
  class 顧客
  class Repository~T~ {
    <<interface>>
    +find(id) T
    +save(T entity) void
  }
  受注 "1" *-- "1..*" 受注明細 : 含む
  受注 --> 受注状態
  顧客 "1" o-- "*" 受注 : 発注する
  受注Repository ..|> Repository~T~
  受注Repository ..> 受注
  受注 --() 監査可能
  note for 受注 "確定後は明細を変更できない"`,
  'state: 受注ステータス': `stateDiagram-v2
  [*] --> 受付
  受付 --> 与信確認 : 登録
  state 与信確認 <<choice>>
  与信確認 --> 引当中 : OK
  与信確認 --> 保留 : NG
  保留 --> 受付 : 再申請
  state 引当中 {
    [*] --> 在庫確認
    在庫確認 --> 引当済
    引当済 --> [*]
  }
  引当中 --> 出荷準備
  state 出荷準備 {
    ピッキング --> 梱包
    --
    請求書作成 --> 請求書送付
  }
  state fork_ship <<fork>>
  state join_ship <<join>>
  出荷準備 --> fork_ship
  fork_ship --> 出荷
  fork_ship --> 請求
  出荷 --> join_ship
  請求 --> join_ship
  join_ship --> 完了
  完了 --> [*]
  state "取消済み" as 取消
  取消 : 返金処理を含む
  受付 --> 取消:::danger : 取消依頼
  note right of 保留 : 与信NGの受注は<br/>3日で自動取消
  classDef danger fill:#fef2f2,stroke:#dc2626`,
  'sequence: 受注登録API': `sequenceDiagram
  autonumber
  actor U as 利用者
  box 社内システム
    participant W as Webアプリ
    participant API as 受注API
    participant DB@{ "type": "database" }
  end
  participant Q@{ "type": "queue" }
  U->>W: 注文を確定する
  W->>+API: POST /orders
  API->>DB: 在庫を確認
  DB-->>API: 在庫あり
  alt 与信OK
    API->>DB: 受注を登録
    API-)Q: 受注イベントを発行
    Note right of Q: 非同期で<br/>出荷処理へ
  else 与信NG
    API-->>W: 409 Conflict
  end
  loop 3回まで
    API->>API: 通知を再送
  end
  API-->>-W: 201 Created
  create participant M as メール送信
  W->>M: 確認メール
  destroy M
  M--xW: 送信完了
  W-->>U: 完了画面`,
  'requirement: 受注要件': `requirementDiagram
  requirement "受注登録" {
    id: "REQ-001"
    text: "利用者は注文を確定できる"
    risk: high
    verifymethod: test
  }
  functionalRequirement "在庫引当" {
    id: "REQ-002"
    text: "確定時に在庫を引き当てる"
    risk: medium
    verifymethod: inspection
  }
  performanceRequirement "応答時間" {
    id: "REQ-003"
    text: "95%を1秒以内に返す"
    risk: low
    verifymethod: analysis
  }
  element "受注API" {
    type: "サービス"
    docref: "docs/api/orders.md"
  }
  element "負荷試験" {
    type: "テスト"
  }
  "受注登録" - contains -> "在庫引当"
  "受注API" - satisfies -> "受注登録"
  "受注API" - satisfies -> "在庫引当"
  "負荷試験" - verifies -> "応答時間"
  "応答時間" - refines -> "受注登録"`,
  'mindmap: 仕様書の構成': `mindmap
  root((仕様書))
    要件[要件定義]
      機能要件
        受注
        出荷
        請求
      非機能要件(非機能要件)
        性能
        セキュリティ
    設計{{設計}}
      画面設計
      API設計
      DB設計
    テスト))テスト((
      単体
      結合
      受入
    運用)運用(
      監視
      バックアップ`,
  'architecture: 受注システム': `architecture-beta
  group cloud(cloud)[クラウド]
  group app(server)[アプリ層] in cloud
  service web(internet)[Webアプリ] in app
  service api(server)[受注API] in app
  service db(database)[受注DB] in cloud
  service files(disk)[帳票ストレージ] in cloud
  service users(internet)[利用者]
  service s3(logos:aws-s3)[S3]
  junction j1 in cloud
  users:R --> L:web
  web:R --> L:api
  api:R --> L:j1
  j1:T --> B:db
  j1:B --> T:files
  files:R -- L:s3`,
  'c4: 受注システム': `C4Container
  title 受注システム コンテナ図
  Person(user, "利用者", "注文する人")
  System_Boundary(sys, "受注システム") {
    Container(web, "Webアプリ", "React", "注文画面")
    Container(api, "受注API", "Node.js", "受注を受け付ける")
    ContainerDb(db, "受注DB", "PostgreSQL", "受注と明細")
    ContainerQueue(q, "イベントキュー", "Kafka")
  }
  System_Ext(mail, "メール配信", "SendGrid")
  Rel(user, web, "使う", "HTTPS")
  Rel(web, api, "呼び出す", "JSON/HTTPS")
  Rel(api, db, "読み書き", "SQL")
  Rel(api, q, "発行する")
  Rel(q, mail, "通知を依頼")
  UpdateRelStyle(api, db, $lineColor="#2563eb", $textColor="#2563eb")`,
  'pie (fallback)': `pie title Pets
  "Dogs" : 386
  "Cats" : 85`,
  'broken lines (diagnostics)': `flowchart TD
  A --> B
  C -- oops
  B --> D{判断}
  end`,
};

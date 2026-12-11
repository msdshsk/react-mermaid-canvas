# ガイド

## 構成

```
source ──► preprocess ──► detect ──► parser ──► model ──► toGraph ──► CanvasGraph
                                                                          │
              React Flow ◄── 配置 ◄── layout（ELK / 図種ごとの独自レイアウト）◄─┘
                                       ▲
                    ノードとラベルを非表示で描画して計測した寸法
```

| 層 | 場所 | 内容 |
|---|---|---|
| 前処理 | `src/core/preprocess.ts` | ```mermaid フェンス、frontmatter、`%%{init}%%`、`%%` コメントを取り除く。行数は保つ（診断の行番号がずれない） |
| 図種の判定 | `src/core/detect.ts` | ヘッダのキーワードから判定する。`-beta` の有無は問わない |
| 図種ごとのパーサ | `src/diagrams/<kind>/` | 自前実装。Mermaid 本体には依存しない。読めない文は診断にして読み飛ばす |
| 中間表現 | `src/core/graph.ts` | `CanvasGraph`（ノード・グループ・エッジ）。描画とレイアウトはこれだけを見る |
| レイアウト | `src/core/layout/elk.ts` ほか | ELK（グループは複合ノード）。sequence と mindmap は独自レイアウト |
| 描画 | `src/react/` | `<MermaidCanvas>` と図種ごとの部品 |

`@msdshsk/react-mermaid-canvas/core` からは、React に依存しない部分（パース・レイアウト・組み込みの図種定義）だけを使える。

## 対応している図種

| 図種 | ヘッダ | レイアウト | 主な対応範囲 |
|---|---|---|---|
| flowchart | `flowchart` / `graph` / `swimlane-beta` | ELK layered（スイムレーンは独自） | 括弧の形14種と主な `@{ shape }`、リンク（実線・点線・太線・非表示、矢印・丸・×・双方向、テキスト）、`A & B --> C`、エッジ ID と `animate`、入れ子の subgraph、Markdown ラベル、`classDef` / `class` / `:::` / `style` / `linkStyle`、スイムレーン（下記） |
| ER | `erDiagram` | ELK layered | 属性（型・PK/FK/UK・コメント）、エイリアス、記号と単語の多重度、識別 / 非識別、`direction`、スタイル |
| class | `classDiagram` | ELK layered | メンバー（可視性・static・abstract・ジェネリクス）、アノテーション、関係6種と多重度、namespace、ノート、lollipop、スタイル |
| state | `stateDiagram` | ELK layered | 開始・終了、説明行、複合状態の入れ子、並行領域（`--`）、fork / join / choice、ノート、スタイル |
| sequence | `sequenceDiagram` | 独自 | 参加者8種、メッセージ（線種・矢印・双方向）、activation、ノート、loop / alt / opt / par / critical / break / rect、box、create / destroy、autonumber |
| requirement | `requirementDiagram` | ELK layered | 要件6種と要素、関係7種、`direction`、スタイル |
| mindmap | `mindmap` | 独自（左右に振り分ける木） | 形状7種、`:::` クラス、枝ごとの色 |
| architecture | `architecture-beta` | ELK layered＋ポート | group（入れ子）、service、junction、辺の指定（`L` / `R` / `T` / `B`）、矢印、`{group}` |
| C4 | `C4Context` ほか | ELK layered | Person / System / Container / Component（Db・Queue・外部）、境界の入れ子、関係（`Rel` / `BiRel` / `Rel_Back` など）、`UpdateElementStyle` / `UpdateRelStyle` |

これ以外の図種（pie、gantt など）は `status: 'unsupported'` になり、`fallback` に渡される。

図の `title`（frontmatter の `title`、または C4 / sequence の `title` 文）は、キャンバスの上部に表示される（`showTitle={false}` で非表示）。

## スイムレーン（flowchart）

業務フローのように、担当（利用者・システム・バッチなど）ごとの帯に手順を並べる配置。最上位の subgraph が1本のレーンになる。

### 書き方

推奨は、frontmatter で Mermaid のレイアウトに `swimlanes` を指定する書き方。

```
---
config:
  layout: swimlanes
---
flowchart TB
  subgraph author["著者"]
    s1["書誌を入力"] --> s2["PDF を入稿"]
  end
  subgraph batch["バッチ"]
    s3["PDF を検証"] --> s4{"形式 OK?"}
  end
  s2 --> s3
  s4 -- "NG" --> s1
```

| 書き方 | このライブラリ | Mermaid 12 | スイムレーンのレイアウトを持たない Mermaid（古い版） |
|---|---|---|---|
| `config: layout: swimlanes`（推奨。`%%{init: {"layout": "swimlanes"}}%%` でも同じ） | スイムレーン | スイムレーン | 普通の subgraph の flowchart として描かれる |
| ヘッダを `swimlane-beta TB` / `swimlane-beta LR` にする | スイムレーン | スイムレーン | 図の種類が分からずエラー |

どちらも標準の Mermaid の構文なので、ほかの道具では subgraph の図、またはスイムレーンの図として読める。

### レーンとプール

- 最上位の subgraph がレーンになる。並び順は定義順
- 最上位の subgraph が subgraph を含む場合は、プールになる。その直下の subgraph がレーンになり、プールの見出しの帯がそれらのレーンをまとめる
- どのレーンにも入っていない節は、名前のない最後のレーンに入る
- レーンの中にさらに subgraph を書いた場合、その枠は描かず、節はレーンに入れる（`flowchart.swimlane-nested-subgraph`、info / `ignored`）
- subgraph（レーン・プール）そのものにつないだリンクは描かない（`flowchart.swimlane-group-edge`、warning / `skipped`）

### 配置

- `TB` / `BT`: レーンは左から右に並ぶ縦の帯、流れは上から下（`BT` は下から上）。`LR` / `RL`: レーンは上から下に並ぶ横の帯、流れは左から右（`RL` は右から左）
- レーンの帯は、図の端から端まで同じ太さで伸びる。背景は1本おきに薄く塗る。見出しは帯の頭（`TB` は上、`LR` は左）に置き、スクロールで見えなくなると画面の端に固定して表示する
- 節の段（ランク）は、定義順に辿って戻る線を除いたうえで、流れの長さ（最長経路）で決める。`--->` のように長いリンクは段を余分に空ける。同じ段の節は、レーンが違っても位置がそろう
- 線は、段と段のすき間と、各レーンの端の通り道だけを通るので、ほかの節を横切らない。戻る線（ループ）は節の横から出て、レーンの端の通り道を回り込む。同じ辺から出る線は、辺の上に振り分ける
- 節の形、`classDef` / `style` / `:::`、リンクの種類とラベルは、通常の flowchart と同じ
- レーンとプールは背景として扱う。ポインタは下のキャンバスに素通しされるので、帯の上でもドラッグで表示を動かせる（パン）。選択・ドラッグ・`onNodeClick` の対象にはならない（`CanvasNode.interactive: false`。sequence の box・ブロック・区切りも同じ）
- 帯の上の節・線・線のラベルは、通常どおりクリック・ドラッグできる。動かした節の線は鍵型の線に切り替わる

## Mermaid との互換性

パーサは、Mermaid 本体（12.x）の解析結果と一致することをテストで確認している（`tests/oracle/`）。Mermaid は開発時の依存（devDependency）としてだけ使い、実行時には読み込まない。

### Mermaid ではエラーになるが、警告を出して描くもの

| 診断コード | 内容 |
|---|---|
| `er.missing-label` | ラベルのない ER のリレーション（`A ||--o{ B`） |
| `requirement.unquoted-name` | 引用符で囲んでいない非 ASCII の要件名・要素名（`"受注登録"` のように囲めば Mermaid でも通る） |
| `requirement.unquoted-text` | 引用符で囲んでいない非 ASCII のフィールド値 |
| `state.non-ascii-statement` | state 図の `class` / `style` / `classDef` に書いた非 ASCII の名前（`状態:::cls` の形なら Mermaid でも通る） |
| `er.space-separated-keys` | 空白で区切った ER のキー（`PK FK`）。Mermaid は `PK, FK` |

### 意図的に変えているところ

- state の並行領域の ID は `<複合状態>_region<n>`（Mermaid はランダムな ID）
- state のノートは、点線でつないだ独立したノードとして描く

### 読み込むが描画に使わないもの

- `%%{init}%%` / frontmatter `config` の設定（テーマなど）
- `click` / `link` / `callback`（クリックは `onNodeClick` で扱う）
- アイコン（Font Awesome、iconify、C4 の `$sprite`）

## 拡張ディレクティブ

Mermaid のコメント（`%%`）の形をとるので、ほかの Mermaid レンダラでは無視される。

```
%% @meta <nodeId> key=value key2="空白を含む値"
%% @group <name>
%% @endgroup
%% @ref A.attribute -> B.attribute
```

| ディレクティブ | 図種 | 内容 |
|---|---|---|
| `@meta` | すべて | ノードにメタ情報を付ける。`CanvasNode.meta` として部品と `onNodeClick` に渡る |
| `@group` / `@endgroup` | ER | 間に書いたエンティティをグループ枠でまとめる |
| `@ref` | ER | 直前のリレーションが結ぶ属性を明示する（省略時は PK/FK と名前から推論） |

ノード ID は、Mermaid のソースに書いた識別子そのもの（flowchart のノード ID、ER のエンティティ名など）。

## カスタマイズ

### ノード・エッジの部品を差し替える

`components` に、`CanvasNode.type` / `CanvasEdge.type` をキーにした部品を渡す。参照が変わらないように、コンポーネントの外で定義するか `useMemo` する。

```tsx
const components = {
  nodes: { 'er.entity': MyEntity, 'flowchart.node': MyFlowNode },
  edges: { 'er.relationship': MyRelationship },
};
<MermaidCanvas source={src} components={components} />;
```

組み込みの部品（`EntityNode`、`FlowNode` など）は export しているので、包んで機能を足せる。

| 図種 | ノードの type | エッジの type |
|---|---|---|
| flowchart | `flowchart.node`、`flowchart.subgraph`、`flowchart.lane`、`flowchart.pool` | `flowchart.link` |
| ER | `er.entity`、`er.group` | `er.relationship` |
| class | `class.class`、`class.interface`、`class.note`、`class.namespace` | `class.relation`、`class.note-link` |
| state | `state.state`、`state.start`、`state.end`、`state.fork`、`state.choice`、`state.composite`、`state.region`、`state.note` | `state.transition`、`state.note-link` |
| sequence | `sequence.participant`、`sequence.activation`、`sequence.note`、`sequence.block`、`sequence.divider`、`sequence.box`、`sequence.destroy` | `sequence.message`、`sequence.lifeline` |
| requirement | `requirement.requirement`、`requirement.element` | `requirement.relation` |
| mindmap | `mindmap.node` | `mindmap.link` |
| architecture | `architecture.service`、`architecture.junction`、`architecture.group` | `architecture.edge` |
| C4 | `c4.element`、`c4.boundary` | `c4.rel` |

自作のエッジ部品は `useEdgeGeometry(props)` で経路を得る。レイアウトの経路に沿い、ノードが動かされると鍵型の線に切り替わる。線端の記号は `EdgeEndMarker`、ラベルは `EdgeLabel` で描ける。ノード部品には、エッジ接続用の透明なハンドルが自動で付く。

### 見た目

`.rmc-root` に定義した CSS 変数（`--rmc-node-bg`、`--rmc-node-border`、`--rmc-edge`、`--rmc-text`、`--rmc-mm-<n>`、スイムレーンの `--rmc-lane-bg` / `--rmc-lane-alt-bg` / `--rmc-lane-border` / `--rmc-lane-header-bg` など）を上書きする。`classDef` などで付けたクラスは、`rmc-class-<名前>` としてもノードに付く。

### レイアウト

```tsx
<MermaidCanvas source={src} layout={{ direction: 'LR', nodeSpacing: 60, rankSpacing: 90, aspectRatio: 16 / 9 }} />
```

ELK を使う図種では `algorithm`（`layered` / `mrtree` / `radial` / `force` / `stress` / `rectpacking`）と `raw`（ELK のオプション）も指定できる。sequence では `nodeSpacing` が参加者の列の間隔になる。

### 独自の図種を足す

`DiagramDefinition`（`kind`、`parse`、`toGraph`、`layout`）を作り、`diagrams` に渡す。`layout` には ELK のオプションか、独自のレイアウト関数を指定する。

```tsx
import { builtInDiagrams } from '@msdshsk/react-mermaid-canvas';
<MermaidCanvas source={src} diagrams={[...builtInDiagrams, myDiagram]} />;
```

## 手動での調整

- ノードはドラッグで動かせる（sequence の部品は除く）。`onPositionsChange` で位置（親グループからの相対座標）を受け取り、`positions` で戻す
- ノードを動かすと、そこにつながる線はレイアウトの経路から鍵型の線に切り替わる。同じ辺につながる複数の線は、辺の上で等間隔に振り分ける
- 鍵型の線の中央区間は、ドラッグで平行にずらせる（線にカーソルを乗せると丸が出る）。`onEdgeOffsetsChange` でずらした量（px）を受け取り、`edgeOffsets` で戻す
- `positions` と `edgeOffsets` を空にすると、自動配置に戻る。`ref` の `relayout()` で計測とレイアウトをやり直せる

## 診断

`onDiagnostics` で、`{ severity, code, message, line, column, category }` の配列を受け取る。`showDiagnostics` を付けると、キャンバスの右下にも表示する。`/core` の `parseDiagram` も同じ診断を返すので、描画せずに構文を検証できる。

`line` / `column` は元のソースでの位置（1 始まり）。文が途中で終わっている場合は、最後の語の直後を指す。

### 区分（`category`）

| 区分 | 意味 | 例 |
|---|---|---|
| `skipped` | 書かれた内容の一部を読めなかった、または適用できなかった。図は書いたとおりには描かれない | 読めない文（`*.syntax`）、閉じていないブロック、存在しないノードへの参照、不正な `direction` |
| `incompatible` | 書いたとおりに描けるが、標準の Mermaid ではエラーになる | 上の「Mermaid ではエラーになるが、警告を出して描くもの」の表 |
| `ignored` | 構文としては正しいが、キャンバスでは描かない | `click`、アイコン、未対応の `@{ shape }`（四角で代用）、`%%{init}%%` の解釈できない設定 |

区分は `parseDiagram` が付ける。自作の図種（`DiagramDefinition`）で出す診断は、`category` を自分で指定できる。指定しない場合、`info` 以外は `skipped` になる。

### 厳格モード

`strict: true` を指定すると、`skipped` と `incompatible` の診断を `severity: 'error'` にする。パースと描画はいつもどおり行う（`status` も変わらない）。「書いたとおりに描けない図」や「標準の Mermaid で表示できない図」を受け付けたくない場合に使う。

```ts
const parsed = parseDiagram(source, { diagrams: builtInDiagrams, strict: true });
const rejected = parsed.status !== 'ok' || parsed.diagnostics.some((d) => d.severity === 'error');
```

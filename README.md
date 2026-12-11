# @msdshsk/react-mermaid-canvas

Mermaid 記法の図を React Flow（`@xyflow/react`）上に描画する React ライブラリ。

- 何も指定しなくても自動で整列する（ノードとラベルを実際に描いて寸法を測ってから、ELK で配置する）
- ノード・エッジを React コンポーネントとして差し替えられる
- ノードはドラッグで動かせ、動かした位置や線の調整を保存して復元できる
- パーサは自前実装で、Mermaid 本体には実行時に依存しない。読めない文があっても図全体は止めず、行番号付きの診断を返す

## 対応している図種

`flowchart` / `graph`、`erDiagram`、`classDiagram`、`stateDiagram`、`sequenceDiagram`、`requirementDiagram`、`mindmap`、`architecture-beta`、C4（`C4Context` ほか）。

flowchart はスイムレーン（最上位の subgraph を担当ごとの帯にする配置）にも対応する。frontmatter で `config: layout: swimlanes` を指定するか、ヘッダを `swimlane-beta TB` / `swimlane-beta LR` にする。どちらも標準の Mermaid の書き方で、推奨は前者（スイムレーンに対応していない Mermaid でも、普通の flowchart として表示できる）。

それ以外の図種（pie、gantt など）は `fallback` に渡される。対応範囲と Mermaid との違いは [docs/guide.md](docs/guide.md) を参照。

## インストール

GitHub から直接インストールする（インストール時に `prepare` でビルドされる）。`react`、`react-dom`、`@xyflow/react`（v12）は peer dependency なので、利用側で入れる。

```sh
npm install github:msdshsk/react-mermaid-canvas @xyflow/react@12
```

## 使い方

```tsx
import '@xyflow/react/dist/style.css';
import '@msdshsk/react-mermaid-canvas/style.css';
import { MermaidCanvas } from '@msdshsk/react-mermaid-canvas';

<div style={{ height: 600 }}>
  <MermaidCanvas
    source={source}                                    // ```mermaid フェンス付きでも可
    components={{ nodes: { 'er.entity': MyEntity } }}  // 種類ごとに部品を差し替え（安定した参照で渡す）
    onNodeClick={(node) => console.log(node.id, node.meta)}
    positions={positions}                              // 任意: 手で動かしたノードの位置
    onPositionsChange={setPositions}
    edgeOffsets={offsets}                              // 任意: ドラッグでずらした線の中央区間（px）
    onEdgeOffsetsChange={setOffsets}
    fallback={({ source }) => <pre>{source}</pre>}     // 非対応の図種
    onDiagnostics={(diagnostics) => console.log(diagnostics)}
  />
</div>;
```

### 拡張ディレクティブ

Mermaid のコメントの形をとるので、ほかの Mermaid レンダラでは無視される。

```
%% @meta <nodeId> key=value key2="空白を含む値"   全図種: ノードにメタ情報を付ける
%% @group <name> … %% @endgroup                   ER: エンティティをグループ枠でまとめる
%% @ref A.attr -> B.attr                          ER: 直前のリレーションが結ぶ属性を明示する
```

### React に依存しない利用

`@msdshsk/react-mermaid-canvas/core` から `parseDiagram` / `layoutGraph` / `builtInDiagrams` などを使える。描画せずに構文を検証する用途にも使える。

```ts
import { builtInDiagrams, parseDiagram } from '@msdshsk/react-mermaid-canvas/core';

const parsed = parseDiagram(source, { diagrams: builtInDiagrams });
parsed.status;      // 'ok' | 'empty' | 'unknown' | 'unsupported' | 'error'
parsed.diagnostics; // [{ severity, code, message, line, column }]
```

## 開発

```sh
npm install           # prepare でライブラリもビルドされる
npm test              # vitest（Mermaid 本体との突き合わせテストを含む）
npm run typecheck
npm run build
npm run example       # デモ http://localhost:5174
```

`package-lock.json` なしで依存を解決し直すと、npm 10 の依存解決が vitest の peer 依存で失敗することがある。その場合は `npm install --legacy-peer-deps` を使う。

`tests/oracle/` のテストは、同じソースを Mermaid 本体（devDependency）にも解析させ、結果が一致することを確認する。デモのサンプル（`examples/web/src/samples.ts`）も、Mermaid が受理することをテストしている。

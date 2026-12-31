# drawnw-drawer

ブラウザ上でネットワーク構成図を描き、[drawnw](https://github.com/drawnw/spec) ファイル (YAML) として書き出す Web アプリ。

- ブラウザだけで完結する。バックエンドは持たず、ブラウザにもデータを保存しない
- drawnw の要素 (エリア・機器・クラウド・回線・接続・セグメント) を組み合わせて図を作る
- 仕様に合っているかの判定は [drawnw-core](https://github.com/drawnw/drawnw-core) (旧 drawnw-checker) の WASM が行い、エラー・警告を図の上に表示する。
  図のファイルも、形 (スキーマ) と、drawnw ファイルにない要素を指す・同じ要素を 2 度指す cell を検査し、問題の一覧にファイルごとに出す
- 編集モードと閲覧モードを切り替えられる
- 1 つの drawnw ファイルから、見せ方の違う図 (ビュー) を複数作れる。ビューは drawnw-layout のファイル (`*.drawnw-layout.yaml`) として、drawnw ファイルと一緒に書き出す
- 図の種類は、構成図 (エリアの枠・機器・線) と BUS図 (セグメントを横のバスで描き、IF からバスへ線を引く) の 2 つ。
  IF がどのセグメントに属するかは、IF のアドレスから決まる (drawnw 0.4.0)

## 使い方

- 「開く」またはキャンバスへのドロップで、drawnw ファイル (`.yaml`) と図のファイル (`.drawnw-layout.yaml`) を開く。まとめた ZIP も開ける。
  drawnw ファイルだけを開くと、すべてを描く図が 1 つできる
- 部品一覧から部品をドラッグして置き、機器の取っ手から線を引く。ドラッグで要素の行と列を変えられる
- 上の「ダイアグラム図」「BUS図」「YAML」のタブで表示を切り替える。ダイアグラム図・BUS図のタブには、その種類の図がタブで並ぶ。
  図のタブで図を切り替え、追加・複製・削除・名前の変更 (ダブルクリック) をする。追加では、開いているタブの種類の図を作る
- BUS図では、凡例で描くバスを選ぶ。バスへの線は、IF のアドレスがそのセグメントの範囲内にあると出る (アドレスはプロパティで書く。線を手で引いたり消したりはしない)
- 「書き出し」で drawnw ファイルとすべての図のファイルを続けてダウンロードする。「ZIP」で 1 つの ZIP にまとめる。
  drawnw ファイルも図のファイルも、変えた値の部分だけが書き換わり、コメントや書式はそのまま残る

## 開発

```console
$ npm install
$ npm run dev
```

テストは drawnw-core のテスト用ファイル (`crates/drawnw-check/tests/fixtures`) を使う。
drawnw-core を同じ親ディレクトリに clone しておく (別の場所に置くときは `DRAWNW_CORE_DIR` でその場所を指定する)。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` | 型チェックと本番ビルド (`dist/`) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | 単体テスト (Vitest) |
| `npm run test:e2e` | ブラウザのテスト (Playwright、本番ビルドに対して実行)。初回は `npx playwright install chromium` |

## ライセンス

[MIT License](LICENSE-MIT) と [Apache License 2.0](LICENSE-APACHE) のどちらかを選んで使える (MIT OR Apache-2.0)。

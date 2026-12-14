# drawnw-drawer

ブラウザ上でネットワーク構成図を描き、[drawnw](https://github.com/drawnw/spec) ファイル (YAML) として書き出す Web アプリ。

- ブラウザだけで完結する。バックエンドは持たず、ブラウザにもデータを保存しない
- drawnw の要素 (拠点・機器・クラウド・回線・接続・セグメント) を組み合わせて図を作る
- 仕様に合っているかの判定は [drawnw-core](https://github.com/drawnw/drawnw-core) (旧 drawnw-checker) の WASM が行い、エラー・警告を図の上に表示する
- 編集モードと閲覧モードを切り替えられる

## 開発

drawnw-core を同じ親ディレクトリに clone し、先に npm パッケージをビルドしておく
(`@drawnw/core` が npm に公開されるまでの間)。

```console
$ (cd ../drawnw-core/bindings/ts && npm ci && npm run build)
$ npm install
$ npm run dev
```

`@drawnw/core` はコピーで取り込む (`.npmrc` の `install-links`)。drawnw-core をビルドし直したら `npm install` をやり直す。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` | 型チェックと本番ビルド (`dist/`) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | 単体テスト (Vitest) |
| `npm run test:e2e` | ブラウザのテスト (Playwright、本番ビルドに対して実行)。初回は `npx playwright install chromium` |

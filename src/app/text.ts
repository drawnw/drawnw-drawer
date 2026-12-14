// Text shown in the UI, in one place. The UI is in Japanese only; check
// messages come from drawnw-core in the browser's language.
export const T = {
  appName: "drawnw drawer",
  open: "開く",
  unassignedSite: "拠点未所属",
  missingRef: (ref?: string) => (ref ? `参照先なし: ${ref}` : "端点の書き方が正しくありません"),
  unknownEndpoint: "接続先不明",
  dropHint: "drawnw ファイル (.yaml) と配置情報 (.drawnw-layout.json) をドロップして開けます",
  loadFailed: (name: string) => `${name} を読み込めません`,
  layoutFailed: "配置を計算できません",
  coreFailed: (msg: string) => `drawnw-core を読み込めません: ${msg}`,
  checking: "検査中…",
  cannotConnect: "ID のない機器・クラウドや、参照先のない端にはつなげません",
  gripTitle: "ドラッグして線を引く",
  looseUnknown: "つながっていない ? は保存されません",
  problems: (errors: number, warnings: number) => `エラー ${errors} 件 / 警告 ${warnings} 件`,
};

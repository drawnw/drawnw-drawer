// Monaco, bundled (no CDN: the app talks to nothing outside the page) with only the YAML language.
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/yaml/register";
// editor.api has no editor features: show a marker's message on hover.
import "monaco-editor/editor/contrib/hover/browser/hoverContribution";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

export { monaco };

// The core API over @drawnw/core, the same in the worker and in the same thread (unit tests).
import type * as Core from "@drawnw/core";
import type { CoreApi } from "./protocol";

export function apiOf(core: typeof Core): CoreApi {
  return {
    version: () => core.version(),
    parse: (src, lang) => core.parse(src, lang),
    check: (src, lang) => core.check(src, lang),
    applyEdits: (src, edits, lang) => core.applyEdits(src, edits, lang),
    checkLayout: (src, facts, lang) => core.checkLayout(src, facts ?? undefined, lang),
    memberships: (facts) => core.memberships(facts),
    taps: (facts) => core.taps(facts),
    hostPart: (address, network, family) => core.hostPart(address, network, family),
  };
}

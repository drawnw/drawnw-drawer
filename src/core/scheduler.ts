// Runs `check` after the content has been still for a while (300ms), and drops
// results that arrive after newer content was scheduled.

export interface CheckScheduler {
  /** Schedules a check of `src`, replacing any pending one. */
  schedule(src: string): void;
  dispose(): void;
}

export function createCheckScheduler<R>(
  run: (src: string) => Promise<R>,
  onResult: (result: R, src: string) => void,
  onError: (error: unknown) => void,
  delayMs = 300,
): CheckScheduler {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  return {
    schedule(src) {
      const mine = ++generation;
      clearTimeout(timer);
      timer = setTimeout(() => {
        run(src).then(
          (r) => mine === generation && onResult(r, src),
          (e) => mine === generation && onError(e),
        );
      }, delayMs);
    },
    dispose() {
      clearTimeout(timer);
      generation++;
    },
  };
}

export interface InterruptibleBatchResult {
  status: 'done' | 'paused' | 'stopped' | 'matched';
  nextOffset: number;
  testedCount: number;
  sample: string[];
}

export interface BatchControlState {
  paused: boolean;
  stopped: boolean;
}

/**
 * Processes a batch of candidates sequentially while checking pause/stop flags
 * before and immediately after each async candidate evaluation so active workers
 * halt promptly instead of finishing the entire batch.
 */
export async function runInterruptibleBatch(
  candidates: string[],
  control: BatchControlState,
  evaluate: (candidate: string, offset: number) => Promise<boolean>,
  onProgress?: (delta: number, sample: string[]) => void,
  reportInterval = 10,
): Promise<InterruptibleBatchResult> {
  let tested = 0;
  let lastReported = 0;
  const recent: string[] = [];

  for (let i = 0; i < candidates.length; i++) {
    if (control.stopped) {
      return {
        status: 'stopped',
        nextOffset: i,
        testedCount: tested - lastReported,
        sample: recent.slice(),
      };
    }
    if (control.paused) {
      return {
        status: 'paused',
        nextOffset: i,
        testedCount: tested - lastReported,
        sample: recent.slice(),
      };
    }

    const candidate = candidates[i];
    const matched = await evaluate(candidate, i);
    tested++;
    recent.push(candidate);
    if (recent.length > 6) recent.shift();

    if (matched) {
      return {
        status: 'matched',
        nextOffset: i + 1,
        testedCount: tested - lastReported,
        sample: recent.slice(),
      };
    }

    // Check immediately after the async evaluation yields so pause/stop takes effect right away.
    if (control.stopped) {
      return {
        status: 'stopped',
        nextOffset: i + 1,
        testedCount: tested - lastReported,
        sample: recent.slice(),
      };
    }
    if (control.paused) {
      return {
        status: 'paused',
        nextOffset: i + 1,
        testedCount: tested - lastReported,
        sample: recent.slice(),
      };
    }

    if (tested - lastReported >= reportInterval && onProgress) {
      const delta = tested - lastReported;
      lastReported = tested;
      onProgress(delta, recent.slice());
    }
  }

  return {
    status: 'done',
    nextOffset: candidates.length,
    testedCount: tested - lastReported,
    sample: recent.slice(),
  };
}

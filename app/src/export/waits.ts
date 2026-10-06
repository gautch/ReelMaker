/** The slice of VideoEncoder the export loop needs, so it can be faked in tests. */
export interface QueueLike {
  readonly encodeQueueSize: number;
  /** Present (even if null) on encoders that fire 'dequeue'; absent on older Chrome. */
  ondequeue?: unknown;
  addEventListener(type: 'dequeue', fn: () => void): void;
  removeEventListener(type: 'dequeue', fn: () => void): void;
}

/**
 * Waits until the encoder queue is at most `max`. Wakes on the encoder's own
 * 'dequeue' event (not throttled in background tabs), with a safety timeout
 * in case an event is missed. Returns at once on abort. Never rejects.
 */
export async function waitForQueue(enc: QueueLike, max: number, signal?: AbortSignal, safetyMs = 2000): Promise<void> {
  const hasDequeue = 'ondequeue' in enc;
  while (enc.encodeQueueSize > max) {
    if (signal?.aborted) return;
    if (!hasDequeue) {
      // No dequeue event on this browser: yield briefly and re-check instead of waiting out the safety timeout.
      await new Promise<void>((resolve) => setTimeout(resolve, 2));
      continue;
    }
    await new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wake = () => {
        enc.removeEventListener('dequeue', wake);
        signal?.removeEventListener('abort', wake);
        if (timer !== undefined) clearTimeout(timer);
        resolve();
      };
      enc.addEventListener('dequeue', wake);
      signal?.addEventListener('abort', wake);
      timer = setTimeout(wake, safetyMs);
    });
  }
}

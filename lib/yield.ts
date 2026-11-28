/**
 * A fresh task, so a long job lets the page breathe between its steps.
 * Not a nested setTimeout: those are held back 4 ms each after a few.
 */
export function nextTask(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === "function") return s.yield();
  return new Promise((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      res();
    };
    ch.port2.postMessage(0);
  });
}

/**
 * For loops that may take a while: call it often; every `ms` of work it
 * hands the thread back for a moment, so no task gets long.
 */
export function slicer(ms = 4) {
  let start = performance.now();
  return async () => {
    if (performance.now() - start < ms) return;
    await nextTask();
    start = performance.now();
  };
}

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
 * After the next frame has been drawn (or soon, in a tab that draws none).
 * A plain yield is not enough for a long job: the browser runs what comes
 * after it before the next frame, so on a slow phone frames were dropped.
 */
export function nextFrame(): Promise<void> {
  if (document.hidden) return nextTask();
  return new Promise((res) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      void nextTask().then(res);
    };
    const timer = window.setTimeout(go, 60);
    requestAnimationFrame(go);
  });
}

/**
 * For loops that may take a while: call it often; after every `ms` of work
 * it lets a frame be drawn, so the job never holds up what is moving.
 */
export function slicer(ms = 6) {
  let start = performance.now();
  return async () => {
    if (performance.now() - start < ms) return;
    await nextFrame();
    start = performance.now();
  };
}

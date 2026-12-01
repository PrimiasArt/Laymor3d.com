// Wrapper around three-slicer's WASM worker that caps Emscripten's pthread pool
// to <= 4 workers so high-core CPUs (16-32 threads) don't allocate 750MB-2GB of
// idle V8 Worker isolates and trigger Chrome "Out of Memory" crashes.
const MAX_WASM_PTHREADS = 4;

try {
  const realCores =
    typeof self.navigator !== 'undefined' && typeof self.navigator.hardwareConcurrency === 'number'
      ? self.navigator.hardwareConcurrency
      : 4;
  const cappedCores = Math.max(1, Math.min(realCores, MAX_WASM_PTHREADS));
  if (typeof self.navigator !== 'undefined' && realCores > cappedCores) {
    Object.defineProperty(self.navigator, 'hardwareConcurrency', {
      get: () => cappedCores,
      configurable: true,
    });
  }
} catch {
  // Ignore if browser locks WorkerNavigator.hardwareConcurrency
}

// Buffer any messages that arrive while the underlying module is dynamically imported
const pendingEvents: MessageEvent[] = [];
const earlyHandler = (ev: MessageEvent) => {
  pendingEvents.push(ev);
};
self.addEventListener('message', earlyHandler);

import('three-slicer/worker').then(() => {
  self.removeEventListener('message', earlyHandler);
  const queued = pendingEvents.splice(0, pendingEvents.length);
  for (const ev of queued) {
    if (typeof self.onmessage === 'function') {
      self.onmessage(ev);
    } else {
      self.dispatchEvent(new MessageEvent('message', { data: ev.data }));
    }
  }
});

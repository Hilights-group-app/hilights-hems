/** One connection check per tab. A failed request is not proof that the app is offline. */
export type ConnectionStatus = 'online' | 'checking' | 'offline';
type Probe = (signal: AbortSignal) => Promise<boolean>;
let status: ConnectionStatus = 'online';
let probe: Probe | undefined;
let generation = 0, failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: { generation: number; controller: AbortController; promise: Promise<boolean> } | undefined;

export function connectionStatus(): ConnectionStatus {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : status;
}
/** Checking also blocks writes, but is not displayed as confirmed Offline. */
export function isOffline() { return connectionStatus() !== 'online'; }
export function isConfirmedOffline() { return connectionStatus() === 'offline'; }

function publish(next: ConnectionStatus) {
  if (status === next) return;
  status = next;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('hems:connection'));
  if ('serviceWorker' in navigator) {
    // A transient failed request must not switch the service worker to offline pages.
    const message = { type: 'hems:connection-state', offline: next === 'offline' };
    navigator.serviceWorker.controller?.postMessage(message);
    void navigator.serviceWorker.getRegistration('/').then(registration => {
      registration?.active?.postMessage(message);
    }).catch(() => {});
  }
}
function cancel() {
  generation++;
  clearTimeout(timer); timer = undefined;
  const previous = running; running = undefined;
  previous?.controller.abort();
}
function schedule(delay: number) {
  if (!probe || timer || typeof document === 'undefined' || document.visibilityState !== 'visible' ||
      navigator.onLine === false || !isOffline()) return;
  timer = setTimeout(() => { timer = undefined; void verifyConnection(); }, delay);
}
export function connectionChanged(offline: boolean) {
  cancel(); failures = 0;
  publish(offline ? 'offline' : 'online');
  if (offline) schedule(5000);
}
export function connectionSuspected() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { connectionChanged(true); return; }
  if (status === 'online') { failures = 0; publish('checking'); }
  if (!running) schedule(250);
}

/** The probe is a bounded, read-only request using the app's existing client/session. */
export function verifyConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    connectionChanged(true); return Promise.resolve(false);
  }
  if (status === 'online') return Promise.resolve(true);
  if (running) return running.promise;
  clearTimeout(timer); timer = undefined;
  if (!probe || typeof document === 'undefined' || document.visibilityState !== 'visible') return Promise.resolve(false);
  const current = ++generation, read = probe, controller = new AbortController();
  let deadline: ReturnType<typeof setTimeout>;
  const bounded = new Promise<boolean>(resolve => {
    controller.signal.addEventListener('abort', () => resolve(false), { once: true });
    deadline = setTimeout(() => { resolve(false); controller.abort(); }, 8000);
    void Promise.resolve().then(() => read(controller.signal)).then(resolve, () => resolve(false));
  });
  const promise = bounded.then(reachable => {
    if (current !== generation || probe !== read) return !isOffline();
    if (navigator.onLine === false) { connectionChanged(true); return false; }
    if (reachable) { connectionChanged(false); return true; }
    failures++;
    // First independent failure keeps Reconnecting; confirm Offline only after a second.
    if (failures >= 2) publish('offline');
    schedule(failures === 1 ? 1500 : failures === 2 ? 5000 : failures === 3 ? 15000 : 30000);
    return false;
  }).finally(() => {
    clearTimeout(deadline);
    if (running?.generation === current) running = undefined;
  });
  running = { generation: current, controller, promise };
  return promise;
}

export function registerConnectionProbe(read: Probe) {
  cancel(); probe = read;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) connectionChanged(true);
  else if (isOffline()) schedule(0);
  return () => {
    if (probe !== read) return;
    cancel(); probe = undefined;
  };
}

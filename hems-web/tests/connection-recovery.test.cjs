// Exercise the actual connection monitor and fetch wrapper; no live requests or credentials.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function clock() {
  let now = 0, sequence = 0;
  const timers = new Map();
  return { timers, set(fn, delay) { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
    clear(id) { timers.delete(id); }, async advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...timers].filter(([, job]) => job.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      now = target; await flush();
    } };
}
function monitor() {
  const time = clock(), window = new EventTarget(), document = { visibilityState: 'visible' }, navigator = { onLine: true };
  const states = [];
  const code = stripTypeScriptTypes(read('lib/connectionHealth.ts'), { mode: 'strip' }).replace(/\bexport /g, '');
  const api = new Function('window', 'document', 'navigator', 'setTimeout', 'clearTimeout', `${code};return {connectionStatus,isOffline,isConfirmedOffline,connectionChanged,connectionSuspected,verifyConnection,registerConnectionProbe};`)
    (window, document, navigator, time.set, time.clear);
  window.addEventListener('hems:connection', () => states.push(api.connectionStatus()));
  return { ...api, time, window, document, navigator, states };
}
test('one transport failure shows Reconnecting, not Offline, then a healthy probe recovers', async () => {
  const m = monitor(); let calls = 0;
  m.registerConnectionProbe(async () => { calls++; return true; });
  m.connectionSuspected();
  assert.equal(m.connectionStatus(), 'checking'); assert.equal(m.isOffline(), true); assert.equal(m.isConfirmedOffline(), false);
  await m.time.advance(250);
  assert.equal(calls, 1); assert.equal(m.connectionStatus(), 'online'); assert.deepEqual(m.states, ['checking', 'online']);
  await m.time.advance(90000); assert.equal(calls, 1, 'healthy tabs do not poll');
});
test('a burst of failures shares one independent read-only probe', async () => {
  const m = monitor(), request = deferred(); let calls = 0;
  m.registerConnectionProbe(() => { calls++; return request.promise; });
  for (let i = 0; i < 100; i++) m.connectionSuspected();
  await m.time.advance(250);
  assert.equal(calls, 1); assert.equal(m.verifyConnection(), m.verifyConnection());
  request.resolve(true); await flush(); assert.equal(m.connectionStatus(), 'online');
});
test('two failed independent probes confirm Offline; bounded backoff automatically recovers', async () => {
  const m = monitor(), answers = [false, false, true]; let calls = 0;
  m.registerConnectionProbe(async () => { calls++; return answers.shift(); }); m.connectionSuspected();
  await m.time.advance(250); assert.equal(m.connectionStatus(), 'checking');
  await m.time.advance(1500); assert.equal(m.connectionStatus(), 'offline');
  await m.time.advance(4999); assert.equal(calls, 2);
  await m.time.advance(1); assert.equal(m.connectionStatus(), 'online'); assert.equal(calls, 3);
  await m.time.advance(90000); assert.equal(calls, 3);
});
test('a hung probe times out and cannot later override a newer successful check', async () => {
  const m = monitor(), old = deferred(); let calls = 0, signal;
  m.registerConnectionProbe(s => { calls++; signal = s; return calls === 1 ? old.promise : Promise.resolve(true); });
  m.connectionSuspected(); await m.time.advance(250); await m.time.advance(8000);
  assert.equal(signal.aborted, true); assert.equal(m.connectionStatus(), 'checking');
  await m.time.advance(1500); assert.equal(m.connectionStatus(), 'online');
  old.resolve(false); await flush(); assert.equal(m.connectionStatus(), 'online');
});
test('browser offline is immediate; it makes no background requests until connectivity returns', async () => {
  const m = monitor(); let calls = 0;
  m.navigator.onLine = false; m.registerConnectionProbe(async () => { calls++; return true; });
  assert.equal(m.connectionStatus(), 'offline'); await m.time.advance(90000); assert.equal(calls, 0);
  m.navigator.onLine = true; await m.verifyConnection(); assert.equal(calls, 1); assert.equal(m.connectionStatus(), 'online');
});
test('unmount cancels timers/probes; late completion cannot change connection state', async () => {
  const m = monitor(), old = deferred(); let signal;
  const stop = m.registerConnectionProbe(s => { signal = s; return old.promise; });
  m.connectionSuspected(); await m.time.advance(250); stop();
  assert.equal(signal.aborted, true); old.resolve(true); await flush();
  assert.equal(m.connectionStatus(), 'checking'); assert.equal(m.time.timers.size, 0);
});
test('hidden tabs do not run recovery loops and can check once when visible again', async () => {
  const m = monitor(); let calls = 0;
  m.registerConnectionProbe(async () => { calls++; return true; }); m.document.visibilityState = 'hidden'; m.connectionSuspected();
  await m.time.advance(90000); assert.equal(calls, 0);
  m.document.visibilityState = 'visible'; await m.verifyConnection(); assert.equal(calls, 1); assert.equal(m.isOffline(), false);
});
test('hiding a tab after scheduling a probe pauses that probe until the tab returns', async () => {
  const m = monitor(); let calls = 0;
  m.registerConnectionProbe(async () => { calls++; return true; }); m.connectionSuspected();
  m.document.visibilityState = 'hidden'; await m.time.advance(10000); assert.equal(calls, 0);
  m.document.visibilityState = 'visible'; await m.verifyConnection(); assert.equal(calls, 1); assert.equal(m.connectionStatus(), 'online');
});
function transport() {
  const health = monitor(), requests = [], answers = [], captures = [], cachedReads = [];
  let owner = 'alice', cached = null;
  const storage = { owner: () => owner, all: async () => [],
    readOnly: (method, url) => ['GET', 'HEAD'].includes(method) || method === 'POST' && url.endsWith('/hems_repair_status'),
    queryKey: url => url.href, get: async (user, key) => { cachedReads.push([user, key]); return cached; },
    capture: async (...args) => captures.push(args), captureRPC: async (...args) => captures.push(args) };
  health.window.HEMSOffline = storage; health.window.setTimeout = health.time.set;
  const code = stripTypeScriptTypes(read('lib/offline.ts'), { mode: 'strip' })
    .replace(/^import .*;\n/gm, '').replace(/^export \{[^\n]+\} from [^\n]+\n/gm, '').replace(/\bexport /g, '');
  const dependencies = { window: health.window, document: health.document, navigator: health.navigator, location: { pathname: '/inventory' },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.test' } },
    connectionChanged: health.connectionChanged, connectionSuspected: health.connectionSuspected, isOffline: health.isOffline, isConfirmedOffline: health.isConfirmedOffline,
    fetch: (input, init) => {
      requests.push({ url: String(input instanceof Request ? input.url : input), method: init?.method || (input instanceof Request ? input.method : 'GET') });
      const next = answers.shift(); return typeof next === 'function' ? next(input, init) : next || Promise.resolve(new Response('[]'));
    } };
  const api = new Function(...Object.keys(dependencies), `${code};return {offlineFetch};`)(...Object.values(dependencies));
  const token = `header.${Buffer.from(JSON.stringify({ role: 'authenticated', sub: 'alice' })).toString('base64url')}.signature`;
  const headers = { authorization: `Bearer ${token}` };
  return { ...api, health, requests, answers, captures, cachedReads, headers,
    owner: value => { owner = value; }, cache: value => { cached = value; },
    read: (resource = 'items') => api.offlineFetch(`https://db.test/rest/v1/${resource}`, { headers }),
    write: () => api.offlineFetch('https://db.test/rest/v1/equipment_list_items', { method: 'POST', headers, body: '{}' }) };
}
test('fetch failure starts checking; real GETs can recover while writes remain blocked', async () => {
  const t = transport(); t.answers.push(() => Promise.reject(new TypeError('Failed to fetch')));
  await assert.rejects(t.read()); assert.equal(t.health.connectionStatus(), 'checking');
  const blocked = await t.write(); assert.equal(blocked.status, 503); assert.equal(t.requests.length, 1);
  await t.read(); assert.equal(t.health.connectionStatus(), 'online'); assert.equal(t.requests.length, 2);
});
test('a failed mutation is never replayed, including after successful connection recovery', async () => {
  const t = transport(); t.health.registerConnectionProbe(async () => true);
  t.answers.push(() => Promise.reject(new TypeError('Failed to fetch')));
  await assert.rejects(t.write()); await t.health.time.advance(250);
  assert.equal(t.health.connectionStatus(), 'online'); assert.equal(t.requests.length, 1); assert.equal(t.requests[0].method, 'POST');
});
test('checking blocks dispatch/receive RPCs, stock updates and storage uploads at the fetch boundary', async () => {
  const t = transport(); t.health.connectionSuspected();
  for (const [url, method] of [
    ['rest/v1/rpc/hems_approve_and_dispatch', 'POST'], ['rest/v1/rpc/hems_receive_list_item', 'POST'],
    ['rest/v1/units?id=eq.unit', 'PATCH'], ['storage/v1/object/equipment-photos/file.webp', 'POST'],
  ]) {
    const result = await t.offlineFetch(`https://db.test/${url}`, { method, headers: t.headers, body: '{}' });
    assert.equal(result.status, 503);
  }
  assert.equal(t.requests.length, 0);
});
test('HTTP errors are not Offline signals and never turn into cached successful data', async () => {
  for (const status of [401, 403, 429, 500, 503]) {
    const t = transport(); t.cache({ data: ['private cached stock'] }); t.answers.push(Promise.resolve(new Response('{}', { status })));
    const result = await t.read(); assert.equal(result.status, status); assert.equal(t.health.connectionStatus(), 'online'); assert.equal(t.cachedReads.length, 0);
  }
});
test('caller aborts/timeouts, including Request.signal, never declare the app Offline', async () => {
  for (const useRequest of [false, true]) {
    const t = transport(), controller = new AbortController(); controller.abort();
    t.answers.push(() => Promise.reject(new TypeError('Failed to fetch')));
    const input = useRequest ? new Request('https://db.test/rest/v1/items', { signal: controller.signal, headers: t.headers }) : 'https://db.test/rest/v1/items';
    await assert.rejects(t.offlineFetch(input, useRequest ? undefined : { signal: controller.signal, headers: t.headers }));
    assert.equal(t.health.connectionStatus(), 'online');
  }
  const t = transport(); t.answers.push(() => Promise.reject(new DOMException('Read expired', 'TimeoutError')));
  await assert.rejects(t.read()); assert.equal(t.health.connectionStatus(), 'online');
});
test('cached reads remain explicitly offline and cannot verify fresh availability', async () => {
  const t = transport(); t.cache({ data: [{ id: 'old-stock' }] });
  t.answers.push(() => Promise.reject(new TypeError('Failed to fetch')));
  const result = await t.read(); assert.equal(result.headers.get('X-HEMS-Offline'), '1');
  assert.equal(t.health.connectionStatus(), 'checking'); assert.equal(t.captures.length, 0);
  t.health.connectionChanged(true);
  const live = await t.offlineFetch('https://db.test/rest/v1/rpc/hems_dated_pending_reservations', { method: 'POST', headers: t.headers, body: '{}' });
  assert.equal(live.status, 503); assert.equal(t.requests.length, 1, 'no cached dated reservation RPC');
});
test('dated reservation RPC is an explicit live read during checking, never cached or queued as a write', async () => {
  const t = transport(); t.health.connectionSuspected();
  await t.offlineFetch('https://db.test/rest/v1/rpc/hems_dated_pending_reservations', { method: 'POST', headers: t.headers, body: '{"p_list_id":null}' });
  await t.health.time.advance(200); assert.equal(t.requests.length, 1); assert.equal(t.health.connectionStatus(), 'online'); assert.equal(t.captures.length, 0);
});
test('older successful responses cannot clear newer failures; older failures cannot undo newer reads', async () => {
  const t = transport(), oldSuccess = deferred(), newFailure = deferred();
  t.answers.push(() => oldSuccess.promise, () => newFailure.promise);
  const first = t.read(), second = t.read(); await flush();
  newFailure.reject(new TypeError('Failed to fetch')); await assert.rejects(second);
  oldSuccess.resolve(new Response('[]')); await first;
  assert.equal(t.health.connectionStatus(), 'checking');
  const oldFailure = deferred(); t.answers.push(() => oldFailure.promise); const third = t.read(); await flush();
  await t.read(); assert.equal(t.health.connectionStatus(), 'online');
  oldFailure.reject(new TypeError('Failed to fetch')); await assert.rejects(third); assert.equal(t.health.connectionStatus(), 'online');
});
test('offline cache fallback remains scoped to the authenticated owner', async () => {
  const t = transport(); t.owner('bob'); t.cache({ data: [{ id: 'bob-private' }] });
  t.answers.push(() => Promise.reject(new TypeError('Failed to fetch'))); await assert.rejects(t.read()); assert.equal(t.cachedReads.length, 0);
});
test('workspace uses one bounded own-profile probe and no unconditional 30-second offline polling', () => {
  const source = read('components/OfflineWorkspace.tsx');
  assert.match(source, /registerConnectionProbe/); assert.match(source, /\.select\('id'\)\.eq\('id', id\)/);
  assert.match(source, /\.abortSignal\(signal\)/); assert.match(source, /result\.status > 0/);
  assert.match(source, /Reconnecting…/); assert.match(source, /stopProbe\(\)/);
  assert.doesNotMatch(source, /setInterval\(/);
});

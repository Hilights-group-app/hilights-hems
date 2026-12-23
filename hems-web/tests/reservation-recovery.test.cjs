// Actual reservation store with deterministic network/auth/time boundaries.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const { reservationIndex } = require('../lib/pendingReservations.ts');
const { reservationLabelIndex } = require('../lib/reservationLabels.ts');
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const answer = (quantity = 0) => ({ status: 200, error: null, data: { version: 1, rows: quantity ? [{ record_type: 'matrix_row', record_id: 'cable', parent_id: 'model', quantity }] : [], period: { start: '2026-12-04', end: '2026-12-05' } } });
const failed = (status = 503, code = '', message = 'Temporary server error') => ({ status, error: { code, message }, data: null });
const deferred = () => { let resolve; const promise = new Promise(ok => { resolve = ok; }); return { promise, resolve }; };
function store() {
  let owner = 'alice', offline = false, authCallback, seq = 0, now = Date.parse('2026-12-04T08:00:00Z');
  const win = new EventTarget(), doc = new EventTarget(); doc.visibilityState = 'visible';
  const timers = new Map(), queue = [], calls = [];
  const set = (fn, delay) => { const id = ++seq; timers.set(id, { fn, at: now + delay }); return id; };
  const client = { rpc(name, args) {
    assert.equal(name, 'hems_dated_pending_reservations'); calls.push(args.p_list_id);
    const result = queue.shift() || Promise.resolve(answer()); return { abortSignal: () => result };
  }, auth: { onAuthStateChange(cb) { authCallback = cb; } } };
  const code = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../lib/usePendingReservations.ts'), 'utf8'), { mode: 'strip' })
    .replace(/^import .*;\n/gm, '').replace(/\bexport /g, '');
  const dependencies = { workspaceBranch:()=>"dubai", createClient: () => client, getUserId: () => owner, isOffline: () => offline,
    reservationIndex, reservationLabelIndex, window: win, document: doc, setTimeout: set, clearTimeout: id => timers.delete(id),
    Date: { now: () => now }, ACTIVE_EQUIPMENT_LIST_EVENT: 'hems:active-equipment-list-change', ACTIVE_EQUIPMENT_LIST_KEY: 'hems:active-equipment-list-id',
    localStorage: { getItem: () => '' } };
  const api = new Function(...Object.keys(dependencies), `${code};return {subscribeContext,refreshPendingReservations,invalidatePendingReservations,readVerifiedPendingReservations,state:id=>entryFor(id).snapshot};`)(...Object.values(dependencies));
  return { ...api, calls, queue, timers, win, doc,
    respond: response => queue.push(Promise.resolve(response)),
    connection(value) { offline = value; win.dispatchEvent(new Event('hems:connection')); },
    auth(value) { owner = value; authCallback?.('SIGNED_IN', null); },
    async advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...timers].filter(([, job]) => job.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      now = target; await flush();
    } };
}
test('temporary read failure retries automatically, preserving old counters but blocking outgoing adds', async () => {
  const s = store(); s.respond(answer(20)); s.subscribeContext('event', () => {}); await flush();
  s.respond(failed()); await s.refreshPendingReservations('event');
  assert.equal(s.state('event').ready, false); assert.equal(s.state('event').loading, true); assert.equal(s.state('event').error, '');
  assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 20, 'never advertise zero reserved on failure');
  s.respond(answer(10)); await s.advance(1499); assert.equal(s.calls.length, 2);
  await s.advance(1); assert.equal(s.calls.length, 3); assert.equal(s.state('event').ready, true);
  assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 10);
});
test('only two automatic retries, then a clear manual retry error (no endless RPC loop)', async () => {
  const s = store(); s.respond(failed()); s.respond(failed()); s.respond(failed());
  s.subscribeContext('event', () => {}); await flush();
  await s.advance(1500); assert.equal(s.calls.length, 2); assert.equal(s.state('event').error, '');
  await s.advance(5000); assert.equal(s.calls.length, 3); assert.equal(s.state('event').ready, false);
  assert.equal(s.state('event').loading, false); assert.match(s.state('event').error, /Retry before adding/);
  await s.advance(90000); assert.equal(s.calls.length, 3);
});
test('timeouts, rate limits and transient SQL read timeout can retry, not just fetch errors', async () => {
  for (const failure of [failed(408), failed(429), failed(0, '', 'TypeError: Failed to fetch'), failed(400, '57014', 'statement timeout'), failed(0, '', 'TimeoutError: signal timed out')]) {
    const s = store(); s.respond(failure); s.respond(answer(5)); s.subscribeContext('event', () => {}); await flush();
    await s.advance(1500); assert.equal(s.calls.length, 2); assert.equal(s.state('event').ready, true);
  }
});
test('invalid dates, authorization, missing function and malformed payload fail closed without retrying', async () => {
  for (const failure of [failed(400, '22007'), failed(401), failed(403, '42501'), failed(404, 'PGRST202'), { data: {}, error: null, status: 200 }]) {
    const s = store(); s.respond(failure); s.subscribeContext('event', () => {}); await flush(); await s.advance(30000);
    assert.equal(s.calls.length, 1); assert.equal(s.state('event').ready, false); assert.ok(s.state('event').error);
  }
});
test('connection checking immediately revokes verification and recovery refreshes without tapping Retry', async () => {
  const s = store(); s.respond(answer(20)); s.subscribeContext('event', () => {}); await flush();
  s.connection(true); assert.equal(s.state('event').ready, false); assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 20);
  await s.advance(60000); assert.equal(s.calls.length, 1, 'no RPCs while connection is blocked');
  s.respond(answer(8)); s.connection(false); await s.advance(180);
  assert.equal(s.calls.length, 2); assert.equal(s.state('event').ready, true); assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 8);
});
test('a late pre-disconnect response cannot enable adding equipment after reconnect', async () => {
  const s = store(), old = deferred(); s.queue.push(old.promise); s.subscribeContext('event', () => {});
  s.connection(true); old.resolve(answer(99)); await flush();
  assert.equal(s.state('event').ready, false); assert.equal(s.state('event').rows.length, 0);
  s.respond(answer(7)); s.connection(false); await s.advance(180);
  assert.equal(s.state('event').ready, true); assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 7);
});
test('100 badges still share one RPC and one retry timer per date/list context', async () => {
  const s = store(); s.respond(failed());
  for (let i = 0; i < 100; i++) s.subscribeContext('event-A', () => {});
  await flush(); assert.deepEqual(s.calls, ['event-A']);
  s.respond(answer(3)); await s.advance(1500); assert.deepEqual(s.calls, ['event-A', 'event-A']);
  s.respond(answer(6)); s.subscribeContext('event-B', () => {}); await flush();
  assert.equal(s.state('event-A').index.quantity('matrix_row', 'cable'), 3); assert.equal(s.state('event-B').index.quantity('matrix_row', 'cable'), 6);
});
test('newly mounted rows do not bypass the existing retry backoff for their shared context', async () => {
  const s = store(); s.respond(failed()); s.subscribeContext('event', () => {}); await flush();
  for (let i = 0; i < 100; i++) s.subscribeContext('event', () => {});
  await flush(); assert.equal(s.calls.length, 1);
  s.respond(answer(6)); await s.advance(1500); assert.equal(s.calls.length, 2); assert.equal(s.state('event').ready, true);
});
test('unsubscribing the last badge stops its retry; remount can perform a fresh live check', async () => {
  const s = store(); s.respond(failed()); const stop = s.subscribeContext('event', () => {}); await flush(); stop();
  await s.advance(30000); assert.equal(s.calls.length, 1);
  s.respond(answer(4)); s.subscribeContext('event', () => {}); await flush(); assert.equal(s.calls.length, 2); assert.equal(s.state('event').ready, true);
});
test('hide pauses retry work; returning to a failed recent snapshot refreshes even before 15 seconds', async () => {
  const s = store(); s.respond(answer(2)); s.subscribeContext('event', () => {}); await flush();
  s.respond(failed()); await s.refreshPendingReservations('event');
  s.doc.visibilityState = 'hidden'; s.doc.dispatchEvent(new Event('visibilitychange')); await s.advance(1000); assert.equal(s.calls.length, 2);
  s.respond(answer(4)); s.doc.visibilityState = 'visible'; s.doc.dispatchEvent(new Event('visibilitychange')); await flush();
  assert.equal(s.calls.length, 3); assert.equal(s.state('event').ready, true);
});
test('auth change clears private counts and cancels a prior owner retry', async () => {
  const s = store(); s.respond(answer(20)); s.subscribeContext('event', () => {}); await flush();
  s.respond(failed()); await s.refreshPendingReservations('event'); s.auth('bob');
  assert.equal(s.state('event').rows.length, 0); assert.equal(s.state('event').ready, false);
  s.respond(answer(3)); await s.advance(180); assert.equal(s.state('event').owner, 'bob');
  await s.advance(10000); assert.equal(s.calls.length, 3); assert.equal(s.state('event').index.quantity('matrix_row', 'cable'), 3);
});
test('connection recovery rechecks every mounted context but none without consumers', async () => {
  const s = store(); s.subscribeContext('event-A', () => {}); const stop = s.subscribeContext('event-B', () => {}); await flush(); stop();
  s.connection(true); s.connection(false); await s.advance(180);
  assert.deepEqual(s.calls, ['event-A', 'event-B', 'event-A']); assert.equal(s.state('event-A').ready, true); assert.equal(s.state('event-B').ready, false);
});
test('explicit verified read refuses to use old stock during connection checking', async () => {
  const s = store(); s.respond(answer(5)); s.subscribeContext('event', () => {}); await flush(); s.connection(true);
  await assert.rejects(s.readVerifiedPendingReservations('event'), /verify reservations/); assert.equal(s.calls.length, 1);
});

test('background rechecks retain the display snapshot but still block unverified writes',async()=>{
 const s=store();s.subscribeContext('',()=>{});await flush();assert.equal(s.state('').checked,true);
 const pending=deferred();s.queue.push(pending.promise);const refresh=s.refreshPendingReservations('');
 assert.equal(s.state('').checked,true);assert.equal(s.state('').ready,false);assert.equal(s.state('').loading,true);
 pending.resolve(answer(5));await refresh;assert.equal(s.state('').ready,true);assert.equal(s.state('').checked,true);
});

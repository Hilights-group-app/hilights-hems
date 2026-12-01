// Exercise the real report-list repair action without network or production data.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const event = require('../lib/ledEventReports.ts'), summary = require('../lib/ledPanelSummary.ts');
const tick = () => new Promise(setImmediate), clone = value => JSON.parse(JSON.stringify(value));
function workspace() { return {
  report: { id: 'report-1', matrix_row_id: 'row-1', stock_mode: 'panel_summary', list_reference: 'EV-2026-0039', event_name: 'DWTC Book Fair', faulty_cabinets: 10 },
  row: { id: 'row-1', size: '500mm x 500mm' },
  ledger: { id: 'ledger-1', matrix_row_id: 'row-1', stock_quantity: 8, repaired_quantity: 2 },
  external_repair_quantity: 0, repairs: [],
}; }
function nodes(node, predicate, result = []) {
  if (Array.isArray(node)) { for (const child of node) nodes(child, predicate, result); return result; }
  if (!node || typeof node !== 'object') return result;
  if (predicate(node)) result.push(node); nodes(node.props?.children, predicate, result); return result;
}
const text = node => Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
const findButton = (tree, label) => nodes(tree, node => node.type === 'button' && text(node).includes(label))[0];
function action(options = {}) {
  const hooks = [], effects = [], calls = [], cacheOps = [], lateWrites = [], notifications = [], signals = [], documentListeners = new Map();
  let cursor = 0, destroyed = false, owner = 'admin', offline = !!options.offline, editable = options.editable ?? true, data = clone(options.workspace || workspace());
  const saved = new Map([
    ['led-panel-summary-v1:report-1', clone(data)],
    ['led-event-workspace:row-1', { row: { id: 'row-1' }, reports: [{ id: 'report-1', remaining_quantity: 8 }, { id: 'other', remaining_quantity: 10 }] }],
  ]);
  const react = { useMemo: fn => fn(), useRef(value) { const at = cursor++; return hooks[at] ?? (hooks[at] = { current: value }); },
    useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial; return [hooks[at], value => { if (destroyed) lateWrites.push(at); hooks[at] = typeof value === 'function' ? value(hooks[at]) : value; }]; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((value, i) => value !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } } };
  const client = { rpc(name, args) { calls.push({ name, args: clone(args) });
    if (name === 'hems_led_panel_summary') return { abortSignal(signal) { signals.push(signal); return options.readPromise || Promise.resolve(options.readResult || { data: clone(data), error: null }); } };
    if (name === 'hems_repair_led_issue') {
      if (options.writePromise) return options.writePromise;
      if (options.writeResult) return Promise.resolve(options.writeResult);
      data.ledger.stock_quantity -= args.p_quantity; data.ledger.repaired_quantity += args.p_quantity;
      data.repairs.push({ quantity: args.p_quantity, note: args.p_note });
      return Promise.resolve({ data: { issue: clone(data.ledger), already_repaired: false }, error: null });
    }
    assert.fail(name);
  } };
  const jsx = (type, props) => ({ type, props }), exports = {};
  const imports = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: node => node },
    'lucide-react': new Proxy({}, { get: (_, key) => key }), '@/lib/supabase/client': { createClient: () => client },
    '@/lib/authStore': { canEditReportForRoute: () => editable, getUserId: () => owner },
    '@/lib/offline': { isOffline: () => offline, offlineStore: async () => {
      if (options.storageError) throw new Error('Storage unavailable');
      return { owner: () => options.cacheOwner || owner,
        get: async (_, key) => clone(saved.get(key) ?? null),
        remove: async (who, key) => { cacheOps.push({ op: 'remove', who, key }); saved.delete(key); },
        put: async (who, key, value) => { cacheOps.push({ op: 'put', who, key }); saved.set(key, clone(value)); },
      };
    } }, '@/lib/ledEventReports': event, '@/lib/ledPanelSummary': summary,
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../components/LedReportRepairAction.tsx'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController,
      window: { setTimeout, clearTimeout }, document: { body: {}, addEventListener: (name, fn) => documentListeners.set(name, fn), removeEventListener: name => documentListeners.delete(name) } });
  const props = { category: 'led-screen', subcategory: 'led-screen', rowId: 'row-1', reportId: 'report-1', remaining: 8, onRepaired: (...args) => notifications.push(args), ...options.props };
  const render = () => { cursor = 0; const tree = exports.default(props); for (const effect of effects.splice(0)) effect(); return tree; };
  return { render, calls, notifications, cacheOps, saved, lateWrites, signals, documentListeners,
    setProps: value => Object.assign(props, value),
    owner: value => { owner = value; }, setOffline: value => { offline = value; }, permission: value => { editable = value; },
    unmount() { destroyed = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
async function open(app) { findButton(app.render(), 'Repaired').props.onClick(); app.render(); await tick(); return app.render(); }
function enter(app, value, note = '') {
  let tree = app.render(); nodes(tree, node => node.type === 'input' && node.props.type === 'number')[0].props.onChange({ target: { value } });
  nodes(tree, node => node.type === 'textarea')[0].props.onChange({ target: { value: note } }); return app.render();
}
function submit(tree) { nodes(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} }); }

test('repair button is on demand: no read per report row, one fresh canonical read when opened', async () => {
  const app = action(); app.render(); app.render(); assert.equal(app.calls.length, 0);
  const tree = await open(app); assert.match(text(tree), /Remaining:.*2 sqm/); assert.match(text(tree), /Already repaired:.*0.5 sqm/);
  assert.equal(app.calls.length, 1); assert.deepEqual(app.calls[0].args, { p_report_id: 'report-1' });
  app.render(); app.render(); assert.equal(app.calls.length, 1);
  app.unmount(); assert.equal(app.signals[0].aborted, true);
});
test('repair uses whole cabinets, fresh expected remaining, note, no double submission and canonical history cache', async () => {
  const app = action(); await open(app); const tree = enter(app, '0.5', 'IC replaced and tested'); submit(tree); submit(tree); await tick(); await tick();
  const writes = app.calls.filter(call => call.name === 'hems_repair_led_issue'); assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].args, { p_issue_id: 'ledger-1', p_quantity: 2, p_expected_remaining: 8, p_note: 'IC replaced and tested' });
  assert.deepEqual(app.notifications, [['report-1', 6]]); assert.match(text(app.render()), /Repair recorded/);
  assert.equal(nodes(app.render(), node => node.props?.role === 'dialog').length, 0);
  assert.deepEqual(app.saved.get('led-event-workspace:row-1').reports, [{ id: 'report-1', remaining_quantity: 6 }, { id: 'other', remaining_quantity: 10 }]);
  const cached = app.saved.get('led-panel-summary-v1:report-1'); assert.equal(cached.ledger.stock_quantity, 6); assert.equal(cached.repairs[0].note, 'IC replaced and tested');
  assert.equal(app.cacheOps[0].op, 'remove'); assert.equal(app.calls.filter(call => call.name === 'hems_led_panel_summary').length, 2);
});
for (const invalid of ['', '0', '-1', '0.1', '2.25', 'Infinity']) test(`invalid/excess repaired sqm cannot mutate stock: ${JSON.stringify(invalid)}`, async () => {
  const app = action(); await open(app); submit(enter(app, invalid)); await tick();
  assert.equal(app.calls.filter(call => call.name === 'hems_repair_led_issue').length, 0); assert.equal(app.notifications.length, 0);
  assert.equal(nodes(app.render(), node => node.props?.role === 'alert').length, 1);
});
test('offline and revoked permissions block even direct repair handler calls; viewers have no repair button', async () => {
  const offline = action({ offline: true }); findButton(offline.render(), 'Repaired').props.onClick(); offline.render(); await tick(); assert.equal(offline.calls.length, 0); assert.match(text(offline.render()), /App is offline/);
  assert.equal(action({ editable: false }).render(), null);
  for (const revoke of [app => app.setOffline(true), app => app.permission(false)]) {
    const app = action(); await open(app); const tree = enter(app, '0.5'); revoke(app); submit(tree); await tick(); assert.equal(app.calls.length, 1);
  }
});
test('wrong report/cabinet or previous issue mode cannot be repaired through the summary action', async () => {
  for (const change of [data => data.report.id = 'other', data => data.row.id = 'other', data => data.report.stock_mode = 'legacy_issues']) {
    const data = workspace(); change(data); const app = action({ workspace: data }); const tree = await open(app);
    assert.equal(findButton(tree, 'Confirm Repaired').props.disabled, true); assert.equal(nodes(tree, node => node.type === 'input').length, 0);
    assert.equal(nodes(tree, node => node.props?.role === 'alert').length, 1);
  }
});
test('external repair requires Received / Tested and never releases the same stock locally', async () => {
  const data = workspace(); data.external_repair_quantity = 2; const app = action({ workspace: data }); await open(app);
  const tree = enter(app, '0.5'); assert.equal(findButton(tree, 'Confirm Repaired').props.disabled, true); submit(tree); await tick(); assert.equal(app.calls.length, 1); assert.match(text(app.render()), /Complete Received \/ Tested/);
});
test('independent report can repair its own stock while eight older external cabinets remain open', async () => {
  const data = workspace(); data.external_repair_quantity = 8; data.external_repair_isolated = true; data.local_repair_quantity = 8;
  const app = action({ workspace: data }); await open(app); const tree = enter(app, '0.5', 'New report panels repaired');
  assert.equal(findButton(tree, 'Confirm Repaired').props.disabled, false); assert.match(text(tree), /Older external repairs stay separate/);
  submit(tree); await tick(); assert.equal(app.calls.filter(c => c.name === 'hems_repair_led_issue').length, 1);
  assert.deepEqual(app.notifications, [['report-1', 6]]);
});
test('server local repair capacity limits quantities independently of remaining/external totals', async () => {
  const data = workspace(); data.external_repair_quantity = 8; data.local_repair_quantity = 1;
  const app = action({ workspace: data }); await open(app); let tree = enter(app, '0.5');
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.max, .25);
  submit(tree); await tick(); assert.equal(app.calls.length, 1); assert.match(text(app.render()), /local repair capacity/);
  submit(enter(app, '.25')); await tick(); assert.equal(app.calls.filter(c => c.name === 'hems_repair_led_issue').length, 1);
});
test('missing or invalid server capacity remains fail-closed when external repair is active', async () => {
  for (const capacity of [undefined, -1, 1.5, '8', null]) {
    const data = workspace(); data.external_repair_quantity = 8; data.local_repair_quantity = capacity;
    const app = action({ workspace: data }); const tree = await open(app); assert.equal(findButton(tree, 'Confirm Repaired').props.disabled, true);
    submit(enter(app, '.25')); await tick(); assert.equal(app.calls.filter(c => c.name === 'hems_repair_led_issue').length, 0);
  }
});
test('stale repair errors are surfaced without mutation retry; explicit refresh reloads canonical quantities', async () => {
  const app = action({ writeResult: { error: { message: 'Repair quantity changed. Refresh and try again.' } } }); await open(app); submit(enter(app, '0.5')); await tick();
  assert.match(text(app.render()), /Repair quantity changed/); app.render(); assert.equal(app.calls.length, 2); assert.equal(app.notifications.length, 0);
  nodes(app.render(), node => node.props?.['aria-label'] === 'Refresh repair quantities')[0].props.onClick(); app.render(); await tick(); app.render();
  assert.equal(app.calls.filter(call => call.name === 'hems_led_panel_summary').length, 2); assert.equal(app.calls.filter(call => call.name === 'hems_repair_led_issue').length, 1);
});
test('already recorded response confirms remaining zero without a second stock release', async () => {
  const app = action({ writeResult: { data: { issue: { id: 'ledger-1', matrix_row_id: 'row-1', stock_quantity: 0 }, already_repaired: true } } }); await open(app); submit(enter(app, '0.5')); await tick();
  assert.deepEqual(app.notifications, [['report-1', 0]]); assert.match(text(app.render()), /Already recorded/); assert.equal(app.calls.filter(call => call.name === 'hems_repair_led_issue').length, 1);
});
test('unverifiable repair responses cannot overwrite the hub or report history cache', async () => {
  for (const issue of [{ id: 'other', matrix_row_id: 'row-1', stock_quantity: 6 }, { id: 'ledger-1', matrix_row_id: 'wrong', stock_quantity: 6 }, { id: 'ledger-1', matrix_row_id: 'row-1', stock_quantity: -1 }, { id: 'ledger-1', matrix_row_id: 'row-1', stock_quantity: 1.5 }]) {
    const app = action({ writeResult: { data: { issue } } }); await open(app); submit(enter(app, '0.5')); await tick();
    assert.equal(app.cacheOps.length, 0); assert.equal(app.notifications.length, 0); assert.match(text(app.render()), /could not be verified/);
  }
});
test('storage failure or foreign cache does not misreport a successful online repair as failed', async () => {
  for (const options of [{ storageError: true }, { cacheOwner: 'other' }]) {
    const app = action(options); await open(app); submit(enter(app, '0.5')); await tick(); assert.deepEqual(app.notifications, [['report-1', 6]]); assert.match(text(app.render()), /Repair recorded/); assert.equal(app.cacheOps.length, 0);
  }
});
test('late read after account change or unmount cannot expose report data or set state', async () => {
  for (const stop of [app => app.owner('other'), app => app.unmount()]) {
    let resolve; const app = action({ readPromise: new Promise(yes => { resolve = yes; }) }); findButton(app.render(), 'Repaired').props.onClick(); app.render(); stop(app);
    resolve({ data: workspace(), error: null }); await tick(); assert.equal(app.lateWrites.length, 0); assert.equal(app.cacheOps.length, 0);
    if (app.render()) assert.doesNotMatch(text(app.render()), /DWTC Book Fair/);
  }
});
test('late repair after account change never writes the new owner cache or UI', async () => {
  let resolve; const app = action({ writePromise: new Promise(yes => { resolve = yes; }) }); await open(app); submit(enter(app, '0.5')); app.owner('other');
  resolve({ data: { issue: { id: 'ledger-1', matrix_row_id: 'row-1', stock_quantity: 6 } }, error: null }); await tick();
  assert.equal(app.cacheOps.length, 0); assert.equal(app.notifications.length, 0); assert.equal(app.lateWrites.length, 0);
});
test('dialog Escape closes an idle form and cleans up its in-flight read', async () => {
  const app = action(); await open(app); assert.ok(app.documentListeners.has('keydown'));
  app.documentListeners.get('keydown')({ key: 'Escape' }); app.render(); assert.equal(app.signals[0].aborted, true); assert.equal(app.documentListeners.has('keydown'), false);
});
test('full-width sidebar variant reports busy state and delegates the one post-repair read to its parent', async () => {
  const activity = [], app = action({ props: { fullWidth: true, refreshHistory: false, onBusyChange: value => activity.push(value) } });
  assert.match(findButton(app.render(), 'Repaired').props.className, /w-full/); await open(app); submit(enter(app, '0.5', 'IC repaired')); await tick(); await tick();
  assert.deepEqual(activity, [true, false]); assert.equal(app.calls.filter(c => c.name === 'hems_led_panel_summary').length, 1); assert.deepEqual(app.notifications, [['report-1', 6]]);
  assert.equal(app.saved.has('led-panel-summary-v1:report-1'), false);
});
test('parent disabling an open repair form prevents a stale confirm from mutating stock', async () => {
  const app = action(); await open(app); enter(app, '0.5'); app.setProps({ disabled: true }); const tree = app.render(); assert.equal(findButton(tree, 'Confirm Repaired').props.disabled, true); submit(tree); await tick(); assert.equal(app.calls.filter(c => c.name === 'hems_repair_led_issue').length, 0);
});

// No credentials or live database. Run: node --test tests/inventory-packing.test.cjs
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('typescript'), { stripTypeScriptTypes } = require('node:module');
const packing = require('../lib/inventoryPacking.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const strip = code => stripTypeScriptTypes(code, { mode: 'strip' });
const copy = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const tick = () => new Promise(setImmediate);

test('packing is optional and positive whole pieces, independent of stock quantity', () => {
  for (const value of [null, undefined, '', '  ']) assert.equal(packing.parsePcsPerBox(value), null);
  for (const value of [1, 12, ' 12 ', '0012', 1000000]) assert.equal(packing.parsePcsPerBox(value), Number(value));
  for (const value of ['0', '-2', '1.5', 'NaN', 'Infinity', '1e2', 'abc', 1000001]) assert.throws(() => packing.parsePcsPerBox(value), /whole number/);
});

test('route cache patches only the packing property, retaining counts, reservations and other records', () => {
  const entries = new Map([
    ['hems:lighting:sub:fixtures:v6', JSON.stringify({ items: [{ id: 'a', name: 'PAR', pcs_per_box: 4 }, { id: 'b' }], statsByItem: { a: { total: 100, maintenance: 8 } }, allocationsByItem: { a: ['active-list'] } })],
    ['hems:video:sub:serialized-items-v6', JSON.stringify({ items: [{ id: 'a', stock: { inKsa: 50 } }] })],
    ['hems:cat:sub:matrix-v5', JSON.stringify({ items: [{ id: 'a', total_qty: 60, in_use_qty: 20 }] })],
    ['hems:auth', 'do-not-touch'], ['other:fixtures:v6', JSON.stringify({ items: [{ id: 'a' }] })],
    ['hems:broken:sub:matrix-v5', 'not-json'],
  ]);
  const storage = { get length() { return entries.size; }, key: i => [...entries.keys()][i], getItem: k => entries.get(k), setItem: (k, v) => entries.set(k, v) };
  const code = strip(read('lib/inventoryPacking.ts')).replace(/\bexport /g, '');
  const patch = new Function('window', 'sessionStorage', `${code};return patchPackingCaches;`)({}, storage);
  const before = new Map(entries); patch('a', 12);
  for (const key of [...entries.keys()].slice(0, 3)) {
    const original = JSON.parse(before.get(key)), expected = { ...original, items: original.items.map(i => i.id === 'a' ? { ...i, pcs_per_box: 12 } : i) };
    assert.deepEqual(JSON.parse(entries.get(key)), expected);
  }
  assert.equal(entries.get('hems:auth'), before.get('hems:auth'));
  assert.equal(entries.get('other:fixtures:v6'), before.get('other:fixtures:v6'));
  patch('a', null); assert.equal(JSON.parse(entries.get('hems:cat:sub:matrix-v5')).items[0].pcs_per_box, null);
  const forbidden = { get length() { throw Error('storage denied'); } };
  assert.doesNotThrow(() => new Function('window', 'sessionStorage', `${code};return patchPackingCaches;`)({}, forbidden)('a', 4));
});

function editor(options = {}) {
  const hooks = [], pending = [], writes = [], calls = [], saves = [], caches = [];
  let cursor = 0, unmounted = false, owner = 'admin', offline = false, permission = true;
  let props = { recordType: 'item', recordId: 'fixture-a', value: 4, disabled: false, onSaved: value => saves.push(value), ...options.props };
  const react = {
    useMemo: fn => fn(), useRef(value) { const at = cursor++; return hooks[at] ?? (hooks[at] = { current: value }); },
    useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial; return [hooks[at], value => { if (unmounted) writes.push('late'); hooks[at] = typeof value === 'function' ? value(hooks[at]) : value; }]; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((v, i) => v !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; pending.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } },
  };
  const jsx = (type, props) => ({ type, props }), exports = {};
  const imports = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, '@/lib/authStore': { getUserId: () => owner, canEditInventory: () => permission },
    '@/lib/offline': { isOffline: () => offline }, '@/lib/inventoryPacking': { ...packing, patchPackingCaches: (...args) => caches.push(args) },
    '@/lib/supabase/client': { createClient: () => ({ rpc: async (name, args) => { calls.push(copy({ name, args })); return options.promise ?? options.result ?? { data: { id: args.p_record_id, pcs_per_box: args.p_pcs_per_box }, error: null }; } }) },
  };
  const code = ts.transpileModule(read('components/InventoryPackingEditor.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: name => imports[name] ?? assert.fail('Unexpected import ' + name) });
  const render = extra => { props = { ...props, ...extra }; cursor = 0; const tree = exports.default(props); for (const fn of pending.splice(0)) fn(); return tree; };
  return { render, calls, saves, caches, exports, writes,
    offline: value => { offline = value; }, owner: value => { owner = value; }, permission: value => { permission = value; },
    unmount() { unmounted = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
function nodes(node, predicate, result = []) {
  if (Array.isArray(node)) { for (const child of node) nodes(child, predicate, result); return result; }
  if (!node || typeof node !== 'object') return result;
  if (predicate(node)) result.push(node); nodes(node.props?.children, predicate, result); return result;
}
const saveButton = tree => nodes(tree, n => n.type === 'button')[0];
const field = (app, tree) => nodes(tree, n => n.type === app.exports.InventoryPackingField)[0];
const message = tree => nodes(tree, n => n.props?.role === 'status')[0].props.children;
function change(app, value) { field(app, app.render()).props.onChange(value); return app.render(); }

test('Add form has an accessible labeled numeric input with optional/blank support', () => {
  const app = editor(); let next;
  const view = app.exports.InventoryPackingField({ value: '', onChange: v => { next = v; }, disabled: true });
  assert.equal(view.type, 'label'); assert.equal(view.props.children[0], 'Pcs per box ');
  const input = nodes(view, n => n.type === 'input')[0];
  assert.equal(input.props.min, 1); assert.equal(input.props.step, 1); assert.equal(input.props.inputMode, 'numeric'); assert.equal(input.props.disabled, true);
  input.props.onChange({ target: { value: '' } }); assert.equal(next, '');
});

test('Tools renders old empty packing fields and makes no requests on mount or repeated renders', () => {
  const app = editor({ props: { value: undefined } });
  for (let i = 0; i < 5; i++) assert.equal(saveButton(app.render()).props.disabled, true);
  assert.equal(field(app, app.render()).props.value, ''); assert.equal(app.calls.length, 0);
});

test('one explicit Save updates the exact selected record and cache once, not its stock', async () => {
  const app = editor(); const view = change(app, '12');
  saveButton(view).props.onClick(); saveButton(view).props.onClick(); await tick();
  assert.deepEqual(app.calls, [{ name: 'hems_set_inventory_packing', args: { p_record_type: 'item', p_record_id: 'fixture-a', p_pcs_per_box: 12 } }]);
  assert.deepEqual(app.saves, [12]); assert.deepEqual(app.caches, [['fixture-a', 12]]); assert.equal(message(app.render()), 'Saved');
});

test('clear removes optional packing, while zero and fractions cannot save', async () => {
  const blank = editor(); saveButton(change(blank, '')).props.onClick(); await tick(); assert.deepEqual(blank.saves, [null]);
  for (const value of ['0', '1.5', '-1', '1000001']) {
    const app = editor(); const view = change(app, value); assert.equal(saveButton(view).props.disabled, true);
    assert.equal(nodes(view, n => n.props?.role === 'alert').length, 1); saveButton(view).props.onClick(); await tick(); assert.equal(app.calls.length, 0);
  }
});

test('offline, disabled and non-Admin Tools cannot write', async () => {
  for (const denied of ['offline', 'disabled', 'permission']) {
    const app = editor({ props: { disabled: denied === 'disabled' } }); if (denied === 'offline') app.offline(true); if (denied === 'permission') app.permission(false);
    saveButton(change(app, '12')).props.onClick(); await tick(); assert.equal(app.calls.length, 0); assert.equal(app.saves.length, 0);
    if (denied === 'offline') assert.match(message(app.render()), /offline/);
  }
});

test('server failures, missing setup and unverified results never report success', async () => {
  for (const result of [{ error: { message: 'No longer exists' } }, { error: { code: 'PGRST202' } }, { data: { id: 'wrong-item', pcs_per_box: 12 } }]) {
    const app = editor({ result }); saveButton(change(app, '12')).props.onClick(); await tick();
    assert.equal(app.saves.length, 0); assert.equal(app.caches.length, 0); assert.notEqual(message(app.render()), 'Saved'); assert.equal(saveButton(app.render()).props.disabled, false);
  }
});

test('unmount and account change suppress late completion and stale item updates', async () => {
  for (const action of ['unmount', 'owner']) {
    const gate = deferred(), app = editor({ promise: gate.promise }); saveButton(change(app, '12')).props.onClick();
    if (action === 'unmount') app.unmount(); else app.owner('other-user');
    gate.resolve({ data: { id: 'fixture-a', pcs_per_box: 12 } }); await tick();
    assert.equal(app.saves.length, 0); assert.equal(app.caches.length, 0); assert.equal(app.writes.length, 0);
  }
});

function actualAdd(page, options = {}) {
  const source = read(`components/SubcategoryClient${page}.tsx`), from = source.indexOf('  async function onAdd()'), to = source.indexOf('\n  async function ', from + 1);
  assert.ok(from > 0 && to > from);
  const changes = [], calls = [], states = {}, item = { id: 'created', name: 'PAR LED', pcs_per_box: options.packing === '' ? null : 12, total_qty: 4 };
  const deps = { editable: true, subId: 'sub', fixtureName: 'PAR LED', fixtureType: 'LED Washer & Pars', itemName: 'PAR LED', blockName: 'LED Washer & Pars',
    qty: 4, pcsPerBox: options.packing ?? '12', serialized: options.serialized ?? true, addBusy: { current: false },
    category: 'lighting', subcategory: 'lighting-fixtures', description: 'Description', photo: null, items: [], statsByItem: {}, allocationsByItem: {},
    parsePcsPerBox: packing.parsePcsPerBox, serializationChanged: () => changes.push('cache'), sortItemsByBrand: a => a,
    writeFixturesCache: () => {}, writeItemsCache: () => {}, setTimeout: () => {},
    supabase: { rpc: async (name, args) => { calls.push({ name, args }); return { data: { ...item }, error: null }; } },
  };
  for (const name of ['setErr', 'setAdding', 'setItems', 'setStatsByItem', 'setFixtureType', 'setBrand', 'setModel', 'setBlockName', 'setDescription', 'setPcsPerBox', 'setQty', 'setPhoto', 'setImageSearch', 'setImageResults', 'setSearchPanelOpen', 'setPhotoMenuOpen', 'setMobileAddFixtureOpen', 'setSaveMsg', 'setMobileAddOpen']) deps[name] = v => { states[name] = v; };
  const run = new Function(...Object.keys(deps), strip(source.slice(from, to)) + ';return onAdd;')(...Object.values(deps));
  return { run, calls, states, changes };
}
for (const page of ['Lighting', 'Serialized']) {
  test(`${page} actual Add saves packing in the same atomic RPC for both serialization modes`, async () => {
    for (const serialized of [true, false]) {
      const app = actualAdd(page, { serialized }); await app.run();
      assert.equal(app.calls.length, 1); assert.equal(app.calls[0].name, 'hems_create_switchable_item_with_packing');
      assert.equal(app.calls[0].args.p_pcs_per_box, 12); assert.equal(app.calls[0].args.p_quantity, 4); assert.equal(app.calls[0].args.p_serialized, serialized);
      assert.equal(app.states.setPcsPerBox, ''); assert.equal(app.states.setItems[0].pcs_per_box, 12); assert.equal(app.states.setErr, null);
    }
  });
  test(`${page} invalid packing stops before creating an item or serials; empty packing is accepted`, async () => {
    const invalid = actualAdd(page, { packing: '1.5' }); await invalid.run(); assert.equal(invalid.calls.length, 0); assert.match(invalid.states.setErr, /whole number/);
    const blank = actualAdd(page, { packing: '' }); await blank.run(); assert.equal(blank.calls[0].args.p_pcs_per_box, null);
  });
}

test('all four pages load, add, edit and display packing, while LED uses the physical cabinet row', () => {
  for (const page of ['Lighting', 'Serialized', 'Matrix', 'LedScreen']) {
    const source = read(`components/SubcategoryClient${page}.tsx`);
    assert.match(source, /<InventoryPackingField/); assert.match(source, /<InventoryPackingEditor/); assert.match(source, /pcs \/ box/);
    assert.match(source, /pcs_per_box/); assert.match(source, /parsePcsPerBox/);
  }
  const led = read('components/SubcategoryClientLedScreen.tsx'), matrix = read('components/SubcategoryClientMatrix.tsx');
  assert.match(led, /recordType="matrix_row"/); assert.match(led, /pcs_per_box: packing/); assert.match(led, /selectedModel\.matrix_rows/);
  assert.match(led, /setAddCabinetPcsPerBox\(""\)/); assert.match(matrix, /recordType="matrix_model"/); assert.match(matrix, /pcs_per_box: packing/);
  const adapter = read('lib/itemSerialization.ts'); assert.match(adapter, /pcs_per_box: typeof row.pcs_per_box/); assert.match(adapter, /select\("id,name,description,pcs_per_box,/);
});

function insertHandler(page, from, to, extra = {}) {
  const source = read(`components/SubcategoryClient${page}.tsx`), start = source.indexOf(from), end = source.indexOf(to, start + from.length);
  assert.ok(start > 0 && end > start);
  const writes = [], states = {}, alerts = [], models = [{ id: 'model', name: 'Screen', matrix_rows: [] }];
  const deps = {
    editable: true, categoryId: 'category', subcategoryId: 'sub', category: 'lighting', subcategory: 'dmx-cable',
    addingModelId: 'model', itemName: 'Cable', itemType: 'unit', finalBlockName: 'Power', qty: 4,
    addItemBusyRef: { current: false }, pcsPerBox: '12', addCabinetPcsPerBox: '12', description: 'Details', photo: null,
    addCabinetSize: '500mm X 500mm', addCabinetModel: 'Straight', addCabinetQty: 40, addCabinetPhoto: null,
    items: [{ id: 'model', pcs_per_box: 6 }], statsByItem: {}, models,
    parsePcsPerBox: packing.parsePcsPerBox, normalizeText: v => String(v).trim(), clampQty: n => Math.max(0, Math.floor(Number(n) || 0)),
    splitBrandModel: () => ({ brand: 'Brand' }), sortItemsByBrand: a => a, sortCableRows: a => a,
    statsFromItem: item => ({ total: item.total_qty, maintenance: 0, inUse: 0, inKsa: 0, available: item.total_qty }),
    writeItemsCache() {}, logActivity: async () => {}, getReportHref: () => '/report', loadModels: async () => {}, setTimeout() {},
    closeAddCabinetPopup: () => { states.closed = true; }, alert: value => alerts.push(value), prompt: () => '',
    supabase: { from(table) { return { insert(payload) { writes.push({ table, payload }); return this; }, select() { return this; }, single: async () => ({ data: { id: 'new-row', ...writes.at(-1).payload }, error: null }) }; } }, ...extra,
  };
  const block = source.slice(start, end);
  for (const setter of new Set(block.match(/\bset[A-Z]\w+/g) || [])) deps[setter] = value => { states[setter] = typeof value === 'function' ? value(setter === 'setModels' ? models : {}) : value; };
  const name = from.match(/async function (\w+)/)[1];
  const run = new Function(...Object.keys(deps), strip(block) + `;return ${name};`)(...Object.values(deps));
  return { run, writes, states, alerts };
}

test('Matrix actual Add persists packing with the model insert and resets the form; invalid values do not create equipment', async () => {
  const args = ['Matrix', '  async function onAdd()', '\n  async function addCableLength('];
  const app = insertHandler(...args); await app.run();
  assert.equal(app.writes.length, 1); assert.equal(app.writes[0].table, 'matrix_models'); assert.equal(app.writes[0].payload.pcs_per_box, 12);
  assert.equal(app.writes[0].payload.total_qty, 4); assert.equal(app.states.setPcsPerBox, '');
  const invalid = insertHandler(...args, { pcsPerBox: '1.5' }); await invalid.run(); assert.equal(invalid.writes.length, 0); assert.match(invalid.states.setAddItemError, /whole number/);
});

test('LED actual Add Cabinet persists pieces, not sqm, and updates the matching model row without changing quantities', async () => {
  const args = ['LedScreen', '  async function saveAddCabinetPopup()', '\n  async function renameModel('];
  const app = insertHandler(...args); await app.run();
  assert.equal(app.writes[0].table, 'matrix_rows'); assert.equal(app.writes[0].payload.pcs_per_box, 12);
  assert.equal(app.writes[0].payload.qty, 40); assert.equal(app.writes[0].payload.available_qty, 40);
  assert.equal(app.states.setModels[0].matrix_rows[0].pcs_per_box, 12); assert.equal(app.states.closed, true);
  const invalid = insertHandler(...args, { addCabinetPcsPerBox: '0' }); await invalid.run(); assert.equal(invalid.writes.length, 0); assert.match(invalid.alerts[0], /whole number/);
});

test('Cable/Rack Add Row offers per-row packing, with the model value as a suggested default; cancel/invalid packing makes no insert', async () => {
  const args = ['Matrix', '  async function addCableLength(', '\n  async function updateItemQty('];
  for (const input of ['12', '', null, '1.5']) {
    const answers = ['20m', '4', input], prompts = [];
    const app = insertHandler(...args, { prompt: (message, initial) => { prompts.push({ message, initial }); return answers.shift(); } });
    await app.run('model');
    assert.equal(prompts[2].initial, '6');
    if (input === null || input === '1.5') assert.equal(app.writes.length, 0);
    else { assert.equal(app.writes[0].payload.pcs_per_box, input ? 12 : null); assert.equal(app.writes[0].payload.total_qty, 4); }
  }
});

test('packing migration adds nullable informational columns and isolated Admin-only RPCs, not stock workflows', () => {
  const sql = read('supabase/inventory-packing.sql');
  assert.match(sql, /^--[\s\S]*begin;[\s\S]*notify pgrst,'reload schema';\s*commit;/);
  for (const table of ['items', 'matrix_models', 'matrix_rows']) assert.match(sql, new RegExp(`alter table public\\.${table} add column if not exists pcs_per_box integer;`));
  assert.match(sql, /check \(pcs_per_box is null or pcs_per_box between 1 and 1000000\)/);
  assert.match(sql, /perform public.hems_serialization_admin\(\)/);
  assert.match(sql, /if changed<>1 then raise exception/);
  assert.match(sql, /created:=public.hems_create_switchable_item/);
  assert.match(sql, /before insert on public.items/); assert.match(sql, /before insert on public.matrix_models/);
  assert.doesNotMatch(sql, /update public\.(units|equipment_lists|equipment_list_items)|delete from|disable trigger|disable row level security|drop policy|alter policy|session_replication_role/i);
  assert.doesNotMatch(sql, /create or replace function public\.(hems_set_item_serialized|hems_create_switchable_item\(|approve_and_dispatch_equipment_list|return_equipment_list_item|hems_pending_reserved_quantity)/);
});

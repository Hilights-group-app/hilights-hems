// Real photo component with deterministic hooks. No live database or network.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const tick = () => new Promise(setImmediate);
function nodes(node, predicate, found = []) {
  if (Array.isArray(node)) { for (const item of node) nodes(item, predicate, found); return found; }
  if (!node || typeof node !== 'object') return found;
  if (predicate(node)) found.push(node); nodes(node.props?.children, predicate, found); return found;
}
function photo(options = {}) {
  const hooks = [], effects = [], calls = [], cacheWrites = [], lateWrites = [];
  let cursor = 0, owner = 'user-a', destroyed = false;
  const react = { useMemo: fn => fn(), useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = initial; return [hooks[at], value => { if (destroyed) lateWrites.push(at); hooks[at] = value; }]; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((value, i) => value !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } } };
  const client = { from(table) { const call = { table }; calls.push(call); return {
    select(fields) { call.fields = fields; return this; }, eq(field, value) { call.filter = [field, value]; return this; }, abortSignal() { return this; },
    maybeSingle: () => options.readPromise || Promise.resolve({ data: { photo_data: options.source === undefined ? 'https://storage.test/cabinet.webp' : options.source }, error: options.error || null }),
  }; } };
  const jsx = (type, props) => ({ type, props }), exports = {};
  const imports = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': { ImageOff: 'ImageOff' }, '@/lib/supabase/client': { createClient: () => client },
    '@/lib/authStore': { getUserId: () => owner }, '@/lib/offline': { isOffline: () => options.offline || false, offlineStore: async () => ({ owner: () => options.cacheOwner || 'user-a', get: async () => ({ row_id: 'cabinet', photo_data: 'https://storage.test/saved.webp' }), put: async (...args) => cacheWrites.push(args) }) } };
  const source = fs.readFileSync(path.join(__dirname, '../components/LedReportCabinetPhoto.tsx'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController });
  const render = () => { cursor = 0; const tree = exports.default({ rowId: 'cabinet', name: 'Absen PL 2.9 Outdoor' }); for (const effect of effects.splice(0)) effect(); return tree; };
  return { render, calls, cacheWrites, lateWrites, owner: value => { owner = value; }, unmount() { destroyed = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
test('photo reads exact cabinet photo once with no stock writes, polling, or broad profile query', async () => {
  const app = photo(); app.render(); await tick(); const tree = app.render(); app.render(); app.render();
  assert.deepEqual(app.calls, [{ table: 'matrix_rows', fields: 'photo_data', filter: ['id', 'cabinet'] }]);
  assert.equal(nodes(tree, n => n.type === 'img')[0].props.src, 'https://storage.test/cabinet.webp');
  assert.match(nodes(tree, n => n.type === 'img')[0].props.alt, /Absen PL 2.9 Outdoor/); assert.equal(app.cacheWrites.length, 1);
  assert.match(tree.props.className, /h-14 w-14/); assert.match(tree.props.className, /sm:h-16 sm:w-16/); assert.doesNotMatch(tree.props.className, /h-24/);
});
test('missing, failed or broken photo displays a placeholder without blocking the report', async () => {
  for (const options of [{ source: null }, { error: { message: 'Read failed' } }]) { const app = photo(options); app.render(); await tick(); assert.equal(nodes(app.render(), n => n.type === 'ImageOff').length, 1); }
  const broken = photo(); broken.render(); await tick(); nodes(broken.render(), n => n.type === 'img')[0].props.onError(); assert.equal(nodes(broken.render(), n => n.type === 'img').length, 0);
});
test('offline photo reuses same-owner cache only and makes no online request', async () => {
  const app = photo({ offline: true }); app.render(); await tick(); assert.equal(app.calls.length, 0); assert.equal(nodes(app.render(), n => n.type === 'img')[0].props.src, 'https://storage.test/saved.webp');
  const foreign = photo({ offline: true, cacheOwner: 'another-user' }); foreign.render(); await tick(); assert.equal(foreign.calls.length, 0); assert.equal(nodes(foreign.render(), n => n.type === 'img').length, 0);
});
test('late photo read after unmount or account change cannot update/cache another user data', async () => {
  for (const unmount of [true, false]) {
    let resolve; const promise = new Promise(yes => { resolve = yes; }), app = photo({ readPromise: promise }); app.render(); if (unmount) app.unmount(); else app.owner('user-b');
    resolve({ data: { photo_data: 'https://storage.test/late.webp' }, error: null }); await tick(); assert.equal(app.lateWrites.length, 0); assert.equal(app.cacheWrites.length, 0);
  }
});

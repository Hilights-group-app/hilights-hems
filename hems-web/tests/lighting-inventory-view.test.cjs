const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const moduleResult = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../lib/lightingInventoryView.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: moduleResult.exports });
const { lightingInventoryView: view } = moduleResult.exports;
const types = ['Spot', 'Wash'];
const items = [
  { id: '1', name: 'Robe - B2', fixture_type: 'Spot' },
  { id: '2', name: 'Ayrton - Cobra', fixture_type: 'Spot' },
  { id: '3', name: 'Robe - B10', fixture_type: 'Wash' },
  { id: '4', name: 'Other', fixture_type: null },
];
const clean = value => JSON.parse(JSON.stringify(value));
test('default type groups preserve all records and unknown types', () => {
  const result = view(items, { brand: '', type: '', sort: 'type' }, types);
  assert.equal(result.count, 4);
  assert.deepEqual(clean(result.groups.map(g => g.type)), types);
  assert.deepEqual(clean(result.groups[0].items.map(i => i.id)), ['2', '1']);
  assert.deepEqual(clean(result.other.map(i => i.id)), ['4']);
});
test('brand and type filters intersect without mutating inventory', () => {
  const result = view(items, { brand: 'Robe', type: 'Wash', sort: 'type' }, types);
  assert.equal(result.count, 1);
  assert.equal(result.groups[0].items[0].id, '3');
  assert.equal(items[0].id, '1');
  assert.equal(items.length, 4);
  assert.equal(view(items, { brand: 'Ayrton', type: 'Wash', sort: 'type' }, types).count, 0);
});
test('brand grouping includes every type once and sorts model numbers naturally', () => {
  const result = view(items, { brand: '', type: '', sort: 'brand' }, types);
  assert.deepEqual(clean(result.groups.map(g => g.type)), ['Ayrton', 'Other', 'Robe']);
  assert.deepEqual(clean(result.groups[2].items.map(i => i.id)), ['1', '3']);
  assert.equal(result.groups.flatMap(g => g.items).length, 4);
  assert.equal(result.other.length, 0);
});
test('other type and stale filter values produce explicit empty results', () => {
  assert.equal(view(items, { brand: '', type: 'other', sort: 'type' }, types).other[0].id, '4');
  assert.equal(view(items, { brand: 'Deleted brand', type: '', sort: 'brand' }, types).count, 0);
});
test('stock status filters use positive local counters and intersect with brand/type', () => {
  const counts = { '1': {available: 0, maintenance: 2}, '2': {available: 3, maintenance: 0}, '3': {available: 4, maintenance: 1}, '4': {available: 0, maintenance: 0} };
  const stock = item => counts[item.id];
  const available = view(items, {brand: '', type: '', sort: 'brand', status: 'available'}, types, stock);
  assert.deepEqual(clean(available.groups.flatMap(group => group.items).map(item => item.id)), ['2', '3']);
  const maintenance = view(items, {brand: 'Robe', type: 'Spot', sort: 'type', status: 'maintenance'}, types, stock);
  assert.deepEqual(clean(maintenance.groups[0].items.map(item => item.id)), ['1']);
  assert.equal(view(items, {brand: '', type: '', sort: 'type', status: 'available'}, types).count, 0);
});

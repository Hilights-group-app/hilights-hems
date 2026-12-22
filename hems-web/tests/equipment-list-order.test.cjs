// Run: node --test tests/equipment-list-order.test.cjs
// Display/PDF tests only. No credentials, network, SQL or stock writes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const order = require('../lib/equipmentListOrder.ts');
const cableDisplay = require('../lib/listCableDisplay.ts');
const { draftGroupRank, moveDraftGroup } = require('../lib/draftItemOrder.ts');
const { listReturnQuantities } = require('../lib/listReturnQuantities.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('components/EquipmentListDetailsClient.tsx');
const sidebar = read('components/EquipmentListsSidebar.tsx');
const section = (text, from, to) => {
  const start = text.indexOf(from), end = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `Missing source boundary: ${from}`);
  return text.slice(start, end);
};
const strip = code => stripTypeScriptTypes(code, { mode: 'strip' });
function compile(code, deps, result) {
  return new Function(...Object.keys(deps), strip(code) + `;return ${result};`)(...Object.values(deps));
}
const labels = compile(section(source, 'function categoryLabel(', 'function scheduleRows('), {}, '{categoryLabel,categoryRank}');
const metadataText = compile(section(source, 'function metadataText(', 'type EquipmentDisplayParts'), {}, 'metadataText');
const groupItems = compile(section(source, 'function groupItems(', 'function categoryLabel('), {...order,...cableDisplay}, 'groupItems');
const labelFunctions = compile(section(source, 'function formatUnitQuantity(', 'function groupItems('), {
  formatSquareMetres: value => `${value} SQM`,
}, '{unitLabel,pdfUnitLabel,formatUnitQuantity}');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function line(n, subcategory = 'lighting-fixtures', extra = {}) {
  return {
    id: id(n), list_id: id(999), inventory_record_type: 'matrix_model',
    inventory_record_id: id(n + 1000), parent_record_id: null,
    display_name: `Equipment ${n}`, serial_number: null, block_name: null,
    requested_quantity: 1, approved_quantity: 1, returned_ok_quantity: 0,
    returned_maintenance_quantity: 0, missing_quantity: 0,
    metadata: { category: 'lighting', subcategory },
    created_at: new Date(Date.UTC(2026, 10, 30, 8, 0, n)).toISOString(), ...extra,
  };
}
function unit(n, fixtureId, extra = {}) {
  return line(n, 'lighting-fixtures', {
    inventory_record_type: 'unit', parent_record_id: id(500),
    serial_number: `SER-${1000 - n}`,
    metadata: { category: 'lighting', subcategory: 'lighting-fixtures', unit_no: fixtureId }, ...extra,
  });
}
const group = item => ({ key: item.id, displayName: item.display_name, blockName: null, items: [item] });
function pageGroups(items) {
  const groups = groupItems(items);
  return compile(section(source, '  const sortedGroups = useMemo(', '  const visibleGroups = useMemo('), {
    groups, useMemo: fn => fn(), draftGroupRank, metadataText, ...labels, ...order,
  }, 'sortedGroups');
}
function sidebarGroups(activeListItems) {
  return compile(section(sidebar, '  const activeListItemGroups = useMemo(', '\n  useEffect('), {
    activeListItems, useMemo: fn => fn(), ...order, ...cableDisplay,
  }, 'activeListItemGroups');
}
const subcategories = groups => groups.map(g => g.items[0].metadata.subcategory);

test('fixture IDs are numeric (01, 02, 03, 10), not lexicographic or serial/UUID order', () => {
  const items = [unit(1, '10'), unit(9, '02'), unit(2, '03'), unit(8, '01')];
  assert.deepEqual(order.sortByFixtureId(items).map(i => i.metadata.unit_no), ['01', '02', '03', '10']);
  assert.deepEqual(groupItems(items)[0].items.map(i => i.metadata.unit_no), ['01', '02', '03', '10']);
});

test('numeric and string fixture IDs share numeric ordering without changing their stored values', () => {
  const items = [unit(1, 212), unit(2, '2'), unit(3, 161), unit(4, '10'), unit(5, '001')];
  assert.deepEqual(order.sortByFixtureId(items).map(i => i.metadata.unit_no), ['001', '2', '10', 161, 212]);
});

test('missing fixture IDs come last; alphanumeric IDs use natural ordering; ties stay stable', () => {
  const items = [unit(1, null), unit(2, 'A10'), unit(3, 'A2'), unit(4, 2), unit(5, '02'), unit(6, ''), unit(7, '1')];
  assert.deepEqual(order.sortByFixtureId(items).map(i => i.id), [id(7), id(4), id(5), id(3), id(2), id(1), id(6)]);
  assert.equal(order.compareFixtureIds(undefined, null), 0);
  assert.equal(order.compareFixtureIds(NaN, Infinity), 0);
});

test('picker unit_no and list metadata.unit_no use the same comparator', () => {
  const picker = [{ id: id(3), unit_no: 10 }, { id: id(1), unit_no: 1 }, { id: id(4), unit_no: null }, { id: id(2), unit_no: 2 }];
  assert.deepEqual(order.sortByFixtureId(picker).map(i => i.unit_no), [1, 2, 10, null]);
  const code = read('components/EquipmentListUnitPicker.tsx');
  assert.match(code, /setUnits\(sortByFixtureId\(\(unitsResult\.data \?\? \[\]\) as UnitRow\[\]\)\)/);
  assert.match(code, /unitsQuery\.order\("unit_no", \{ ascending: true \}\)/);
});

test('sorting is a copied view: quantities, statuses, IDs and original arrays are unchanged', () => {
  const items = [unit(3, 30, { returned_ok_quantity: 1 }), unit(1, 1, { missing_quantity: 1 }), unit(2, 20)];
  const before = JSON.stringify(items);
  items.forEach(Object.freeze); Object.freeze(items);
  const sorted = order.sortByFixtureId(items);
  assert.notEqual(sorted, items); assert.equal(JSON.stringify(items), before);
  assert.equal(sorted[0], items[1]);
});

test('the exact seven Lighting subcategories take precedence over old drag ranks and addition order', () => {
  const expected = ['lighting-fixtures', 'lighting-accessories', 'lighting-controllers', 'dmx-splitters-and-art-net', 'dmx-cable', 'atmospheric-effects-sfx', 'led-strip'];
  assert.deepEqual(order.LIGHTING_LIST_SUBCATEGORY_ORDER, expected);
  const items = [...expected].reverse().map((sub, i) => line(i + 1, sub, { draft_sort_order: i }));
  assert.deepEqual(subcategories(pageGroups(items)), expected);
  assert.deepEqual(subcategories(sidebarGroups(items)), expected);
});

test('a moving head added after DMX cable joins the end of existing Lighting Fixtures, not the list tail', () => {
  const items = [line(1, 'lighting-fixtures', { display_name: 'Z existing moving head' }),
    line(2, 'lighting-accessories'), line(3, 'dmx-cable'),
    line(4, 'lighting-fixtures', { display_name: 'A new moving head' })];
  for (const sort of [pageGroups, sidebarGroups]) {
    assert.deepEqual(sort(items).map(g => g.items[0].id), [id(1), id(4), id(2), id(3)]);
  }
});

test('existing fixtures with saved manual order stay before a newly added unranked fixture', () => {
  const a = line(1, 'lighting-fixtures', { draft_sort_order: 7 });
  const b = line(2, 'lighting-fixtures', { draft_sort_order: 3 });
  const cable = line(3, 'dmx-cable', { draft_sort_order: 1 });
  const added = line(4, 'lighting-fixtures', { display_name: 'A brand new head' });
  assert.deepEqual(pageGroups([cable, a, added, b]).map(g => g.items[0].id), [b.id, a.id, added.id, cable.id]);
});

test('adding more serials does not change the first-added position of an existing fixture model', () => {
  const old = unit(1, 50), other = line(2), cable = line(3, 'dmx-cable'), added = unit(4, 1);
  const groups = pageGroups([cable, other, added, old]);
  assert.equal(groups[0].items.length, 2);
  assert.deepEqual(groups[0].items.map(i => i.metadata.unit_no), [1, 50]);
  assert.equal(groups[1].items[0], other);
});

test('quantity-only fixtures and serialized fixtures share the Lighting Fixtures section', () => {
  const units = unit(1, 1), cable = line(2, 'dmx-cable'), plain = line(3, 'lighting-fixtures', { metadata: {
    category: 'lighting', subcategory: 'lighting-fixtures', quantity_only: true,
  }, requested_quantity: 40 });
  const groups = pageGroups([units, cable, plain]);
  assert.deepEqual(subcategories(groups), ['lighting-fixtures', 'lighting-fixtures', 'dmx-cable']);
  assert.equal(groups[1].items[0].requested_quantity, 40);
});

test('subcategory names with spaces, capitals, ampersands and legacy aliases match canonical slugs', () => {
  const labels = ['Lighting Fixture', 'Lighting Accessories', 'Lighting Controllers', 'Dmx Splitters & Art Net', 'DMX Cables', 'Atmospheric Effects/SFX', 'LED Strips'];
  const items = labels.map((sub, i) => line(i + 1, sub)).reverse();
  assert.deepEqual(subcategories(order.orderLightingGroups(items.map(group))), labels);
});

test('unknown/custom Lighting goes last; a custom category override is honored', () => {
  const unclassified = line(1, 'other');
  const movedCustom = line(2, 'misc', { inventory_record_type: 'item', draft_category: 'Lighting', metadata: { category: 'power', custom_item: true } });
  const fixture = line(3), cable = line(4, 'dmx-cable');
  assert.deepEqual(order.orderLightingGroups([unclassified, movedCustom, cable, fixture].map(group)).map(g => g.items[0].id), [fixture.id, cable.id, unclassified.id, movedCustom.id]);
  const movedOut = { ...movedCustom, draft_category: 'power' };
  const input = [group(cable), group(movedOut), group(fixture)], result = order.orderLightingGroups(input);
  assert.equal(result[1], input[1]);
});

test('other categories and their saved/manual slots are unchanged, with no source mutation', () => {
  const video = group(line(4, 'laptop', { metadata: { category: 'video' } }));
  const power = group(line(5, 'power-cable', { metadata: { category: 'power' } }));
  const cable = group(line(1, 'dmx-cable')), fixture = group(line(2)), accessory = group(line(3, 'lighting-accessories'));
  const input = [video, cable, power, accessory, fixture], before = JSON.stringify(input);
  Object.freeze(input);
  const result = order.orderLightingGroups(input);
  assert.equal(result[0], video); assert.equal(result[2], power);
  assert.deepEqual(result.filter(g => g !== video && g !== power), [fixture, accessory, cable]);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(order.orderLightingGroups([]), []);
});

test('non-serialized matrix/cable child rows keep their existing length order and quantities', () => {
  const first = line(1, 'dmx-cable', { inventory_record_type: 'matrix_row', parent_record_id: id(600), metadata: {
    category: 'lighting', subcategory: 'dmx-cable', matrix_source: 'generic', row_label: '20m', unit_no: 20,
  }, requested_quantity: 8 });
  const second = { ...first, id: id(2), inventory_record_id: id(1002), metadata: { ...first.metadata, row_label: '3m', unit_no: 3 }, requested_quantity: 5 };
  const groups = groupItems([first, second]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map(group => group.items), [[first], [second]]);
  assert.deepEqual(groups.map(group => group.displayName), ['Equipment 1 - 20m', 'Equipment 1 - 3m']);
});

test('cables repeat name and length on independent rows; serials, racks and LED stay grouped as before', () => {
  const cable = line(1, 'dmx-cable', { inventory_record_type: 'matrix_row', parent_record_id: id(600),
    display_name: 'DMX cable', requested_quantity: 10, metadata: { matrix_source: 'generic', item_type: 'cable', row_label: '5m' } });
  const next = { ...cable, id: id(2), inventory_record_id: id(1002), requested_quantity: 15, metadata: { ...cable.metadata, row_label: '10m' } };
  const before = JSON.stringify([cable, next]);
  assert.deepEqual(groupItems([cable, next]).map(g => [g.displayName, g.items[0].requested_quantity, g.flatCable]),
    [['DMX cable - 5m', 10, true], ['DMX cable - 10m', 15, true]]);
  assert.deepEqual(sidebarGroups([cable, next]).map(g => g.displayName), ['DMX cable - 5m', 'DMX cable - 10m']);
  assert.equal(cableDisplay.listCableDisplayName({ ...cable, display_name: 'DMX cable - 5m' }), 'DMX cable - 5m');
  assert.equal(cableDisplay.listCableDisplayName({ ...cable, metadata: { ...cable.metadata, row_label: '' } }), 'DMX cable');
  assert.equal(cableDisplay.isListCable({ ...cable, metadata: { matrix_source: 'led', cabinet_size: '500x500' } }), false);
  assert.equal(cableDisplay.isListCable({ ...cable, metadata: { matrix_source: 'generic', item_type: 'rack', row_label: 'Contents' } }), false);
  assert.equal(JSON.stringify([cable, next]), before);
});

test('drag remains available within a subcategory; dragging a fixture after cables cannot split the sections', () => {
  const a = group(line(1, 'lighting-fixtures', { draft_sort_order: 0 }));
  const b = group(line(2, 'lighting-fixtures', { draft_sort_order: 1 }));
  const cable = group(line(3, 'dmx-cable', { draft_sort_order: 2 }));
  assert.deepEqual(order.orderLightingGroups(moveDraftGroup([a, b, cable], b.key, a.key, 'before'), true), [b, a, cable]);
  assert.deepEqual(order.orderLightingGroups(moveDraftGroup([a, b, cable], a.key, cable.key, 'after'), true), [b, a, cable]);
  const actual = section(source, '  async function saveDraftGroupOrder(', '  const draggingCustomItem');
  assert.match(actual, /orderLightingGroups\(moveDraftGroup\(sortedGroups, dragGroupKey, targetKey, position\), true\)/);
});

test('Current List reads existing saved order/category columns without extra reads or a new migration', () => {
  const select = section(sidebar, 'const LIST_ITEM_SELECT =', 'function typeIcon(');
  assert.match(select, /draft_sort_order,/); assert.match(select, /draft_category,/);
  assert.doesNotMatch(read('lib/equipmentListOrder.ts'), /\.rpc\(|\.from\(|\.update\(|\.insert\(|\.delete\(|fetch\(|setInterval/);
});

// Execute the actual PDF builder against its existing data/renderer boundaries.
const activeLayout = compile(read('lib/activeListLayout.ts').replace(/^import .*;\n/gm, '').replace(/\bexport /g, ''),
  { listReturnQuantities }, '{localEventLedCabinetArea}');
const activePdf = compile(read('lib/activeListPdf.ts').replace(/^import .*;\n/gm, '').replace(/\bexport /g, ''),
  activeLayout, '{showActivePdfColumns,filterActiveListGroups,activePdfTable,ACTIVE_LIST_FILTER_LABELS}');
async function pdfRows(items, list_type, status) {
  let rows;
  const list = { id: id(999), reference: 'EV-test', list_type, status, venue: 'Warehouse', notes: null };
  const code = section(source, '  async function createListPdf() {', '\n  async function downloadPdf(')
    .replace('import("jspdf")', 'Promise.resolve(jspdfModule)').replace('import("jspdf-autotable")', 'Promise.resolve(tableModule)');
  const pdf = new Proxy({}, { get: (_target, key) => key === 'getNumberOfPages' ? () => 1
    : key === 'splitTextToSize' ? value => [String(value)] : key === 'getTextWidth' ? value => String(value).length : () => {} });
  const deps = {
    list, ...activePdf, ...labelFunctions, ...labels, metadataText,
    sortedGroups: pageGroups(items), activeListFilter: 'all', getUserId: () => 'owner',
    dispatchContext: { current: { listId: list.id } }, setPdfPhotoWarnings() {},
    jspdfModule: { jsPDF: function PDF() { return pdf; } },
    tableModule: { autoTable(_pdf, options) { rows = options.body; } },
    loadPdfLogo: async () => null, prepareListPdfPhotos: async () => ({ photos: new Map(), unavailable: [] }),
    loadPdfItemPhoto: async () => null, displayedStatusLabel: () => status,
    pdfHeading: () => 'Test', equipmentListSummary: () => 'Test', scheduleRows: () => [],
    equipmentDisplayParts: (_item, name) => ({ brand: '', model: name, primaryName: name, cabinetDetail: '' }),
    rackRowsByModel: {}, hiddenUnitGroupKeys: new Set(), draftDescriptions: {}, draftDescriptionKey: item => item.id,
    formatSquareMetres: value => `${value} SQM`, pdfFileName: () => 'test.pdf',
    supabase: { from(table) {
      assert.equal(table, 'maintenance_requests');
      return { select() { return this; }, eq() { return this; }, then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); } };
    } },
  };
  const build = compile(code, deps, 'createListPdf');
  await build(); return rows;
}

test('every list type and status exports one named quantity row per cable length, with independent receipts', async () => {
  const a = line(1, 'dmx-cable', { display_name: 'DMX cable', inventory_record_type: 'matrix_row', parent_record_id: id(600),
    requested_quantity: 10, approved_quantity: 10, returned_ok_quantity: 7,
    metadata: { category: 'lighting', subcategory: 'dmx-cable', matrix_source: 'generic', item_type: 'cable', row_label: '5m' } });
  const b = { ...a, id: id(2), inventory_record_id: id(1002), requested_quantity: 15, approved_quantity: 15,
    returned_ok_quantity: 0, metadata: { ...a.metadata, row_label: '10m' } };
  for (const list_type of ['local_event', 'dry_hire', 'transfer_out', 'transfer_in', 'maintenance', 'internal_use']) {
    for (const status of ['draft', 'pending', 'active', 'partially_returned', 'closed']) {
      const rows = await pdfRows([a,b], list_type, status);
      const equipment = rows.filter(row => row[0].rowKind === 'item');
      assert.equal(equipment.length, 2, `${list_type} ${status}`);
      assert.deepEqual(equipment.map(row => row[0].primaryText), ['DMX cable - 5m', 'DMX cable - 10m']);
      assert.ok(equipment.every(row => row[1].content !== ''), 'no empty cable parent headings');
      if (activePdf.showActivePdfColumns({list_type,status})) {
        assert.deepEqual(equipment.map(row => row.slice(1).map(cell => cell.content)), [['10','7','3'], ['15','0','15']]);
      } else assert.deepEqual(equipment.map(row => row[1].content), ['10 Units', '15 Units']);
    }
  }
});

for (const list_type of ['local_event', 'dry_hire', 'transfer_out', 'transfer_in', 'maintenance', 'internal_use']) {
  test(`${list_type}: numeric fixture IDs and Lighting section order stay identical in Draft, Pending, Active and Closed PDF`, async () => {
    const items = [line(1, 'dmx-cable'), unit(2, 10), line(3, 'lighting-accessories'), unit(4, 1), unit(5, 2)];
    for (const status of ['draft', 'pending', 'active', 'partially_returned', 'closed']) {
      const rows = await pdfRows(items, list_type, status);
      // Active PDF folds the three existing serial cells into one pipe-delimited detail cell.
      const serials = rows.flat().filter(cell => cell.rowKind === 'serial').flatMap(cell => cell.content.split(/\s+\|\s+/));
      assert.deepEqual(serials, ['ID 1 / SN SER-996', 'ID 2 / SN SER-995', 'ID 10 / SN SER-998']);
      const names = rows.filter(row => row[0].rowKind === 'item').map(row => row[0].primaryText);
      assert.deepEqual(names, [items[1].display_name, items[2].display_name, items[0].display_name]);
    }
  });
}

test('Out / Received / Missing filters retain ascending fixture IDs in each resulting group', () => {
  const items = [unit(1, 11), unit(2, 2, { returned_ok_quantity: 1 }), unit(3, 10, { missing_quantity: 1 }),
    unit(4, 1), unit(5, 20, { returned_maintenance_quantity: 1 }), unit(6, 3, { missing_quantity: 1 })];
  const list = { list_type: 'local_event', status: 'active' }, groups = pageGroups(items);
  for (const [filter, expected] of [['out', [1, 11]], ['received', [2, 20]], ['missing', [3, 10]]]) {
    const filtered = activePdf.filterActiveListGroups(list, groups, filter);
    assert.deepEqual(filtered[0].items.map(i => i.metadata.unit_no), expected);
  }
});

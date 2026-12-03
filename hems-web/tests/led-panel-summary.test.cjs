// Handler/render tests use the real TSX with a small deterministic hook harness.
// No Supabase credentials, network, or production writes.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const event = require('../lib/ledEventReports.ts'), summary = require('../lib/ledPanelSummary.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(setImmediate), clone = value => JSON.parse(JSON.stringify(value));
function workspace(overrides = {}) { return {
  report: { id: 'report-1', matrix_row_id: 'row-1', equipment_list_id: 'event-1', list_reference: 'EV-2026-0039', list_type: 'local_event', event_name: 'DWTC Book Fair', location: 'Dubai Hall 1', event_start_date: '2026-11-20', event_end_date: '2026-11-25', event_quantity: 80, testing_date: '2026-11-30', created_at: '2026-11-30T10:00:00Z', created_by_name: 'Head Video', stock_mode: 'panel_summary', faulty_cabinets: 0, fault_counts: {}, summary_note: '', summary_photos: [], summary_revision: 0 },
  row: { id: 'row-1', size: '500mm x 500mm', cabinet_model: 'Flexible', model_name: 'Absen FL 2.6 Indoor', available_qty: 800, maintenance_qty: 0 },
  ledger: null, previous_issues: [], repairs: [], changes: [], conversion_blocked: false, external_repair_quantity: 0, ...overrides,
}; }
function nodes(node, predicate, result = []) {
  if (Array.isArray(node)) { for (const value of node) nodes(value, predicate, result); return result; }
  if (!node || typeof node !== 'object') return result;
  if (predicate(node)) result.push(node); nodes(node.props?.children, predicate, result); return result;
}
const text = node => Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
const button = (tree, label) => nodes(tree, n => n.type === 'button' && text(n).includes(label))[0];
function panel(options = {}) {
  const hooks = [], effects = [], calls = [], uploads = [], cacheWrites = [], lateWrites = [], focusCalls = [], documentListeners = new Map();
  let cursor = 0, destroyed = false, owner = 'admin', editable = options.editable ?? true, offline = options.offline || false, layout = options.sidebarVisible === false ? 'compact' : 'desktop', data = clone(options.workspace || workspace());
  const sidebar = { id: 'right-sidebar-actions', getClientRects: () => options.sidebarVisible === false ? [] : [{}] };
  const react = { useMemo: fn => fn(), useRef(value) { const at = cursor++; return hooks[at] ?? (hooks[at] = { current: value }); },
    useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial; return [hooks[at], value => { if (destroyed) lateWrites.push(at); hooks[at] = typeof value === 'function' ? value(hooks[at]) : value; }]; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((value, i) => value !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } } };
  const client = { rpc(name, args) { calls.push({ name, args: clone(args) });
    if (name === 'hems_led_panel_summary') return { abortSignal: () => options.readPromise || Promise.resolve({ data: clone(data), error: null }) };
    if (name === 'hems_save_led_panel_summary') {
      data.report = { ...data.report, stock_mode: 'panel_summary', faulty_cabinets: args.p_faulty_cabinets, fault_counts: args.p_fault_counts, summary_note: args.p_note, summary_photos: args.p_photos, summary_revision: data.report.summary_revision + 1 };
      data.ledger = args.p_faulty_cabinets ? { id: 'ledger', qty: args.p_faulty_cabinets, stock_quantity: args.p_faulty_cabinets, repaired_quantity: 0 } : null;
      return options.savePromise || Promise.resolve(options.saveResult || { data, error: null });
    }
    if (name === 'hems_set_led_event_testing_date') return Promise.resolve({ data: { ...data.report, testing_date: args.p_testing_date }, error: null });
    if (name === 'hems_repair_led_issue') return Promise.resolve({ data: {}, error: null });
    assert.fail(name);
  } };
  const jsx = (type, props) => ({ type, props }), exports = {};
  const imports = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: (child, target) => ({ type: 'Portal', props: { children: child, target } }) }, 'next/link': { __esModule: true, default: 'Link' },
    'lucide-react': new Proxy({}, { get: (_, key) => key }), '@/lib/supabase/client': { createClient: () => client },
    '@/lib/authStore': { canEditReportForRoute: () => editable, getUserId: () => owner },
    '@/lib/offline': { isOffline: () => offline, offlineStore: async () => ({ owner: () => options.cacheOwner ?? 'admin', get: async (_, key) => key.startsWith('led-panel-summary') ? data : null, put: async (...args) => cacheWrites.push(clone(args)) }) },
    '@/lib/browserId': { createBrowserId: () => `request-${calls.length}` }, '@/lib/imageUploads': { uploadEquipmentPhoto: async (file, purpose) => { uploads.push({ file, purpose }); if (options.uploadFailureAt === uploads.length) throw new Error('Photo upload failed'); if (options.uploadPromise) await options.uploadPromise; return uploads.length === 1 ? 'https://storage.test/photo.webp' : `https://storage.test/photo-${uploads.length}.webp`; } },
    '@/lib/useAppLayout': { useAppLayout: () => layout },
    '@/lib/ledEventReports': event, '@/lib/ledPanelSummary': summary, '@/components/LedScreenReportClient': { __esModule: true, default: 'PreviousReport' },
    '@/components/LedReportRepairAction': { __esModule: true, default: 'RepairAction' },
    '@/components/LedReportCabinetPhoto': { __esModule: true, default: 'PanelPhoto' },
  };
  vm.runInNewContext(ts.transpileModule(read('components/LedPanelSummaryReportClient.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController, window: { confirm: () => options.confirm ?? true },
      document: { body: {}, querySelector: () => options.repairDialogOpen ? {} : null, getElementById: id => id === 'right-sidebar-actions' ? (options.sidebar === false ? null : sidebar) : { focus: () => focusCalls.push(id) },
        addEventListener: (name, fn) => documentListeners.set(name, fn), removeEventListener: name => documentListeners.delete(name) } });
  const render = () => { cursor = 0; const tree = exports.default({ category: 'led-screen', subcategory: 'led-screen', rowId: 'row-1', reportId: 'report-1', reportsHref: '/reports' }); for (const fn of effects.splice(0)) fn(); return tree; };
  return { render, calls, uploads, cacheWrites, lateWrites, focusCalls, documentListeners, owner: value => { owner = value; }, setServerWorkspace: value => { data = clone(value); }, setOffline: value => { offline = value; }, setLayout: value => { layout = value; }, permission: value => { editable = value; }, unmount() { destroyed = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
function addDetail(app, key, quantity) {
  let tree = app.render(), tools = nodes(tree, n => n.props?.['data-led-report-issue-tools'])[0];
  nodes(tools, n => n.type === 'select')[0].props.onChange({ target: { value: key } }); tools = nodes(app.render(), n => n.props?.['data-led-report-issue-tools'])[0];
  nodes(tools, n => n.type === 'input' && n.props.placeholder === 'Enter count')[0].props.onChange({ target: { value: quantity } });
  tools = nodes(app.render(), n => n.props?.['data-led-report-issue-tools'])[0]; button(tools, 'issue').props.onClick(); return app.render();
}

test('fault labels are correct English; counts never become cabinet quantities', () => {
  assert.deepEqual(summary.LED_FAULT_FIELDS.map(f => f.label), ['Dead Pixels', 'Pixel Damage', 'IC Problem', 'Housing Damage', 'Flight Case Damage']);
  const counts = summary.faultCounts({ dead_pixels: 15, pixel_damage: 20, ic_problem: 12, flight_case_damage: 4 });
  assert.equal(counts.dead_pixels, 15); assert.equal(counts.pixel_damage, 20);
  const data = workspace({ ledger: { stock_quantity: 8, repaired_quantity: 0 } }); data.report.faulty_cabinets = 8; data.report.fault_counts = counts; data.report.summary_revision = 1;
  assert.deepEqual(summary.summaryTotals(data), { faulty: 8, repaired: 0, remaining: 8 });
});
for (const [size, area, faulty, cabinets] of [['500mm X 500mm', .25, '2', 8], ['500x1000', .5, '2', 4], ['50cm × 50cm', .25, '2,5', 10], ['0.5m x 0.5m', .25, '0', 0]]) test(`whole-cabinet sqm conversion: ${size}`, () => {
  assert.equal(event.ledCabinetArea(size), area); assert.equal(summary.faultyCabinetsFromInput(faulty, area, 80), cabinets);
});
test('invalid/missing sqm and fractional cabinets never reach stock; unknown size uses cabinets explicitly', () => {
  assert.equal(event.ledCabinetArea('unknown'), null); assert.equal(summary.faultyCabinetsFromInput('2', null, 80), 2);
  for (const input of ['', '-1', 'NaN', '0.1', '20.25', 'Infinity']) assert.throws(() => summary.faultyCabinetsFromInput(input, .25, 80));
  assert.throws(() => summary.faultyCabinetsFromInput('1.5', null, 80));
});
test('a new report is unconfirmed, not assumed to have zero faulty panels', () => {
  assert.equal(summary.summaryTotals(workspace()).faulty, null);
  assert.equal(summary.ledActionDate('2026-11-30T21:30:00Z'), '01 Dec 2026');
});
test('new report starts with no issue rows; adding is in the sidebar, without polling or N+1 reads', async () => {
  const app = panel(); app.render(); await tick(); const tree = app.render();
  assert.match(text(tree), /20 sqm/); assert.match(text(tree), /Affected Panels \(\s*sqm\s*\)/); assert.match(text(tree), /No issues added yet/);
  const issues = nodes(tree, n => n.props?.['data-led-issue-details-table'])[0]; assert.equal(nodes(issues, n => n.props?.['data-led-report-issue-row']).length, 0); assert.equal(nodes(issues, n => n.type === 'input').length, 0);
  const portal = nodes(tree, n => n.type === 'Portal')[0]; assert.equal(portal.props.target.id, 'right-sidebar-actions');
  assert.equal(nodes(portal, n => n.type === 'option').length, 6); assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number').length, 2);
  app.render(); app.render(); assert.equal(app.calls.length, 1); assert.equal(app.calls[0].name, 'hems_led_panel_summary');
});
test('Dry Hire open-report header follows requested field order, uses company name, no location or grid', async () => {
  const data = workspace(); Object.assign(data.report, { list_type: 'dry_hire', list_reference: 'DH-2026-0012', event_name: 'Eventum', location: 'DO NOT SHOW', event_start_date: '2026-11-22', event_end_date: '2026-11-24' });
  Object.assign(data.row, { model_name: 'Absen - PL 2.9 Outdoor', cabinet_model: 'Curve', size: '500x1000' });
  const app = panel({ workspace: data }); app.render(); await tick(); const tree = app.render(), header = nodes(tree, n => n.type === 'header')[0];
  assert.equal(text(nodes(header, n => n.type === 'h1')[0]), 'Report');
  assert.match(text(header), /Dry Hire\s*·\s*DH-2026-0012/); assert.doesNotMatch(text(header), /DO NOT SHOW|Location not specified/);
  const details = nodes(header, n => n.props?.['data-led-report-header-details'])[0];
  assert.deepEqual(nodes(details, n => n.type === 'dt').map(text), ['Company name:', 'Pickup Date:', 'Return Date:', 'Testing date:']);
  assert.deepEqual(nodes(details, n => n.type === 'dd').map(text), ['Eventum', '22 Nov 2026', '24 Nov 2026', '30 Nov 2026']);
  assert.doesNotMatch(details.props.className, /grid/); assert.equal(nodes(header, n => n.type === 'PanelPhoto' || n.type === 'img').length, 0);
  const bar = nodes(tree, n => n.props?.['data-led-report-model-bar'])[0]; assert.match(text(bar), /Absen - PL 2.9 Outdoor/); assert.match(text(bar), /Curve.*500x1000/);
});
test('Local Event report keeps event/location and setup/dismantling dates instead of company/pickup', async () => {
  const app = panel(); app.render(); await tick(); const header = nodes(app.render(), n => n.type === 'header')[0];
  const details = nodes(header, n => n.props?.['data-led-report-header-details'])[0];
  assert.deepEqual(nodes(details, n => n.type === 'dt').map(text), ['Event name:', 'Location:', 'Setup Date:', 'Dismantling Date:', 'Testing date:']);
  assert.match(text(details), /DWTC Book Fair/); assert.match(text(details), /Dubai Hall 1/);
});
for (const [type, label] of [['warehouse_inspection', 'Warehouse Inspection'], ['handling_damage', 'Handling Damage'], ['transport_damage', 'Transport Damage']]) test(`${label} detail header uses its exact type, manual title and testing date without event/dry-hire dates`, async () => {
  const data = workspace(); Object.assign(data.report, { list_type: type, list_reference: 'LR-2026-123456789ABC', equipment_list_id: null, event_name: 'AIM', location: 'DO NOT SHOW', event_start_date: null, event_end_date: null });
  const app = panel({ workspace: data }); app.render(); await tick(); const tree = app.render(), header = nodes(tree, n => n.props?.['data-led-compact-report-header'])[0];
  assert.match(text(header), new RegExp(label)); assert.match(text(header), /LR-2026-123456789ABC/); assert.match(text(header), /Report title:/); assert.match(text(header), /AIM/);
  assert.doesNotMatch(text(header), /Company name|Event name|DO NOT SHOW|Pickup|Return Date|Setup|Dismantling/);
  const dates = nodes(header, n => n.props?.['data-led-report-dates'])[0]; assert.match(dates.props.className, /grid-cols-1/); assert.deepEqual(nodes(dates, n => n.type === 'dt').map(text), ['Testing date:']);
  assert.equal(nodes(tree, n => n.type === 'RepairAction').length, 1);
});
test('header has back icon, a larger title on its own line, a grey divider then model bar and issue list', async () => {
  const app = panel(); app.render(); await tick(); const tree = app.render(), header = nodes(tree, n => n.props?.['data-led-compact-report-header'])[0];
  assert.ok(header); const title = nodes(header, n => n.type === 'h1')[0]; assert.match(title.props.className, /text-xl/); assert.doesNotMatch(title.props.className, /text-2xl/);
  const back = nodes(header, n => n.type === 'Link')[0]; assert.equal(back.props.href, '/reports'); assert.match(text(back), /All reports/); assert.equal(nodes(back, n => n.type === 'ArrowLeft').length, 1);
  assert.equal(nodes(back, n => n.type === 'h1').length, 0); assert.equal(header.props.children[1], title); assert.match(header.props.className, /border-b border-gray-300/);
  const sheet = nodes(tree, n => n.props?.['data-led-report-sheet'])[0], bar = nodes(tree, n => n.props?.['data-led-report-model-bar'])[0];
  assert.ok(sheet.props.children.indexOf(bar) > sheet.props.children.indexOf(header)); assert.ok(sheet.props.children.findIndex(n => n?.props?.['data-led-report-issues']) > sheet.props.children.indexOf(bar));
  const quantityBar = nodes(tree, n => n.props?.['data-led-report-quantity-bar'])[0];
  assert.ok(sheet.props.children.indexOf(quantityBar) > sheet.props.children.indexOf(bar)); assert.match(quantityBar.props.className, /bg-white/); assert.equal(nodes(bar, n => n.props?.['data-led-report-stock-summary']).length, 0);
  const stock = nodes(quantityBar, n => n.props?.['data-led-report-stock-summary'])[0];
  assert.equal(stock.type, 'table'); assert.deepEqual(nodes(stock, n => n.type === 'th').map(text), ['Total Qty', 'Affected Panels']);
  assert.doesNotMatch(text(stock), /Awaiting repair|Sent|Faulty/); assert.equal(nodes(header, n => n.type === 'button').length, 2);
  assert.ok(nodes(tree, n => n.props?.['data-led-report-sheet']).length);
  const issues = nodes(tree, n => n.props?.['data-led-issue-details-table'])[0]; assert.equal(nodes(issues, n => n.type === 'input').length, 0);
  assert.equal(nodes(tree, n => n.type === 'details' && text(n).includes('Edit testing date')).length, 0); assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'date').length, 0);
});
test('only dates use the Option 4 three-column strip; report reference is bold, while company stays outside', async () => {
  for (const hire of [true, false]) {
    const data = workspace(); if (hire) Object.assign(data.report, { list_type: 'dry_hire', event_name: 'Eventum', list_reference: 'DH-2026-0012' });
    const app = panel({ workspace: data }); app.render(); await tick(); const tree = app.render(), dates = nodes(tree, n => n.props?.['data-led-report-dates'])[0];
    assert.match(dates.props.className, /grid-cols-3/); assert.match(dates.props.className, /divide-x/);
    assert.deepEqual(nodes(dates, n => n.type === 'dt').map(text), hire ? ['Pickup Date:', 'Return Date:', 'Testing date:'] : ['Setup Date:', 'Dismantling Date:', 'Testing date:']);
    assert.equal(nodes(dates, n => n.type === 'dd').length, 3); assert.doesNotMatch(text(dates), /Company name|Eventum|DWTC|EV-|DH-/);
    assert.match(nodes(tree, n => n.props?.['data-led-report-reference'])[0].props.className, /font-bold/);
  }
});
test('right-side and phone tools omit the requested title, event subtitle and two explanation texts', async () => {
  const app = panel({ sidebarVisible: false }); app.render(); await tick(); let tree = app.render();
  button(nodes(tree, n => n.props?.['data-led-report-issues'])[0], 'Add issue').props.onClick(); tree = app.render();
  for (const tools of nodes(tree, n => n.props?.['data-led-report-issue-tools'])) {
    assert.doesNotMatch(text(tools), /Report tools|EV-2026-0039|DWTC Book Fair|1 cabinet =|Count each affected panel once|Issue counts may overlap|Adding an issue does not change/);
    assert.equal(nodes(tools, n => n.type === 'input' && n.props.type === 'number')[0].props.step, 0.25);
    assert.ok(button(tools, 'Save Report')); assert.ok(button(tools, 'Add issue'));
  }
});
test('actual Save submits 8 unique cabinets with overlapping 15/20 details in one RPC, prevents double click', async () => {
  let resolve; const promise = new Promise(yes => { resolve = yes; }), app = panel({ savePromise: promise });
  app.render(); await tick(); let tree = app.render(), inputs = nodes(tree, n => n.type === 'input' && n.props.type === 'number');
  inputs[0].props.onChange({ target: { value: '2' } }); addDetail(app, 'dead_pixels', '15'); tree = addDetail(app, 'pixel_damage', '20');
  const form = nodes(tree, n => n.type === 'form')[0]; form.props.onSubmit({ preventDefault() {} }); form.props.onSubmit({ preventDefault() {} });
  const writes = app.calls.filter(c => c.name === 'hems_save_led_panel_summary'); assert.equal(writes.length, 1); assert.equal(writes[0].args.p_faulty_cabinets, 8); assert.equal(writes[0].args.p_fault_counts.dead_pixels, 15); assert.equal(writes[0].args.p_fault_counts.pixel_damage, 20);
  const saved = workspace(); saved.report.faulty_cabinets = 8; saved.report.summary_revision = 1; saved.ledger = { id: 'ledger', stock_quantity: 8, repaired_quantity: 0 };
  resolve({ data: saved, error: null }); await tick(); assert.match(text(app.render()), /Report saved/);
});
test('fractional cabinets are rejected at the actual handler without a stock RPC', async () => {
  const app = panel(); app.render(); await tick(); let tree = app.render(); nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '.1' } }); tree = app.render();
  nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(app.calls.length, 1); assert.match(text(app.render()), /Use whole cabinets/);
});
test('new report Save requires explicit total including zero; no accidental zero assumption', async () => {
  const app = panel(); app.render(); await tick(); const tree = app.render();
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.value, '');
  nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(app.calls.length, 1); assert.match(text(app.render()), /unique affected-panel total/);
});
test('uncertain save retains the same idempotency key for retry with unchanged data', async () => {
  const app = panel({ saveResult: { data: null, error: { message: 'Connection interrupted' } } });
  app.render(); await tick(); let tree = app.render(); nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } }); tree = app.render();
  nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick(); tree = app.render();
  nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick();
  const writes = app.calls.filter(c => c.name === 'hems_save_led_panel_summary'); assert.equal(writes.length, 2); assert.deepEqual(writes[0].args, writes[1].args);
});
test('photos use compressed report upload and Save sends only stored links', async () => {
  const app = panel(); app.render(); await tick(); let tree = app.render();
  nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'damage.jpg' }], value: 'damage.jpg' } }); await tick(); tree = app.render();
  assert.equal(app.uploads.length, 1); assert.equal(app.uploads[0].purpose, 'led_report');
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } }); tree = app.render(); nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.deepEqual(app.calls.find(c => c.name === 'hems_save_led_panel_summary').args.p_photos, ['https://storage.test/photo.webp']);
});
test('report accepts 24 compressed photos, saves all links and lazy-loads gallery previews', async () => {
  assert.equal(summary.LED_REPORT_MAX_PHOTOS, 24); const app = panel(); app.render(); await tick(); let tree = app.render();
  nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0].props.onChange({ target: { files: Array.from({ length: 24 }, (_, n) => ({ name: `photo-${n}.jpg` })), value: 'photos' } }); await tick(); await tick(); tree = app.render();
  assert.equal(app.uploads.length, 24); assert.ok(app.uploads.every(upload => upload.purpose === 'led_report')); assert.match(text(tree), /24\s*\/\s*24/);
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0].props.disabled, true);
  const photos = nodes(tree, n => n.type === 'img'); assert.equal(photos.length, 48); assert.ok(photos.every(n => n.props.loading === 'lazy' && n.props.decoding === 'async'));
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } }); tree = app.render(); nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); await tick();
  const saved = app.calls.find(c => c.name === 'hems_save_led_panel_summary'); assert.equal(saved.args.p_photos.length, 24); assert.ok(saved.args.p_photos.every(url => url.startsWith('https://storage.test/')));
  assert.equal(app.calls.filter(c => c.name === 'hems_set_led_event_testing_date').length, 0);
});
test('photo limit checks the whole batch, retains old links and allows replacing a removed photo', async () => {
  const data = workspace(); data.report.summary_photos = Array.from({ length: 24 }, (_, n) => `https://storage.test/existing-${n}.webp`);
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render(), input = nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0];
  input.props.onChange({ target: { files: [{ name: 'extra.jpg' }], value: 'extra' } }); await tick(); assert.equal(app.uploads.length, 0); assert.match(text(app.render()), /Add at most 24 photos/);
  nodes(app.render(), n => n.props?.['aria-label'] === 'Remove photo 1')[0].props.onClick(); tree = app.render();
  nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'replacement.jpg' }], value: 'replacement' } }); await tick(); tree = app.render();
  assert.equal(app.uploads.length, 1); assert.match(text(tree), /24\s*\/\s*24/); assert.equal(nodes(tree, n => n.type === 'img' && n.props.src === 'https://storage.test/existing-0.webp').length, 0);
  assert.equal(nodes(tree, n => n.type === 'img' && n.props.src === 'https://storage.test/existing-23.webp').length, 2);
  const empty = panel(); empty.render(); await tick(); nodes(empty.render(), n => n.type === 'input' && n.props.type === 'file')[0].props.onChange({ target: { files: Array.from({ length: 25 }, () => ({ name: 'extra.jpg' })), value: 'extra' } }); await tick(); assert.equal(empty.uploads.length, 0);
});
test('photo uploads are sequential, single-flight and block saving until compression/upload ends', async () => {
  let finish; const app = panel({ uploadPromise: new Promise(resolve => { finish = resolve; }) }); app.render(); await tick(); let tree = app.render();
  const input = nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0]; const files = [{ name: 'a.jpg' }, { name: 'b.jpg' }]; input.props.onChange({ target: { files, value: 'photos' } }); input.props.onChange({ target: { files, value: 'photos' } });
  assert.equal(app.uploads.length, 1); tree = app.render(); assert.equal(button(tree, 'Save Report').props.disabled, true); nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); assert.equal(app.calls.filter(c => c.name === 'hems_save_led_panel_summary').length, 0);
  finish(); await tick(); await tick(); assert.equal(app.uploads.length, 2); assert.equal(button(app.render(), 'Save Report').props.disabled, false);
});
test('partial upload failure keeps completed photos and does not retry or write the report automatically', async () => {
  const app = panel({ uploadFailureAt: 2 }); app.render(); await tick(); nodes(app.render(), n => n.type === 'input' && n.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'a.jpg' }, { name: 'b.jpg' }, { name: 'c.jpg' }], value: 'photos' } }); await tick();
  const tree = app.render(); assert.equal(app.uploads.length, 2); assert.equal(nodes(tree, n => n.type === 'img').length, 2); assert.match(text(tree), /Photo upload failed/); assert.equal(app.calls.length, 1);
});
test('existing positive issues are retained on reopening; zero categories are not fabricated as rows', async () => {
  const data = workspace(); Object.assign(data.report, { summary_revision: 1, faulty_cabinets: 8, fault_counts: { dead_pixels: 15, pixel_damage: 20, ic_problem: 0 }, summary_note: 'Keep note', summary_photos: ['https://storage.test/keep.webp'] });
  const app = panel({ workspace: data }); app.render(); await tick(); const tree = app.render(), issues = nodes(tree, n => n.props?.['data-led-issue-details-table'])[0];
  assert.deepEqual(nodes(issues, n => n.props?.['data-led-report-issue-row']).map(n => n.props['data-led-report-issue-row']), ['dead_pixels', 'pixel_damage']);
  assert.match(text(tree), /Keep note/); assert.equal(nodes(tree, n => n.type === 'img' && n.props.src === 'https://storage.test/keep.webp').length, 2);
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.value, '2'); assert.equal(button(tree, 'PDF').props.disabled, false);
});
test('adding, updating and removing issue details never writes stock or changes the affected-panel total until Save', async () => {
  const app = panel(); app.render(); await tick(); let tree = app.render();
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } });
  tree = addDetail(app, 'dead_pixels', '15'); tree = addDetail(app, 'dead_pixels', '17'); tree = addDetail(app, 'ic_problem', '20');
  let rows = nodes(tree, n => n.props?.['data-led-report-issue-row']); assert.equal(rows.length, 2); assert.match(text(rows[0]), /17/); assert.match(text(rows[1]), /20/);
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.value, '2'); assert.equal(app.calls.length, 1); assert.match(text(tree), /Unsaved changes/); assert.equal(button(tree, 'PDF').props.disabled, true);
  nodes(tree, n => n.props?.['aria-label'] === 'Remove Dead Pixels')[0].props.onClick(); tree = app.render();
  rows = nodes(tree, n => n.props?.['data-led-report-issue-row']); assert.equal(rows.length, 1); assert.equal(rows[0].props['data-led-report-issue-row'], 'ic_problem');
  nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); await tick();
  const write = app.calls.find(c => c.name === 'hems_save_led_panel_summary'); assert.equal(write.args.p_faulty_cabinets, 8); assert.equal(write.args.p_fault_counts.dead_pixels, 0); assert.equal(write.args.p_fault_counts.ic_problem, 20);
});
test('invalid issue editor input stays out of the list and out of stock', async () => {
  for (const quantity of ['', '0', '-1', '1.5', '1000001', 'Infinity']) {
    const app = panel(); app.render(); await tick(); const tree = addDetail(app, 'dead_pixels', quantity);
    assert.equal(nodes(tree, n => n.props?.['data-led-report-issue-row']).length, 0); assert.match(text(tree), /whole number between 1 and 1000000/); assert.equal(app.calls.length, 1);
  }
});
test('Save cannot silently discard an issue that has not been added; Clear intentionally resets only the editor', async () => {
  const app = panel(); app.render(); await tick(); let tree = app.render(); nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '0' } });
  nodes(tree, n => n.type === 'select')[0].props.onChange({ target: { value: 'flight_case_damage' } }); tree = app.render();
  nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(app.calls.length, 1); assert.match(text(app.render()), /Click Add issue/);
  button(app.render(), 'Clear').props.onClick(); tree = app.render(); nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(app.calls.find(c => c.name === 'hems_save_led_panel_summary').args.p_faulty_cabinets, 0);
});
test('desktop Edit focuses sidebar controls while mobile uses a dialog with unique label targets', async () => {
  const data = workspace(); Object.assign(data.report, { summary_revision: 1, faulty_cabinets: 4, fault_counts: { ic_problem: 12 } });
  for (const mobile of [false, true]) {
    const app = panel({ workspace: data, sidebarVisible: !mobile }); app.render(); await tick(); let tree = app.render();
    nodes(tree, n => n.props?.['aria-label'] === 'Edit IC Problem')[0].props.onClick(); tree = app.render();
    if (mobile) {
      const dialog = nodes(tree, n => n.props?.role === 'dialog')[0]; assert.equal(dialog.props['aria-label'], 'LED report tools');
      assert.equal(nodes(dialog, n => n.type === 'select')[0].props.value, 'ic_problem');
      const ids = nodes(tree, n => n.props?.id).map(n => n.props.id); assert.equal(new Set(ids).size, ids.length);
      app.documentListeners.get('keydown')({ key: 'Escape' }); tree = app.render(); assert.equal(nodes(tree, n => n.props?.role === 'dialog').length, 0);
    } else { assert.deepEqual(app.focusCalls, ['led-issue-type-report-1-sidebar']); assert.equal(nodes(tree, n => n.props?.role === 'dialog').length, 0); }
    assert.equal(nodes(tree, n => n.type === 'input' && n.props.placeholder === 'Enter count')[0].props.value, '12'); assert.equal(app.calls.length, 1);
  }
});
test('missing sidebar has a usable inline fallback without dropping the issue editor', async () => {
  const app = panel({ sidebar: false }); app.render(); await tick(); const tree = app.render();
  assert.equal(nodes(tree, n => n.props?.['data-led-report-issue-tools'] === 'inline').length, 1); assert.equal(nodes(tree, n => n.type === 'Portal').length, 0);
  assert.equal(nodes(addDetail(app, 'housing_damage', '2'), n => n.props?.['data-led-report-issue-row']).length, 1);
});
test('changing desktop/phone layout reattaches the editor without resetting edits or reloading reports', async () => {
  const app = panel(); app.render(); await tick(); let tree = addDetail(app, 'dead_pixels', '15');
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } }); app.setLayout('compact'); app.render(); tree = app.render();
  button(nodes(tree, n => n.props?.['data-led-report-issues'])[0], 'Add issue').props.onClick(); tree = app.render(); assert.equal(nodes(tree, n => n.props?.role === 'dialog').length, 1);
  app.setLayout('desktop'); app.render(); tree = app.render(); assert.equal(nodes(tree, n => n.props?.role === 'dialog').length, 0);
  assert.equal(nodes(tree, n => n.props?.['data-led-report-issue-tools'] === 'sidebar').length, 1); assert.equal(nodes(tree, n => n.props?.['data-led-report-issue-row']).length, 1);
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.value, '2'); assert.equal(app.calls.length, 1);
});
test('offline and revoked permissions block Add, Edit, Remove and Save; cached PDF remains available', async () => {
  const data = workspace(); Object.assign(data.report, { summary_revision: 1, faulty_cabinets: 4, fault_counts: { ic_problem: 12 } });
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render();
  nodes(tree, n => n.type === 'select')[0].props.onChange({ target: { value: 'dead_pixels' } }); tree = app.render(); nodes(tree, n => n.props?.placeholder === 'Enter count')[0].props.onChange({ target: { value: '15' } });
  const tools = nodes(app.render(), n => n.props?.['data-led-report-issue-tools'])[0]; app.permission(false); button(tools, 'Add issue').props.onClick();
  tree = app.render(); assert.equal(nodes(tree, n => n.props?.['data-led-report-issue-row']).length, 1); assert.equal(app.calls.length, 1);
  const cached = panel({ workspace: data, offline: true }); cached.render(); await tick(); tree = cached.render(); assert.equal(button(tree, 'PDF').props.disabled, false); assert.equal(button(tree, 'Save Report').props.disabled, true);
  nodes(tree, n => n.props?.['aria-label'] === 'Remove IC Problem')[0].props.onClick(); assert.equal(nodes(cached.render(), n => n.props?.['data-led-report-issue-row']).length, 1); assert.equal(cached.calls.length, 0);
});
test('offline is same-owner viewer only and save/upload handlers cannot mutate', async () => {
  const app = panel({ offline: true }); app.render(); await tick(); let tree = app.render(); assert.equal(app.calls.length, 0);
  nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(app.calls.length, 0); assert.match(text(app.render()), /App is offline/);
  const foreign = panel({ offline: true, cacheOwner: 'someone-else' }); foreign.render(); await tick(); assert.match(text(foreign.render()), /not saved on this device/);
});
test('viewer has no Save, upload, or repair actions', async () => {
  const app = panel({ editable: false }); app.render(); await tick(); const tree = app.render(); assert.equal(button(tree, 'Save Report'), undefined); assert.equal(button(tree, 'Mark repaired'), undefined); assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'file').length, 0);
});
test('unrepaired legacy report asks for explicit unique quantity, retains previous data, does not infer sum', async () => {
  const data = workspace(); data.report.stock_mode = 'legacy_issues'; data.previous_issues = [{ id: 'old', problem_type: 'dead_pixels', qty: 8, stock_quantity: 8, note: 'KEEP NOTE', photo_data: 'https://storage.test/old.jpg', created_at: '2026-11-30', created_by: 'Head Video' }];
  const app = panel({ workspace: data, confirm: false }); app.render(); await tick(); let tree = app.render(); const input = nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0]; assert.equal(input.props.value, ''); assert.match(text(tree), /KEEP NOTE/);
  input.props.onChange({ target: { value: '2' } }); tree = app.render(); nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(app.calls.length, 1);
});
test('legacy report with repairs stays unchanged with a link to its existing report and repair flow', async () => {
  const data = workspace({ conversion_blocked: true }); data.report.stock_mode = 'legacy_issues';
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render(); assert.equal(button(tree, 'Save Report'), undefined); assert.match(text(tree), /kept unchanged/);
  button(tree, 'View previous report').props.onClick(); tree = app.render(); const old = nodes(tree, n => n.type === 'PreviousReport')[0]; assert.equal(old.props.allowNewIssues, false);
});
test('detail report retains repair history and adds a full-width repair action below Save Report, outside its form', async () => {
  const data = workspace({ ledger: { id: 'ledger', stock_quantity: 8, repaired_quantity: 0 } }); data.report.faulty_cabinets = 8;
  data.repairs = [{ id: 'repair', quantity: 2, action: 'repaired', note: 'IC replaced and tested', actor_name: 'Head Video', created_at: '2026-11-30T10:00:00Z' }];
  const app = panel({ workspace: data }); app.render(); await tick(); const tree = app.render();
  assert.equal(button(tree, 'Mark repaired'), undefined); assert.equal(nodes(tree, n => n.props?.role === 'dialog').length, 0);
  const history = nodes(tree, n => n.props?.['data-led-repair-history'])[0]; assert.match(text(history), /IC replaced and tested/); assert.match(text(history), /0.5 sqm/);
  const tools = nodes(tree, n => n.props?.['data-led-report-issue-tools'])[0], action = nodes(tools, n => n.type === 'RepairAction')[0];
  assert.ok(action); assert.equal(action.props.fullWidth, true); assert.equal(action.props.refreshHistory, false); assert.equal(action.props.remaining, 8); assert.equal(action.props.reportId, 'report-1');
  assert.equal(nodes(nodes(tools, n => n.type === 'form')[0], n => n.type === 'RepairAction').length, 0);
  assert.equal(app.calls.filter(c => c.name === 'hems_repair_led_issue').length, 0);
});
test('right-bar repair success reloads canonical quantities/history once and shows green Repaired in the white bar', async () => {
  const data = workspace(); data.report.summary_revision = 1; data.report.faulty_cabinets = 8; data.ledger = { id: 'ledger', stock_quantity: 8, repaired_quantity: 0 };
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render(), action = nodes(tree, n => n.type === 'RepairAction')[0]; assert.equal(action.props.disabled, false);
  const before = nodes(tree, n => n.props?.['data-led-report-stock-summary'])[0]; assert.deepEqual(nodes(before, n => n.type === 'th').map(text), ['Total Qty', 'Affected Panels']); assert.equal(nodes(before, n => n.props?.['data-led-repaired-quantity']).length, 0);
  action.props.onRepaired('wrong-report', 6); app.render(); await tick(); assert.equal(app.calls.length, 1);
  data.ledger.stock_quantity = 6; data.ledger.repaired_quantity = 2; data.repairs = [{ id: 'repair', quantity: 2, action: 'repaired', note: 'Replaced IC', actor_name: 'Head Video', created_at: '2026-11-30T10:00:00Z' }]; app.setServerWorkspace(data);
  action.props.onRepaired('report-1', 6); app.render(); await tick(); tree = app.render(); action = nodes(tree, n => n.type === 'RepairAction')[0];
  assert.equal(app.calls.filter(c => c.name === 'hems_led_panel_summary').length, 2); assert.equal(action.props.remaining, 6); assert.equal(action.props.refreshHistory, false);
  const repaired = nodes(tree, n => n.props?.['data-led-repaired-quantity'])[0]; assert.equal(text(repaired), '0.5 sqm'); assert.match(repaired.props.className, /text-green-700/);
  assert.deepEqual(nodes(nodes(tree, n => n.props?.['data-led-report-stock-summary'])[0], n => n.type === 'th').map(text), ['Total Qty', 'Affected Panels', 'Repaired']);
  const bar = nodes(tree, n => n.props?.['data-led-report-quantity-bar'])[0]; assert.match(bar.props.className, /bg-white/); assert.match(text(bar), /2 sqm/); assert.match(text(nodes(tree, n => n.props?.['data-led-repair-history'])[0]), /Replaced IC/);
});
test('Repaired quantity column is absent until a positive repair exists, without removing the repair action', async () => {
  for (const ledger of [null, { stock_quantity: 8 }, { stock_quantity: 8, repaired_quantity: 0 }]) {
    const app = panel({ workspace: workspace({ ledger }) }); app.render(); await tick(); const tree = app.render(), stock = nodes(tree, n => n.props?.['data-led-report-stock-summary'])[0];
    assert.deepEqual(nodes(stock, n => n.type === 'th').map(text), ['Total Qty', 'Affected Panels']); assert.equal(nodes(stock, n => n.type === 'td').length, 2);
    assert.equal(nodes(stock, n => n.props?.['data-led-repaired-quantity']).length, 0); assert.doesNotMatch(text(stock), /Repaired/);
    assert.equal(nodes(tree, n => n.type === 'RepairAction').length, 1); assert.equal(app.calls.length, 1);
  }
});
test('existing positive Repaired quantity stays visible after reopening, including read-only and offline views', async () => {
  for (const options of [{}, { editable: false }, { offline: true }, { sidebarVisible: false }]) {
    const data = workspace({ ledger: { stock_quantity: 0, repaired_quantity: 8 } }); data.report.summary_revision = 1; data.report.faulty_cabinets = 8;
    const app = panel({ workspace: data, ...options }); app.render(); await tick(); const stock = nodes(app.render(), n => n.props?.['data-led-report-stock-summary'])[0];
    assert.deepEqual(nodes(stock, n => n.type === 'th').map(text), ['Total Qty', 'Affected Panels', 'Repaired']); assert.equal(nodes(stock, n => n.type === 'td').length, 3);
    assert.equal(text(nodes(stock, n => n.props?.['data-led-repaired-quantity'])[0]), '2 sqm');
  }
});
test('repair stays disabled for unsaved report changes or an un-added issue editor', async () => {
  const data = workspace(); data.report.summary_revision = 1; data.report.faulty_cabinets = 4; data.ledger = { id: 'ledger', stock_quantity: 4, repaired_quantity: 0 };
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render(); assert.equal(nodes(tree, n => n.type === 'RepairAction')[0].props.disabled, false);
  nodes(tree, n => n.type === 'select')[0].props.onChange({ target: { value: 'ic_problem' } }); tree = app.render(); assert.equal(nodes(tree, n => n.type === 'RepairAction')[0].props.disabled, true);
  button(tree, 'Clear').props.onClick(); tree = app.render(); assert.equal(nodes(tree, n => n.type === 'RepairAction')[0].props.disabled, false);
  nodes(tree, n => n.type === 'textarea')[0].props.onChange({ target: { value: 'Unsaved note' } }); tree = app.render(); assert.equal(nodes(tree, n => n.type === 'RepairAction')[0].props.disabled, true); assert.match(text(tree), /Save Report or clear unsaved edits/);
});
test('server-isolated new reports do not show the obsolete row-wide external repair blocker', async () => {
  const data = workspace(); data.external_repair_quantity = 8; data.external_repair_isolated = true; data.local_repair_quantity = 0;
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render();
  assert.doesNotMatch(text(tree), /Complete Received \/ Tested before changing/); assert.equal(button(tree, 'Save Report').props.disabled, false);
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '1' } });
  tree = app.render(); nodes(tree, n => n.props?.['data-led-report-editor'])[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(app.calls.find(c => c.name === 'hems_save_led_panel_summary').args.p_faulty_cabinets, 4);
});
test('in-flight repair locks Save/upload/details immediately and unlocks after confirmation', async () => {
  const data = workspace(); data.report.summary_revision = 1; data.report.faulty_cabinets = 4; data.ledger = { id: 'ledger', stock_quantity: 4, repaired_quantity: 0 };
  const app = panel({ workspace: data }); app.render(); await tick(); let tree = app.render(), action = nodes(tree, n => n.type === 'RepairAction')[0]; const oldForm = nodes(tree, n => n.props?.['data-led-report-editor'])[0];
  action.props.onBusyChange(true); oldForm.props.onSubmit({ preventDefault() {} }); assert.equal(app.calls.filter(c => c.name === 'hems_save_led_panel_summary').length, 0);
  tree = app.render(); assert.equal(button(tree, 'Save Report').props.disabled, true); assert.equal(button(tree, 'PDF').props.disabled, true); assert.equal(nodes(tree, n => n.type === 'input' && n.props.type === 'file')[0].props.disabled, true);
  action.props.onBusyChange(false); tree = app.render(); assert.equal(button(tree, 'Save Report').props.disabled, false);
});
test('phone tools include Repaired outside the editor form, and Escape leaves an open repair dialog alone', async () => {
  const app = panel({ sidebarVisible: false, repairDialogOpen: true }); app.render(); await tick(); let tree = app.render(); button(nodes(tree, n => n.props?.['data-led-report-issues'])[0], 'Add issue').props.onClick(); tree = app.render();
  const dialog = nodes(tree, n => n.props?.role === 'dialog')[0], action = nodes(dialog, n => n.type === 'RepairAction')[0]; assert.ok(action); assert.equal(action.props.fullWidth, true);
  assert.equal(nodes(nodes(dialog, n => n.props?.['data-led-report-editor'])[0], n => n.type === 'RepairAction').length, 0);
  app.documentListeners.get('keydown')({ key: 'Escape' }); assert.equal(nodes(app.render(), n => n.props?.role === 'dialog').length, 1);
});
test('read-only and legacy reports do not gain new repair authority; late repair callbacks cannot update unmounted state', async () => {
  const viewer = panel({ editable: false }); viewer.render(); await tick(); assert.equal(nodes(viewer.render(), n => n.type === 'RepairAction').length, 0);
  const legacy = workspace(); legacy.report.stock_mode = 'legacy_issues'; const old = panel({ workspace: legacy }); old.render(); await tick(); assert.equal(nodes(old.render(), n => n.type === 'RepairAction').length, 0);
  const app = panel(); app.render(); await tick(); const action = nodes(app.render(), n => n.type === 'RepairAction')[0]; app.unmount(); action.props.onRepaired('report-1', 0); action.props.onBusyChange(false); assert.equal(app.lateWrites.length, 0);
});
test('late reads after unmount or account change cannot render/cache another owner report', async () => {
  for (const unmount of [true, false]) {
    let resolve; const promise = new Promise(yes => { resolve = yes; }), app = panel({ readPromise: promise }); app.render(); if (unmount) app.unmount(); else app.owner('other');
    resolve({ data: workspace(), error: null }); await tick(); assert.equal(app.lateWrites.length, 0); assert.equal(app.cacheWrites.length, 0);
  }
});
test('late successful save after unmount cannot set state or write report cache', async () => {
  let resolve; const promise = new Promise(yes => { resolve = yes; }), app = panel({ savePromise: promise });
  app.render(); await tick(); let tree = app.render(); const writesBefore = app.cacheWrites.length;
  nodes(tree, n => n.type === 'input' && n.props.type === 'number')[0].props.onChange({ target: { value: '2' } }); tree = app.render(); nodes(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  app.unmount(); resolve({ data: workspace(), error: null }); await tick(); assert.equal(app.lateWrites.length, 0); assert.equal(app.cacheWrites.length, writesBefore);
});
test('actual PDF contains unique totals and corrected overlapping labels, not the sum', async () => {
  const exports = {}, imports = { './ledEventReports': event, './ledPanelSummary': summary, jspdf: require('jspdf'), 'jspdf-autotable': require('jspdf-autotable') };
  vm.runInNewContext(ts.transpileModule(read('lib/ledPanelSummaryPdf.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController });
  const data = workspace({ ledger: { id: 'ledger', stock_quantity: 6, repaired_quantity: 2 } }); data.report.faulty_cabinets = 8; data.report.summary_revision = 1; data.report.fault_counts = { dead_pixels: 15, pixel_damage: 20, ic_problem: 12, flight_case_damage: 3 }; data.report.summary_note = 'KEEP TEST NOTE';
  const result = await exports.makeLedPanelSummaryPdf(data, new AbortController().signal, async () => null);
  const bytes = Buffer.from(result.pdf.output('arraybuffer'));
  // Compression makes raw PDF text unavailable; inspect actual jsPDF text commands.
  const content = result.pdf.internal.pages.flat().join('\n');
  assert.ok(bytes.length > 1000); assert.match(content, /DWTC Book Fair/); assert.match(content, /Total Qty/); assert.match(content, /Affected Panels/); assert.match(content, /2 sqm/); assert.doesNotMatch(content, /1.5 sqm|Awaiting repair|Sent to event|Unique faulty panels/); assert.match(content, /Dead Pixels/); assert.match(content, /Flight Case Damage/); assert.match(content, /KEEP TEST NOTE/); assert.doesNotMatch(content, /11.75 sqm/);
  assert.equal(result.fileName, 'EV-2026-0039-LED-report-2026-11-30.pdf');
});

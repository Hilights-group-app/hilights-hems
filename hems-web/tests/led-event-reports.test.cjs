// Isolated display/handler tests. No credentials, network or live database.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { stripTypeScriptTypes } = require('node:module');
const helpers = require('../lib/ledEventReports.ts'), repair = require('../lib/ledIssueRepair.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('components/LedScreenReportClient.tsx'), hubSource = read('components/LedEventReportsClient.tsx');
const strip = code => stripTypeScriptTypes(code, { mode: 'strip' });
function section(text, startToken, endToken) {
  const start = text.indexOf(startToken), end = text.indexOf(endToken, start + startToken.length);
  assert.ok(start >= 0 && end > start, startToken); return text.slice(start, end);
}
function compile(code, deps, result) { return new Function(...Object.keys(deps), strip(code) + `;return ${result};`)(...Object.values(deps)); }
const tick = () => new Promise(setImmediate);
const report = (n, more = {}) => ({ id: `report-${n}`, matrix_row_id: 'cabinet', equipment_list_id: `event-${n}`, list_reference: `EV-${n}`, list_type: 'local_event', event_name: `Event ${n}`, location: 'DWTC', event_start_date: '2026-11-20', event_end_date: '2026-11-25', event_quantity: 80, testing_date: '2026-11-30', created_at: `2026-11-30T10:00:0${n}Z`, created_by_name: 'Admin', issue_count: 0, issue_quantity: 0, remaining_quantity: 0, ...more });
const issue = (n, reportId, more = {}) => ({ id: `issue-${n}`, matrix_row_id: 'cabinet', event_report_id: reportId, problem_type: 'dead_pixels', qty: n, stock_quantity: n, repaired_quantity: 0, event_name: 'DWTC', event_date: '2026-11-20', note: null, photo_data: null, photo_data_list: null, created_at: '2026-11-30T10:00:00Z', created_by: 'Admin', ...more });

test('Dubai testing date is ISO and crosses UTC midnight correctly', () => {
  assert.equal(helpers.dubaiTestingDate(new Date('2026-11-30T21:00:00Z')), '2026-12-01');
  assert.equal(helpers.dubaiTestingDate(new Date('2026-11-30T10:00:00Z')), '2026-11-30');
});
test('cabinet geometry changes display only; 80 x 500mm square is 20sqm', () => {
  for (const size of ['500mm X 500mm', '500x500', '50cm × 50cm', '0.5m x 0.5m']) assert.equal(helpers.ledEventSquareMetres(80, size), '20 sqm');
  assert.equal(helpers.ledEventSquareMetres(40, '500mm X 1000mm'), '20 sqm');
  assert.equal(helpers.ledEventSquareMetres(80, 'unknown'), '80 cabinets');
});
test('event grouping is by list identity, newest testing first, never just event name', () => {
  const values = [report(1), report(2, { event_name: 'Event 1' }), report(3, { equipment_list_id: 'event-1', testing_date: '2026-12-02' })], before = JSON.stringify(values);
  const groups = helpers.groupLedEventReports(values);
  assert.deepEqual(groups.map(g => g.reports.map(r => r.id)), [['report-3', 'report-1'], ['report-2']]); assert.equal(JSON.stringify(values), before);
  assert.equal(helpers.groupLedEventReports([report(1, { equipment_list_id: null }), report(2, { equipment_list_id: null })]).length, 2);
  assert.equal(helpers.ledReportHref('/report', 'legacy'), '/report?report=legacy');
});

async function loadedIssues(selectedReport) {
  const logs = [issue(1, 'report-1'), issue(2, 'report-2'), issue(3, null), issue(4, 'report-1', { matrix_row_id: 'other' })], calls = [], states = {};
  const client = { from(table) { const filters = []; return {
    select() { return this; }, eq(key, value) { filters.push([key, value]); return this; }, is(key, value) { filters.push([key, value]); return this; },
    single: async () => ({ data: table === 'matrix_rows' ? { id: 'cabinet', model_id: 'model', size: '500x500' } : { id: 'model', name: 'Absen FL2.6' }, error: null }),
    order: async () => { calls.push(filters); return { data: logs.filter(log => filters.every(([key, value]) => log[key] === value)), error: null }; },
  }; } };
  const deps = { stockReadVersion: { current: 0 }, supabase: client, rowId: 'cabinet', eventReport: selectedReport,
    loadActiveAllocations: async () => {}, normalizePhotoList: () => [], console };
  for (const name of ['setLoading', 'setRow', 'setModel', 'setIssues', 'setActiveAllocations']) deps[name] = value => { states[name] = value; };
  const load = compile(section(source, '  async function loadData(', '  async function syncMaintenance('), deps, 'loadData');
  await load(); return { calls, states };
}
test('actual issue read scopes row AND report; Previous Reports reads only unassigned legacy issues', async () => {
  assert.deepEqual((await loadedIssues(report(1))).states.setIssues.map(i => i.id), ['issue-1']);
  assert.deepEqual((await loadedIssues(report(2))).states.setIssues.map(i => i.id), ['issue-2']);
  assert.deepEqual((await loadedIssues(null)).states.setIssues.map(i => i.id), ['issue-3']);
});

function addIssue(options = {}) {
  const calls = [], states = {}, snapshot = report(1), gate = options.promise;
  const deps = {
    canAddIssue: options.allowed ?? true, row: { id: 'cabinet', size: '500x500' }, issueBusy: { current: false },
    isOffline: () => options.offline ?? false, alert: message => { states.alert = message; },
    qty: 3, clampQty: n => Math.max(0, Math.floor(Number(n) || 0)), issueType: options.type ?? 'dead_pixels', eventReport: snapshot,
    teamName: '', eventName: '', eventDate: '', note: 'Found during return testing', photoList: ['photo'],
    getUserName: () => 'Admin', normalizePhotoList: (a, b) => a || (b ? [b] : []), issues: [],
    isCrewDamage: type => type === 'damaged_pixels', isTechnicalIssue: type => ['dead_pixels', 'ic_problem'].includes(type),
    syncMaintenance: async () => {}, logActivity: async () => {}, getIssueLabel: t => t, model: { name: 'Absen' }, activityLink: '/report?report=report-1', closeAddIssue: () => { states.closed = true; },
    supabase: { from(table) { let payload; return { insert(value) { payload = value; calls.push({ table, payload }); return this; }, select: () => gate ?? Promise.resolve({ data: [{ id: 'new-issue', ...payload }], error: null }) }; } }, console,
  };
  for (const name of ['setSaving', 'setIssues']) deps[name] = value => { states[name] = value; };
  return { run: compile(section(source, '  async function addIssue()', '  function clearIssueSelection('), deps, 'addIssue'), calls, states };
}
for (const type of ['dead_pixels', 'damaged_pixels', 'ic_problem']) test(`actual ${type} Add binds the selected event, cabinet count, notes and photos`, async () => {
  const app = addIssue({ type }); await app.run(); assert.equal(app.calls.length, 1);
  const payload = app.calls[0].payload; assert.equal(payload.event_report_id, 'report-1'); assert.equal(payload.matrix_row_id, 'cabinet'); assert.equal(payload.qty, 3);
  assert.equal(payload.event_name, 'Event 1'); assert.equal(payload.event_date, '2026-11-20'); assert.equal(payload.note, 'Found during return testing');
  assert.deepEqual(payload.photo_data_list, ['photo']); assert.equal(app.states.closed, true);
});
test('offline or Previous Reports cannot create new issues; concurrent Add is single-flight', async () => {
  for (const options of [{ offline: true }, { allowed: false }]) { const app = addIssue(options); await app.run(); assert.equal(app.calls.length, 0); }
  let resolve; const promise = new Promise(yes => { resolve = yes; }), app = addIssue({ promise });
  const first = app.run(); await app.run(); assert.equal(app.calls.length, 1); resolve({ data: [issue(1, 'report-1')], error: null }); await first;
});
test('new report testing date uses the report RPC; legacy dates keep the old path', async () => {
  for (const selected of [report(1), null]) {
    const calls = [], states = {}, deps = { editable: true, row: { id: 'cabinet' }, isOffline: () => false, eventReport: selected,
      supabase: { rpc: async (name, args) => { calls.push({ name, args }); return { data: { ...report(1), testing_date: '2026-12-02' }, error: null }; } },
      setEventReport: value => { states.report = value; }, setRow: () => {} };
    const save = compile(section(source, '  async function saveReportTestingDate(', '  async function downloadReportPdf('), deps, 'saveReportTestingDate');
    await save('2026-12-02'); assert.equal(calls[0].name, selected ? 'hems_set_led_event_testing_date' : 'hems_set_led_report_testing_date');
    if (selected) assert.equal(calls[0].args.p_report_id, selected.id);
  }
});

function nodes(node, predicate, values = []) {
  if (Array.isArray(node)) { for (const item of node) nodes(item, predicate, values); return values; }
  if (!node || typeof node !== 'object') return values;
  if (predicate(node)) values.push(node); nodes(node.props?.children, predicate, values); return values;
}
function hub(options = {}) {
  const hooks = [], effects = [], calls = [], pushes = [], lateWrites = [], cacheWrites = [];
  let cursor = 0, destroyed = false, owner = 'admin', editable = options.editable ?? true, offline = options.offline ?? false, idSequence = 9000;
  const data = options.workspace || { row: { id: 'cabinet', model_id: 'model', model_name: 'Absen FL2.6', size: '500x500', cabinet_model: 'Flexible' }, reports: [report(1), report(2)], legacy_issue_count: 3 };
  const choices = options.choices || [{ id: 'event-1', reference: 'EV-1', list_type: 'local_event', event_name: 'DWTC', location: 'Hall 1', event_quantity: 80, start_date: '2026-11-20', end_date: '2026-11-25', list_status: 'closed' }];
  const react = { useMemo: fn => fn(), useRef(value) { const at = cursor++; return hooks[at] ?? (hooks[at] = { current: value }); },
    useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial; return [hooks[at], value => { if (destroyed) lateWrites.push(at); hooks[at] = typeof value === 'function' ? value(hooks[at]) : value; }]; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((v, i) => v !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } } };
  const client = { rpc(name, args) {
    calls.push({ name, args: JSON.parse(JSON.stringify(args)) });
    if (name === 'hems_create_led_event_report') {
      const created = report(3, { equipment_list_id: args.p_list_id, testing_date: args.p_testing_date }); data.reports.push(created);
      return options.createPromise ?? Promise.resolve(options.createResult ?? { data: created, error: null });
    }
    if (name === 'hems_create_led_standalone_report') {
      const created = report(3, { id: args.p_request_id, equipment_list_id: null, list_type: args.p_report_type, event_name: args.p_title, event_quantity: args.p_total_cabinets, testing_date: args.p_testing_date, event_start_date: null, event_end_date: null, stock_mode: 'panel_summary' });
      return options.createPromise ?? Promise.resolve(options.createResult ?? { data: created, error: null });
    }
    return { abortSignal: () => options.readPromise ?? Promise.resolve({ data: name === 'hems_led_event_workspace' ? data : choices, error: name === 'hems_led_event_options' ? options.optionsError || null : null }) };
  } };
  const jsx = (type, props) => ({ type, props }), exports = {};
  const imports = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-dom': { createPortal: tree => tree },
    'next/link': { __esModule: true, default: 'Link' }, 'next/navigation': { useRouter: () => ({ push: (...args) => pushes.push(args) }) },
    'lucide-react': new Proxy({}, { get: (_, key) => key }), '@/lib/supabase/client': { createClient: () => client },
    '@/lib/authStore': { canEditReportForRoute: () => editable, getUserId: () => owner },
    '@/lib/offline': { isOffline: () => offline, offlineStore: async () => ({ owner: () => options.cacheOwner ?? 'admin', get: async () => data, put: async (...args) => cacheWrites.push(args) }) },
    '@/lib/browserId': { createBrowserId: () => '00000000-0000-4000-8000-'+String(++idSequence).padStart(12,'0') },
    '@/lib/ledEventReports': helpers, '@/components/LedScreenReportClient': { __esModule: true, default: 'ReportDetails' },
    '@/components/LedPanelSummaryReportClient': { __esModule: true, default: 'PanelSummary' },
    '@/components/LedReportCabinetPhoto': { __esModule: true, default: 'PanelPhoto' },
    '@/components/LedReportRepairAction': { __esModule: true, default: 'RepairAction' } };
  vm.runInNewContext(ts.transpileModule(hubSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController, document: { getElementById: () => ({}), addEventListener() {}, removeEventListener() {}, body: {} } });
  const render = () => { cursor = 0; const tree = exports.default({ category: 'led-screen', subcategory: 'led-screen', rowId: 'cabinet', initialReportId: options.selected ?? null }); for (const fn of effects.splice(0)) fn(); return tree; };
  return { render, calls, pushes, data, cacheWrites, lateWrites, owner: value => { owner = value; }, permission: value => { editable = value; }, offline: value => { offline = value; }, unmount() { destroyed = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
test('actual hub shows grouped events plus Previous Reports with no N+1 or polling reads', async () => {
  const app = hub(); app.render(); await tick(); const tree = app.render();
  assert.equal(nodes(tree, n => n.type === 'section').length, 2); assert.ok(nodes(tree, n => n.type === 'Link' && n.props.href.endsWith('report=legacy')).length);
  app.render(); app.render(); assert.equal(app.calls.filter(c => c.name === 'hems_led_event_workspace').length, 1); assert.equal(app.calls.length, 2);
});
function nodeText(node) {
  return Array.isArray(node) ? node.map(nodeText).join(' ') : node && typeof node === 'object' ? nodeText(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
test('Create Report uses compact inventory-size desktop fields and no explanatory clutter', async () => {
  const app = hub(); app.render(); await tick(); const tree = app.render();
  const tools = nodes(tree, n => n.props?.['data-led-event-create-tools'])[0];
  assert.doesNotMatch(nodeText(tools), /Choose an Active or Closed event that used this cabinet/);
  for (const input of nodes(tools, n => n.type === 'select' || n.type === 'input')) { assert.match(input.props.className, /text-base/); assert.match(input.props.className, /sm:text-\[13px\]/); assert.match(input.props.className, /h-10/); }
  for (const label of nodes(tools, n => n.type === 'label')) assert.match(label.props.className, /text-xs/);
  assert.equal(nodes(tree, n => n.type === 'PanelPhoto').length, 1);
  assert.doesNotMatch(nodeText(tree), /Reports grouped by event\. Unique faulty panels control Maintenance/);
  assert.doesNotMatch(nodeText(tools), /The same event and testing date opens/);
});
test('Dry Hire report groups show company name and pickup/return dates, never location placeholders', async () => {
  const data = { row: { id: 'cabinet', model_name: 'Absen PL2.9', size: '500x1000', cabinet_model: 'Curve' }, reports: [report(1, { list_type: 'dry_hire', list_reference: 'DH-2026-0012', event_name: 'Eventum', location: 'DO NOT SHOW', event_start_date: '2026-11-22', event_end_date: '2026-11-24' })], legacy_issue_count: 0 };
  const app = hub({ workspace: data }); app.render(); await tick(); const tree = app.render(), group = nodes(tree, n => n.type === 'section')[0], content = nodeText(group);
  assert.match(content, /Company name: Eventum/); assert.match(content, /Pickup Date:/); assert.match(content, /22 Nov 2026/); assert.match(content, /Return Date:/); assert.match(content, /24 Nov 2026/);
  assert.doesNotMatch(content, /Location|DO NOT SHOW/);
});
test('Option 1 applies scoped red accents and medium-gray headings without enlarging report text', async () => {
  const app = hub(); app.render(); await tick(); const tree = app.render();
  assert.equal(tree.props['data-led-report-list-style'], 'option-1');
  const header = nodes(tree, n => n.props?.['data-led-event-list-header'])[0]; assert.match(header.props.className, /border-t-2 border-t-\[#c51b27\]/); assert.match(header.props.className, /bg-white/);
  assert.match(nodes(header, n => n.type === 'h1')[0].props.className, /text-base/);
  for (const group of nodes(tree, n => n.props?.['data-led-event-group'])) {
    assert.match(group.props.className, /border-l-\[3px\] border-l-\[#c51b27\]/);
    const heading = nodes(group, n => n.props?.['data-led-event-group-heading'])[0]; assert.match(heading.props.className, /bg-gray-200/);
    assert.match(nodes(heading, n => n.type === 'h2')[0].props.className, /text-sm/);
  }
  for (const action of nodes(tree, n => n.props?.['data-led-open-report'])) { assert.match(action.props.className, /bg-\[#c51b27\]/); assert.match(action.props.className, /text-white/); assert.match(action.props.className, /focus-visible:ring-2/); }
  const tools = nodes(tree, n => n.props?.['data-led-event-create-tools'])[0]; assert.match(nodes(tools, n => n.type === 'h2')[0].props.className, /bg-gray-200/);
  const create = nodes(tools, n => n.type === 'button')[0]; assert.equal(create.props.disabled, true); assert.match(create.props.className, /disabled:bg-gray-400/);
  const previous = nodes(tree, n => n.props?.['data-led-previous-reports'])[0]; assert.match(nodes(previous, n => n.type === 'h2')[0].props.className, /bg-gray-200/); assert.match(nodeText(previous), /3\s+existing issues and their repair history/);
  app.render(); assert.equal(app.calls.length, 2); assert.equal(app.calls.filter(c => c.name === 'hems_create_led_event_report').length, 0);
});
test('Created by and Total Qty are distinct metadata fields: opposite ends on desktop and stacked on phones', async () => {
  for (const [size, quantity, display] of [['500x500', 80, '20 sqm'], ['500x1000', 85, '42.5 sqm'], ['unknown', 7, '7 cabinets']]) {
    const name = 'bechir kammoun', data = { row: { id: 'cabinet', model_name: 'Absen', size }, reports: [report(1, { event_quantity: quantity, created_by_name: name })], legacy_issue_count: 0 };
    const app = hub({ workspace: data }); app.render(); await tick(); const tree = app.render(), row = nodes(tree, n => n.props?.['data-led-event-report-row'])[0];
    const meta = nodes(row, n => n.props?.['data-led-event-report-meta'])[0], author = nodes(meta, n => n.props?.['data-led-report-created-by'])[0], total = nodes(meta, n => n.props?.['data-led-report-total-qty'])[0];
    assert.deepEqual(nodes(meta, n => n.type === 'p'), [author, total]); assert.equal(nodeText(author).replace(/\s+/g, ' ').trim(), 'Created by '+name); assert.equal(nodeText(total).replace(/\s+/g, ' ').trim(), 'Total Qty Sent to Event: '+display);
    assert.doesNotMatch(nodeText(author), /Total Qty|·/); assert.doesNotMatch(nodeText(total), /Created by/);
    assert.match(meta.props.className, /flex-col/); assert.match(meta.props.className, /sm:flex-row/); assert.match(meta.props.className, /sm:justify-between/); assert.match(meta.props.className, /sm:gap-x-8/);
    assert.match(author.props.className, /min-w-0 break-words/); assert.match(total.props.className, /sm:ml-auto/);
    assert.match(row.props.className, /flex-col/); assert.match(row.props.className, /sm:flex-row/);
    const link = nodes(row, n => n.type === 'Link' && nodes(n, x => x === meta).length)[0]; assert.ok(link); link.props.onClick(); assert.equal(app.render().type, 'PanelSummary');
  }
});
test('long author names stay wrapped in their own field and empty reports keep the existing empty state', async () => {
  const name = 'Long author name '.repeat(12), data = { row: { id: 'cabinet', model_name: 'Absen', size: '500x500' }, reports: [report(1, { created_by_name: name })], legacy_issue_count: 0 };
  const app = hub({ workspace: data }); app.render(); await tick(); const tree = app.render();
  const author = nodes(tree, n => n.props?.['data-led-report-created-by'])[0]; assert.equal(nodeText(author).replace(/\s+/g, ' ').trim(), 'Created by '+name.trim()); assert.match(author.props.className, /break-words/);
  assert.equal(nodes(tree, n => n.props?.['data-led-report-total-qty']).length, 1);
  const empty = hub({ workspace: { ...data, reports: [] } }); empty.render(); await tick(); assert.match(nodeText(empty.render()), /No reports yet/); assert.equal(nodes(empty.render(), n => n.props?.['data-led-event-group']).length, 0);
});
test('Repaired is a separate report-list action, never nested inside the open-report link', async () => {
  const data = { row: { id: 'cabinet', model_name: 'Absen', size: '500x500' }, reports: [report(1, { stock_mode: 'panel_summary', summary_revision: 1, faulty_cabinets: 8, remaining_quantity: 6, issue_count: 2 })], legacy_issue_count: 0 };
  const app = hub({ workspace: data }); app.render(); await tick(); const tree = app.render(), row = nodes(tree, n => n.props?.['data-led-event-report-row'])[0];
  const action = nodes(row, n => n.type === 'RepairAction')[0]; assert.ok(action); assert.equal(action.props.reportId, 'report-1'); assert.equal(action.props.remaining, 6);
  for (const link of nodes(row, n => n.type === 'Link')) assert.equal(nodes(link, n => n.type === 'RepairAction').length, 0);
  assert.match(nodeText(row), /Total Qty Sent to Event:/); assert.match(nodeText(row), /Affected Panels:/); assert.match(nodeText(row), /Repaired:/); assert.doesNotMatch(nodeText(row), /awaiting repair/i);
  action.props.onRepaired('report-1', 4); assert.equal(nodes(app.render(), n => n.type === 'RepairAction')[0].props.remaining, 4);
});
for (const [type, label] of [['local_event', 'Total Qty Sent to Event'], ['dry_hire', 'Total Qty Sent'], ['warehouse_inspection', 'Total Qty Tested'], ['handling_damage', 'Total Qty Tested'], ['transport_damage', 'Total Qty Tested']]) test(`${type} report-list total is clearly labeled without changing quantities, stock or report data`, async () => {
  const data = { row: { id: 'cabinet', model_name: 'Absen', size: '500x1000' }, reports: [report(1, { list_type: type, event_quantity: 80, faulty_cabinets: 18, stock_mode: 'panel_summary', remaining_quantity: 18 })], legacy_issue_count: 0 };
  const before = JSON.stringify(data), app = hub({ workspace: data }); app.render(); await tick();
  const total = nodes(app.render(), n => n.props?.['data-led-report-total-qty'])[0];
  assert.equal(nodeText(total).replace(/\s+/g, ' ').trim(), label+': 40 sqm');
  assert.equal(JSON.stringify(data), before); assert.equal(app.calls.filter(c => c.name === 'hems_led_event_workspace').length, 1);
  assert.equal(app.calls.filter(c => c.name.startsWith('hems_create_') || c.name.startsWith('hems_save_')).length, 0);
});
test('event selection preview identifies sent quantity, not affected or tested quantity', async () => {
  const app = hub(); app.render(); await tick();
  let tools = nodes(app.render(), n => n.props?.['data-led-event-create-tools'])[0]; nodes(tools, n => n.type === 'select')[1].props.onChange({ target: { value: 'event-1' } });
  tools = nodes(app.render(), n => n.props?.['data-led-event-create-tools'])[0]; assert.match(nodeText(tools), /Total Qty Sent to Event:.*20 sqm/);
  assert.doesNotMatch(nodeText(tools), /Total Qty Tested:/);
});
test('actual Create validates choice, uses one RPC and opens the verified event report', async () => {
  const app = hub(); app.render(); await tick(); let tree = app.render();
  const tools = nodes(tree, n => n.props?.['data-led-event-create-tools'])[0];
  nodes(tools, n => n.type === 'select')[1].props.onChange({ target: { value: 'event-1' } }); tree = app.render();
  const nextTools = nodes(tree, n => n.props?.['data-led-event-create-tools'])[0], button = nodes(nextTools, n => n.type === 'button')[0];
  button.props.onClick(); button.props.onClick(); await tick();
  assert.equal(app.calls.filter(c => c.name === 'hems_create_led_event_report').length, 1); assert.equal(app.pushes[0][0], '/inventory/led-screen/led-screen/led-report/cabinet?report=report-3');
  const detail = app.render(); assert.equal(detail.type, 'PanelSummary'); assert.equal(detail.props.reportId, 'report-3');
});
const createTools = app => nodes(app.render(), n => n.props?.['data-led-event-create-tools'])[0];
function chooseStandalone(app, type, title = 'AIM', quantity = '9') {
  let tools = createTools(app); nodes(tools, n => n.type === 'select')[0].props.onChange({ target: { value: type } }); tools = createTools(app);
  nodes(tools, n => n.props?.['data-led-standalone-title'])[0].props.onChange({ target: { value: title } });
  nodes(tools, n => n.props?.['data-led-standalone-total'])[0].props.onChange({ target: { value: quantity } }); return createTools(app);
}
test('List type has exactly the five requested choices on desktop and in the phone modal, with no combined or Custom choice', async () => {
  const app = hub(); app.render(); await tick();
  const expected = ['Warehouse Inspection', 'Handling Damage', 'Transport Damage', 'Dry Hire', 'Local Event'];
  const list = nodes(createTools(app), n => n.type === 'select')[0]; assert.deepEqual(nodes(list, n => n.type === 'option').map(nodeText), expected);
  assert.equal(list.props.value, 'local_event');
  const header = nodes(app.render(), n => n.props?.['data-led-event-list-header'])[0]; nodes(header, n => n.type === 'button' && nodeText(n).trim() === 'Create Report')[0].props.onClick();
  const modal = nodes(app.render(), n => n.props?.role === 'dialog')[0]; assert.ok(modal);
  assert.deepEqual(nodes(nodes(modal, n => n.type === 'select')[0], n => n.type === 'option').map(nodeText), expected);
});
for (const type of ['warehouse_inspection', 'handling_damage', 'transport_damage']) test(`${type} creates a standalone report with a manual title / tested sqm, no event selection or stock mutation`, async () => {
  const app = hub({ choices: [], optionsError: { message: 'Event choices unavailable' }, workspace: { row: { id: 'cabinet', model_name: 'Absen', size: '500x1000' }, reports: [], legacy_issue_count: 0 } });
  app.render(); await tick(); const tools = chooseStandalone(app, type, '  AIM  ', '9');
  assert.equal(nodes(tools, n => n.type === 'select').length, 1); assert.doesNotMatch(nodeText(tools), /Select event|No eligible|Event choices unavailable/);
  assert.match(nodeText(tools), /Total Qty tested \(\s*sqm\s*\)/);
  const action = nodes(tools, n => n.type === 'button')[0]; assert.equal(action.props.disabled, false); action.props.onClick(); action.props.onClick(); await tick();
  const writes = app.calls.filter(c => c.name === 'hems_create_led_standalone_report'); assert.equal(writes.length, 1);
  assert.equal(writes[0].args.p_report_type, type); assert.equal(writes[0].args.p_title, 'AIM'); assert.equal(writes[0].args.p_total_cabinets, 18); assert.equal(writes[0].args.p_row_id, 'cabinet');
  assert.ok(!app.calls.some(c => c.name === 'hems_create_led_event_report' || c.name === 'hems_save_led_panel_summary'));
  assert.equal(app.render().type, 'PanelSummary'); assert.equal(app.pushes.length, 1); assert.ok(app.pushes[0][0].endsWith('report='+writes[0].args.p_request_id));
});
test('standalone tested quantities use whole cabinets, including comma decimals and unknown-size fallback', () => {
  assert.equal(helpers.ledTestedCabinetsFromInput('9', '500x1000'), 18); assert.equal(helpers.ledTestedCabinetsFromInput('2,5', '500x500'), 10); assert.equal(helpers.ledTestedCabinetsFromInput('7', 'unknown'), 7);
  for (const [value, size] of [['', '500x500'], ['0', '500x500'], ['-1', '500x500'], ['.1', '500x500'], ['1.5', 'unknown'], ['Infinity', '500x500']]) assert.throws(() => helpers.ledTestedCabinetsFromInput(value, size));
});
for (const [title, quantity] of [['', '2'], ['AIM', '0'], ['AIM', '.1'], ['x'.repeat(161), '2']]) test(`invalid standalone input cannot call Create RPC: ${title.length}/${quantity}`, async () => {
  const app = hub(); app.render(); await tick(); const tools = chooseStandalone(app, 'handling_damage', title, quantity), action = nodes(tools, n => n.type === 'button')[0];
  assert.equal(action.props.disabled, true); action.props.onClick(); await tick(); assert.equal(app.calls.filter(c => c.name.startsWith('hems_create_')).length, 0); assert.match(nodeText(createTools(app)), /Enter|whole cabinets/);
});
test('uncertain standalone Create retries reuse the same request ID; changing details creates a different request', async () => {
  const app = hub({ createResult: { data: null, error: { message: 'Connection interrupted' } } }); app.render(); await tick();
  let tools = chooseStandalone(app, 'handling_damage', 'AIM', '2'); nodes(tools, n => n.type === 'button')[0].props.onClick(); await tick();
  nodes(createTools(app), n => n.type === 'button')[0].props.onClick(); await tick();
  let calls = app.calls.filter(c => c.name === 'hems_create_led_standalone_report'); assert.equal(calls.length, 2); assert.deepEqual(calls[0].args, calls[1].args);
  nodes(createTools(app), n => n.props?.['data-led-standalone-title'])[0].props.onChange({ target: { value: 'AIM revised' } });
  nodes(createTools(app), n => n.type === 'button')[0].props.onClick(); await tick(); calls = app.calls.filter(c => c.name === 'hems_create_led_standalone_report');
  assert.notEqual(calls[0].args.p_request_id, calls[2].args.p_request_id); assert.equal(app.pushes.length, 0);
});
test('standalone Create fails closed on unverified responses and points to the matching SQL when it is missing', async () => {
  for (const result of [{ data: report(3), error: null }, { data: null, error: { code: 'PGRST202' } }]) {
    const app = hub({ createResult: result }); app.render(); await tick(); const tools = chooseStandalone(app, 'transport_damage'); nodes(tools, n => n.type === 'button')[0].props.onClick(); await tick();
    assert.equal(app.pushes.length, 0); assert.match(nodeText(createTools(app)), result.error ? /led-report-standalone-types.sql/ : /could not be verified/);
  }
});
test('standalone handlers recheck offline / revoked permissions; late success cannot update a different owner or unmounted page', async () => {
  for (const offline of [false, true]) {
    const app = hub(); app.render(); await tick(); const tools = chooseStandalone(app, 'warehouse_inspection'); offline ? app.offline(true) : app.permission(false);
    nodes(tools, n => n.type === 'button')[0].props.onClick(); await tick(); assert.equal(app.calls.filter(c => c.name === 'hems_create_led_standalone_report').length, 0);
  }
  for (const unmount of [true, false]) {
    let resolve; const app = hub({ createPromise: new Promise(yes => { resolve = yes; }) }); app.render(); await tick(); const tools = chooseStandalone(app, 'handling_damage');
    nodes(tools, n => n.type === 'button')[0].props.onClick(); const call = app.calls.find(c => c.name === 'hems_create_led_standalone_report');
    if (unmount) app.unmount(); else app.owner('another-owner');
    resolve({ data: report(3, { id: call.args.p_request_id, equipment_list_id: null, stock_mode: 'panel_summary', list_type: call.args.p_report_type, event_name: call.args.p_title, event_quantity: call.args.p_total_cabinets, testing_date: call.args.p_testing_date }), error: null }); await tick();
    assert.equal(app.lateWrites.length, 0); assert.equal(app.pushes.length, 0);
  }
});
test('standalone reports group by their own identity even with identical title/reference/date, and never display event date labels', async () => {
  const values = ['warehouse_inspection', 'handling_damage', 'transport_damage'].flatMap((type, index) => [report(index*2, { equipment_list_id: null, list_type: type, list_reference: 'LR-SAME', event_name: 'AIM', event_start_date: null, event_end_date: null }), report(index*2+1, { equipment_list_id: null, list_type: type, list_reference: 'LR-SAME', event_name: 'AIM', event_start_date: null, event_end_date: null })]);
  assert.equal(helpers.groupLedEventReports(values).length, 6);
  const app = hub({ workspace: { row: { id: 'cabinet', model_name: 'Absen', size: '500x500' }, reports: values, legacy_issue_count: 0 }, editable: false }); app.render(); await tick();
  const groups = nodes(app.render(), n => n.props?.['data-led-event-group']); assert.equal(groups.length, 6);
  for (const group of groups) assert.doesNotMatch(nodeText(group), /Pickup Date|Return Date|Location|Setup Date|Dismantling Date/);
});
test('Viewer hub is read-only; Previous Reports disables additions but retains the existing issue editor', async () => {
  const readOnly = hub({ editable: false }); readOnly.render(); await tick(); const tree = readOnly.render();
  assert.equal(nodes(tree, n => n.props?.['data-led-event-create-tools']).length, 0); assert.equal(readOnly.calls.length, 1);
  const old = hub({ selected: 'legacy' }); old.render(); await tick(); const detail = old.render();
  assert.equal(detail.type, 'ReportDetails'); assert.equal(detail.props.allowNewIssues, false); assert.equal(detail.props.initialEventReport, null);
});
test('offline hub uses only same-owner saved metadata; no live or mutation RPC can run', async () => {
  const app = hub({ offline: true }); app.render(); await tick(); const tree = app.render(); assert.equal(app.calls.length, 0);
  assert.equal(nodes(tree, n => n.type === 'section').length, 2);
  const foreign = hub({ offline: true, cacheOwner: 'another-user' }); foreign.render(); await tick();
  assert.ok(nodes(foreign.render(), n => n.props?.role === 'alert').length); assert.equal(foreign.calls.length, 0);
});
test('late hub reads after unmount/account change never replace another user or route', async () => {
  let resolve; const promise = new Promise(yes => { resolve = yes; }), app = hub({ readPromise: promise });
  app.render(); app.unmount(); resolve({ data: app.data, error: null }); await tick(); assert.equal(app.lateWrites.length, 0);
});

test('route/SQL scope remains isolated and existing stock/report history is not migrated or rewritten', () => {
  const sql = read('supabase/led-event-reports.sql');
  assert.match(sql, /add column if not exists event_report_id uuid/); assert.match(sql, /foreign key\(event_report_id,matrix_row_id\)/);
  assert.match(sql, /on delete set null/); assert.match(sql, /on conflict\(matrix_row_id,equipment_list_id,testing_date\) do nothing/);
  assert.match(sql, /Only Admin or Head of Video/); assert.match(sql, /status::text in \('active','partially_returned','closed'\)/);
  assert.doesNotMatch(sql, /update public\.(matrix_rows|led_maintenance_logs)|delete from|disable trigger|session_replication_role|create or replace function public\.(hems_led_issue_stock|hems_repair_led_issue)/i);
  assert.match(source, /hems_repair_led_issue/); assert.match(source, /p_expected_remaining:remaining/); assert.match(source, /row\.maintenance_qty/);
  assert.match(source, /eventReport\?\.list_reference/); assert.match(source, /eventReport\?\.testing_date/); assert.match(source, /eventReport\.event_name, contentWidth/);
  const route = read('app/inventory/[category]/[subcategory]/led-report/[rowId]/page.tsx'); assert.match(route, /LedEventReportsClient/); assert.match(route, /initialReportId/);
});

test('actual selected-event PDF includes event/date, cabinet issues, notes and photos, with no other-event inventory movements', async () => {
  const ast = ts.createSourceFile('Report.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = ast.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text !== 'LedScreenReportClient').map(node => node.getText(ast)).join('\n');
  const names = ast.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text !== 'LedScreenReportClient').map(node => node.name.text);
  const utilityCode = ts.transpileModule(declarations, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const utilities = new Function('require', 'ISSUE_OPTIONS', utilityCode + `;return {${names.join(',')}};`)(() => ({}),
    [{ value: 'dead_pixels', label: 'Dead Pixels' }, { value: 'damaged_pixels', label: 'Damaged Pixels' }, { value: 'ic_problem', label: 'IC Problem' }]);
  const text = [], saved = [], photos = [], errors = [], issues = [issue(3, 'report-1', { note: 'DEAD NOTE', photo_data_list: ['photo-a'] }), issue(1, 'report-1', { problem_type: 'damaged_pixels', note: 'DAMAGE NOTE' })];
  const pdf = new Proxy({}, { get: (_, key) => key === 'internal' ? { pageSize: { getWidth: () => 210, getHeight: () => 297 } }
    : key === 'text' ? value => text.push(...[value].flat()) : key === 'splitTextToSize' ? value => [String(value)]
    : key === 'getTextWidth' ? value => String(value).length * 0.7 : key === 'getNumberOfPages' ? () => 1
    : key === 'save' ? value => saved.push(value) : key === 'addImage' ? (...args) => photos.push(args) : () => {} });
  const code = section(source, '  async function downloadReportPdf()', '  const reportToolsPanel =').replace('import("jspdf")', 'Promise.resolve(pdfModule)');
  const deps = { ...utilities, ...repair, ...helpers, row: { id: 'cabinet', size: '500x500', cabinet_model: 'Flexible', testing_date: 'OLD DATE', photo_data: null },
    eventReport: report(1), issues, technicalIssues: issues.filter(i => i.problem_type === 'dead_pixels'), crewIssues: issues.filter(i => i.problem_type === 'damaged_pixels'),
    parsedName: { brand: 'Absen', model: 'FL2.6' }, pdfExporting: false, setPdfExporting() {},
    totalDisplay: 200, availableDisplay: 160, maintenanceDisplay: 40, viewMode: 'sqm', existingMovementQty: 20,
    activeAllocations: [{ label: 'OTHER EVENT MUST NOT LEAK', quantity: 5, status: 'active' }], repairSnapshot: { rows: [] },
    loadPdfImageAsset: async value => value === '/logo.png' ? null : { dataUrl: 'image', width: 100, height: 100 },
    pdfModule: { jsPDF: function PDF() { return pdf; } }, alert: value => errors.push(value), console };
  await compile(code, deps, 'downloadReportPdf')();
  assert.deepEqual(errors, []); assert.equal(saved.length, 1); assert.match(saved[0], /EV-1/); assert.match(saved[0], /2026-11-30/);
  const content = text.join('\n'); assert.match(content, /Event 1/); assert.match(content, /DWTC/); assert.match(content, /20 sqm/);
  assert.match(content, /Reported: 4 Cabinets/); assert.match(content, /DEAD NOTE/); assert.match(content, /DAMAGE NOTE/); assert.equal(photos.length, 1);
  assert.doesNotMatch(content, /OTHER EVENT MUST NOT LEAK|OLD DATE/);
});

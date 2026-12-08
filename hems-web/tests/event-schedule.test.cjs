// No network, credentials or production data. Exercise real helpers, queries,
// mounted component handlers and auth/read lifecycle independently.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const calendar = require('../lib/eventSchedule.ts');
const lists = require('../lib/equipmentLists.ts');
const planning = require('../lib/calendarEvents.ts');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(setImmediate);
const range = { start: '2026-11-30', end: '2027-01-10' };
function record(id, more = {}) {
  return { id, reference: `EV-${id}`, list_type: 'local_event', status: 'active',
    event_name: 'Book Fair', venue: 'Expo Sharjah', client_company: null,
    setup_date: '2026-12-01', dismantling_date: '2026-12-05', pickup_date: null,
    return_date: null, created_by_name: 'Bechir', ...more };
}
function agenda(id, more = {}) {
  return { id, title: 'Book Fair', venue: 'Expo Sharjah', event_type: 'local_event',
    start_date: '2026-12-01', end_date: '2026-12-05', show_date: '2026-12-03',
    created_by_name: 'Bechir', note: '', ...more };
}

test('calendar is Monday-first, has 42 unique dates and handles year/leap boundaries', () => {
  assert.equal(calendar.scheduleMonthDays('2026-12').length, 42);
  assert.equal(calendar.scheduleMonthDays('2026-12')[0], '2026-11-30');
  assert.equal(calendar.scheduleMonthDays('2026-12')[41], '2027-01-10');
  assert.ok(calendar.scheduleMonthDays('2028-02').includes('2028-02-29'));
  assert.ok(!calendar.scheduleMonthDays('2027-02').includes('2027-02-29'));
  assert.equal(new Set(calendar.scheduleMonthDays('2028-02')).size, 42);
  assert.equal(calendar.shiftScheduleMonth('2026-12', 1), '2027-01');
  assert.equal(calendar.shiftScheduleMonth('2026-01', -1), '2025-12');
  assert.equal(calendar.scheduleMonthLabel('2026-12'), 'December 2026');
});
test('Dubai Today crosses UTC midnight; stored date-only values never shift device timezone', () => {
  assert.equal(calendar.scheduleToday(new Date('2026-11-30T20:01:00Z')), '2026-12-01');
  assert.equal(calendar.scheduleToday(new Date('2026-11-30T19:59:00Z')), '2026-11-30');
  for (const zone of ['Pacific/Honolulu', 'Asia/Dubai', 'Pacific/Auckland']) {
    const old = process.env.TZ;
    try {
      process.env.TZ = zone;
      assert.equal(calendar.scheduleDateLabel('2026-12-01'), '1 Dec 2026');
      assert.equal(calendar.addScheduleDays('2026-12-31', 1), '2027-01-01');
    } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
  }
});
test('strict dates reject overflow, malformed input and unsafe query interpolation', () => {
  for (const value of [null, '', '2026-02-29', '2026-11-31', '2026-13-01', '2026-1-01', '2026-12-01T00:00:00Z', '2026-12-01),status.eq.active']) assert.equal(calendar.scheduleDate(value), null);
  assert.equal(calendar.scheduleDate('2028-02-29'), '2028-02-29');
  assert.throws(() => calendar.scheduleMonthDays('2026-13'));
  assert.throws(() => calendar.scheduleOverlapFilter('local_event', { start: 'injection', end: range.end }));
  assert.throws(() => calendar.scheduleOverlapFilter('local_event', { start: range.end, end: range.start }));
});
test('Local Event uses setup/dismantling, Dry Hire uses pickup/return, inclusive on both ends', () => {
  const local = calendar.scheduleEntry(record('event', { setup_date: '2026-11-29', dismantling_date: '2026-12-02' }));
  const hire = calendar.scheduleEntry(record('hire', { list_type: 'dry_hire', client_company: 'Eventum', pickup_date: '2026-12-07', return_date: '2026-12-12' }));
  assert.equal(local.title, 'Book Fair'); assert.equal(hire.title, 'Eventum');
  for (const day of ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']) assert.ok(calendar.scheduleIncludes(local, day));
  assert.ok(!calendar.scheduleIncludes(local, '2026-12-03'));
  assert.ok(calendar.scheduleIncludes(hire, '2026-12-07')); assert.ok(calendar.scheduleIncludes(hire, '2026-12-12'));
  assert.ok(!calendar.scheduleIncludes(hire, '2026-12-05'));
});
test('missing dates are flagged, not invented; reversed dates never become a false booking span', () => {
  const noEnd = calendar.scheduleEntry(record('missing', { dismantling_date: null }));
  assert.equal(noEnd.dateWarning, 'Dismantling date not set.');
  assert.ok(calendar.scheduleIncludes(noEnd, '2026-12-01')); assert.ok(!calendar.scheduleIncludes(noEnd, '2026-12-02'));
  const noStart = calendar.scheduleEntry(record('missing', { setup_date: null }));
  assert.equal(noStart.dateWarning, 'Setup date not set.'); assert.ok(calendar.scheduleIncludes(noStart, '2026-12-05'));
  const wrong = calendar.scheduleEntry(record('wrong', { setup_date: '2026-12-10', dismantling_date: '2026-12-01' }));
  assert.match(wrong.dateWarning, /before/); assert.ok(!calendar.scheduleIncludes(wrong, '2026-12-05'));
  const noDates = calendar.scheduleEntry(record('none', { setup_date: null, dismantling_date: null }));
  assert.ok(!calendar.scheduleIncludes(noDates, '2026-12-01'));
});
test('cancelled and non-event lists stay out; draft, pending, active, partial and closed retain their identities', () => {
  for (const status of calendar.SCHEDULE_STATUSES) assert.equal(calendar.scheduleEntry(record(status, { status })).id, status);
  assert.equal(calendar.scheduleEntry(record('cancelled', { status: 'cancelled' })), null);
  assert.equal(calendar.scheduleEntry(record('transfer', { list_type: 'transfer_out' })), null);
});
test('filters and ordering are pure, deterministic and search company/location/reference literally', () => {
  const entries = [record('1'), record('2', { status: 'pending', event_name: 'Book Fair 2' }), record('3', { list_type: 'dry_hire', client_company: 'Eventum', pickup_date: '2026-12-01', return_date: '2026-12-02' })].map(calendar.scheduleEntry);
  const before = JSON.stringify(entries);
  assert.deepEqual(calendar.filterScheduleEntries(entries, 'dry_hire', 'all', '').map(e => e.id), ['3']);
  assert.deepEqual(calendar.filterScheduleEntries(entries, 'all', 'pending', '').map(e => e.id), ['2']);
  assert.equal(calendar.filterScheduleEntries(entries, 'all', 'all', '  EXPO sharjah ').length, 3);
  assert.deepEqual(calendar.filterScheduleEntries(entries, 'all', 'all', 'EV-2').map(e => e.id), ['2']);
  assert.deepEqual(calendar.filterScheduleEntries(entries, 'all', 'all', 'eventum').map(e => e.id), ['3']);
  assert.equal(calendar.filterScheduleEntries(entries, 'all', 'all', '%_').length, 0);
  assert.deepEqual(calendar.sortScheduleEntries([entries[0], entries[0]]).map(e => e.id), ['1', '1']);
  calendar.sortScheduleEntries(entries); assert.equal(JSON.stringify(entries), before);
});
test('PostgREST overlap reads include events spanning the whole window and partially filled ranges', () => {
  assert.equal(calendar.scheduleOverlapFilter('local_event', range), 'and(setup_date.lte.2027-01-10,dismantling_date.gte.2026-11-30),and(setup_date.gte.2026-11-30,setup_date.lte.2027-01-10),and(dismantling_date.gte.2026-11-30,dismantling_date.lte.2027-01-10)');
  assert.match(calendar.scheduleOverlapFilter('dry_hire', range), /pickup_date\.lte\.2027-01-10,return_date\.gte\.2026-11-30/);
  assert.doesNotMatch(calendar.scheduleOverlapFilter('dry_hire', range), /setup_date/);
});
test('pagination reads beyond 200, deduplicates identity and independently pages each event type', async () => {
  const calls = [];
  const result = await calendar.readSchedulePages(async (type, offset, limit) => {
    calls.push([type, offset, limit]);
    if (type === 'dry_hire') return [record('0')];
    return Array.from({ length: offset === 0 ? 200 : 17 }, (_, i) => record(String(i + offset)));
  }, new AbortController().signal);
  assert.equal(result.records.length, 217); assert.equal(result.truncated, false);
  assert.deepEqual(calls.filter(c => c[0] === 'local_event').map(c => c[1]), [0, 200]);
});
test('bounded reads explicitly mark incomplete schedules; failures never return a partial success', async () => {
  const result = await calendar.readSchedulePages(async (type, offset, limit) => Array.from({ length: limit }, (_, i) => record(`${type}-${offset + i}`)), new AbortController().signal);
  assert.equal(result.records.length, calendar.SCHEDULE_MAX_PER_TYPE * 2); assert.equal(result.truncated, true);
  await assert.rejects(calendar.readSchedulePages(async type => { if (type === 'dry_hire') throw new Error('RLS/network failure'); return [record('1')]; }, new AbortController().signal));
});
test('abort prevents follow-up pagination and rejects stale/aborted reads', async () => {
  const controller = new AbortController(); let calls = 0;
  await assert.rejects(calendar.readSchedulePages(async () => { calls++; controller.abort(); return Array.from({ length: 200 }, (_, i) => record(String(i))); }, controller.signal));
  assert.equal(calls, 1);
});

function compile(file, imports, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(read(file), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', ...Object.keys(globals), code)(name => imports[name] ?? assert.fail(`Unexpected dependency ${name}`), exports, ...Object.values(globals));
  return exports;
}
function reactHarness() {
  let cursor = 0, destroyed = false;
  const hooks = [], effects = [], late = [];
  const react = {
    useState(initial) { const at = cursor++; if (!(at in hooks)) hooks[at] = typeof initial === 'function' ? initial() : initial; return [hooks[at], next => { if (destroyed) late.push(at); hooks[at] = typeof next === 'function' ? next(hooks[at]) : next; }]; },
    useRef(initial) { const at = cursor++; return hooks[at] ??= { current: initial }; },
    useMemo(fn, deps) { const at = cursor++; if (!hooks[at] || deps.some((d, i) => d !== hooks[at].deps[i])) hooks[at] = { value: fn(), deps }; return hooks[at].value; },
    useEffect(fn, deps) { const at = cursor++, old = hooks[at]; if (!old || deps.some((d, i) => d !== old.deps[i])) { hooks[at] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); hooks[at].cleanup = fn(); }); } },
  };
  return { react, late, render(fn) { cursor = 0; const result = fn(); for (const effect of effects.splice(0)) effect(); return result; }, unmount() { destroyed = true; for (const hook of hooks) hook?.cleanup?.(); } };
}
function emitter() {
  const listeners = new Map();
  return { addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); }, removeEventListener(name, fn) { listeners.get(name)?.delete(fn); }, emit(name) { for (const fn of listeners.get(name) || []) fn(); }, count() { return [...listeners.values()].reduce((sum, group) => sum + group.size, 0); } };
}
function hookHarness(options = {}) {
  const react = reactHarness(), win = emitter(), doc = { ...emitter(), visibilityState: 'visible' };
  const calls = [], pendingQueues = new Set(); let auth, unsubscribed = false, offline = false, currentRange = range;
  win.setTimeout = setTimeout; win.clearTimeout = clearTimeout;
  const client = { rpc(name,params) { const call={table:'rpc:'+name,methods:[],params};calls.push(call);return{abortSignal:signal=>{call.signal=signal;return Promise.resolve({data:[],error:null});}}; }, auth: { onAuthStateChange(fn) { auth = fn; return { data: { subscription: { unsubscribe() { unsubscribed = true; } } } }; } }, from(table) {
    const call = { table, methods: [] }; calls.push(call);
    const query = new Proxy({}, { get(_, name) { return (...args) => {
      call.methods.push([name, ...args]);
      if (name === 'abortSignal') { call.signal = args[0]; return options.read ? options.read(call, calls.length) : Promise.resolve({ data: table==='hems_calendar_events'?[agenda('manual')]:[], error: null }); }
      return query;
    }; } }); return query;
  } };
  function queue(read) {
    let dirty = false, disposed = false, running = false;
    const api = { request() { dirty = true; pendingQueues.add(api); }, schedule() { api.request(); }, resume() {}, isPending() { return dirty || running; }, dispose() { disposed = true; dirty = false; pendingQueues.delete(api); }, async flush() { if (disposed || !dirty || doc.visibilityState === 'hidden') return; dirty = false; running = true; await read(); running = false; } };
    return api;
  }
  const exports = compile('lib/useEventSchedule.ts', {
    react: react.react, '@/lib/supabase/client': { createClient: () => client }, '@/lib/equipmentLists': lists,
    '@/lib/workspaceRefresh': { createRefreshQueue: queue, EQUIPMENT_LIST_FEED_EVENT: 'equipment-feed' },
    '@/lib/offline': { isOffline: () => offline }, '@/lib/eventSchedule': calendar,
    '@/lib/calendarEvents': planning,
    '@/lib/calendarEventData': compile('lib/calendarEventData.ts',{'@/lib/calendarEvents':planning,'@/lib/eventSchedule':calendar,'@/lib/calendarDailySchedule':require('../lib/calendarDailySchedule.ts')}),
  }, { window: win, document: doc });
  return { calls, win, doc, late: react.late, render() { return react.render(() => exports.useEventSchedule(currentRange)); },
    auth(owner) { auth('SIGNED_IN', owner ? { user: { id: owner } } : null); }, offline(value) { offline = value; }, range(value) { currentRange = value; },
    async flush() { for (const queue of [...pendingQueues]) await queue.flush(); }, unmount() { react.unmount(); }, unsubscribed: () => unsubscribed };
}

test('actual hook waits for auth, reads calendar RLS metadata only, scopes by window and never writes', async () => {
  const app = hookHarness(); assert.equal(app.render().authReady, false); await app.flush(); assert.equal(app.calls.length, 0);
  app.auth('owner'); app.render(); await app.flush(); const state = app.render();
  assert.equal(state.events.length, 1); assert.deepEqual(state.records,[]);assert.equal(state.loading, false); assert.equal(app.calls.length, 2);
  for (const call of app.calls.filter(call=>call.table==='hems_calendar_events')) {
    assert.equal(call.table, 'hems_calendar_events');
    assert.deepEqual(call.methods.find(([key]) => key === 'select'), ['select', require('../lib/calendarDailySchedule.ts').CALENDAR_DETAIL_EVENT_SELECT]);
    assert.deepEqual(call.methods.find(([key]) => key === 'range'), ['range', 0, 199]);
    assert.deepEqual(call.methods.find(([key]) => key === 'order'), ['order', 'id', { ascending: true }]);
    assert.deepEqual(call.methods.find(([key]) => key === 'lte'),['lte','start_date',range.end]);
    assert.deepEqual(call.methods.find(([key]) => key === 'gte'),['gte','end_date',range.start]);
    assert.ok(!call.signal.aborted);
  }
  app.render(); app.render(); await app.flush(); assert.equal(app.calls.length, 2); app.unmount();
});
test('actual hook excludes cross-account/old-month results even before a slow request completes', async () => {
  const pending = [];
  const app = hookHarness({ read: call => new Promise(resolve => pending.push({ call, resolve })) });
  app.render(); app.auth('one'); app.render(); const first = app.flush(); await tick();
  app.auth('two'); assert.equal(app.render().events.length, 0);
  for (const job of pending.splice(0)) job.resolve({ data: [record('old-owner')], error: null }); await first;
  assert.equal(app.render().events.length, 0);
  const second = app.flush(); await tick();
  app.range({ start: '2027-02-01', end: '2027-03-14' }); assert.equal(app.render().events.length, 0);
  for (const job of pending.splice(0)) { assert.ok(job.call.signal.aborted); job.resolve({ data: [record('old-month')], error: null }); } await second;
  assert.equal(app.render().events.length, 0); app.unmount();
});
test('offline/error state never claims an empty or current schedule, and Refresh retries', async () => {
  const app = hookHarness(); app.render(); app.auth('one'); app.offline(true); app.render(); await app.flush();
  assert.match(app.render().error, /Connect online/); assert.equal(app.calls.length, 0);
  app.offline(false); app.render().refresh(); await app.flush(); assert.equal(app.render().error, ''); assert.equal(app.render().events.length, 1); app.unmount();
  const denied = hookHarness({ read: async () => ({ data: null, error: { code: '42501', message: 'Denied' } }) });
  denied.render(); denied.auth('one'); denied.render(); await denied.flush();
  assert.match(denied.render().error, /Could not refresh/); assert.equal(denied.render().events.length, 0); denied.unmount();
});
test('calendar and shared list feed changes refresh through one queue; cleanup preserves auth scope', async () => {
  const app = hookHarness(); app.render(); app.auth('one'); app.render(); await app.flush(); app.render();
  app.auth('one'); app.render(); await app.flush(); assert.equal(app.calls.length, 2);
  for (let i = 0; i < 30; i++) { app.win.emit('equipment-feed'); app.win.emit(lists.EQUIPMENT_LISTS_EVENT); }
  await app.flush(); assert.equal(app.calls.length, 4);
  for(let i=0;i<30;i++)app.win.emit(planning.CALENDAR_EVENTS_EVENT);
  await app.flush();assert.equal(app.calls.length,6);
  app.auth(null); const state = app.render(); assert.equal(state.events.length, 0); assert.equal(state.signedIn, false); assert.equal(state.loading, false);
  app.unmount(); assert.equal(app.win.count(), 0); assert.equal(app.doc.count(), 0); assert.equal(app.unsubscribed(), true); assert.equal(app.late.length, 0);
});

function nodes(tree, predicate) {
  const found = [];
  const visit = node => { if (Array.isArray(node)) return node.forEach(visit); if (!node || typeof node !== 'object') return; if (predicate(node)) found.push(node); visit(node.props?.children); };
  visit(tree); return found;
}
function text(node) { return Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : ''; }
function viewHarness(options = {}) {
  const react = reactHarness(), win = emitter(), doc = { ...emitter(), activeElement: null, getElementById:id=>({id}) };
  const windows=[];
  let savedCallback;
  const state = { records: [record('inventory-only',{event_name:'DO NOT SHOW EQUIPMENT LIST',calendar_event_id:'local',setup_date:'2026-11-01',dismantling_date:'2027-02-01'})], events:[agenda('local'),agenda('hire',{event_type:'dry_hire',title:'Eventum',venue:'',show_date:null,end_date:'2026-12-03'})],owner:'owner',planningReady:true,setupNotice:'',truncated: false, loading: false, error: '', updatedAt: Date.now(), signedIn: true, authReady: true, refresh() {}, ...options };
  const jsx = (type, props) => ({ type, props });
  const laneHelpers=compile('lib/calendarEventLanes.ts',{'./eventSchedule':calendar,'./calendarMonthLayout':require('../lib/calendarMonthLayout.ts')});
  const renderImports={react:{useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/calendarMonthLayout':require('../lib/calendarMonthLayout.ts'),'@/lib/calendarEventLanes':laneHelpers,'@/lib/eventSchedule':calendar,'./EventSchedule.module.css':{__esModule:true,default:new Proxy({}, {get:(_,name)=>String(name)})}};
  const Grid=compile('components/CalendarMonthGrid.tsx',renderImports).default;
  const Lanes=compile('components/CalendarEventLanes.tsx',renderImports).default;
  const imports = { react: react.react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': new Proxy({}, { get: (_, name) => name }),
    'react-dom':{createPortal:(children,target)=>({type:'Portal',props:{children,target}})},
    '@/lib/useAppLayout':{useAppLayout:()=>options.layout||'desktop'},
    '@/lib/usePhoneCalendar':{usePhoneCalendar:()=>Boolean(options.phone)},
    '@/lib/useCalendarPermissions':{useCalendarPermissions:()=>({canEdit:options.calendarCanEdit!==false,loading:false,error:''})},
    '@/lib/useCalendarEventForm':{useCalendarEventForm:(_owner,_selected,onSaved)=>{savedCallback=onSaved;return{saving:Boolean(options.saving),canCreate:options.calendarCanEdit!==false,openEditor:id=>options.opened?.push(id)};}},
    '@/lib/calendarEvents':planning,
    '@/lib/calendarDailySchedule':require('../lib/calendarDailySchedule.ts'),
    '@/lib/calendarMonthLayout':require('../lib/calendarMonthLayout.ts'),
    '@/lib/calendarLocation':require('../lib/calendarLocation.ts'),
    '@/components/CalendarMonthGrid':{__esModule:true,default:Grid},
    '@/components/EventSchedulePdfButton':{__esModule:true,default:'SchedulePdfButton'},
    '@/components/CalendarEventLanes':{__esModule:true,default:Lanes},
    '@/lib/calendarEventLanes':laneHelpers,
    '@/components/EventScheduleDrawer':{__esModule:true,default:'Drawer'},
    '@/components/EventScheduleAddEvent':{__esModule:true,default:'AddEvent'},
    '@/components/NavigationFeedbackLink': { __esModule: true, default: 'NavigationFeedbackLink' }, '@/lib/equipmentLists': lists,
    '@/lib/useEventSchedule': { useEventSchedule: range => {windows.push(range);return state;} }, '@/lib/eventSchedule': { ...calendar, scheduleToday: () => options.today?.()||'2026-12-01' },
    './EventSchedule.module.css': { __esModule: true, default: new Proxy({}, { get: (_, name) => String(name) }) },
  };
  const component = compile('components/EventScheduleClient.tsx', imports, { window: win, document: doc }).default;
  const expand = node => Array.isArray(node) ? node.map(expand) : node && typeof node === 'object' ? typeof node.type === 'function' ? expand(node.type(node.props)) : { ...node, props: { ...node.props, children: expand(node.props?.children) } } : node;
  return { state,win,windows,saveEvent:event=>savedCallback(event,'create'),render: () => {react.render(()=>component());return expand(react.render(() => component()));}, unmount: () => react.unmount() };
}
test('real view opens in Month with Local Events in the sidebar and both types in the grid', () => {
  const app = viewHarness();let tree = app.render();
  assert.equal(tree.props['data-schedule-view'],'month');
  assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Calendar view').length,0);
  assert.equal(nodes(tree, n => n.props?.['data-schedule-day']).length, 35);
  assert.equal(nodes(tree, n => n.props?.['aria-current'] === 'date')[0].props['data-schedule-day'], '2026-12-01');
  assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-summary']).map(n=>n.props['data-schedule-summary']),['event:local']);
  assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);
  nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-01')[0].props.onClick();tree=app.render();
  const cards = nodes(tree, n => n.props?.['data-schedule-entry']); assert.equal(cards.length, 2);
  assert.match(text(cards[0]), /Book Fair/); assert.match(text(cards[0]), /Setup/); assert.match(text(cards[0]), /Dismantling/);
  assert.match(text(cards[1]), /Eventum/); assert.match(text(cards[1]), /Collection/); assert.match(text(cards[1]), /Return/); assert.doesNotMatch(text(tree), /DO NOT SHOW|Open list|equipment list linked|Equipment dates/);
  assert.deepEqual(nodes(tree, n => n.type === 'NavigationFeedbackLink').map(n => n.props.href), ['/']);
  assert.equal(nodes(tree,n=>n.props?.['aria-label']==='List status').length,0);
  app.unmount();
});
test('month arrows work on laptop and Today restores the current month',()=>{
 const app=viewHarness();let tree=app.render();
 assert.match(text(tree),/December 2026/);assert.doesNotMatch(text(tree),/Timeline|15 days/);
 nodes(tree,n=>n.props?.['aria-label']==='Next month')[0].props.onClick();tree=app.render();
 const january=nodes(tree,n=>n.props?.['data-schedule-day']);assert.equal(january.length,35);assert.equal(january[0].props['data-schedule-day'],'2026-12-28');assert.equal(january.at(-1).props['data-schedule-day'],'2027-01-31');
 assert.equal(january.find(n=>n.props['aria-pressed']).props['data-schedule-day'],'2027-01-01');
 nodes(tree,n=>n.props?.['aria-label']==='Previous month')[0].props.onClick();tree=app.render();
 assert.equal(nodes(tree,n=>n.props?.['data-schedule-day'])[0].props['data-schedule-day'],'2026-11-30');
 nodes(tree,n=>n.type==='button'&&text(n)==='Today')[0].props.onClick();tree=app.render();
 assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],'2026-12-01');app.unmount();
});
test('desktop and iPhone show every event directly without +more, while keeping bar/day detail actions',()=>{
 const events=Array.from({length:5},(_,index)=>agenda('hire-'+index,{event_type:'dry_hire',title:'Hire '+index,show_date:null,end_date:'2026-12-01'}));
 for(const options of [{layout:'desktop',phone:false,limit:4},{layout:'compact',phone:true,limit:3},{layout:'desktop',phone:true,limit:3}]){
  const app=viewHarness({...options,events,records:[]});let tree=app.render();
  const grid=nodes(tree,n=>n.props?.['data-calendar-capacity'])[0];assert.equal(grid.props['data-calendar-capacity'],'all');
  const bars=nodes(grid,n=>n.props?.['data-calendar-bar']);assert.equal(bars.length,5);
  assert.equal(nodes(grid,n=>n.props?.className==='more').length,0);assert.doesNotMatch(text(grid),/\+\d+ more/);
  bars.find(bar=>bar.props['data-calendar-bar']==='event:hire-4').props.onClick({detail:0});tree=app.render();
  assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-entry']).map(n=>n.props['data-schedule-entry']),['event:hire-4']);
  nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-01')[0].props.onClick();tree=app.render();
  assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,5);
  if(options.phone&&options.layout==='compact')assert.equal(nodes(tree,n=>n.type==='Drawer')[0].props.side,'left');
  app.unmount();
 }
});
test('sidebar stays compact initially and selecting one event opens only its details',()=>{
 const app=viewHarness();let tree=app.render();assert.equal(nodes(tree,n=>n.type==='details')[0].props.open,false);
 nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props.onClick();tree=app.render();
 nodes(tree,n=>n.props?.['data-schedule-summary']==='event:hire')[0].props.onClick({preventDefault(){}});tree=app.render();
 assert.equal(nodes(tree,n=>n.type==='details')[0].props.open,true);
 assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-entry']).map(n=>n.props['data-schedule-entry']),['event:hire']);app.unmount();
});
test('selecting a later day keeps the full month visible without re-anchoring',()=>{
 const app=viewHarness();let tree=app.render();
 nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-23')[0].props.onClick();tree=app.render();
 const dates=nodes(tree,n=>n.props?.['data-schedule-day']);assert.equal(dates.length,35);assert.equal(dates[0].props['data-schedule-day'],'2026-11-30');
 assert.equal(dates.find(n=>n.props['aria-pressed']).props['data-schedule-day'],'2026-12-23');app.unmount();
});
test('actual type/day/month/Today handlers work without a search field or monthly counter', () => {
  const app = viewHarness(); let tree = app.render();
  nodes(tree, n => n.type === 'select' && n.props['aria-label'] === 'Event type filter')[0].props.onChange({ target: { value: 'dry_hire' } });
  tree = app.render();nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-01')[0].props.onClick();tree=app.render();assert.deepEqual(nodes(tree, n => n.props?.['data-schedule-entry']).map(n => n.props['data-schedule-entry']), ['event:hire']);
  assert.equal(nodes(tree,n=>n.type==='input'&&n.props.type==='search').length,0);assert.doesNotMatch(text(tree),/entries this month/);
  tree = app.render(); nodes(tree, n => n.props?.['data-schedule-day'] === '2026-12-05')[0].props.onClick(); tree = app.render(); assert.match(text(tree), /5 Dec 2026/); assert.equal(nodes(tree, n => n.props?.['data-schedule-entry']).length, 0);
  assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']).length,35);
  nodes(tree, n => n.props?.['aria-label'] === 'Next month')[0].props.onClick(); tree = app.render(); assert.match(text(tree), /January 2027/);
  nodes(tree, n => n.type === 'button' && text(n) === 'Today')[0].props.onClick(); tree = app.render(); assert.match(text(tree), /December 2026/); assert.equal(nodes(tree, n => n.props?.['data-schedule-day'] && n.props?.['aria-pressed'] === true)[0].props['data-schedule-day'], '2026-12-01');
  app.unmount();
});
test('calendar has roving keyboard focus, selected-day state and day/week navigation', () => {
  const app = viewHarness(); let tree = app.render();
  assert.equal(nodes(tree, n => n.props?.['data-schedule-day'] && n.props.tabIndex === 0).length, 1);
  let prevented = false;
  nodes(tree, n => n.props?.['data-schedule-day'] === '2026-12-01')[0].props.onKeyDown({ key: 'ArrowDown', preventDefault() { prevented = true; } });
  tree = app.render(); assert.ok(prevented); assert.equal(nodes(tree, n => n.props?.['data-schedule-day'] && n.props?.['aria-pressed'] === true)[0].props['data-schedule-day'], '2026-12-08');
  app.unmount();
});
test('loading/errors/incomplete/auth and invalid dates are explicit, never false empty availability', () => {
  const failed = viewHarness({ error: 'Connection failed' }); let tree = failed.render();
  assert.equal(nodes(tree, n => n.props?.['data-schedule-entry']).length, 0); assert.match(text(tree), /Connection failed/); assert.doesNotMatch(text(tree), /No matching/); failed.unmount();
  const busy = viewHarness({ loading: true, records: [] }); tree = busy.render(); assert.match(text(tree), /Loading schedule/); assert.doesNotMatch(text(tree), /No matching/); busy.unmount();
  const limited = viewHarness({ truncated: true }); assert.match(text(limited.render()), /calendar is incomplete/); limited.unmount();
  const signedOut = viewHarness({ signedIn: false, records: [] }); assert.match(text(signedOut.render()), /Sign in/); signedOut.unmount();
  const invalid = viewHarness({ events:[],records: [record('bad', { setup_date: '2026-12-05', dismantling_date: '2026-12-01' })] }); tree = invalid.render(); assert.doesNotMatch(text(tree), /Dates to review|end date is before/);assert.equal(nodes(tree,n=>n.props?.['data-calendar-event-row']).length,0);invalid.unmount();
});
test('Home adds only Event Schedule next to Inventory, and the authenticated route reuses existing shell', () => {
  assert.match(read('app/page.tsx'), /href="\/inventory"/);
  assert.match(read('app/page.tsx'), /href="\/events"/);
  assert.match(read('app/page.tsx'), /Event Schedule/);
  assert.match(read('app/events/page.tsx'), /<EventScheduleClient\s*\/>/);
  assert.doesNotMatch(read('lib/useEventSchedule.ts'), /\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.channel\(|setInterval|service.role/i);
  assert.doesNotMatch(calendar.SCHEDULE_SELECT, /photo|avatar|items|profiles/);
  assert.match(read('components/ActionNotificationsProvider.tsx'), /dispatchEvent\(new Event\(EQUIPMENT_LIST_FEED_EVENT\)\)/);
  assert.match(read('components/EventSchedule.module.css'), /repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(read('components/EventSchedule.module.css'), /@media \(max-width: 767px\)/);
});
test('desktop day agenda and Add Event live in actual sidebar portals, not below the calendar',()=>{
  const app=viewHarness(),tree=app.render(),portals=nodes(tree,n=>n.type==='Portal');
  assert.equal(portals.length,2);assert.equal(portals[0].props.target.id,'event-schedule-left');assert.equal(portals[1].props.target.id,'event-schedule-right');
  assert.equal(nodes(portals[0],n=>n.props?.['data-schedule-day-panel']).length,1);assert.equal(nodes(portals[1],n=>n.type==='AddEvent').length,1);
  assert.equal((tree.props.children||[]).filter(child=>child?.type==='section'&&child.props.className==='agenda').length,0);app.unmount();
});
test('phone day selection opens the left panel; Add Event opens the right panel with no hidden desktop portal',()=>{
  const app=viewHarness({layout:'compact'});let tree=app.render();assert.equal(nodes(tree,n=>n.type==='Portal').length,0);assert.equal(nodes(tree,n=>n.type==='Drawer').length,0);
  nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-03')[0].props.onClick();tree=app.render();let drawer=nodes(tree,n=>n.type==='Drawer')[0];assert.equal(drawer.props.side,'left');assert.match(text(drawer),/3 Dec 2026/);
  drawer.props.onClose();tree=app.render();nodes(tree,n=>n.props?.['aria-label']==='Add Event')[0].props.onClick();tree=app.render();drawer=nodes(tree,n=>n.type==='Drawer')[0];assert.equal(drawer.props.side,'right');assert.equal(nodes(drawer,n=>n.type==='AddEvent').length,1);app.unmount();
});
test('real day cards show Local Event Setup / Show / Dismantling, and Dry Hire Collection / Return only',()=>{
 for(const type of ['local_event','dry_hire']){
  const app=viewHarness({records:[],events:[{id:'plan',title:'AIM',venue:'DWTC',start_date:'2026-12-01',end_date:'2026-12-05',show_date:type==='local_event'?'2026-12-03':null,event_type:type,created_by_name:'Bechir',note:''}]});
  let tree=app.render();nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-01')[0].props.onClick();tree=app.render();const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:plan')[0],content=text(card);
  if(type==='local_event'){assert.match(content,/Setup Date/);assert.match(content,/Show Date/);assert.match(content,/Dismantling Date/);assert.match(content,/3 Dec 2026/);assert.doesNotMatch(content,/Collection Date/);}
  else{assert.match(content,/Collection Date/);assert.match(content,/Return Date/);assert.doesNotMatch(content,/Setup Date|Show Date|Dismantling Date/);assert.match(card.props.className,/hireEntry/);}
  app.unmount();
 }
});
test('real daily calendar cards show the selected phase and TBC / confirmed timing; Schedule opens the editor on phone',()=>{
 const opened=[],app=viewHarness({layout:'compact',records:[],opened,events:[{id:'plan',title:'DWTC',venue:'Dubai',start_date:'2026-12-01',end_date:'2026-12-05',event_type:'local_event',schedule_mode:'daily',created_by_name:'Bechir'}],days:[{event_id:'plan',event_date:'2026-12-01',phase:'setup',start_time:null,end_time:null,end_next_day:false},{event_id:'plan',event_date:'2026-12-03',phase:'rehearsal',start_time:'08:00',end_time:'18:00',end_next_day:false}]});
 let tree=app.render();nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-01')[0].props.onClick();tree=app.render();let card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:plan')[0];assert.match(text(card),/Setup/);assert.match(text(card),/TBC/);assert.doesNotMatch(text(card),/Dismantling Date/);
 nodes(card,n=>n.type==='button'&&text(n).includes('Edit event'))[0].props.onClick();assert.deepEqual(opened,['plan']);assert.equal(nodes(app.render(),n=>n.type==='Drawer')[0].props.side,'right');app.unmount();
});
test('timed Dry Hire is selectable on intermediate days, with times only in the original sidebar details',()=>{
 for(const layout of ['desktop','compact']){
  const app=viewHarness({layout,phone:layout==='compact',records:[],events:[agenda('timed',{event_type:'dry_hire',title:'Media Pro',venue:'',show_date:null,end_date:'2026-12-20',schedule_mode:'daily'})],days:[
   {event_id:'timed',event_date:'2026-12-01',phase:'collection',start_time:'09:00',end_time:'11:00',end_next_day:false},
   {event_id:'timed',event_date:'2026-12-20',phase:'return',start_time:'16:00',end_time:'18:00',end_next_day:false}
  ]});
  let tree=app.render();const grid=nodes(tree,n=>n.props?.['aria-label']==='Events calendar')[0];
  assert.doesNotMatch(text(grid),/09:00|11:00|16:00|18:00|Collection|Return|Equipment dates|TBC/);
  const bars=nodes(grid,n=>n.props?.['data-calendar-bar']);assert.equal(bars.filter(n=>text(n).includes('Media Pro')).length,1);
  const middle=nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-10')[0];assert.match(middle.props['aria-label'],/1 entry/);middle.props.onClick();tree=app.render();
  const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:timed')[0];assert.ok(card);
  assert.match(text(card),/Collection 1 Dec 2026 · 09:00 – 11:00/);assert.match(text(card),/Return 20 Dec 2026 · 16:00 – 18:00/);
  assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],'2026-12-10');
  if(layout==='compact')assert.equal(nodes(tree,n=>n.type==='Drawer')[0].props.side,'left');
  app.unmount();
 }
});
test('daily events do not fill unscheduled gaps from old equipment-list links',()=>{
 const app=viewHarness({records:[record('linked',{calendar_event_id:'plan',setup_date:'2026-12-01',dismantling_date:'2026-12-05'})],events:[{id:'plan',title:'DWTC',venue:'Dubai',start_date:'2026-12-01',end_date:'2026-12-05',event_type:'local_event',schedule_mode:'daily'}],days:[{event_id:'plan',event_date:'2026-12-03',phase:'show',start_time:'10:00',end_time:'23:00',end_next_day:false}]});
 let tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);assert.equal(nodes(tree,n=>n.props?.['data-phase']==='equipment').length,0);
 nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-03')[0].props.onClick();tree=app.render();const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:plan')[0];assert.match(text(card),/Show/);assert.match(text(card),/10:00 – 23:00/);assert.doesNotMatch(text(card),/Open list|equipment list linked/);app.unmount();
});
test('phone opens the complete Month grid with no Timeline or view switch',()=>{
 const app=viewHarness({phone:true,layout:'compact'}),tree=app.render(),days=nodes(tree,n=>n.props?.['data-schedule-day']);
 assert.equal(tree.props['data-phone-calendar'],true);assert.equal(tree.props['data-schedule-view'],'month');assert.equal(days.length,35);
 assert.equal(days[0].props['data-schedule-day'],'2026-11-30');assert.equal(days.at(-1).props['data-schedule-day'],'2027-01-03');
 assert.equal(days.filter(node=>node.props.tabIndex===0).length,1);
 assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Previous month').length,1);
 assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Calendar view').length,0);assert.doesNotMatch(text(tree),/Timeline|15 days visible|Swipe/);assert.match(text(tree),/December 2026/);app.unmount();
});
test('phone Next/Previous advance whole months and Today restores this month',()=>{
 const app=viewHarness({phone:true,layout:'compact'});let tree=app.render();
 nodes(tree,n=>n.props?.['aria-label']==='Next month')[0].props.onClick();tree=app.render();
 assert.match(text(tree),/January 2027/);
 assert.equal(nodes(tree,n=>n.props?.['aria-pressed']===true&&n.props?.['data-schedule-day'])[0].props['data-schedule-day'],'2027-01-01');
 nodes(tree,n=>n.props?.['aria-label']==='Previous month')[0].props.onClick();tree=app.render();
 nodes(tree,n=>n.props?.['aria-label']==='Previous month')[0].props.onClick();tree=app.render();assert.match(text(tree),/November 2026/);
 nodes(tree,n=>n.type==='button'&&text(n)==='Today')[0].props.onClick();tree=app.render();
 assert.match(text(tree),/December 2026/);assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],'2026-12-01');app.unmount();
});
test('phone supports historical dates and keyboard navigation instead of the old forward-only clamp',()=>{
 const app=viewHarness({phone:true,layout:'compact'});let tree=app.render();
 for(const [key,date] of [['ArrowLeft','2026-11-30'],['ArrowUp','2026-11-23'],['Home','2026-11-23']]){
  const selected=nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0];let prevented=false;selected.props.onKeyDown({key,preventDefault(){prevented=true;}});tree=app.render();assert.ok(prevented);
  assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],date);
 }
 app.unmount();
});
test('phone updates Dubai Today on wake without moving the selected day or losing the month',()=>{
 let today='2026-12-01';const app=viewHarness({phone:true,layout:'compact',today:()=>today});app.render();today='2026-12-02';app.win.emit('focus');
 const tree=app.render(),days=nodes(tree,n=>n.props?.['data-schedule-day']);assert.equal(days[0].props['data-schedule-day'],'2026-11-30');assert.equal(days.filter(day=>day.props['aria-pressed']).length,1);assert.equal(days.find(day=>day.props['aria-current']==='date').props['data-schedule-day'],'2026-12-02');app.unmount();
});
test('resizing a historical desktop Month to phone keeps the same month and selection',()=>{
 const options={phone:false,layout:'desktop'},app=viewHarness(options);let tree=app.render();
 nodes(tree,n=>n.props?.['aria-label']==='Previous month')[0].props.onClick();app.render();
 options.phone=true;options.layout='compact';tree=app.render();assert.equal(tree.props['data-schedule-view'],'month');
 assert.match(text(tree),/November 2026/);assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],'2026-11-01');
 options.phone=false;options.layout='desktop';tree=app.render();assert.equal(tree.props['data-schedule-view'],'month');assert.match(text(tree),/November 2026/);app.unmount();
});
test('saving a past event on phone opens that event month, matching desktop behavior',()=>{
 const app=viewHarness({phone:true,layout:'compact'});app.render();app.saveEvent({start_date:'2026-11-01'});const tree=app.render();
 assert.match(text(tree),/November 2026/);assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']&&n.props['aria-pressed'])[0].props['data-schedule-day'],'2026-11-01');app.unmount();
});
test('month grid retains every actual date and its calendar-week padding, including leap years',()=>{
 for(const [month,total]of [['2026-11',30],['2027-02',28],['2028-02',29],['2026-12',31]]){
  const app=viewHarness({today:()=>month+'-15'}),tree=app.render(),dates=nodes(tree,n=>n.props?.['data-schedule-day']);
  const actual=dates.filter(n=>n.props['data-schedule-day'].startsWith(month+'-'));assert.equal(actual.length,total);
  assert.equal(actual[0].props['data-schedule-day'],month+'-01');assert.equal(actual.at(-1).props['data-schedule-day'],month+'-'+total);
  assert.deepEqual(app.windows.at(-1),{start:dates[0].props['data-schedule-day'],end:dates.at(-1).props['data-schedule-day']});
  assert.equal(nodes(tree,n=>n.props?.['data-month-overview']).length,0);assert.doesNotMatch(text(tree),/Timeline|Scroll for later dates/);app.unmount();
 }
});
test('laptop keyboard navigation crosses grid boundaries with exactly one selected day',()=>{
 const app=viewHarness();let tree=app.render();
 nodes(tree,n=>n.props?.['data-schedule-day']==='2026-12-31')[0].props.onKeyDown({key:'ArrowRight',preventDefault(){}});tree=app.render();
 let dates=nodes(tree,n=>n.props?.['data-schedule-day']);assert.deepEqual(dates.filter(n=>n.props['aria-pressed']).map(n=>n.props['data-schedule-day']),['2027-01-01']);
 dates.at(-1).props.onKeyDown({key:'ArrowRight',preventDefault(){}});tree=app.render();dates=nodes(tree,n=>n.props?.['data-schedule-day']);assert.match(text(tree),/January 2027/);assert.deepEqual(dates.filter(n=>n.props['aria-pressed']).map(n=>n.props['data-schedule-day']),['2027-01-04']);app.unmount();
});
test('compact non-phone and phone windows both use the same complete Month grid',()=>{
 const options={layout:'compact',phone:false},app=viewHarness(options);let tree=app.render();
 assert.equal(tree.props['data-schedule-view'],'month');assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']).length,35);
 options.phone=true;tree=app.render();assert.equal(tree.props['data-schedule-view'],'month');assert.equal(nodes(tree,n=>n.props?.['data-phone-overview']).length,0);assert.equal(nodes(tree,n=>n.props?.['data-schedule-day']).length,35);app.unmount();
});
test('laptop event summaries show event, client, location and actual date range; clicking opens the remaining details',()=>{
 const app=viewHarness({events:[agenda('local',{client_name:'Sample Client',venue:'DWTC',note:'Detail note',start_date:'2026-12-01',end_date:'2026-12-05'})]});let tree=app.render();
 const card=nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local')[0];assert.match(text(card),/Book Fair/);assert.match(text(card),/Client:\s+Sample Client/);assert.match(text(card),/Location:\s+DWTC/);assert.match(text(card),/1 Dec 2026.*5 Dec 2026/);
 assert.doesNotMatch(text(card),/Setup|Show|Dismantling|TBC|Detail note/);assert.deepEqual(nodes(card,n=>n.type==='time').map(n=>n.props.dateTime),['2026-12-01','2026-12-05']);
 assert.equal(card.props['aria-expanded'],false);assert.equal(card.props['aria-controls'],'schedule-details-event:local');assert.equal(nodes(tree,n=>n.type==='details')[0].props.open,false);
 card.props.onClick({preventDefault(){}});tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local')[0].props['aria-expanded'],true);
 const details=nodes(tree,n=>n.props?.id===card.props['aria-controls'])[0];assert.equal(nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:local')[0].props.open,true);assert.match(text(details),/Detail note|Setup/);assert.deepEqual(nodes(details,n=>n.props?.['data-schedule-entry']).map(n=>n.props['data-schedule-entry']),['event:local']);app.unmount();
});
test('summary metadata omits absent fields and avoids repeating an identical one-day date',()=>{
 const app=viewHarness({events:[agenda('hire',{title:'Eventum',event_type:'dry_hire',client_name:'',venue:'',start_date:'2026-12-01',end_date:'2026-12-01',show_date:null})]});let tree=app.render();nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props.onClick();tree=app.render();const card=nodes(tree,n=>n.props?.['data-schedule-summary']==='event:hire')[0];
 assert.match(text(card),/Eventum/);assert.doesNotMatch(text(card),/Client:|Location:|undefined|null/);assert.equal(nodes(card,n=>n.type==='time').length,1);app.unmount();
});
test('phone keeps its compact next-phase summary instead of the laptop metadata card',()=>{
 const app=viewHarness({phone:true,layout:'compact',events:[agenda('local',{client_name:'Sample Client',venue:'DWTC'})]});let tree=app.render();nodes(tree,n=>n.props?.['aria-label']==="Show selected day's events")[0].props.onClick();tree=app.render();const card=nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local')[0];
 assert.match(text(card),/1 Dec 2026/);assert.match(text(card),/Setup/);assert.doesNotMatch(text(card),/Client:|Location:|Sample Client|DWTC/);app.unmount();
});
test('calendar read-only users retain events but never receive Add Event controls',()=>{
 for(const layout of ['desktop','compact']){
  const app=viewHarness({layout,calendarCanEdit:false});let tree=app.render();assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Add Event').length,0);if(layout==='desktop')assert.match(text(tree),/Read-only/);assert.equal(nodes(tree,n=>n.type==='AddEvent').length,0);
  if(layout==='compact'){nodes(tree,n=>n.props?.['aria-label']==="Show selected day's events")[0].props.onClick();tree=app.render();}
  nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local')[0].props.onClick({preventDefault(){}});tree=app.render();
  assert.ok(nodes(tree,n=>n.props?.['data-schedule-entry']).length>0);assert.equal(nodes(tree,n=>n.type==='button'&&/^Edit event/.test(n.props['aria-label']||text(n))).length,0);assert.ok(nodes(tree,n=>n.type==='button'&&/^View schedule/.test(n.props['aria-label']||text(n))).length>0);app.unmount();
 }
});
test('every device has Month only on initial render, navigation and a fresh visit',()=>{
 for(const options of [{layout:'desktop'},{layout:'compact'},{layout:'compact',phone:true}]){
  const app=viewHarness(options);let tree=app.render();
  assert.equal(tree.props['data-schedule-view'],'month');
  assert.equal(nodes(tree,n=>n.props?.['aria-label']==='Calendar view').length,0);assert.doesNotMatch(text(tree),/Timeline/);
  assert.deepEqual(app.windows.at(-1),{start:'2026-11-30',end:'2027-01-03'});
  nodes(tree,n=>n.props?.['aria-label']==='Next month')[0].props.onClick();tree=app.render();assert.equal(tree.props['data-schedule-view'],'month');app.unmount();
  const fresh=viewHarness(options);assert.equal(fresh.render().props['data-schedule-view'],'month');fresh.unmount();
 }
});

test('phone hides type filter and always shows/exports both types after a desktop filter',()=>{
 const options={phone:false,layout:'desktop'},app=viewHarness(options);let tree=app.render();
 nodes(tree,n=>n.type==='select'&&n.props['aria-label']==='Event type filter')[0].props.onChange({target:{value:'dry_hire'}});tree=app.render();
 let pdf=nodes(tree,n=>n.type==='SchedulePdfButton')[0];assert.equal(pdf.props.type,'dry_hire');assert.deepEqual(pdf.props.entries.map(e=>e.id),['event:hire']);
 options.phone=true;options.layout='compact';tree=app.render();
 assert.equal(nodes(tree,n=>n.type==='select'&&n.props['aria-label']==='Event type filter').length,0);
 pdf=nodes(tree,n=>n.type==='SchedulePdfButton')[0];assert.equal(pdf.props.type,'all');assert.deepEqual(pdf.props.entries.map(e=>e.id),['event:local','event:hire']);
 assert.equal(pdf.props.month,'2026-12');assert.equal(pdf.props.disabled,false);app.unmount();
});
test('Home is icon-only with an accessible name on laptop and phone',()=>{
 for(const options of [{layout:'desktop',phone:false},{layout:'compact',phone:true}]){
  const app=viewHarness(options),tree=app.render(),home=nodes(tree,n=>n.type==='NavigationFeedbackLink')[0];
  assert.equal(home.props['aria-label'],'Home');assert.equal(home.props.title,'Home');assert.match(home.props.className,/homeButton/);
  assert.equal(text(home),'');assert.equal(nodes(home,n=>n.type==='House').length,1);app.unmount();
 }
 const link=read('components/NavigationFeedbackLink.tsx'),css=read('components/EventSchedule.module.css');
 assert.match(link,/aria-label=\{ariaLabel\}/);assert.match(link,/title=\{title\}/);
 assert.match(css,/\.headerActions \.homeButton > span \{ display: inline-flex/);
});
test('calendar PDF is disabled for loading, errors, sign-out or truncated schedules; viewers can export',()=>{
 for(const options of [{loading:true},{error:'failed'},{signedIn:false},{truncated:true}]){
  const app=viewHarness(options);assert.equal(nodes(app.render(),n=>n.type==='SchedulePdfButton')[0].props.disabled,true);app.unmount();
 }
 const app=viewHarness({calendarCanEdit:false});assert.equal(nodes(app.render(),n=>n.type==='SchedulePdfButton')[0].props.disabled,false);app.unmount();
});

test('sidebar defaults to Local Events on every fresh visit and switching it never filters the grid or PDF',()=>{
 const app=viewHarness();let tree=app.render();
 const switchFor=(tree,type)=>nodes(tree,n=>n.props?.['data-sidebar-type']===type)[0];
 assert.equal(switchFor(tree,'local_event').props['aria-pressed'],true);assert.equal(switchFor(tree,'dry_hire').props['aria-pressed'],false);
 const gridIds=nodes(tree,n=>n.props?.['data-calendar-bar']).map(n=>n.props['data-calendar-bar']);
 const pdfBefore=nodes(tree,n=>n.type==='SchedulePdfButton')[0].props.entries.map(n=>n.id);
 switchFor(tree,'dry_hire').props.onClick();tree=app.render();
 assert.equal(switchFor(tree,'dry_hire').props['aria-pressed'],true);
 assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-summary']).map(n=>n.props['data-schedule-summary']),['event:hire']);
 assert.deepEqual(nodes(tree,n=>n.props?.['data-calendar-bar']).map(n=>n.props['data-calendar-bar']),gridIds);
 const pdf=nodes(tree,n=>n.type==='SchedulePdfButton')[0];assert.equal(pdf.props.type,'all');assert.deepEqual(pdf.props.entries.map(n=>n.id),pdfBefore);
 app.unmount();const fresh=viewHarness();assert.equal(switchFor(fresh.render(),'local_event').props['aria-pressed'],true);fresh.unmount();
});
test('long sidebar lists expand in place without losing earlier rows, and another click closes the accordion',()=>{
 const events=Array.from({length:20},(_,i)=>agenda('local-'+i,{title:'Event '+String(i).padStart(2,'0'),start_date:`2026-12-${String(i+1).padStart(2,'0')}`,end_date:`2026-12-${String(i+1).padStart(2,'0')}`,show_date:null,note:'Event detail '+i}));
 const app=viewHarness({records:[],events});let tree=app.render();
 const before=nodes(tree,n=>n.props?.['data-schedule-summary']).map(n=>n.props['data-schedule-summary']);assert.equal(before.length,20);
 nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local-19')[0].props.onClick({preventDefault(){}});tree=app.render();
 assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-summary']).map(n=>n.props['data-schedule-summary']),before);
 const accordion=nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:local-19')[0],children=accordion.props.children;
 assert.equal(accordion.props.open,true);assert.equal(children[0].type,'summary');assert.equal(children[1].props.role,'region');
 assert.equal(children[0].props['aria-controls'],children[1].props.id);assert.equal(children[1].props['aria-labelledby'],children[0].props.id);
 assert.match(text(children[1]),/Event detail 19/);assert.equal(nodes(tree,n=>n.props?.id==='schedule-day-details').length,0);
 assert.equal(nodes(children[0],n=>n.type==='button').length,0,'Edit never nests inside the summary control');
 children[0].props.onClick({preventDefault(){}});tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);
 nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local-2')[0].props.onClick({preventDefault(){}});tree=app.render();
 assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-accordion']&&n.props.open).map(n=>n.props['data-schedule-accordion']),['event:local-2']);
 nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local-4')[0].props.onClick({preventDefault(){}});tree=app.render();
 assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-accordion']&&n.props.open).map(n=>n.props['data-schedule-accordion']),['event:local-4']);
 nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props.onClick();tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);assert.match(text(tree),/No Dry Hire in this month/);app.unmount();
});
test('inline Local Event details show the full dated schedule and the Edit icon opens the existing editor',()=>{
 const opened=[],app=viewHarness({records:[],opened,events:[agenda('plan',{schedule_mode:'daily',note:'Crew note',client_name:'Sample Client'})],days:[
  {event_id:'plan',event_date:'2026-12-01',phase:'setup',start_time:null,end_time:null,end_next_day:false},
  {event_id:'plan',event_date:'2026-12-03',phase:'show',start_time:'10:00',end_time:'22:00',end_next_day:false},
  {event_id:'plan',event_date:'2026-12-05',phase:'dismantling',start_time:'23:00',end_time:'02:00',end_next_day:true}
 ]});let tree=app.render();nodes(tree,n=>n.props?.['data-schedule-summary']==='event:plan')[0].props.onClick({preventDefault(){}});tree=app.render();
 const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:plan')[0],content=text(card);
 assert.match(content,/Setup 1 Dec 2026 · TBC/);assert.match(content,/Show 3 Dec 2026 · 10:00 – 22:00/);assert.match(content,/Dismantling 5 Dec 2026 · 23:00 – 02:00.*\+1 day/);assert.match(content,/Crew note/);
 const edit=nodes(card,n=>n.props?.['aria-label']==='Edit event: Book Fair')[0];assert.ok(edit);assert.equal(edit.props.disabled,false);assert.equal(nodes(edit,n=>n.type==='Pencil').length,1);edit.props.onClick();assert.deepEqual(opened,['plan']);app.unmount();
});
test('read-only, busy and unready calendars cannot gain write access through an inline Edit icon',()=>{
 for(const options of [{calendarCanEdit:false},{saving:true},{planningReady:false}]){
  const opened=[],app=viewHarness({...options,opened});let tree=app.render();nodes(tree,n=>n.props?.['data-schedule-summary']==='event:local')[0].props.onClick({preventDefault(){}});tree=app.render();
  const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='event:local')[0],button=nodes(card,n=>n.type==='button')[0];assert.ok(button);
  if(options.calendarCanEdit===false){assert.equal(button.props['aria-label'],'View schedule: Book Fair');assert.equal(nodes(card,n=>n.type==='Pencil').length,0);assert.equal(nodes(button,n=>n.type==='Eye').length,1);}
  else assert.equal(button.props.disabled,true);
  assert.deepEqual(opened,[]);app.unmount();
 }
});
test('a calendar bar opens the matching inline row and type switch on laptop and phone',()=>{
 for(const options of [{layout:'desktop'},{layout:'compact',phone:true}]){
  const app=viewHarness(options);let tree=app.render();
  nodes(tree,n=>n.props?.['data-calendar-bar']==='event:hire')[0].props.onClick({detail:0});tree=app.render();
  assert.equal(nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props['aria-pressed'],true);
  const row=nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:hire')[0];assert.equal(row.props.open,true);assert.equal(nodes(row,n=>n.props?.['data-schedule-entry']==='event:hire').length,1);
  assert.equal(nodes(tree,n=>n.props?.id==='schedule-day-details').length,0);
  if(options.phone)assert.equal(nodes(tree,n=>n.type==='Drawer')[0].props.side,'left');
  app.unmount();
 }
});
test('submitted Dry Hire projections remain read-only in the inline sidebar',()=>{
 const app=viewHarness({events:[],records:[record('submitted',{list_type:'dry_hire',status:'pending',client_company:'Eventum',pickup_date:'2026-12-01',return_date:'2026-12-03'})]});let tree=app.render();
 nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props.onClick();tree=app.render();nodes(tree,n=>n.props?.['data-schedule-summary']==='submitted')[0].props.onClick({preventDefault(){}});tree=app.render();
 const card=nodes(tree,n=>n.props?.['data-schedule-entry']==='submitted')[0];assert.match(text(card),/Collection Date.*1 Dec 2026.*Return Date.*3 Dec 2026/);assert.equal(nodes(card,n=>n.type==='button').length,0);app.unmount();
});
test('errors and sign-out never expose cached accordion entries; empty tabs are explicit',()=>{
 for(const options of [{error:'failed'},{signedIn:false},{authReady:false}]){
  const app=viewHarness(options),tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-summary']).length,0);assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);assert.doesNotMatch(text(tree),/No Local Events in this month/);app.unmount();
 }
 const app=viewHarness({events:[],records:[]});let tree=app.render();assert.match(text(tree),/No Local Events in this month/);nodes(tree,n=>n.props?.['data-sidebar-type']==='dry_hire')[0].props.onClick();assert.match(text(app.render()),/No Dry Hire in this month/);app.unmount();
});
test('legacy event types stay in Local Events and same-name events keep distinct accordion identities',()=>{
 const app=viewHarness({records:[],events:[agenda('a',{event_type:null,title:'Same Event'}),agenda('b',{title:'Same Event'})]});let tree=app.render();
 const summaries=nodes(tree,n=>n.props?.['data-schedule-summary']);assert.equal(summaries.length,2);assert.equal(new Set(summaries.map(n=>n.props['aria-controls'])).size,2);
 summaries[1].props.onClick({preventDefault(){}});tree=app.render();assert.deepEqual(nodes(tree,n=>n.props?.['data-schedule-entry']).map(n=>n.props['data-schedule-entry']),['event:b']);
 nodes(tree,n=>n.props?.['aria-label']==='Next month')[0].props.onClick();tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);app.unmount();
});
test('native accessibility expand/collapse actions stay synchronized with the inline details',()=>{
 const app=viewHarness();let tree=app.render();let row=nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:local')[0];
 row.props.onToggle({currentTarget:{open:true}});tree=app.render();row=nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:local')[0];assert.equal(row.props.open,true);assert.equal(nodes(row,n=>n.props?.['data-schedule-entry']).length,1);
 row.props.onToggle({currentTarget:{open:false}});tree=app.render();assert.equal(nodes(tree,n=>n.props?.['data-schedule-entry']).length,0);app.unmount();
});

test('Local Event times and TBC appear only in sidebar details, not Month bars, on laptop and iPhone',()=>{
 for(const options of [{layout:'desktop'},{layout:'compact',phone:true}]){
  const app=viewHarness({...options,records:[],events:[agenda('timed',{title:'DWTC',schedule_mode:'daily'})],days:[
   {event_id:'timed',event_date:'2026-12-01',phase:'setup',start_time:null,end_time:null,end_next_day:false},
   {event_id:'timed',event_date:'2026-12-03',phase:'rehearsal',start_time:'08:30',end_time:'17:45',end_next_day:false},
   {event_id:'timed',event_date:'2026-12-04',phase:'show',start_time:'18:00',end_time:'22:00',end_next_day:false},
   {event_id:'timed',event_date:'2026-12-04',phase:'dismantling',start_time:'23:15',end_time:'02:45',end_next_day:true}
  ]});
  const before=JSON.stringify(app.state);let tree=app.render();
  const grid=nodes(tree,n=>n.props?.['aria-label']==='Events calendar')[0],bars=nodes(grid,n=>n.props?.['data-calendar-bar']);
  const monthGrid=nodes(grid,n=>n.props?.['data-calendar-capacity'])[0];
  assert.ok(bars.length>=4);assert.doesNotMatch(text(monthGrid),/\d{2}:\d{2}|\bTBC\b|\+1 day/);
  for(const bar of bars){
   assert.equal(nodes(bar,n=>n.type==='small').length,0);
   assert.doesNotMatch(`${bar.props.title} ${bar.props['aria-label']}`,/\d{2}:\d{2}|\bTBC\b|\+1 day/);
   assert.match(bar.props['aria-label'],/DWTC, (?:Setup|Rehearsal|Show|Dismantling),/);
  }
  bars.find(bar=>bar.props['data-phase']==='show').props.onClick({detail:0});tree=app.render();
  const row=nodes(tree,n=>n.props?.['data-schedule-accordion']==='event:timed')[0];assert.equal(row.props.open,true);
  const card=nodes(row,n=>n.props?.['data-schedule-entry']==='event:timed')[0],content=text(card);
  assert.match(content,/Setup 1 Dec 2026 · TBC/);assert.match(content,/Rehearsal 3 Dec 2026 · 08:30 – 17:45/);
  assert.match(content,/Show 4 Dec 2026 · 18:00 – 22:00/);assert.match(content,/Dismantling 4 Dec 2026 · 23:15 – 02:45.*\+1 day/);
  if(options.phone)assert.equal(nodes(tree,n=>n.type==='Drawer')[0].props.side,'left');
  assert.equal(JSON.stringify(app.state),before);app.unmount();
 }
});

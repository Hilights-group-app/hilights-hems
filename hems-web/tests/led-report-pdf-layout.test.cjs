const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('typescript'), sharp = require('sharp');
const event = require('../lib/ledEventReports.ts'), summary = require('../lib/ledPanelSummary.ts');

function workspace() {
  return {
    report: { id: 'report', matrix_row_id: 'row', equipment_list_id: 'list', list_reference: 'DH-2026-0012', list_type: 'dry_hire', event_name: 'Eventum', location: 'DO NOT SHOW FOR DRY HIRE', event_start_date: '2026-11-22', event_end_date: '2026-11-24', event_quantity: 280, testing_date: '2026-11-30', created_at: '2026-11-30T12:00:00Z', created_by_name: 'Warehouse User', stock_mode: 'panel_summary', faulty_cabinets: 15, fault_counts: { dead_pixels: 74, pixel_damage: 14, ic_problem: 1, housing_damage: 0, flight_case_damage: 0 }, summary_note: '', summary_photos: [], summary_revision: 1 },
    row: { id: 'row', size: '500mm X 500mm', cabinet_model: 'Straight', model_name: 'Visio-Tek - P1.9 Indoor', available_qty: 100, maintenance_qty: 23 },
    ledger: { id: 'ledger', qty: 15, stock_quantity: 15, repaired_quantity: 0 }, previous_issues: [], repairs: [], changes: [], conversion_blocked: false, external_repair_quantity: 8,
  };
}
function moduleWithTrace() {
  const trace = { images: [], cards: [], text: [] }, actual = require('jspdf').jsPDF;
  function TracedPdf(options) {
    const pdf = new actual(options);
    for (const [method, kind] of [['addImage', 'images'], ['roundedRect', 'cards'], ['text', 'text']]) {
      const original = pdf[method];
      pdf[method] = function (...args) { trace[kind].push({ page: pdf.internal.getCurrentPageInfo().pageNumber, args }); return original.apply(pdf, args); };
    }
    return pdf;
  }
  const exports = {}, imports = { './ledEventReports': event, './ledPanelSummary': summary, jspdf: { jsPDF: TracedPdf }, 'jspdf-autotable': require('jspdf-autotable') };
  const source = fs.readFileSync(path.join(__dirname, '../lib/ledPanelSummaryPdf.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), AbortController });
  return { make: exports.makeLedPanelSummaryPdf, trace };
}
let photoPromise;
function fixturePhoto() {
  return photoPromise ??= sharp({ create: { width: 120, height: 80, channels: 3, background: '#991b1b' } }).jpeg().toBuffer()
    .then(bytes => ({ data: `data:image/jpeg;base64,${bytes.toString('base64')}`, width: 120, height: 80 }));
}
const content = result => result.pdf.internal.pages.flat().join('\n');
const textAt = (trace, value) => trace.text.find(({ args }) => Array.isArray(args[0]) ? args[0].includes(value) : args[0] === value);

test('PDF omits zero-count issues without changing unique affected quantities or saved data', async () => {
  const data = workspace(), before = JSON.stringify(data), { make } = moduleWithTrace();
  const result = await make(data, new AbortController().signal, async () => null), text = content(result);
  for (const label of ['Dead Pixels', 'Pixel Damage', 'IC Problem', '74', '14', '1', '70 sqm', '3.75 sqm']) assert.ok(text.includes(`(${label})`), label);
  for (const label of ['Housing Damage', 'Flight Case Damage']) assert.ok(!text.includes(label), label);
  assert.equal(JSON.stringify(data), before); assert.equal(result.fileName, 'DH-2026-0012-LED-report-2026-11-30.pdf');
});
test('all-zero report omits the empty issue table and photo section but keeps an explicit affected zero', async () => {
  const data = workspace(); data.report.fault_counts = {}; data.report.faulty_cabinets = 0; data.ledger = null;
  const { make, trace } = moduleWithTrace(), result = await make(data, new AbortController().signal, async () => null), text = content(result);
  assert.doesNotMatch(text, /Issue details|Dead Pixels|Report photos/); assert.match(text, /\(0 sqm\)/); assert.equal(trace.cards.length, 0); assert.equal(result.pdf.getNumberOfPages(), 1);
});
test('compact PDF header has company, separate creator, aligned dates and the complete model', async () => {
  const { make, trace } = moduleWithTrace(), result = await make(workspace(), new AbortController().signal, async () => null), text = content(result);
  for (const label of ['LED TEST REPORT', 'DH-2026-0012', 'Company name: Eventum', 'Created by: Warehouse User', 'Visio-Tek - P1.9 Indoor', 'Straight | 500mm X 500mm']) assert.ok(text.includes(label), label);
  assert.doesNotMatch(text, /DO NOT SHOW|Location:/);
  const dates = ['22 Nov 2026', '24 Nov 2026', '30 Nov 2026'].map(value => textAt(trace, value));
  assert.ok(dates.every(Boolean)); assert.ok(dates.every(item => item.args[2] === dates[0].args[2])); assert.ok(dates[0].args[1] < dates[1].args[1] && dates[1].args[1] < dates[2].args[1]);
  assert.ok(textAt(trace, '70 sqm').args[2] < 100, 'summary is kept near the top, not below a large header');
});
for (const [type, label] of [['warehouse_inspection', 'Warehouse Inspection'], ['handling_damage', 'Handling Damage'], ['transport_damage', 'Transport Damage']]) test(`${label} PDF has its own heading, manual title and testing date, not Local Event/Dry Hire labels`, async () => {
  const data = workspace(); Object.assign(data.report, { list_type: type, list_reference: 'LR-2026-123456789ABC', equipment_list_id: null, event_name: 'AIM', event_start_date: null, event_end_date: null, location: 'DO NOT SHOW' });
  const { make, trace } = moduleWithTrace(), result = await make(data, new AbortController().signal, async () => null), text = content(result);
  const drawnText = trace.text.map(item => Array.isArray(item.args[0]) ? item.args[0].join(' ') : item.args[0]).join(' ').replace(/\s/g, '');
  assert.ok(drawnText.includes(label.replace(/\s/g, ''))); assert.match(text, /Report title: AIM/); assert.match(text, /Testing date/); assert.match(text, /30 Nov 2026/);
  assert.doesNotMatch(text, /Company name|Event name|DO NOT SHOW|Pickup|Return Date|Setup|Dismantling|Local Event|Dry Hire/);
  assert.equal(result.fileName, 'LR-2026-123456789ABC-LED-report-2026-11-30.pdf'); assert.match(text, /70 sqm/); assert.match(text, /3.75 sqm/);
});
test('Local Event PDF retains event/location and setup/dismantling dates, with safe long-name wrapping', async () => {
  const data = workspace(); Object.assign(data.report, { list_type: 'local_event', list_reference: 'EV-2026-0039', event_name: 'DWTC Exhibition and Conference '.repeat(5), location: 'Dubai World Trade Centre, Exhibition Halls 1 and 2 '.repeat(4) });
  const { make, trace } = moduleWithTrace(), result = await make(data, new AbortController().signal, async () => null), text = content(result);
  assert.match(text, /DWTC Exhibition/); assert.match(text, /Dubai World Trade/); assert.match(text, /Setup Date/); assert.match(text, /Dismantling Date/); assert.doesNotMatch(text, /Pickup Date|Return Date|Company name:/);
  assert.ok(trace.text.filter(item => item.page === 1 && String(item.args[0]).includes('DWTC')).every(item => item.args[1] >= 14 && item.args[1] < 160));
});
for (const count of [1, 3, 19, 24]) test(`${count} report photos use a compact three-column grid, in source order without lost or cropped photos`, async () => {
  const data = workspace(); data.report.summary_photos = Array.from({ length: count }, (_, at) => `https://storage.test/photo-${at + 1}.jpg`);
  const { make, trace } = moduleWithTrace(), photo = await fixturePhoto();
  const result = await make(data, new AbortController().signal, async url => url === '/logo.png' ? null : photo);
  assert.equal(trace.images.length, count); assert.equal(trace.cards.length, count); assert.equal(result.missingPhotos, 0); assert.ok(result.pdf.getNumberOfPages() <= 2);
  for (let at = 0; at < count; at++) {
    const card = trace.cards[at], image = trace.images[at], [x, y, width, height] = card.args, [, , ix, iy, iw, ih] = image.args;
    assert.equal(image.page, card.page); assert.ok(x >= 14 && x + width <= 196.01 && y >= 32 && y + height <= 278.01);
    assert.ok(ix >= x && ix + iw <= x + width && iy >= y && iy + ih <= y + height - 5);
    assert.ok(iw <= width - 4 && ih <= 35); assert.ok(Math.abs(iw / ih - photo.width / photo.height) < .00001);
    const label = textAt(trace, `Photo ${at + 1}`); assert.ok(label); assert.equal(label.page, card.page);
    if (at % 3) { assert.equal(card.page, trace.cards[at - 1].page); assert.equal(y, trace.cards[at - 1].args[1]); assert.ok(x > trace.cards[at - 1].args[0]); }
  }
  const labels = trace.text.filter(item => /^Photo \d+$/.test(item.args[0])).map(item => item.args[0]);
  assert.deepEqual(labels, Array.from({ length: count }, (_, at) => `Photo ${at + 1}`));
  for (let page = 1; page <= result.pdf.getNumberOfPages(); page++) {
    assert.ok(trace.text.some(item => item.page === page && item.args[0] === `DH-2026-0012 | Page ${page} of ${result.pdf.getNumberOfPages()}`));
    if (page > 1) assert.ok(trace.text.some(item => item.page === page && item.args[0] === 'LED TEST REPORT' && item.args[2] < 27));
  }
});
test('portrait and landscape photos keep their full aspect ratio inside fixed-height cards', async () => {
  const data = workspace(); data.report.summary_photos = ['https://storage.test/portrait.jpg', 'https://storage.test/landscape.jpg'];
  const { make, trace } = moduleWithTrace(), photo = await fixturePhoto();
  await make(data, new AbortController().signal, async url => url === '/logo.png' ? null : { ...photo, width: url.includes('portrait') ? 600 : 1000, height: url.includes('portrait') ? 1000 : 400 });
  assert.equal(trace.cards[0].args[1], trace.cards[1].args[1]);
  assert.ok(Math.abs(trace.images[0].args[4] / trace.images[0].args[5] - .6) < .00001);
  assert.ok(Math.abs(trace.images[1].args[4] / trace.images[1].args[5] - 2.5) < .00001);
});
test('deduplicated old/new photos keep original numbering and report failures without empty grid cells', async () => {
  const data = workspace(), urls = ['https://storage.test/one.jpg', 'https://storage.test/missing.jpg', 'https://storage.test/three.jpg'];
  data.report.summary_photos = [...urls, urls[0]];
  data.previous_issues = [{ id: 'old', problem_type: 'dead_pixels', qty: 1, stock_quantity: 0, note: 'Preserved note', photo_data_list: [urls[2], 'https://storage.test/four.jpg'], photo_data: null }];
  const { make, trace } = moduleWithTrace(), photo = await fixturePhoto(), requested = [];
  const result = await make(data, new AbortController().signal, async url => { requested.push(url); if (url === '/logo.png') return null; if (url.includes('missing')) throw new Error('unavailable'); return photo; });
  assert.equal(result.missingPhotos, 1); assert.equal(requested.length, 5); assert.equal(trace.images.length, 3); assert.equal(trace.cards.length, 3);
  assert.deepEqual(trace.text.filter(item => /^Photo \d+$/.test(item.args[0])).map(item => item.args[0]), ['Photo 1', 'Photo 3', 'Photo 4']);
  assert.ok(trace.cards.every(card => card.args[1] === trace.cards[0].args[1])); assert.match(content(result), /Preserved note/);
});
test('notes, old positive issues and Repair/Tested history survive table pagination and repeated headers', async () => {
  const data = workspace(); data.report.summary_note = 'KEEP NOTE '.repeat(160);
  data.previous_issues = [{ problem_type: 'dead_pixels', qty: 2, note: 'KEEP OLD ISSUE' }, { problem_type: 'damaged_housing', qty: 0, note: '' }];
  data.repairs = Array.from({ length: 40 }, (_, at) => ({ quantity: 1, action: at % 2 ? 'tested' : 'repaired', actor_name: 'Warehouse User', created_at: '2026-12-01T09:00:00Z', note: `KEEP REPAIR ${at + 1}` }));
  const { make } = moduleWithTrace(), result = await make(data, new AbortController().signal, async () => null), text = content(result);
  assert.match(text, /KEEP NOTE/); assert.match(text, /KEEP OLD ISSUE/); assert.match(text, /KEEP REPAIR 40/); assert.match(text, /Repaired/); assert.match(text, /Tested/); assert.doesNotMatch(text, /damaged housing/);
  assert.ok(result.pdf.getNumberOfPages() > 1);
  for (const page of result.pdf.internal.pages.slice(1)) assert.match(page.join('\n'), /LED TEST REPORT/);
});
test('cancelling PDF photo loading cannot return a partial downloadable report', async () => {
  const data = workspace(); data.report.summary_photos = ['https://storage.test/one.jpg']; const controller = new AbortController(), { make } = moduleWithTrace();
  await assert.rejects(make(data, controller.signal, async () => { controller.abort(); return null; }), /PDF cancelled/);
});

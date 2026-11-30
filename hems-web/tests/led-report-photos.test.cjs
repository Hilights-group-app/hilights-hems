// Real compression/upload helper with deterministic browser codec and Storage stubs.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
function photos(options = {}) {
  const encoded = [], uploaded = [], revoked = [], decoded = [], exports = {};
  class TestImage {
    naturalWidth = options.width || 4000; naturalHeight = options.height || 3000;
    set src(value) { decoded.push(value); queueMicrotask(() => options.decodeError ? this.onerror() : this.onload()); }
  }
  const client = { storage: { from(bucket) { assert.equal(bucket, 'equipment-photos'); return {
    upload: async (...args) => { uploaded.push(args); return { error: options.storageError || null }; },
    getPublicUrl: key => ({ data: { publicUrl: 'https://storage.test/' + key } }),
  }; } } };
  const imports = { '@/lib/supabase/client': { createClient: () => client }, '@/lib/browserId': { createBrowserId: () => 'photo-id' } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/imageUploads.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => imports[name] ?? assert.fail(name), Image: TestImage, queueMicrotask,
      URL: { createObjectURL: () => 'blob:test-image', revokeObjectURL: value => revoked.push(value) },
      document: { createElement(name) { assert.equal(name, 'canvas'); return {
        width: 0, height: 0, getContext: () => options.noContext ? null : ({ drawImage() {} }),
        toBlob(done, type, quality) { const step = encoded.length; encoded.push({ type, quality, width: this.width, height: this.height }); const result = options.encode ? options.encode({ type, quality, step }) : { type, size: 100 * 1024 }; done(result); },
      }; } } });
  return { ...exports, encoded, uploaded, revoked, decoded };
}
const file = { type: 'image/jpeg', size: 12 * 1024 * 1024 };
test('LED photos are at most 1280px/120KiB and start at quality .62, never original full-size uploads', async () => {
  const app = photos(), url = await app.uploadEquipmentPhoto(file, 'led_report');
  assert.equal(app.encoded[0].quality, .62); assert.equal(app.encoded[0].width, 1280); assert.equal(app.encoded[0].height, 960);
  assert.match(url, /unit-reports\/thumbs\/photo-id.webp$/); assert.equal(app.uploaded.length, 1); assert.ok(app.uploaded[0][1].size <= 120 * 1024); assert.notEqual(app.uploaded[0][1], file);
  assert.equal(app.uploaded[0][2].contentType, 'image/webp'); assert.equal(app.uploaded[0][2].upsert, false); assert.deepEqual(app.revoked, ['blob:test-image']);
});
test('oversized encoding is progressively resized/reduced until it fits the strict byte limit', async () => {
  const app = photos({ encode: ({ type, step }) => ({ type, size: step === 0 ? 121 * 1024 : 120 * 1024 }) });
  const result = await app.compressEquipmentPhoto(file, 'led_report'); assert.equal(result.size, 120 * 1024); assert.equal(app.encoded.length, 2);
  assert.equal(app.encoded[1].width, 1024); assert.ok(app.encoded[1].quality < .62);
});
test('Safari unsupported WebP fallback is JPEG, stays small and uses a matching Storage extension', async () => {
  const app = photos({ encode: ({ type }) => ({ type: type === 'image/webp' ? 'image/png' : type, size: 90 * 1024 }) });
  assert.match(await app.uploadEquipmentPhoto(file, 'led_report'), /photo-id.jpg$/); assert.equal(app.encoded[1].type, 'image/jpeg'); assert.equal(app.uploaded[0][2].contentType, 'image/jpeg');
});
for (const [name, options] of [['oversized', { encode: ({ type }) => ({ type, size: 900 * 1024 }) }], ['codec failure', { encode: () => null }], ['missing canvas', { noContext: true }], ['decode failure', { decodeError: true }]]) test(`compression ${name} rejects instead of uploading original photo`, async () => {
  const app = photos(options); await assert.rejects(app.uploadEquipmentPhoto(file, 'led_report')); assert.equal(app.uploaded.length, 0); assert.deepEqual(app.revoked, ['blob:test-image']);
});
test('invalid/oversized source files are rejected before decoding or storage', async () => {
  const app = photos(); for (const bad of [{ type: 'text/plain', size: 100 }, { type: 'image/jpeg', size: 26 * 1024 * 1024 }]) await assert.rejects(app.uploadEquipmentPhoto(bad, 'led_report'), /smaller than 25 MB/);
  assert.equal(app.decoded.length, 0); assert.equal(app.uploaded.length, 0);
});
test('small images are not upscaled and unrelated report/item/avatar quality settings are unchanged', async () => {
  const small = photos({ width: 320, height: 200 }); await small.compressEquipmentPhoto(file, 'led_report'); assert.equal(small.encoded[0].width, 320);
  for (const [purpose, quality, side, bytes] of [['report', .8, 1280, 300 * 1024], ['item', .72, 260, 75 * 1024], ['avatar', .72, 256, 60 * 1024]]) {
    const app = photos({ encode: ({ type }) => ({ type, size: bytes }) }); const blob = await app.compressEquipmentPhoto(file, purpose); assert.equal(app.encoded.length, 1); assert.equal(app.encoded[0].quality, quality); assert.equal(app.encoded[0].width, side); assert.equal(blob.size, bytes);
  }
});
test('failed Storage writes are surfaced, without retries or original-photo fallback', async () => {
  const app = photos({ storageError: { message: 'Upload not permitted' } }); await assert.rejects(app.uploadEquipmentPhoto(file, 'led_report'), /Upload not permitted/); assert.equal(app.uploaded.length, 1);
});

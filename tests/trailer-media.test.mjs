import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/trailery/[file].js';

const file = 'mobil-804380734d8e.mp4';
const sample = new TextEncoder().encode('0123456789');
const mock = {
  head: async key => key === file && { size: sample.length, httpEtag: '"video"' },
  get: async (key, { range } = {}) => {
    assert.equal(key, file);
    const { offset = 0, length = sample.length } = range ?? {};
    return { body: sample.slice(offset, offset + length) };
  },
};
function request(headers = {}, method = 'GET', suffix = '', key = file) {
  return onRequest({
    request: new Request('https://amongthecity.com/trailery/' + key + suffix, { method, headers }),
    params: { file: key },
    env: { TRAILERS: mock },
  });
}

test('stream the public trailer inline or download it as a file', async () => {
  const full = await request();
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Content-Type'), 'video/mp4');
  assert.match(full.headers.get('Content-Disposition'), /^inline/);
  assert.equal(await full.text(), '0123456789');
  const head = await request({}, 'HEAD', '?stahnout');
  assert.equal(head.status, 200);
  assert.match(head.headers.get('Content-Disposition'), /^attachment; filename=".*\.mp4"$/);
  assert.equal(head.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(head.headers.get('Content-Length'), '10');
  assert.equal(head.body, null);
  assert.equal((await request({ 'If-None-Match': '"video"' })).status, 304);
});

test('probe, scrub, resume and handle requests outside the file', async () => {
  for (const [range, slice, expected] of [['0-1', '01', '0-1'], ['6-', '6789', '6-9'], ['-2', '89', '8-9'], ['7-99', '789', '7-9']]) {
    const response = await request({ Range: 'bytes=' + range });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('Content-Length'), String(slice.length));
    assert.equal(response.headers.get('Content-Range'), 'bytes ' + expected + '/10');
    assert.equal(await response.text(), slice);
  }
  for (const range of ['10-', '5-3', '-0']) {
    const response = await request({ Range: 'bytes=' + range });
    assert.equal(response.status, 416);
    assert.equal(response.headers.get('Content-Range'), 'bytes */10');
  }
  assert.equal((await request({ Range: 'bytes=3-', 'If-Range': '"old"' })).status, 200);
});

test('unknown keys and write methods cannot access the bucket', async () => {
  for (const key of ['unknown', 'IG-GTA.mp4', 'constructor', '../docs/file']) {
    assert.equal((await request({}, 'GET', '', key)).status, 404);
  }
  assert.equal((await request({}, 'PUT')).status, 405);
});

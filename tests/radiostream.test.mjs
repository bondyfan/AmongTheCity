import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RadioStream } from '../js/radiostream.js';

function audioClock() {
  const sources = [];
  return {
    currentTime: 3, state: 'running', sources,
    createGain() { return { disconnect() { this.detached = true; } }; },
    createBuffer(channels, n, rate) {
      return {
        duration: n / rate, channels,
        copyToChannel(data, i) {
          assert.equal(data.length, n);
          this[i] = data;
        },
      };
    },
    createBufferSource() {
      const node = {
        connect(out) { this.out = out; },
        start(at) { this.at = at; },
        stop() { this.stopped = true; },
        disconnect() { this.detached = true; },
      };
      sources.push(node);
      return node;
    },
  };
}

test('mobile receiver queues contiguous stereo audio, refills after underrun and stops queued sound', () => {
  const ctx = audioClock();
  const stream = new RadioStream(ctx);
  const events = [];
  stream.onplaying = () => events.push('playing');
  stream.onwaiting = () => events.push('waiting');
  const mono = { channelData: [new Float32Array(4000)], samplesDecoded: 4000, sampleRate: 8000 };
  assert.equal(stream.currentTime, 0);
  stream.schedule(mono);
  stream.schedule(mono);
  const [a, b] = ctx.sources;
  assert.ok(a.at > ctx.currentTime);
  assert.equal(a.buffer[0], a.buffer[1]);
  assert.equal(b.at, a.at + .5);
  assert.equal(b.out, stream.output);
  ctx.currentTime = 5;
  a.onended();
  b.onended();
  stream.schedule(mono);
  assert.ok(ctx.sources[2].at > ctx.currentTime);
  assert.deepEqual(events, ['playing', 'waiting', 'playing']);
  stream.close();
  assert.ok(ctx.sources[2].stopped && ctx.sources[2].detached);
  assert.ok(stream.output.detached && stream.controller.signal.aborted);
  assert.equal(stream.sources.size, 0);
});

test('phone decodes a real MP3 into the car mix only and aborts the radio on exit from range', async t => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'iPhone', maxTouchPoints: 5 } });
  t.after(() => nav ? Object.defineProperty(globalThis, 'navigator', nav) : delete globalThis.navigator);
  const { CarRadio, STATIONS } = await import('../js/carradio.js');
  const ctx = audioClock();
  const bytes = await readFile(new URL('../public/assets/loading/prvni-svetlo.mp3', import.meta.url));
  let request, opened;
  const connected = new Promise(resolve => { opened = resolve; });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    request = { url, ...opts };
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(bytes.subarray(0, 24576)));
        opts.signal.addEventListener('abort', () => controller.close(), { once: true });
      },
    }));
  });
  const receiver = new CarRadio(() => ({ ctx }), false, (_, stream) => ({
    input: stream.output,
    level(g) { if (g > 0) opened(); },
    dispose() {},
  }));
  t.after(() => receiver.stop(true));
  const car = { x: 0, z: 0 };
  receiver.enter(car, () => .9);
  assert.ok(receiver.media instanceof RadioStream);
  await connected;
  assert.equal(request.url, STATIONS[1].url);
  assert.equal(request.headers.Range, 'bytes=32768-');
  assert.equal(request.credentials, 'omit');
  assert.equal(receiver.status, 'live');
  assert.ok(ctx.sources.length > 0);
  assert.ok(ctx.sources.every(n => n.out === receiver.mix.input && n.buffer.duration > 0));
  receiver.frame(null, false, null, { x: 1000, z: 0 });
  assert.equal(receiver.status, 'parked');
  assert.ok(request.signal.aborted);
  assert.ok(ctx.sources.every(n => n.stopped && n.detached));
});

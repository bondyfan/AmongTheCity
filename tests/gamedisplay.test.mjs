import test from 'node:test';
import assert from 'node:assert/strict';
import { GameDisplay, AUTO_SCALE, gpuLabel } from '../js/gamedisplay.js';

function setup(mode = AUTO_SCALE) {
  const sizes = [];
  let queries = 0, hidden = true, t = 10;
  const meter = {
    classList: { contains: () => hidden, add() { hidden = true; }, remove() { hidden = false; } },
    append(text) { this.name = text; },
  };
  const display = new GameDisplay({
    domElement: { style: {}, addEventListener() {} },
    setDrawingBufferSize(w, h, ratio) {
      this.domElement.width = Math.floor(w * ratio);
      this.domElement.height = Math.floor(h * ratio);
      sizes.push(ratio);
    },
    getPixelRatio() { return sizes.at(-1); },
    getContext() { queries++; return { getExtension: () => null }; },
  }, meter);
  display.resize(2560, 1440, 1.5, mode);
  display.frame(t, false);
  return {
    display, meter, sizes,
    get hidden() { return hidden; },
    get queries() { return queries; },
    run(ms, count, show = false) {
      for (let i = 0; i < count; i++) display.frame(t += ms, show);
    },
  };
}

test('rate uses elapsed rAF time, discards hidden samples, and reports the 99th percentile', () => {
  const s = setup(1);
  for (let i = 0; i < 60; i++) { s.run(10, 1); s.run(40, 1); }
  assert.equal(s.display.fps, 40);
  assert.equal(s.display.frameMs, 25);
  assert.equal(s.queries, 0);
  s.run(40, 1, true);
  assert.match(s.meter.innerHTML, /1% low 25/);
  assert.match(s.meter.innerHTML, /2560×1440/);
  assert.equal(s.meter.name, 'GPU nezjištěna');
  assert.equal(s.hidden, false);
  s.display.frame('interval', true);
  assert.equal(s.hidden, true);
  s.run(1000/60, 120, true);
  assert.equal(s.display.fps, 60);
  assert.equal(s.queries, 1);
});

test('switching renderers resets measurements and shows the active API and its adapter', () => {
  const s = setup(1);
  s.run(20, 125, true);
  assert.match(s.meter.innerHTML, /WebGL/);
  assert.equal(s.display.fps, 50);
  s.display.setApi('webgpu', 'test adapter');
  assert.equal(s.hidden, true);
  assert.equal(s.display.fps, 0);
  s.run(40, 10, true);
  assert.equal(s.display.fps, 25);
  assert.match(s.meter.innerHTML, /WebGPU/);
  assert.doesNotMatch(s.meter.innerHTML, /1% low/);
  assert.equal(s.meter.name, 'test adapter');
  s.display.setApi('webgl', null);
  s.run(20, 10, true);
  assert.match(s.meter.innerHTML, /WebGL/);
  assert.equal(s.meter.name, 'GPU nezjištěna');
  assert.equal(s.display.fps, 50);
  assert.deepEqual(s.sizes, [1]);
});

test('fixed profiles survive pressure, prefer the current display DPR only on native', () => {
  for (const [mode, ratio] of [[.75, .75], [1, 1], [2, 1.5]]) {
    const s = setup(mode);
    s.run(38, 300);
    s.display.resize(2560, 1440, 1.5, mode);
    assert.deepEqual(s.sizes, [ratio]);
    s.display.resize(2560, 1440, 3, mode);
    assert.deepEqual(s.sizes, mode === 2 ? [ratio, 2] : [ratio]);
  }
});

test('auto preserves sharpness during a sporadic hitch and an unchanged 30 FPS cap', () => {
  const s = setup();
  s.run(16.7, 100);
  s.run(200, 1);
  s.run(16.7, 120);
  assert.deepEqual(s.sizes, [1]);
  s.run(1000/30, 1200);
  assert.deepEqual(s.sizes, [1, .875, 1]);
});

test('auto retains a faster buffer, tries higher quality on recovery, and backs off after a miss', () => {
  const s = setup();
  s.run(1000/30, 179);
  assert.deepEqual(s.sizes, [1]);
  s.run(1000/30, 1);
  s.run(1000/45, 205, true);
  assert.deepEqual(s.sizes, [1, .875]);
  assert.match(s.meter.innerHTML, /2240×1260 · auto 87,5 %/);
  s.run(1000/60, 960);
  assert.equal(s.sizes.at(-1), 1);
  s.run(1000/32, 240);
  s.run(1000/60, 600);
  assert.deepEqual(s.sizes, [1, .875, 1, .875]);
  s.display.resize(2560, 1440, 1.5, 1);
  s.run(50, 300);
  assert.equal(s.sizes.at(-1), 1);
});

test('GPU fallback and compact labels for common WebGL renderers', () => {
  const label = name => gpuLabel({ getExtension: () => ({}), getParameter: () => name });
  assert.equal(label('ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Laptop GPU (0x00002717) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'NVIDIA GeForce RTX 4090 Laptop GPU');
  assert.equal(label('ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)'), 'Apple M1 Pro');
  assert.equal(gpuLabel({ getExtension() { throw new Error('redacted'); } }), 'GPU nezjištěna');
});

test('auto detects gains even when both rates are below 16 FPS', () => {
  const s = setup();
  s.run(100, 60);
  s.run(70, 60);
  assert.deepEqual(s.sizes, [1, .875]);
});

import assert from 'node:assert/strict';

// Use an already running Vite game page with post effects enabled. Exercise
// the actual GPU passes with controlled maps without changing the live lights.
export async function checkNightBounce(page) {
  const result = await page.evaluate(async () => {
    const T = await import('/libs/three.module.js');
    const { NightBounce } = await import('/js/night-bounce.js');
    const { renderer, postfx } = window.__atc;
    const previous = renderer.getRenderTarget(), material = postfx.quad.material;
    const size = 256;
    function map() {
      const t = new T.DataTexture(new Float32Array(size * size * 4),
        size, size, T.RGBAFormat, T.FloatType);
      t.needsUpdate = true;
      return t;
    }
    const lamp = map(), beam = map(), cover = map();
    const patch = new T.Vector4(0, 0, 1 / size, 0);
    const uniforms = {
      tLamp: { value: lamp }, tBeam: { value: beam }, uCover: { value: cover },
      uCoverArea: { value: patch }, uLampMap: { value: patch },
      uBeamMap: { value: new T.Vector3(0, 0, 1 / size) },
      uLampShape: { value: new T.Vector4(.6, 1.3, 8.5, .5) },
      uNightBounce: { value: new T.Vector4() }, tNightBounce: { value: null },
    };
    const field = new NightBounce({ compositeMat: { vertexShader: material.vertexShader, uniforms } });
    const draw = () => field.draw(postfx, { x: 0, z: 0 }, 1);
    const pixel = (x, y) => 4 * ((y + size / 2) * size + x + size / 2);
    const read = (x, z) => {
      const data = new Uint16Array(4), mid = field.rt.width / 2;
      renderer.readRenderTargetPixels(field.rt, mid + x, mid + z, 1, 1, data);
      return Array.from(data, T.DataUtils.fromHalfFloat);
    };
    try {
      for (let x = -3; x < 3; x++) for (let z = -3; z < 3; z++) {
        lamp.image.data.set([1, .5, .2, 35], pixel(x, z));
      }
      draw();
      const centre = read(0, 0), near = read(7, 0), far = read(16, 0), dark = read(40, 0);
      // Intersect both axes beyond the emitter. Neither axis may skip a wall.
      for (let i = -70; i < 70; i++) for (let j = 5; j < 8; j++) {
        cover.image.data[pixel(i, j)] = cover.image.data[pixel(j, i)] = .1;
      }
      cover.needsUpdate = true;
      draw();
      const behindX = read(7, 0), behindZ = read(0, 7), front = read(-7, 0);
      lamp.image.data.fill(0);
      lamp.needsUpdate = true;
      draw();
      const off = read(0, 0);
      beam.image.data.set([.7, .8, 1, 30], pixel(0, 0));
      beam.needsUpdate = true;
      draw();
      return { centre, near, far, dark, behindX, behindZ, front, off, beam: read(-4, 0) };
    } finally {
      renderer.setRenderTarget(previous);
      postfx.quad.material = material;
      field.dispose();
      for (const texture of [lamp, beam, cover]) texture.dispose();
    }
  });
  const { centre, near, far, dark, behindX, behindZ, front, off, beam } = result;
  assert.ok(centre[0] > near[0] && near[0] > far[0] && far[0] > 0);
  assert.ok(front[0] > front[1] && front[1] > front[2]);
  assert.ok(beam[2] > beam[0] && beam[0] > 0);
  const elevation = ([r,g,b,a]) => a / (.25 * r + .5 * g + .25 * b);
  assert.ok(Math.abs(elevation(far) - 3) < .02 && Math.abs(elevation(beam) + 2) < .02);
  for (const value of [dark, behindX, behindZ, off]) assert.deepEqual(value, [0,0,0,0]);
  return result;
}

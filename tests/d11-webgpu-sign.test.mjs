import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { motorwayDecoMaterial, setMotorwayAtlasScale } = await import('../js/mwatlas.js');
const { motorwayFaces, plannedMotorwaySigns } = await import('../js/mwsigns.js');
const { mwUV } = await import('../js/mwfaces.js');
const { MwDecoSink, motorwaySignsInto } = await import('../js/mwsignmesh.js');
const { Textures } = await import('../js/webgpu/textures.js');

test('D11 km 34.223 keeps exit 35 and its 500 m plate across both mesh tiers', () => {
  const key = '-416,-83';
  const sign = plannedMotorwaySigns(key).find(it => it.cw === 'E' && it.km === 34.223);
  assert.equal(sign.f, 'X|35|Pečky;Nymburk;Poděbrady|II/329');
  assert.equal(motorwayFaces().get(sign.sub.f).text, '500 m');
  for (const shell of [true, false]) {
    const sink = new Proxy({}, { get: () => () => {} });
    const deco = new MwDecoSink();
    motorwaySignsInto(sink, deco, key, { heightAt: () => 191.5 }, shell);
    for (const name of [sign.f, sign.sub.f]) {
      const [u,v] = mwUV(name);
      const index = deco.uv.findIndex((s,i) => !(i % 12) && s === u && deco.uv[i+1] === v);
      assert.ok(index >= 0);
      assert.ok(Math.abs(deco.pos[index/2*3]-sign.ox) < .3);
    }
  }
});

test('WebGPU uploads a painted motorway atlas on first use and after a size change', t => {
  const saved = globalThis.document;
  t.after(() => { if (saved) globalThis.document = saved; else delete globalThis.document; });
  const labels = new Set(), copies = [];
  const ctx = new Proxy({
    fillText: s => labels.add(s), measureText: s => ({width:String(s).length*8}),
  }, { get: (o,k) => o[k] ?? (() => {}) });
  globalThis.document = {createElement: () => ({ getContext: () => ctx })};
  const m = motorwayDecoMaterial();
  assert.equal(m.userData.atlas.painted, false);
  assert.equal(m.map, m.emissiveMap);
  const rec = {}, cache = { get: () => rec };
  const gpu = Object.assign(Object.create(Textures.prototype), {
    create: (width,height) => ({width,height,destroy(){}}), group: () => ({}), mips: {generate(){}},
    device: {limits:{maxTextureDimension2D:8192},queue:{copyExternalImageToTexture:({source})=>{
      copies.push([source.width,m.userData.atlas.painted,...['Pečky','Nymburk','Poděbrady','500 m'].map(s=>labels.has(s))]);
    }}},
  });
  for (const scale of [.5,1,.5]) {
    labels.clear();
    setMotorwayAtlasScale(m,scale);
    const group = gpu.surface(cache,m.map,m.emissiveMap);
    assert.ok(group);
    assert.equal(gpu.surface(cache,m.map,m.emissiveMap),group);
    assert.equal(rec.version,m.map.version);
    assert.deepEqual(copies.at(-1),[2048*scale,true,true,true,true,true]);
  }
  assert.equal(copies.length,3);
});

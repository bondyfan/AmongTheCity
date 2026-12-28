import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { motionTemplate, moveDetail } = await import('../js/characters/hg-motion.js');
const { loadHG } = await import('../js/characters/hg.js');
const { streetClothes } = await import('../js/characters/street-clothes.js');
const { clearPeople } = await import('../js/characters/avatars.js');
const root = new URL('../public/assets/people/', import.meta.url);
const read = file => readFile(new URL(file, root));

test('HG street clothes keep one cut across distances without changing a player or shared material', () => {
  const garment = Array(32).fill(0);
  const av = {meta: {hg:true}, material:{userData:{garment}}};
  const choices = new Set();
  for (let seed=0; seed<100; seed++) {
    const look = {street:true,seed};
    const cut = streetClothes(av,look);
    assert.equal(cut,streetClothes(av,{ ...look, avatar:'hg_owen',height:1.75 }));
    choices.add(cut);
    if (cut) {
      assert.equal(cut[4],-1);
      assert.ok(cut.slice(16,19).every(v=>v>0));
    }
    for (const extra of [{street:false},{uid:'player'},{worn:1},{role:'medic'},{crowd:'group'}])
      assert.equal(streetClothes(av,{...look,...extra}),null);
  }
  assert.equal(choices.size,8);
  assert.ok(garment.every(v=>v===0));
});

test('HG motion matches every game mesh and preserves the gameplay skeleton', async t => {
  t.mock.method(globalThis, 'fetch', async file => new Response(await read(file)));
  t.after(() => clearPeople());
  const bank = JSON.parse(await read('hg/manifest.json'));
  const dresses = [];
  for (const e of bank.avatars) {
    const av = await loadHG('', e, new THREE.Texture(), false);
    av.hiUsers = 1;
    av.selectDetail(1, av.geometry);
    await Promise.all([av.detailWait,av.streetWait]);
    const base = av.nearGeometry;
    const garments = new Map();
    for (const g of [base,av.streetGeometry ?? av.geometry,av.farGeometry]) {
      const {uv,feature} = g.attributes;
      assert.ok(feature.array.includes(0),e.id);
      for (let i=0; i<feature.count; i++) {
        const f = feature.getX(i);
        if (f > 0) continue;
        const cell = Math.floor(uv.getX(i)*8) + 8*Math.floor(uv.getY(i)*4);
        if (garments.has(cell)) assert.equal(f,garments.get(cell),e.id+' '+cell);
        else garments.set(cell,f);
      }
    }
    if (e.id !== 'hg_tara' && !e.dress) assert.ok([...garments.values()].includes(-1),e.id);
    const buf = gunzipSync(await read('hg-motion/' + e.id + '.bin'));
    const tpl = motionTemplate(base, buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength));
    if (tpl.dress) dresses.push(e.id);
    assert.equal(tpl.geometry.attributes.position,base.attributes.position);
    assert.notEqual(tpl.geometry.attributes.skinIndex,base.attributes.skinIndex);
    const ids = tpl.geometry.attributes.skinIndex.array;
    assert.ok(ids.includes(av.jaw), e.id);
    assert.ok(ids.some(i=>i>=53 && i<77) && ids.some(i=>i>=77 && i<197));
    assert.equal(ids.some(i=>i>=197),tpl.dress);
    const original = av.rest.slice();
    const out = { bones:new Float32Array(tpl.n*16), mood:new Float32Array(6), at:-1 };
    const st = {seed:421, phase:.23, kind:'move', mouth:.43, v:1.6};
    for (let i=0; i<61; i++) moveDetail(out,tpl,av.rest,st,i*.05,i/30,.6,3);
    assert.ok(out.bones.every(Number.isFinite));
    assert.deepEqual(av.rest,original);
    assert.deepEqual(out.bones.slice(0,original.length),original);
    assert.ok(Math.abs(out.bones[55*16+12]-original[5*16+12])>1e-6);
    assert.ok(out.bones.slice(77*16,197*16).some((v,i)=>Math.abs(v-original[5*16+i%16])>.0001));
    if (tpl.dress) assert.ok(Math.abs(out.bones[213*16+12]-original[11*16+12])>.0001);
    moveDetail(out,tpl,av.rest,st,3,200,.6,3);
    assert.equal(out.amount,0);
    assert.deepEqual(out.bones.slice(55*16,56*16),original.slice(5*16,6*16));
    tpl.geometry.dispose();
    av.disposeDetail();
  }
  const added = bank.avatars.filter(e=>e.dress).map(e=>e.id);
  assert.ok(added.length >= 4);
  assert.deepEqual(dresses.sort(), ['hg_maya','hg_tara',...added].sort());
});

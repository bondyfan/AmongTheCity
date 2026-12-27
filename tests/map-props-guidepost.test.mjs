import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from './three-alias.mjs';
import { labelLines } from '../js/map-props/guidepost/lettering.js';

// Expose the game's private TriSink only in this test process.
const meshURL = new URL('../js/meshes.js', import.meta.url).href;
const hooks = registerHooks({
  resolve,
  load(url, context, next) {
    const result = next(url, context);
    if (url === meshURL) result.source += '\nexport { TriSink, rnd };';
    return result;
  },
});
test.after(() => hooks.deregister());
const { TriSink, standingOn, rnd } = await import(meshURL);
const { Color, Mesh, Raycaster, Vector3 } = await import('three');
const { SURF } = await import('../js/surfaces.js');
const { draw } = await import('../js/map-props/guidepost.js');
const { site } = await import('../js/map-props/guidepost/site.js');
const { mapDraw } = await import('../js/map-props/registry.js');
const { loadCity, chunkKey } = await import('../js/geo.js');
const { furnitureInto, propFacing } = await import('../js/furniture.js');
const { chunkSpec, applySpec, withJunctions } = await import('../js/chunkspec.js');
const { Terrain } = await import('../js/terrain.js');
const { fetchGrid } = await import('../js/mapgrid.js');

const randomAt = (x,z,i) => rnd(Math.abs(Math.round(x*7+z*13)) + i*9176, i);
const col = hex => new Color(hex).toArray();
const flat = { heightAt: () => 220 };
const path = (p, t = 'path') => ({ p, t, w: 1.5, d: 0 });
const node = (x,z,meta) => ({ k:'guidepost', p:[[x,z]], meta });
const main = path([[-15,0],[15,0]]);
const fork = path([[0,0],[0,-12]]);

function emit(cell, f, ground = flat) {
  const [x,z] = f.p[0], sink = new TriSink();
  draw(sink,x,ground.heightAt(x,z),z,propFacing(cell,f),col,null,
    i=>randomAt(x,z,i),false,f,cell,ground);
  assert.deepEqual(sink.fixed, []);
  assert.equal(sink.layer, SURF.concrete);
  return sink;
}

function geometry(sink) {
  assert.ok(sink.pos.length && sink.pos.length/9 < 900);
  assert.ok(sink.pos.every(Number.isFinite));
  assert.ok(sink.col.every(v => v>=0 && v<=1));
  assert.equal(sink.pos.length, sink.col.length);
  const geo = sink.geo(), pos = geo.attributes.position.array;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (let i=0; i<pos.length; i+=9) {
    a.fromArray(pos,i); b.fromArray(pos,i+3); c.fromArray(pos,i+6);
    n.fromArray(sink.nrm,i);
    assert.ok(Math.abs(n.length()-1)<1e-6);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(n)>0, 'nonzero, consistent Float32 winding at '+i/9);
  }
  geo.dispose();
}

test('only actual outgoing trail arms, including dead ends, bends and repeated ways', () => {
  const f = node(.6,1.6);
  const directions = roads => site(.6,220,1.6,0,f,{roads},flat).arms
    .map(a=>Math.round(a*180/Math.PI+360)%360).sort((a,b)=>a-b);
  assert.deepEqual(directions([main,fork,structuredClone(fork)]),[0,90,180]);
  // Closest to the spur this time. The through path has no vertex at the T.
  assert.equal(site(1.3,220,-1.7,0,node(1.3,-1.7),{roads:[main,fork]},flat).arms.length,3);
  assert.equal(directions([path([[0,0],[0,0],[0,-4],[2,-9]])]).length,1);
  assert.deepEqual(directions([fork]),[90]);
  assert.deepEqual(directions([main,{...fork,br:1},path([[0,3.5],[15,3.5]])]),[0,180]);
  assert.deepEqual(directions([main,path([[0,3],[15,3]])]),[0]);
  assert.deepEqual(directions([{...main,t:'primary',d:1}, {...fork,tun:1}]),[]);
  assert.deepEqual(directions([]),[]);
  const road = { ...main, t:'primary', d:1, w:4 };
  const across = path([[-10,-3],[10,-3]]);
  assert.deepEqual(site(0,220,3,0,f,{roads:[road,across]},flat).arms,[]);
});

test('junction moves to a free shoulder, follows the ground and respects mapped facing', () => {
  const terrain = {heightAt:(x,z)=>220 + .15*x - .1*z};
  const f = node(0,0), tree = {p:[[1.3,1.3]]};
  const cell = {roads:[main,fork],furniture:[f],trees:[tree]};
  const before = structuredClone(cell);
  const p = site(0,220,0,0,f,cell,terrain);
  assert.ok(Math.abs(p.z) >= main.w/2+.34 && Math.hypot(p.x,p.z) <= 3.6);
  assert.ok(Math.hypot(p.x-1.3,p.z-1.3) >= 1.1);
  assert.equal(p.y, terrain.heightAt(p.x,p.z));
  assert.ok(Math.cos(p.h)*p.z < 0);
  const sink = emit(cell,f,terrain);
  assert.ok(Math.abs(Math.min(...sink.pos.filter((v,i)=>i%3===1))-p.y+.16)<1e-6);
  const tips = sink.pos.filter((v,i)=>i%3===1 &&
    Math.hypot(sink.pos[i-1]-p.x,sink.pos[i+1]-p.z)>.65);
  const uphill = Math.max(...p.arms.map(a=>terrain.heightAt(p.x+.66*Math.cos(a),p.z-.66*Math.sin(a))));
  assert.ok(tips.length && Math.min(...tips)>uphill+2.08);
  assert.deepEqual(cell,before);
  f.a = 90;
  const faced = site(0,220,0,Math.PI/2,f,cell,terrain);
  assert.equal(faced.h,Math.PI/2);
  assert.deepEqual(faced.arms,p.arms);
  for (const layer of ['buildings','water']) {
    const block = {o:[[-6,-6],[6,-6],[6,6],[-6,6]]};
    assert.equal(emit({[layer]:[block]},f).pos.length,0);
  }
  assert.equal(emit({roads:[{...main,w:9,t:'primary',d:1}]},f).pos.length,0);
  assert.equal(emit(cell,f,{heightAt:(x,z)=>x||z?225:220}).pos.length,0);
});

test('named plaque, Czech accents, reference and anonymous information symbol', () => {
  assert.notDeepEqual(labelLines({name:'Úzké'}),labelLines({name:'Uzke'}));
  assert.deepEqual(labelLines({name:'Ra\u0301by'}),labelLines({name:'Ráby'}));
  assert.equal(labelLines({name:'Pardubice zámek'}).length,2);
  assert.deepEqual(labelLines({name:'A'.repeat(60),ref:'PA123'}),labelLines({ref:'PA123'}));
  assert.deepEqual(labelLines({operator:'KČT',direction:'90'}),[]);
  assert.deepEqual(labelLines(),[]);
  const f = node(0,2);
  const sink = emit({},f);
  geometry(sink);
  assert.deepEqual(emit({},structuredClone(f)),sink);
  for (const hex of [0xc52921,0x1261b8,0x188342,0xf6b700]) {
    const [r,g,b] = col(hex);
    assert.ok(sink.col.some((v,i)=>i%3===0 && v===r && sink.col[i+1]===g && sink.col[i+2]===b));
  }
});

test('both enamel faces are visible from outside, with headroom below the blade', () => {
  const f = node(0,2,{name:'Úzké',material:'wood'});
  const sink = emit({roads:[main]},f);
  geometry(sink);
  const mesh = new Mesh(sink.geo());
  for (const [i,x] of [-.34,.34].entries()) for (const side of [-1,1]) {
    const y = 220 + 2.16 + i*.19 + randomAt(0,2,4)*.06;
    const hit = height => new Raycaster(new Vector3(x,height,2+side),new Vector3(0,0,-side))
      .intersectObject(mesh)[0];
    assert.ok(Math.abs(hit(y+.035).point.z-2-side*.018)<.0001);
    assert.equal(hit(222),undefined);
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('Float32 geometry remains finite at the station, Prague and the eastern edge', () => {
  for (const [x,z] of [[0,0],[-95013.55,1234.5],[141111.1,100188.881]]) {
    for (const angle of [0,17,45,73,90,127,164,215]) {
      const h = angle*Math.PI/180, c = Math.cos(h), s = Math.sin(h);
      const f = {...node(x,z,{name:'Můstek, Křižovatka',material:'metal'}), a:angle};
      const trail = path([-10,10].map(t=>[x+t*c+2*s,z-t*s+2*c]));
      geometry(emit({roads:[trail]},f));
    }
  }
});

test('real Pardubice supplement reaches furniture and survives the worker input round trip', async t => {
  const root = 'data/regions/cz/';
  const file = path => readFileSync(new URL('../public/'+path,import.meta.url));
  const manifest = JSON.parse(file(root+'manifest.json'));
  manifest.tiles = manifest.tiles.filter(t=>t.tx===0 && t.tz===-1);
  t.mock.method(globalThis,'fetch',async path=>new Response(
    path===root+'manifest.json' ? JSON.stringify(manifest) : file(path)));
  const city = await loadCity(root+'manifest.json');
  await city.mapPropsReady;
  await city.ensureTiles(3000,-3800);
  const terrain = new Terrain();
  terrain.grids.set('0,-1',new Int16Array(await fetchGrid(root,'terrain',0,-1,terrain.n)));
  assert.equal(mapDraw.guidepost,draw);
  const records = city.tileAt(0,-1).res.furniture.filter(f=>f.k==='guidepost');
  const f = records.find(f=>f.source==='n4724247606');
  assert.equal(f.meta.name,'Pardubice');
  const [x,z] = f.p[0], key = chunkKey(x,z);
  const cell = city.chunkIndex.get(key);
  assert.ok(cell.furniture.includes(f));
  const [cx,cz] = key.split(',').map(Number);
  const { spec } = chunkSpec({city,terrain,mats:{}},cx,cz,'full',null);
  const posted = applySpec(structuredClone(spec),{});
  const field = standingOn(cell,key,terrain);
  const p = site(x,field.heightAt(x,z),z,propFacing(cell,f),f,cell,field);
  assert.ok(p.y>210 && p.y<230 && p.arms.length>=2);
  const sink = emit(cell,f,field);
  geometry(sink);
  const worker = withJunctions(posted.junctions,posted.clusters,()=>{
    const c = posted.city.chunkIndex.get(key);
    return emit(c,c.furniture.find(row=>row.source===f.source),standingOn(c,key,posted.mats.terrain));
  });
  assert.deepEqual(worker,sink);
  const batch = c => {
    const out = new TriSink();
    furnitureInto(out,c,key,field,col,randomAt,chunkKey,null);
    assert.deepEqual(out.fixed,[0,out.pos.length]);
    return out.pos.length;
  };
  assert.equal(batch(cell)-batch({...cell,furniture:cell.furniture.filter(o=>o!==f)}),sink.pos.length);
  t.diagnostic([f.meta.name,x,z,p.y.toFixed(2)+' m',p.arms.length+' arms',sink.pos.length/9+' triangles'].join(' '));
});

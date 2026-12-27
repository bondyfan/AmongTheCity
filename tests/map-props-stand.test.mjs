import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolve } from './three-alias.mjs';

// Expose the private production sink and seed only to this test process.
const meshes = new URL('../js/meshes.js', import.meta.url).href;
const hooks = registerHooks({
  resolve,
  load(url, context, next) {
    const module = next(url, context);
    if (url === meshes) module.source += '\nexport { TriSink, rnd };';
    return module;
  },
});
const { TriSink, rnd, standingOn } = await import(meshes);
const { Color, Mesh, Raycaster, Vector3 } = await import('three');
const { draw } = await import('../js/map-props/stand.js');
const { standSite } = await import('../js/map-props/stand/site.js');
const { loadCity, chunkKey } = await import('../js/geo.js');
const { furnitureInto } = await import('../js/furniture.js');
const { mapDraw } = await import('../js/map-props/registry.js');
const { Terrain } = await import('../js/terrain.js');
const { fetchGrid } = await import('../js/mapgrid.js');
const col = hex => new Color(hex).toArray();
const randomAt = (x,z,i) => rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
const fixed = i => i === 0 ? .9 : .5;
const flat = { heightAt: () => 220 };

function model(choice, terrain=flat, h=0) {
  const sink = new TriSink();
  const f = { k:'stand', p:[[0,0]], a:h*180/Math.PI };
  draw(sink,0,220,0,h,col,null,i=>i ? .5 : choice,false,f,{ furniture:[f] },terrain);
  return sink;
}

test('four reproducible silhouettes, closed timbers, outward unit normals and bounded triangle cost', () => {
  const sizes = new Set();
  for (const choice of [.1,.3,.5,.9]) {
    const sink = model(choice);
    assert.deepEqual(sink,model(choice));
    const { pos, nrm, col, fixed } = sink;
    assert.equal(fixed.length,0);
    assert.ok(pos.length > 0 && pos.length/9 < 1500);
    sizes.add(pos.length);
    assert.ok(col.length === pos.length && col.every(v=>v>0 && v<1));
    assert.equal(pos.length%108,0);
    for (let k=0; k<pos.length; k+=108) {
      const center = new Vector3();
      for (let i=k; i<k+108; i+=3) center.add(new Vector3().fromArray(pos,i));
      center.divideScalar(36);
      for (let i=k; i<k+108; i+=9) {
        const n = new Vector3().fromArray(nrm,i);
        assert.ok(Math.abs(n.length()-1)<1e-8);
        assert.ok(n.dot(new Vector3().fromArray(pos,i).sub(center))>.005);
      }
    }
  }
  assert.equal(sizes.size,4);
});

test('surveyed height is the total, including the roof, with numbers in metres or Czech decimals', () => {
  for (const [height,expected] of [['3,25 m',3.25],['5 m',5],['6',6]]) {
    const sink = new TriSink();
    const f = { k:'stand', p:[[0,0]], a:0, meta:{height} };
    draw(sink,0,220,0,0,col,null,fixed,false,f,{},flat);
    const ys = sink.pos.filter((v,i)=>i%3===1);
    assert.ok(Math.abs(Math.max(...ys)-220-expected)<.01);
  }
});

test('all four feet and both ladder stiles follow local terrain while the deck stays level', () => {
  const contacts = [];
  const ground = (x,z) => 220+.34*x-.23*z+.07*x*z;
  const { pos } = model(.9,{ heightAt(x,z) {
    contacts.push([x,z]); return ground(x,z);
  }},1.2);
  assert.equal(contacts.length,6);
  for (const [x,z] of contacts) {
    let lowest = Infinity;
    for (let i=0; i<pos.length; i+=3) {
      if (Math.hypot(pos[i]-x,pos[i+2]-z)<.14) lowest = Math.min(lowest,pos[i+1]);
    }
    assert.ok(ground(x,z)-lowest >= .15 && ground(x,z)-lowest < .23);
  }
  const level = 220+2.25+3*.21+.5*.81;
  assert.ok(pos.filter((v,i)=>i%3===1 && Math.abs(v-level)<1e-6).length>=48);
  assert.equal(model(.9,{ heightAt:x=>220+6*x }).pos.length,0);
});

test('front slit, free rear access, independent seat and two roof profiles', () => {
  for (const [style,choice] of [.1,.3,.5,.9].entries()) {
    const mesh = new Mesh(model(choice).geo());
    const deck = 220+2.25+style*.21+.5*.81;
    const hit = (u,y,v,dir) => new Raycaster(new Vector3(u,deck+y,v),new Vector3(...dir))
      .intersectObject(mesh)[0]?.point;
    const up = hit(0,1.15,0,[0,1,0]);
    assert.equal(!!up,style>=2);
    if (style===3) {
      assert.ok(hit(-.35,1.14,2,[0,0,-1]).z<-.5);
      for (const y of [.7,1.52]) assert.ok(hit(-.35,y,2,[0,0,-1]).z>.6);
      assert.ok(up.y>deck+2);
    }
    assert.ok(hit(.35,.68,-2,[0,0,1])?.z>0, 'ladder bay opens through to the front rail');
    assert.ok(Math.abs(hit(-.35,1.1,-.28,[0,-1,0]).y-deck-.478)<.001);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test('mapped bearing, woodland edge, obstacle clearance and rejection of blocked sites', () => {
  const ring = [[-8,-9],[8,-9],[8,-2],[-8,-2]];
  const wood = { green:[{t:'wood',o:ring}] };
  assert.equal(standSite({},wood,0,0,1,fixed).h,0);
  assert.equal(standSite({a:90},wood,0,0,Math.PI/2,fixed).h,Math.PI/2);
  assert.equal(standSite({axis:1},wood,0,0,1,fixed).h,1);
  const path = { roads:[{p:[[-8,2],[8,2]],w:1.6,t:'footway'}] };
  const shifted = standSite({},path,0,0,0,fixed);
  assert.ok(shifted.z<=-1 && Math.hypot(shifted.x,shifted.z)<=2);
  assert.equal(standSite({},path,0,2,0,fixed),undefined);
  for (const key of ['water','buildings','paved'])
    assert.equal(standSite({},{[key]:[{o:ring}]},0,-5,0,fixed),undefined);
  assert.equal(standSite({},{trees:[{p:[[0,0]]}]},0,0,0,fixed),undefined);
});

test('Pardubice OSM stands stream into real cells and emit absolute geometry exactly once', async t => {
  const root = 'data/regions/cz/';
  const file = path => readFileSync(new URL('../public/'+path,import.meta.url));
  const manifest = JSON.parse(file(root+'manifest.json'));
  manifest.tiles = manifest.tiles.filter(t=>t.tx===-1 && t.tz===-1);
  t.mock.method(globalThis,'fetch',async path=>new Response(
    path===root+'manifest.json' ? JSON.stringify(manifest) : file(path)));
  const city = await loadCity(root+'manifest.json');
  await city.mapPropsReady;
  await city.ensureTiles(-2384,-1915,50);
  assert.equal(mapDraw.stand,draw);
  const terrain = new Terrain();
  terrain.grids.set('-1,-1',new Int16Array(await fetchGrid(root,'terrain',-1,-1,terrain.n)));
  const stands = city.tileAt(-1,-1).res.furniture.filter(f=>f.k==='stand');
  assert.ok(stands.length>=5);
  for (const f of stands) {
    const [x,z] = f.p[0], key = chunkKey(x,z);
    const cell = city.chunkIndex.get(key);
    assert.ok(cell.furniture.includes(f));
    const field = standingOn(cell,key,terrain);
    const sink = new TriSink();
    furnitureInto(sink,cell,'0,0',field,col,randomAt,chunkKey);
    assert.equal(sink.pos.length,0);
    furnitureInto(sink,cell,key,field,col,randomAt,chunkKey);
    const without = new TriSink();
    furnitureInto(without,{...cell,furniture:cell.furniture.filter(p=>p!==f)},key,field,col,randomAt,chunkKey);
    const triangles = (sink.pos.length-without.pos.length)/9;
    assert.ok(triangles>400,f.source);
    assert.deepEqual(sink.fixed,[0,sink.pos.length]);
    const y = field.heightAt(x,z);
    const ys = sink.pos.filter((v,i)=>i%3===1 && Math.hypot(sink.pos[i-1]-x,sink.pos[i+1]-z)<2.1);
    assert.ok(Math.min(...ys)<y && Math.max(...ys)>y+2.8);
    t.diagnostic([f.source, x, z, y.toFixed(2)+' m', triangles+' triangles'].join(' '));
  }
});

test.after(()=>hooks.deregister());

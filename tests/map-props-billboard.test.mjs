import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from './three-alias.mjs';

// Use the very sink and position hash that build the street batch.
const meshURL = new URL('../js/meshes.js',import.meta.url).href;
const hooks = registerHooks({ resolve, load(url,ctx,next) {
  const mod = next(url,ctx);
  if (url === meshURL) mod.source += '\nexport { TriSink, rnd, scatterCanopy };';
  return mod;
}});
test.after(() => hooks.deregister());
const { TriSink, rnd, standingOn, makeMaterials, buildChunkMeshes, scatterCanopy } = await import(meshURL);
const { Color, Mesh, MeshBasicMaterial, Raycaster, Vector3 } = await import('three');
const { place } = await import('../js/map-props/billboard/placement.js');
const { POSTERS, poster } = await import('../js/map-props/billboard/posters.js');
const { draw } = await import('../js/map-props/billboard.js');
const { mapDraw } = await import('../js/map-props/registry.js');
const { chunkKey, loadCity } = await import('../js/geo.js');
const { furnitureInto, propFacing } = await import('../js/furniture.js');
const { Terrain } = await import('../js/terrain.js');
const { Canopy } = await import('../js/canopy.js');
const { treeSpec } = await import('../js/treeshapes.js');
const { fetchGrid } = await import('../js/mapgrid.js');
const { SURF } = await import('../js/surfaces.js');
const { chunkSpec } = await import('../js/chunkspec.js');
const { makeWorkerState, handleMessage } = await import('../js/meshworker.js');
const { decode } = await import('../js/geomcodec.js');
const rgb = hex => new Color(hex).toArray();
const fixed = () => .5;
const level = { heightAt: () => 220 };
const randomAt = (x,z,i) => rnd(Math.abs(Math.round(x*7+z*13))+i*9176,i);
const near = (a,b,eps=1e-6) => assert.ok(Math.abs(a-b)<eps, a+' vs '+b);

function model(i, h, meta, terrain=level, cell={}) {
  const sink = new TriSink(), f = { k:'billboard', p:[[0,0]], meta };
  draw(sink,0,220,0,h,rgb,null,k=>k===0 ? (i+.5)/POSTERS : .5,false,f,cell,terrain);
  return sink;
}

test('all six prints tile the entire sheet once, face out and stay in the shared street batch', t => {
  const backgrounds = new Set(), counts = [];
  for (let i=0; i<POSTERS; i++) {
    const h = i*1.1-.9, meta = {support:i%2 ? 'pole' : 'poles'};
    const sheet = poster(i);
    backgrounds.add(sheet[0].color);
    assert.equal(poster(i),sheet);
    let coverage = 0;
    for (const {triangles:t} of sheet) for (let j=0; j<t.length; j+=3) {
      const a = t[j], b = t[j+1], c = t[j+2];
      const face = (b.y-a.y)*(c.x-a.x) - (b.x-a.x)*(c.y-a.y);
      assert.ok(face>0);
      coverage += face/2;
    }
    near(coverage,510*240);
    const s = model(i,h,meta);
    assert.deepEqual(model(i,h,meta),s);
    assert.deepEqual(s.fixed,[]);
    assert.equal(s.layer,SURF.concrete);
    assert.equal(s.pos.length,s.nrm.length);
    assert.equal(s.pos.length,s.col.length);
    assert.ok(s.pos.every(Number.isFinite));
    assert.ok(s.col.every(c=>c>=0 && c<=1));
    let area = 0;
    for (let j=0; j<s.pos.length; j+=9) {
      const n = new Vector3().fromArray(s.nrm,j);
      near(n.length(),1);
      if (s.sf[j/3] !== SURF.paint) continue;
      assert.ok(n.x*Math.sin(h)+n.z*Math.cos(h)>.999);
      const a = new Vector3().fromArray(s.pos,j);
      const b = new Vector3().fromArray(s.pos,j+3);
      const c = new Vector3().fromArray(s.pos,j+6);
      area += b.sub(a).cross(c.sub(a)).length()/2;
    }
    near(area,(5.1-.12)*2.4,.0001);
    counts.push(s.pos.length/9);
    assert.ok(s.pos.length/9 < 1100);
  }
  assert.equal(backgrounds.size,6);
  t.diagnostic('Triangles including frame and mounting hardware: '+counts.join(', '));
});

test('narrow letters still face out after the street drape at distant Czech coordinates', () => {
  const h = .44162693431961997, x = -139127.3, z = -16523.6;
  for (let j=0; j<POSTERS; j++) {
    const sink = new TriSink();
    draw(sink,x,310,z,h,rgb,null,k=>k===0 ? (j+.5)/POSTERS : .5,false);
    const geometry = sink.geo();
    geometry.computeVertexNormals();
    const {normal,surf} = geometry.attributes;
    let faces = 0;
    for (let i=0; i<normal.count; i+=3) if (surf.getX(i)===SURF.paint) {
      assert.ok(normal.getX(i)*Math.sin(h)+normal.getZ(i)*Math.cos(h)>0);
      faces++;
    }
    assert.ok(faces>400);
    geometry.dispose();
  }
});

test('the first headline reads left to right, the back is sheet metal and braces', () => {
  const mesh = new Mesh(model(0,0).geo());
  const hit = (u,v,side) => {
    const ray = new Raycaster(new Vector3((u-255)*4.98/510,220+2.56+.18+2.4-v/100,side*3),
      new Vector3(0,0,-side));
    const face = ray.intersectObject(mesh)[0].face;
    const attrs = mesh.geometry.attributes;
    return [attrs.surf.getX(face.a),new Color().fromBufferAttribute(attrs.color,face.a).getHex()];
  };
  assert.deepEqual(hit(29,60,1),[SURF.paint,0xfff3d9]); // left stem of K
  assert.deepEqual(hit(10,60,1),[SURF.paint,0x48212a]);
  assert.equal(hit(29,60,-1)[0],SURF.concrete);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

const road = { t:'primary', d:1, w:8, p:[[-40,0],[40,0]] };
const atRoad = (z,roads,f={}) => place(0,220,z,0,fixed,f,{roads},level);

test('drivers see the front from either verge and the approach follows one-way traffic', () => {
  const path = { t:'footway', w:2, p:[[-40,7],[40,7]] };
  const south = atRoad(10,[path,road]);
  const north = atRoad(-10,[road]);
  assert.ok(Math.sin(south.yaw)<-.8 && Math.cos(south.yaw)<-.3);
  assert.ok(Math.sin(north.yaw)>.8 && Math.cos(north.yaw)>.3);
  assert.ok(Math.sin(atRoad(-10,[{...road,ow:1}]).yaw)<-.8);
  near(atRoad(10,[road],{meta:{direction:'NW'}}).yaw,-3*Math.PI/4);
  near(atRoad(10,[road],{meta:{direction:'90;270'}}).yaw,-Math.PI/2);
  near(Math.sin(atRoad(10,[road],{axis:Math.PI/2}).yaw),-1);
  near(atRoad(10,[road],{a:0}).yaw,0);
});

test('set back from lane, bay and path, reject blocked sites even at the edge of the panel', () => {
  const close = atRoad(4.3,[road]);
  assert.ok(close.z>4.3 && close.z - Math.abs(Math.sin(close.yaw))*close.width/2 > 4.6);
  assert.equal(atRoad(0,[road]),null);
  assert.equal(atRoad(5,[{...road,_bays:[40,-1]}]),null);
  const footway = { t:'footway', w:2, p:[[-40,10],[40,10]] };
  const clear = atRoad(10,[road,footway]);
  assert.ok(clear.span.every(u=>clear.z-Math.sin(clear.yaw)*u >= 11.6));
  const o = [[-4,-4],[4,-4],[4,4],[-4,4]];
  for (const cell of [
    {water:[{o}]}, {buildings:[{o}]}, {rails:[{p:[[2,-5],[2,5]]}]},
    {barriers:[{p:[[-2.5,-1],[-2.5,1]]}]}, {trees:[{p:[[2.7,0]]}]},
    {furniture:[{k:'lamp',p:[[-2,0]]}]}, {signs:[{p:[[0,0]]}]}, {crossings:[{p:[[0,2]]}]},
  ]) assert.equal(model(0,0,{},level,cell).pos.length,0);
});

test('feet follow the grade, a high mast uses overall height and a wall mount needs a facade', () => {
  const slope = {heightAt:x=>220+.35*x};
  const m = model(2,0,{support:'poles'},slope);
  for (const x of [-5.1*.29,5.1*.29]) {
    const ys = m.pos.filter((v,i)=>i%3===1 && Math.abs(m.pos[i-1]-x)<.35);
    near(Math.min(...ys),slope.heightAt(x)-.27);
  }
  assert.equal(model(0,0,{}, {heightAt:x=>220+2*x}).pos.length,0);
  const mast = model(0,0,{height:'15 m',support:'high_mast'});
  near(Math.max(...mast.pos.filter((_,i)=>i%3===1)),235+.057);
  const meta = {support:'wall_mounted'};
  assert.equal(model(1,0,meta).pos.length,0);
  const wall = {o:[[-6,-4],[6,-4],[6,0],[0,0],[-6,0]],h:9};
  const hung = model(1,0,meta,level,{buildings:[wall]});
  assert.ok(hung.pos.length>0);
  assert.ok(hung.pos.every((v,i)=>i%3!==1 || v>222.5));
});

test('Palackého třída in Pardubice loads, seats and transfers the mapped sign in the actual road mesh', async t => {
  const root = 'data/regions/cz/';
  const file = p => readFileSync(new URL('../public/'+p,import.meta.url));
  const manifest = JSON.parse(file(root+'manifest.json'));
  manifest.tiles = manifest.tiles.filter(t=>t.tx===-1 && t.tz===-1);
  t.mock.method(globalThis,'fetch',async p=>new Response(p===root+'manifest.json' ? JSON.stringify(manifest) : file(p)));
  const city = await loadCity(root+'manifest.json');
  await city.mapPropsReady;
  await city.ensureTiles(-286,-166,30);
  assert.equal(mapDraw.billboard,draw);
  const terrain = new Terrain();
  terrain.grids.set('-1,-1',new Int16Array(await fetchGrid(root,'terrain',-1,-1,terrain.n)));
  const canopy = new Canopy();
  canopy.grids.set('-1,-1',new Uint8Array(await fetchGrid(root,'canopy',-1,-1,canopy.n)));
  // The closest surveyed sign at the station shares its original position
  // with an unmapped tree generated from the canopy raster.
  const first = city.tileAt(-1,-1).res.furniture.find(o=>o.source==='n12927529807');
  const [a,b] = first.p[0], k = chunkKey(a,b), street = city.chunkIndex.get(k);
  const trees = [], surface = standingOn(street,k,terrain);
  scatterCanopy(street,-120,-240,0,-120,street.water,canopy,trees);
  const tree = trees.find(o=>Math.hypot(o.x-a,o.z-b)<.5);
  assert.ok(tree);
  const facing = propFacing(street,first);
  const moved = place(a,surface.heightAt(a,b),b,facing,i=>randomAt(a,b,i),first,street,surface);
  assert.ok(moved);
  assert.ok(Math.hypot(moved.x-a,moved.z-b)<=3.56);
  const behind = (moved.x-tree.x)*Math.sin(moved.yaw)+(moved.z-tree.z)*Math.cos(moved.yaw);
  assert.ok(behind>treeSpec(tree,0,{}).rx+.2);
  t.diagnostic('Station canopy behind sign by '+behind.toFixed(2)+' m');
  const f = city.tileAt(-1,-1).res.furniture.find(o=>o.source==='n13469036597');
  assert.equal(f.k,'billboard');
  const [x,z] = f.p[0], key = chunkKey(x,z), cell = city.chunkIndex.get(key);
  const field = standingOn(cell,key,terrain);
  const plan = place(x,field.heightAt(x,z),z,propFacing(cell,f),i=>randomAt(x,z,i),f,cell,field);
  assert.ok(plan);
  const sink = new TriSink();
  furnitureInto(sink,cell,'0,0',field,rgb,randomAt,chunkKey);
  assert.equal(sink.pos.length,0);
  furnitureInto(sink,cell,key,field,rgb,randomAt,chunkKey);
  assert.deepEqual(sink.fixed,[0,sink.pos.length]);
  const mats = makeMaterials(), wordmark = new MeshBasicMaterial();
  Object.assign(mats,{terrain,facades:false,trees:true,ground:null,canopy,hidden:new Set(),brandMat:()=>wordmark});
  const [cx,cz] = key.split(',').map(Number);
  const main = buildChunkMeshes(city,cx,cz,mats,'full');
  const {spec,transfer} = chunkSpec({city,terrain,canopy,mats},cx,cz,'full',{terrain:new Map(),canopy:new Map()});
  const {reply} = handleMessage(makeWorkerState(),{t:'build',id:1,spec:structuredClone(spec,{transfer})});
  assert.equal(reply.t,'done',reply.error);
  const codecMats = Object.fromEntries(Object.keys(reply.brands).map(k=>[k,wordmark]));
  const worker = decode(reply.payload,{...mats,codecMats});
  const expected = poster(Math.floor(randomAt(x,z,0)*POSTERS)).reduce((n,p)=>n+p.triangles.length,0);
  for (const group of [main,worker]) {
    group.updateMatrixWorld(true);
    let count = 0;
    group.traverse(o=>{
      if (!o.geometry || o.material!==mats.flat) return;
      const {position, surf} = o.geometry.attributes;
      if (!surf) return;
      const point = new Vector3();
      for (let i=0; i<position.count; i++) {
        if (surf.getX(i)!==SURF.paint) continue;
        point.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
        if (Math.hypot(point.x-x,point.z-z)>3 || point.y<plan.bottom-.02) continue;
        near((point.x-plan.x)*Math.sin(plan.yaw)+(point.z-plan.z)*Math.cos(plan.yaw),.299,.005);
        count++;
      }
    });
    assert.equal(count,expected);
  }
  t.diagnostic([f.source, x, z, plan.bottom.toFixed(2)+' m', expected/3+' print triangles'].join(' '));
});

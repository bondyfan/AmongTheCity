import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { CityWorld }=await import('../js/city.js');
const { PierStream }=await import('../js/piers/world.js');
const { pierTrim,pierApproach,pierPathY }=await import('../js/piers/approach.js');
const { makeDeck,deckY,touches }=await import('../js/piers/deck.js');
const { pierMesh }=await import('../js/piers/mesh.js');
const { finish }=await import('../js/piers/finish.js');
const { Waters }=await import('../js/boating/waters.js');
const { landing }=await import('../js/boating/swimmer.js');
const { moorings }=await import('../js/boating/motion.js');
const { Player }=await import('../js/player.js');
const { pointInPolygon,polygonArea }=await import('../js/geo.js');

const read=k=>JSON.parse(readFileSync('public/data/regions/cz/piers/'+k+'.json','utf8'));
const directory=read('index');
const catalog=[...new Set(Object.values(directory.index).flat())].flatMap(k=>read(k).items);
const box=(x,z,r,b)=>[[x,z],[r,z],[r,b],[x,b]];
const testDeck={id:'w123',o:box(-1,-1,1,9),bank:[0,-.8],wet:[0,7],angle:Math.PI/2,material:'wood'};
function reach() {
  const w={o:box(-50,0,50,45)}, chunkIndex=new Map();
  for (let i=-1;i<=0;i++) for (let j=-1;j<=0;j++)
    chunkIndex.set(i+','+j,{water:[w],roads:[],paved:[],rails:[],buildings:[]});
  const world=Object.assign(Object.create(CityWorld.prototype),{
    scene:new T.Scene(),city:{tile:4800,waterways:[],chunkIndex},
    terrain:{ready:()=>true,heightAt:()=>10,tile:4800},
    interiors:{supportY:()=>-Infinity},roofY:()=>-Infinity,
    _padLevels:()=>false,collide:()=>false
  });
  const waters=new Waters(world,null);
  return {world,waters,w};
}

test('supplement is sparse, stable, attributed, and one owner spans the seam',()=>{
  assert.match(directory.attribution,/OpenStreetMap.*ODbL/);
  assert.equal(directory.files.length,7);
  assert.equal(catalog.length,719);
  assert.equal(new Set(catalog.map(r=>r.id)).size,catalog.length);
  assert.equal(new Set(catalog.flatMap(r=>r.ids)).size,891);
  assert.equal(catalog.find(d=>d.id==='r18008544').i.length,2);
  assert.equal(catalog.find(d=>d.id==='r19053232').i.length,1);
  const rec=catalog.find(d=>d.id==='w1125714519');
  assert.ok(rec.o.some(p=>p[1]>-4800) && rec.o.some(p=>p[1]<-4800));
  for (const k of ['6_-1','6_-2']) assert.equal(directory.index[k].flatMap(p=>read(p).items)
    .filter(r=>r.id===rec.id).length,1);
});

test('entire catalog preserves surveyed area, bank, water anchor and open wells',()=>{
  for (const rec of catalog) {
    const deck=makeDeck(rec,{world:{terrain:{ready:()=>true,heightAt:()=>10}},at:()=>({}),level:()=>9.65});
    const area=Math.abs(polygonArea(rec.o))-(rec.i??[]).reduce((s,r)=>s+Math.abs(polygonArea(r)),0);
    const drawn=deck.triangles.reduce((s,t)=>s+Math.abs(t.det)/2,0);
    assert.ok(Math.abs(area-drawn)<.001,rec.id+' '+area+' vs '+drawn);
    assert.ok(Number.isFinite(deckY(deck,...rec.bank)),rec.id+' dry');
    assert.ok(Number.isFinite(deckY(deck,...rec.wet)),rec.id+' wet');
    for (const h of rec.i??[]) {
      const centre=[0,1].map(i=>h.reduce((s,p)=>s+p[i],0)/h.length);
      if (pointInPolygon(...centre,h)) assert.equal(deckY(deck,...centre),-Infinity);
    }
  }
});

test('Pardubice pier in 0_-1 uses Labe water owned by the neighbouring 0_-2 tile',()=>{
  const tile=decodeMap(gunzipSync(readFileSync('public/data/regions/cz/tiles/0_-2.atc')));
  const rec=catalog.find(d=>d.id==='w1065844123');
  const wet=([x,z])=>tile.water.some(w=>pointInPolygon(x,z,w.o) && !w.i?.some(h=>pointInPolygon(x,z,h)));
  assert.equal(wet(rec.bank),false);
  assert.equal(wet(rec.wet),true);
});

test('the mapped Pardubice path hands its last 6.4 m to the gangway, without moving the path',()=>{
  const tile=decodeMap(gunzipSync(readFileSync('public/data/regions/cz/tiles/0_-1.atc')));
  const rec=catalog.find(d=>d.id==='w1065844123');
  const r=tile.roads.find(r=>r.p.at(-1)[0]===965.9 && r.p.at(-1)[1]===-1117.9);
  const original=JSON.stringify(r);
  assert.deepEqual(pierTrim(r),[0,6.4]);
  assert.equal(pierTrim({...r,br:1}),undefined);
  assert.ok(pierApproach(r,969,-1115.2));
  assert.ok(!pierApproach(r,973,-1111.66));
  const path=run=>pierPathY(r,965.9+run,-1117.9,217.68,{heightAt:()=>216.63});
  assert.ok(Math.abs(path(6.4)-216.785)<1e-6);
  assert.ok(path(9.4)>217 && path(9.4)<217.5);
  assert.equal(path(14),217.68);
  for (let i=0;i<64;i++) {
    const d=i*.1/Math.hypot(10,8.8);
    assert.ok(pointInPolygon(965.9+10*d,-1117.9+8.8*d,rec.o));
  }
  assert.equal(JSON.stringify(r),original);
});

test('foot support wins over submerged ground, ends at the edge and allows climbing back',()=>{
  const {world,waters,w}=reach();
  const deck=makeDeck(testDeck,waters);
  world.piers=new PierStream(world);
  world.piers.live.set(testDeck.id,{deck});
  world.wetlandBank={heightAt:()=>9.6,dryAt:()=>false};
  const p=new Player(world.scene,0,-1.7,Math.PI,'pier-walk');
  p.y=10;
  const input={keys:new Set(),moveX:0,moveZ:-1};
  let steps=0;
  while (p.pos.z<8.95 && steps++<360) {
    p.update(1/60,{input,world,camYaw:Math.PI});
    if (p.pos.z>0 && p.pos.z<=9) {
      assert.equal(waters.entry(p.pos.x,p.pos.z,p.y),null);
      assert.ok(Math.abs(p.y-deckY(deck,p.pos.x,p.pos.z))<.055);
    }
  }
  assert.ok(steps<360);
  assert.equal(waters.entry(0,9.02,p.y),w);
  assert.equal(waters.clear(0,8,w),false);
  assert.equal(waters.clear(1.5,8,w,.28),true);
  assert.ok(touches(deck,1.1,8,.23));
  assert.equal(landing(waters,0,9.2,0,9.65,.64).y,deckY(deck,0,8.56));
  world.wetlandBank=null;
  assert.ok(world.supportY(0,9.1,11)<waters.level(w,0,9.1));
  assert.deepEqual(moorings(waters,{x:0,z:0,nx:0,nz:1,w},[],[]),[]);
});

test('a sunken height sample at a pond leaves a reachable dry ramp and a raised wet end',()=>{
  const {world,waters}=reach();
  waters.level=()=>10.54;
  const deck=makeDeck(testDeck,waters);
  const gap=deckY(deck,0,-.96)-world.terrain.heightAt(0,-.96);
  assert.ok(gap>.08 && gap<.26);
  for (let z=0;z<9;z+=.1) assert.ok(deckY(deck,0,z)>10.65);
  for (let z=-.9;z<1;z+=.1) assert.ok(Math.abs(deckY(deck,0,z)-deckY(deck,0,z-.1))<.25);
});

test('all finishes have a top, submerged supports and unchanged footing across LODs',()=>{
  const {waters}=reach();
  for (const material of ['wood','concrete','metal']) {
    const deck=makeDeck({...testDeck,material},waters), mat=finish(material);
    const count=[];
    for (const detail of [0,1,2]) {
      const m=pierMesh(deck,mat,detail,detail===2?1:0,0);
      m.geometry.computeBoundingBox();
      assert.ok(m.geometry.boundingBox.min.y<9 && m.geometry.boundingBox.max.y>=10.08);
      count.push(m.geometry.index.count);
      m.updateMatrixWorld(true);
      const ray=new T.Raycaster(new T.Vector3(0,15,7.37),new T.Vector3(0,-1,0));
      assert.ok(Math.abs(ray.intersectObject(m)[0].point.y-deckY(deck,0,7.37))<.007);
      m.geometry.dispose();
    }
    assert.ok(count[2]>count[1] && count[1]>count[0]);
    mat.map.dispose();mat.dispose();
  }
});

test('focus across a tile and back, terrain refresh and complete eviction',async()=>{
  const {world}=reach();
  const stream=new PierStream(world,async k=>k==='index'
    ? {tile:4800,index:{'0_0':['p'],'0_-1':['p']}} : {items:[testDeck]});
  const step=async(z,preset='low')=>{
    stream.step({x:0,z},.35,{preset});
    await Promise.all([...stream.files.values()].map(e=>e.promise));
  };
  await step(-1);await step(-1);await step(-1);
  assert.equal(stream.live.size,1);
  const y=stream.floor(0,5);
  await step(1,'ultra');
  assert.equal(world.scene.children.length,1);
  assert.equal(stream.live.get(testDeck.id).detail,2);
  assert.equal(stream.floor(0,5),y);
  const before=stream.floor(0,-.8);
  world.terrain.heightAt=()=>11;
  world.terrain._loads=1;
  await step(1);
  assert.ok(stream.floor(0,-.8)>before+.9);
  let disposed=false;
  world.scene.children[0].geometry.addEventListener('dispose',()=>disposed=true);
  await step(12000);
  assert.ok(disposed);
  assert.equal(stream.files.size,1);
  assert.equal(stream.floor(0,5),-Infinity);
  assert.equal(world.scene.children.length,0);
  await step(0);await step(0);
  assert.equal(stream.live.size,1);
  stream.dispose();
  assert.equal(world.scene.children.length,0);
});

test('a late response from a previous location cannot reinstall a removed deck',async()=>{
  const {world}=reach();
  let release,signal;
  const stream=new PierStream(world,async (k,s)=>{
    if (k==='index') return {tile:4800,index:{'0_0':['p']}};
    signal=s;
    return new Promise(r=>release=r);
  });
  const step=z=>stream.step({x:0,z},.35,{preset:'medium'});
  step(0);
  await stream.files.get('index').promise;
  step(0);
  const pending=stream.files.get('p').promise;
  assert.ok(stream.settling());
  step(13000);
  assert.ok(signal.aborted);
  release({items:[testDeck]});
  await pending;
  step(13000);
  assert.equal(stream.live.size,0);
  assert.ok(!stream.settling());
  assert.deepEqual([...stream.files.keys()],['index']);
  stream.dispose();
});

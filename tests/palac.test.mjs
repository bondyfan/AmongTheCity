import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { Solids,garage,place,stops } from '../js/palac/physics.js';
import { H,BASE,worldAt,inside,flights,onFlight,approach,island,gates,sides,palacPart,indoorWalk,walks } from '../js/palac/plan.js';
import { units } from '../js/palac/units.js';
import { hall,deck } from '../js/palac/gallery.js';
import { exterior } from '../js/palac/facade.js';
import { shop } from '../js/palac/shops.js';

// Same emitters as the running game, without GPU resources.
const s=new Solids();
s.ramps(()=>220.3);
const k={solids:s,box(u,v,y,w,d,h,col,m,solid){
  assert.ok(Number.isFinite(u+v+y+w+d+h+col));
  if(solid&&w>0&&d>0)s.add(u,v,y,w,d,h,solid===true?'wall':solid);
},quad(){},sign(){}};
exterior(k);
deck(k,3);
for(const n of [-1,0,1,2])hall(k,n);
for(const t of units)shop(k,t);

test('Palác owns exactly three features in the Pardubice game tile',()=>{
  const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
  assert.deepEqual(tile.buildings.filter(palacPart).map(f=>f.n).sort(),
    ['MINIT','Obchodní dům Prior','Palác Pardubice']);
  assert.ok(!palacPart({n:'MINIT',o:[[1170,-550]]}));
  assert.ok(indoorWalk(941.2,-529.8));
  assert.ok(!indoorWalk(977.5,-513.3));
  assert.ok(!indoorWalk(990,-517));
  assert.equal(new Set(units.map(t=>t.id)).size,137);
  assert.equal(new Set(units.map(t=>t.name)).size,136);
  assert.deepEqual([-1,0,1,2].map(n=>units.filter(t=>t.level===n).length),[5,80,48,4]);
  for(const [name,n] of [['Tesco',0],['H&M',0],['KFC',1],['DATART',1],['Element Gyms',2],['Cinema City',2]])
    assert.equal(units.find(t=>t.name===name)?.level,n);
});

test('The shipped map also removes the old kiosk from the Palackého entrance',()=>{
  const data=readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url));
  const tile=decodeMap(gunzipSync(data));
  assert.deepEqual(tile.buildings.filter(palacPart).map(f=>f.n.toUpperCase()).sort(),
    ['MINIT','OBCHODNÍ DŮM PRIOR','PALÁC PARDUBICE']);
});

function passable(u,v,n) {
  const p=worldAt(u,v),y=BASE+n*H;
  return !s.push(p,.38,y+.49,y+1.72) && Math.abs(s.floor(p.x,p.z,y+.55)-y)<.03;
}
test('Visitors keep clear of the furniture, walls and open atria',()=>{
  for(const [n,x,z,a,b] of walks)for(let i=0;i<=200;i++){
    const u=x+(a-x)*i/200,v=z+(b-z)*i/200;
    assert.ok(passable(u,v,n),'blocked at '+[u,v,n]);
  }
});

test('Continuous routes to fronts, through shop doors, to lifts and exits',()=>{
  for(const n of [0,1,2,-1]){
    // The gym has an independent street lift. All other upstairs bays
    // must share a component with the landing from downstairs.
    const list=n===0?[[165,10]]:n===1?[[160,23]]:n===2?[[152,163],[4,3]]:[[165,26]];
    const key=(u,v)=>u*1000+v*2;
    const tested=new Set(),ok=new Set();
    function enqueue(u,v){
      const id=key(u,v);
      if(!tested.has(id)){tested.add(id);list.push([u,v]);}
    }
    for(let i=0;i<list.length;i++){
      const [u,v]=list[i];
      if(!(n===-1?garage(u,v):inside(u,v))||!passable(u,v,n))continue;
      ok.add(key(u,v));
      enqueue(u+.5,v);enqueue(u-.5,v);enqueue(u,v+.5);enqueue(u,v-.5);
    }
    function check(name,x,z){
      assert.ok(ok.has(key(Math.round(2*x)/2,Math.round(2*z)/2)),name+' at '+[x,z,n]);
    }
    for(const t of units.filter(t=>t.level===n&&t.kind!=='play')){
      check(t.name,...approach(t,1));
      if(!island(t)) {
        check(t.name,...approach(t,-1));
        for(let i=-1;i<=1;i+=.2)assert.ok(passable(...approach(t,i),n),t.name);
      }
      assert.equal(place(...approach(t,.65),n),t);
    }
    for(const f of flights){
      for(const q of f.stairs?[0]:[-f.r/2,f.r/2]){
        if(f.level===n)check('boarding '+f.id,...onFlight(f,-1,q));
        if(f.level+1===n)check('landing '+f.upper,...onFlight(f,f.len+1,q));
      }
    }
    for(const l of stops.filter(l=>l.level===n&&l.u!==4))check('lift',l.u,l.v-2.5);
    if(!n)for(const g of gates.slice(0,-1)){
      const [a,b]=sides[g.side];
      check(g.name,g.u-a,g.v-b);
    }
  }
});

test('All six street thresholds and all seven flights work in both directions',()=>{
  function step(u,v,y) {
    const p=worldAt(u,v);
    assert.ok(!s.push(p,.38,y+.49,y+1.72),'wall at '+[u,v,y]);
    const next=s.floor(p.x,p.z,y+.55);
    assert.ok(Math.abs(next-y)<.3,'step at '+[u,v,y,next]);
    return next;
  }
  for(const dir of [-1,1]){
    for(const g of gates){
      const [a,b]=sides[g.side];
      let y=dir===1?BASE:220.45;
      for(let j=0;j<=32;j++){
        const d=dir===1?j*.2-1:5.4-j*.2;
        y=step(g.u+a*d,g.v+b*d,y);
      }
    }
    for(const f of flights){
      let y=BASE+(dir===1?f.level:f.level+1)*H;
      for(let i=-1;i<=f.len+1;i+=.2){
        const t=dir===1?i:f.len-i,q=f.stairs?0:dir*.9;
        y=step(...onFlight(f,t,q),y);
      }
      assert.equal(y,BASE+(dir===1?f.level+1:f.level)*H);
    }
  }
});

test('Shop windows block the player and camera. Adjacent level stays independent',()=>{
  const p=worldAt(45,31.5);
  assert.ok(s.occupied(p.x,BASE+1.5,p.z,.18));
  assert.ok(s.push(p,.38,BASE+.49,BASE+1.72));
  assert.ok(passable(45,31.5,1));
  assert.equal(place(20,40,0)?.name,'Tesco');
  assert.equal(place(20,40,1)?.name,'SPARKYS');
  assert.equal(place(20,40,2)?.name,'Element Gyms');
});

test('Unbounded impact rays stop at the gallery glass, including in the former connector',async()=>{
  const {traceModels}=await import('../js/interior-ray.js');
  const start=worldAt(46.8,31.5),end=worldAt(45,31.5);
  const model={bb:{minX:758,maxX:966,minZ:-720,maxZ:-475},tracePieces:s.tracePieces.bind(s)};
  const ray={x:(end.x-start.x)/1.8,z:(end.z-start.z)/1.8,y:0};
  const hit=traceModels([model],{...start,y:BASE+1.5},ray,Infinity);
  assert.ok(hit && hit.distance>1.7 && hit.distance<2.1);
  assert.equal(traceModels([model],{...start,y:BASE+1.5},ray,.9),null);
  assert.ok(palacPart({n:'Minit',o:[[832,-543.8],[846.1,-498]]}));
});

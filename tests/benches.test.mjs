import test from 'node:test';
import assert from 'node:assert/strict';
import {register,registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const hook=registerHooks({load(url,ctx,next) {
  const mod=next(url,ctx);
  return url.endsWith('/js/meshes.js') ? {...mod,source:Buffer.from(mod.source)+'\nexport {TriSink};'} : mod;
}});
const {TriSink}=await import('../js/meshes.js');
hook.deregister();
const {Color,Scene}=await import('three');
const {loadCity,chunkKey}=await import('../js/geo.js');
const {furnitureInto,propFacing}=await import('../js/furniture.js');
const {stampBenches}=await import('../js/bench-sites.js');
const {bench,seatOffset,benchWidth,fitBench,SEAT_H}=await import('../js/street-benches.js');
const {attached}=await import('../js/street-details/objects.js');
const {benchTiming,restChance,benchPose}=await import('../js/bench-rest.js');
const {SiteIndex,SITE}=await import('../js/crowdsites.js');
const {Pedestrians}=await import('../js/pedestrians.js');
const {point}=await import('../js/praha-nadrazi/plan.js');
const make=(x,z,_bench)=>({k:'bench',p:[[x,z]],_bench});
const col=hex=>new Color(hex).toArray();
const stand={heightAt:()=>220};
const styles=['park','iron','transit','estate','village','street','divided'];

test('all sections share a seat plane, leave two hip spaces and fit the street batch',()=>{
  const sizes=new Set();
  for (const style of styles) {
    const f=make(0,0,style), sink=new TriSink(), w=benchWidth(f);
    bench(sink,0,0,0,0,col,null,()=>.5,false,f);
    assert.ok(sink.pos.every(Number.isFinite) && sink.mark()/9<=420);
    let top=0, supported=0;
    for (let i=0;i<sink.pos.length;i+=9) {
      const [x,y,z,X,Y,Z,a,b,c]=sink.pos.slice(i,i+9);
      top=Math.max(top,y,Y,b);
      assert.ok(Math.max(Math.abs(x),Math.abs(X),Math.abs(a))<=w/2+.001);
      if ([y,Y,b].every(v=>Math.abs(v-SEAT_H)<.00001))
        supported+=Math.abs((X-x)*(c-z)-(Z-z)*(a-x))/2;
      if (Math.abs(Math.abs(x)-seatOffset(f))<.225 && y>SEAT_H+.001) assert.ok(z<-.15);
    }
    sizes.add(top);
    assert.ok(supported>w*.38);
    assert.ok(seatOffset(f)>.34 && seatOffset(f)+.25<w/2);
  }
  assert.ok(sizes.size>=6);
});

test('folded paper and coffee sit beyond both occupants and inside the arm caps',()=>{
  for (const style of styles.slice(0,-1)) for (const side of [.1,.9]) for (const kind of [.1,.9]) {
    const f=make(0,0,style), sink=new TriSink();
    const rnd=k=>k===56?side:kind;
    const label=attached({x:0,y:0,z:0,h:0,f,rnd,seat:SEAT_H},{sink,col});
    assert.equal(label,kind<.38?'news':'coffee');
    let base=Infinity;
    for (let i=0;i<sink.pos.length;i+=3) {
      const u=Math.abs(sink.pos[i]);
      const end=style==='iron' || style==='park' ? .11 : .08;
      assert.ok(u>seatOffset(f)+.27 && u<benchWidth(f)/2-end);
      assert.ok(Math.abs(sink.pos[i+2])<.21);
      base=Math.min(base,sink.pos[i+1]);
    }
    assert.equal(base,SEAT_H);
  }
});

test('one slot on a short row, none under a shelter or a duplicate, two outside Prague dividers',()=>{
  const row=[make(5,9),make(6.2,9),make(5,9),make(20,21),{k:'shelter',p:[[20,21]]},make(...point(0,117))];
  const cell={furniture:row,roads:[],buildings:[],green:[],paved:[]};
  for (const _ of stampBenches(new Map([['0,0',cell]]),row,[])) {}
  assert.ok(benchWidth(row[0])<1.2 && benchWidth(row[1])<1.2);
  assert.equal(seatOffset(row[0]),0);
  assert.equal(row[2]._bench,'covered');
  assert.equal(row[3]._bench,'covered');
  assert.equal(row[4]._bench,undefined);
  assert.equal(row[5]._bench,'divided');
  assert.equal(seatOffset(row[5]),.555);
});

test('the same visit keeps its seat, avoids missing models and walks out along the approach',()=>{
  const q={x:22,z:20,h:0,sid:8,benchId:4,offset:.38,style:'park'};
  const sys={city:{chunkIndex:new Map()},_gy:()=>220,drive:{on:()=>false},_lastHour:15,world:{built:new Map()}};
  const p={},s={rs:32},st={site:q},from={x:22,z:23,dx:1,dz:0};
  const sample=(visit,i)=>benchPose(sys,p,s,st,1,visit,i,26-i,from,{});
  assert.equal(sample(1,8).sit,0);
  sys.world.built.set('0,0',{userData:{benches:{4:[220.11,0]}}});
  assert.equal(sample(1,10).sit,0);
  let prev=sample(2,0);
  for(let i=1;i<=520;i++) {
    const next=sample(2,i/20);
    assert.ok(Math.hypot(next.x-prev.x,next.z-prev.z)<.06);
    if(i===210) {
      assert.equal(next.sit,1);
      assert.equal(p.bench.y,220.11);
      sys._lastHour=1;
    }
    if(i===390) assert.equal(next.sit,1);
    prev=next;
  }
  assert.equal(prev.sit,0);
  assert.equal(prev.z,from.z);
});

test('a pair takes both halves together, the third waits and a short seat admits only one',()=>{
  const sys=new Pedestrians(new Scene(),{roads:[],chunkIndex:new Map()},stand);
  const site={sid:5,offset:.38};
  const guest=(key,pair,rs)=>({key,pair,rs,seed:key,t0:0,stops:[{site}],tl:{
    t:[0,5,45,65],k:[0,1,0,0],a:[0,5,5,25],d:[0,5,5,25],r:[-1,0,-1,-1],n:4,i:0}});
  const a=guest(1,1,2),b=guest(2,2,2),c=guest(3,0,3);
  // The freshly streamed site object can differ from the one already
  // held by a walker, while the seat remains the same.
  c.stops[0].site={...site};
  sys._benchers.set(site.sid,new Set([c,b,a]));
  assert.equal(sys._seatOf(c,0,10),0);
  assert.equal(sys._seatOf(a,0,5),1);
  assert.equal(sys._seatOf(b,0,5),-1);
  site.offset=0;
  c.stops[0].site.offset=0;
  sys._benchRev++;
  assert.equal(sys._seatOf(a,0,5),0);
  assert.equal(sys._seatOf(c,0,10),1);
});

test('a late walker approaches from the path instead of appearing on the slats',async()=>{
  const {installDummies}=await import('../js/characters/dummy.js');
  installDummies();
  const sys=new Pedestrians(new Scene(),{chunkIndex:new Map(),roads:[]},stand);
  const q={x:20,z:15,h:0,sid:7,style:'park',offset:.38};
  const r={p:[[0,18],[50,18]],_pedCum:[0,50]};
  const s={key:'late',steps:[{r,off:0,dir:1,base:0,len:50}],seed:5,rs:5,span:50,speed:1.25,lat:0,
    stops:[{kind:1,site:q}],cross:[],tight:[],seatRev:0,
    tl:{t:[0,16,36,60],k:[0,1,0,0],a:[0,20,20,50],d:[0,20,20,50],r:[-1,0,-1,-1],n:4,i:0}};
  const p=sys._attach(s,15);
  p.prop=0;
  let prev, rested=false;
  for(let i=0;i<460;i++) {
    const t=15+i/20;
    sys._kerbUnsafe=()=>t<20;
    sys._schedStep(p,.05,t);
    if (prev) assert.ok(Math.hypot(p.x-prev.x,p.z-prev.z)<.14);
    prev={x:p.x,z:p.z};
    if (p.pose===2) {
      assert.ok(t>22);
      rested=true;
    }
  }
  assert.ok(rested && p.z===18 && p.pose===0);
  sys._drop(0);
});

test('more daytime visits in parks, reduced use in the dark and on wet seats',()=>{
  const clear=restChance('park',15,{});
  assert.ok(benchTiming('park').p>benchTiming('street').p);
  assert.ok(benchTiming('park').min>benchTiming('transit').min);
  assert.ok(restChance('park',1,{})<clear*.1 && restChance('transit',1,{})>restChance('park',1,{}));
  assert.ok(restChance('park',16,{wet:.5})<clear*.3);
  assert.ok(restChance('park',16,{rain:.15})<clear*.05);
  assert.equal(restChance('park',16,{rain:.5}),0);
  assert.equal(restChance('park',16,{snow:.6}),0);
});

test('Pardubice and Němčice keep the same seats, bearings and wood after tile release',async t=>{
  const path='data/regions/cz/manifest.json';
  const local=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const manifest=JSON.parse(local(path));
  manifest.tiles=manifest.tiles.filter(r=>r.tx===0&&(r.tz===-1||r.tz===-2));
  t.mock.method(globalThis,'fetch',async url=>url===path?Response.json(manifest):new Response(local(url)));
  const city=await loadCity(path);
  await city.mapPropsReady;
  city.onTileReleased(()=>{});
  async function visit() {
    const result=[];
    for (const [x,z,style] of [[37.4,-103.2,'transit'],[1644,-768.3,'iron'],[1342.2,-607.2,'street'],
      [1446.1,-858.6,'park'],[107.8,-670.2,'estate'],[3742.1,-6741.1,'village']]) {
      await city.ensureTiles(x,z);
      const key=chunkKey(x,z),cell=city.chunkIndex.get(key), sink=new TriSink(),index=new SiteIndex();
      const f=cell.furniture.find(o=>o.k==='bench' && o.p[0][0]===x && o.p[0][1]===z);
      assert.equal(f._bench,style);
      const one={...cell,furniture:[f]};
      const seats=furnitureInto(sink,one,key,stand,col,()=>.55,chunkKey);
      index.addCell(one);
      const q=index.near(x,z,.1).find(q=>q.kind===SITE.BENCH);
      assert.equal(q.h,propFacing(cell,f));
      assert.deepEqual(seats[q.benchId],[220,q.h]);
      if (style==='iron') {
        const fit=fitBench(f,cell,q.h);
        assert.equal(q.offset,0);
        assert.ok(q.shift>.3 && benchWidth(fit)<1);
      }
      assert.deepEqual(sink.fixed,[0,sink.mark()]);
      result.push([q,sink.pos,sink.col]);
    }
    return result;
  }
  const first=await visit();
  for (let i=0;i<4;i++) {
    await city.ensureTiles(1e7,1e7);
    while(city.releasing) await new Promise(resolve=>setImmediate(resolve));
  }
  for(const z of [-1,-2])assert.equal(city.tileAt(0,z).state,0);
  assert.deepEqual(await visit(),first);
});

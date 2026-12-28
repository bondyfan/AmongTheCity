import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {gardenPlan}=await import('../js/garden-plan.js');
const {GardenStream}=await import('../js/garden-stream.js');
const {pointInPolygon,distPointToSegment}=await import('../js/geo.js');
const {near,alongRoad}=await import('../js/plot-site.js');
const {distance,mix}=await import('../js/garden-parcel.js');
const {selectedDogYard}=await import('../js/garden-dog-yard.js');
const {hash32}=await import('../js/seeded.js');

const rect=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const house=(_id,x=52)=>({_id,t:'house',o:rect(x,49,12,10),h:6,_home:'0,0',_cz:3});
function site(t) {
  const f=house(123);
  const road={p:[[0,38],[120,38]],t:'residential',w:6,d:1,_vg:null};
  const cell={buildings:[f],roads:[road]};
  const world={scene:new Scene(),city:{chunkIndex:new Map([['0,0',cell]])},
    terrain:{heightAt:(x,z)=>200+x*.014+z*.035,ready:()=>true}};
  const stream=world.gardens=new GardenStream(world,'cz');
  t.after(()=>stream.dispose());
  const plan=()=>gardenPlan(world,f,'cz');
  const sim={prefetch:true,drawR:220,models:new Map(),focus:{x:58,z:45}};
  function load(...houses) {
    stream.scan(houses.map((b,i)=>[i+3,b]),sim);
    for(let i=0;i<60 && (stream.queue.length || stream.refit.size);i++) stream.step(sim.focus,.016);
    assert.equal(stream.queue.length+stream.refit.size,0);
    return stream.live.get(f._id);
  }
  return {f,road,cell,world,stream,plan,load,sim};
}

function sample([a,b],visit) {
  const n=Math.ceil(distance(a,b)/.09);
  for (let i=0;i<=n;i++) visit(mix(a,b,i/n));
}

test('the whole boundary is accounted for, with both a wicket and an unobstructed vehicle gate',t=>{
  const {load,f,stream}=site(t);
  const {plan,parts}=load(f);
  assert.ok(plan.closed && plan.gate);
  assert.equal(plan.drives.length,2);
  assert.equal(parts.filter(p=>p.kind==='gate').length,3);
  assert.deepEqual(plan.openings.map(g=>g.kind).sort(),['drive','wicket']);
  assert.ok(plan.sections.flat().some(p=>p.z>68));
  const {contacts}=stream;
  for (const [i,b] of plan.poly.entries()) sample([plan.poly.at(i-1),b],p=>{
    if (plan.openings.some(g=>distPointToSegment(p.x,p.z,g.a.x,g.a.z,g.b.x,g.b.z)<.01)) return;
    assert.ok(contacts.collide(p,.05));
  });
  for (const g of plan.openings) {
    const mid=mix(g.a,g.b,.5);
    for (let z=38;z<=49;z+=.15)
      assert.ok(!contacts.collide({x:mid.x,z},g.kind==='drive'?1.35:.49));
  }
  for(const [a,b] of plan.sections) assert.ok(Math.abs((b.y-a.y)-.035*(b.z-a.z)-.014*(b.x-a.x))<1e-8);
});

test('one shared fence survives either loading order, LOD swaps, departure and re-entry',t=>{
  const {load,cell,stream,f,sim}=site(t);
  const next=house(129,72);
  cell.buildings.push(next);
  const check=()=>{
    const line=[...stream.live.values()].flatMap(i=>i.parts)
      .filter(p=>p.kind!=='pier' && Math.abs(p.a.x-68)<.01 && Math.abs(p.b.x-68)<.01);
    const spans=line.map(({a,b})=>[Math.min(a.z,b.z),Math.max(a.z,b.z)]).sort((a,b)=>a[0]-b[0]);
    assert.ok(spans.length>8);
    for(let i=1;i<spans.length;i++) assert.ok(Math.abs(spans[i-1][1]-spans[i][0])<.15);
    for (let z=42;z<68;z+=.2) assert.ok(stream.contacts.collide({x:68,z},.28));
    return spans;
  };
  load(next,f);
  const before=check();
  sim.prefetch=false;
  load(next,f);
  assert.deepEqual(check(),before);
  load(next);
  check();
  load();
  assert.ok(!stream.contacts.collide({x:68,z:54},.28));
  load(f,next);
  assert.deepEqual(check(),before);
});

test('a rear span breaks on impact and stays open when garden detail changes',t=>{
  const {f,load,sim,stream}=site(t);
  const rear=load(f).plan.sections.find(([a,b])=>a.z>68 && b.z>68 && Math.min(a.x,b.x)<58 && Math.max(a.x,b.x)>=58);
  const q=mix(...rear,.5);
  assert.ok(stream.contacts.collide({...q},.35));
  const hit=stream.fences.strike({x:q.x,z:q.z+2.13,y:rear[0].y,len:4,wid:1.75,heading:0,speed:18},1.6,1.9);
  assert.ok(hit?.cost>0 && stream.fences.fragments.live.length);
  assert.ok(!stream.contacts.collide(q,.35));
  sim.prefetch=false;
  load(f);
  assert.ok(!stream.contacts.collide(q,.35));
});

test('use the surveyed side fence, keep water, pools and a rear lane outside new panels',t=>{
  const {plan,cell}=site(t);
  cell.barriers=[{k:'fence',p:[[48,50],[48,66]]}];
  cell.waterways=[{p:[[0,70],[120,70]],w:2}];
  cell.pools=[{outdoor:true,pool:true,o:rect(54,61,4,3)}];
  const p=plan();
  assert.ok(p.closed);
  assert.ok(p.sections.flat().some(q=>Math.abs(q.x-48)<.01));
  for (const pair of p.sections) sample(pair,q=>{
    assert.ok(q.z<=67.81 && q.x>=47.99);
    assert.ok(!(Math.abs(q.x-48)<.1 && q.z>50 && q.z<66));
    assert.ok(!near(cell.pools[0],q.x,q.z,.95));
  });
  cell.barriers=[];
  cell.waterways=[];
  const lane={p:[[0,69],[120,69]],w:4,d:1,t:'unclassified',_vg:null};
  cell.roads.push(lane);
  const back=plan();
  assert.ok(back.closed);
  for (const pair of back.sections) sample(pair,q=>assert.ok(alongRoad(lane,q.x,q.z).gap>.22));
});

test('complete the sides at a mapped gate without drawing a second street fence',t=>{
  const {plan,cell}=site(t);
  for (const lines of [
    [{p:[[35,45],[57,45]]},{p:[[59,45],[84,45]]}],
    [{p:[[35,45],[84,45]],_metalGates:[[58,45]]}],
  ]) {
    cell.barriers=lines.map(r=>({...r,k:'fence'}));
    const p=plan();
    assert.ok(p.closed);
    assert.ok(p.sections.every(r=>r.side));
    assert.equal(p.openings.length,1);
    assert.ok(p.openings[0].mapped);
    assert.equal(p.gate,undefined);
    assert.equal(p.drives.length,0);
    assert.ok(Math.abs(Math.min(...p.sections.flat().map(q=>q.z))-45)<.5);
  }
});

test('the 30% draw keeps previous watchdogs and selects additional parcels',()=>{
  let chosen=0;
  for (let i=0;i<20000;i++) {
    const seed=hash32('watchdog/cz/garden/'+i);
    assert.equal(selectedDogYard(seed),seed/2**32<.30);
    if (selectedDogYard(seed)) chosen++;
  }
  console.log('Selected dog plots out of 20000:',chosen);
  assert.ok(chosen>5800 && chosen<6200,chosen);
});

test('repeatable dog yards, swept clearance and synchronous loaded-yard API',t=>{
  const {plan,cell,f,load,stream,sim,world}=site(t);
  cell.trees=[{p:[[57,64]]}];
  cell.pools=[{outdoor:true,pool:true,o:rect(59,61,4,3)}];
  const chosen=[];
  for (let i=1;i<=240;i++) {
    f._id=i;
    const p=plan();
    assert.ok(p.closed);
    assert.equal(!!p.yard,selectedDogYard(hash32('watchdog/cz/garden/'+i)));
    if (!p.yard) continue;
    const {id,seed,points}=p.yard;
    chosen.push(i);
    assert.ok(id.includes('cz') && id.includes(String(i)));
    assert.equal(seed,seed>>>0);
    assert.ok(points.length>=2 && distance(...points)>3);
    sample(points,q=>{
      assert.ok(pointInPolygon(q.x,q.z,p.poly.map(v=>[v.x,v.z])));
      assert.ok(![f,...cell.trees,...cell.pools].some(o=>near(o,q.x,q.z,1.5)));
      for(const [a,b] of [...p.sections,p.gate,...p.drives].filter(Boolean))
        assert.ok(distPointToSegment(q.x,q.z,a.x,a.z,b.x,b.z)>1.5);
    });
  }
  assert.ok(chosen.length>0 && chosen.length<240);
  f._id=chosen[0];
  const original=load(f).plan.yard;
  function collect(focus=original.points[0],range=.1) {
    const list=[];
    stream.forEachDogYard(focus,range,y=>list.push(y));
    return list;
  }
  assert.deepEqual(collect(),[original]);
  assert.deepEqual(collect({x:0,z:0},1),[]);
  stream.surveyed(f._id,true);
  assert.deepEqual(collect(),[]);
  stream.surveyed(f._id,false);
  sim.prefetch=false;
  load(f);
  assert.deepEqual(collect(),[original]);
  load();
  assert.deepEqual(collect(),[]);
  world.terrain.ready=(_,z)=>z<65;
  assert.equal(load(f),undefined);
  world.terrain.ready=()=>true;
  load(f);
  assert.deepEqual(collect(),[original]);
});

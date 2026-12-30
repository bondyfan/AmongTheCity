import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { groupArc } = await import('../js/pedestrian-groups.js');
const { DW } = await import('../js/dwell.js');
const { clearStrip,strip,inside,nearPlay } = await import('../js/outdoor-space.js');
const { actionFor,OutdoorActions } = await import('../js/outdoor-actions.js');
const { benchApproach, pausePose } = await import('../js/outdoor-pauses.js');
const { playLane,playChance,PlaySites } = await import('../js/play-sites.js');
const { passAt,playWeather } = await import('../js/playtime.js');
const { climate } = await import('../js/climate.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeCitizen } = await import('../js/citizen.js');
installDummies();

const rect=(x,z,a,b)=>[[x-a,z-b],[x+a,z-b],[x+a,z+b],[x-a,z+b]];
const index=cell=>new Map([['0,0',cell]]);
const ground={heightAt:()=>220};
test('shared pause starts at the same spot in either direction and stride resumes',()=>{
  for (const at of [17,103]) {
    const f={phase:0,speed:1.2,span:60,pause:{at,duration:15}};
    for (const cycle of [-1,0,8421]) {
      const t=(cycle*(120+18)+at)/f.speed, a=groupArc(f,t+1,{}), b=groupArc({flow:f},t+14,{});
      assert.equal(a.kind,DW.PAUSE);
      assert.ok(Math.abs(a.arc-17)<1e-6);
      assert.equal(a.sign,at===17 ? 1 : -1);
      assert.ok(Math.abs(a.walked-b.walked)<1e-6);
      assert.ok(Math.abs(groupArc(f,t+16,{}).walked-b.walked-1.2)<1e-6);
      const q={},spot={x:1,z:2,dx:1,dz:0}, start={x:1,z:1};
      const pos=sec=>pausePose(q,spot,cycle,sec,15-sec,start,{});
      assert.deepEqual(pos(0),{x:1,z:1,moving:true,sit:0,dx:0,dz:1});
      assert.equal(pos(4).z,2);
      assert.equal(pos(14.9).moving,true);
      assert.equal(pos(15).z,1);
    }
  }
});

test('reject a barrier anywhere on the corridor, a concave edge and holes, reject smoking by children',()=>{
  const s=strip(30,40,1,0,4,.9), f={o:rect(30,40,7,3),t:'grass'};
  assert.ok(inside(s,f));
  assert.equal(inside(s,{...f,i:[rect(28,40,.1,.1)]}),false);
  assert.equal(inside(s,{o:[...f.o,[29,42],[29,40],[28,40],[28,42]]}),false);
  for (const type of ['roads','rails','barriers','trees','water','pools','brooks','furniture','buildings','paved']) {
    const shape={p:[[28,39],[28,41]],o:rect(28,40,.2,.1),w:1,d:1};
    assert.equal(clearStrip(index({[type]:[shape]}),s,{field:f}),false,type);
  }
  assert.equal(nearPlay(index({green:[{o:rect(10,40,3,2),game:'playground'}]}),30,40),true);
});

test('bench approach turns before lowering, returns to the route and refuses the back and a fenced approach',()=>{
  const bench={x:20,z:15,h:0,sid:8};
  const cell={roads:[],buildings:[],furniture:[{p:[[20,15]],k:'bench'}]};
  const sys=new Pedestrians(new T.Scene(),{chunkIndex:index(cell),roads:[]},ground);
  assert.equal(benchApproach(sys,20,13,bench,20,15.49),false);
  cell.barriers=[{p:[[19,16],[21,16]]}];
  assert.equal(benchApproach(sys,20,18,bench,20,15.49),false);
  cell.barriers.length=0;
  sys.world={collide:pos=>pos.z<16.1};
  assert.equal(benchApproach(sys,20,18,bench,20,15.49),false);
  sys.world=null;
  const r={p:[[0,18],[50,18]],_pedCum:[0,50]};
  const s={key:'a',steps:[{r,off:0,dir:1,base:0,len:50}],seed:5,rs:5,span:50,speed:1.25,lat:0,
    stops:[{kind:DW.BENCH,site:bench}],cross:[],tight:[],seatRev:0,
    tl:{t:[0,16,36,60],k:[0,1,0,0],a:[0,20,20,50],d:[0,20,20,50],r:[-1,0,-1,-1],n:4,i:0}};
  const p=sys._attach(s,15);
  p.prop=0;
  let turn=false, seated=false, rising=false;
  for(let i=0;i<460;i++){
    const t=15+i/20;
    sys._schedStep(p,.05,t);
    if(p.pose===1 && p.z<15.6 && !seated) turn=true;
    if(p.pose===2) {
      assert.ok(turn);
      if(t>21 && t<31) {
        assert.ok(Math.abs(p.z-15.06)<.01 && p.mesh.position.y<219.85);
        seated=true;
      }
    } else if(seated && p.z>15.5) rising=true;
  }
  assert.ok(seated && rising && p.x>20 && p.z===18 && p.pose===0);
  sys._drop(0);
});

test('a late obstruction cancels a detour for one visit without retiming the route',()=>{
  const sys={drive:{on:()=>false},_gy:()=>220,world:{collide:()=>true}};
  const p={},spot={x:22,z:20,dx:1,dz:0}, start={x:20,z:20,dx:0,dz:1};
  const sample=i=>pausePose(p,spot,i,5,12,start,{},sys);
  assert.equal(sample(1).x,20);
  sys.world.collide=()=>false;
  assert.equal(sample(1).x,20);
  assert.equal(sample(2).x,22);
});

test('temporary props follow the hand, respect weather, age, occupied hands and alarm, and leave the rig',()=>{
  const c=makeCitizen({seed:4,archetype:'m30'});
  const p={x:2,z:5,cit:c,pid:1,state:'walk',pose:1,arch:'m30',pauseWeight:1,pauseAge:2,pauseVisit:3,
    outside:{smoke:true,duration:30},prop:0};
  const actions=new OutdoorActions();
  const hand=c.parts.handR, n=hand.children.length;
  const wrist=c.parts.handL, left=wrist.children.length;
  for(const kind of ['phone','smoke','wait','look']){
    p.pid=Array.from({length:400},(_,i)=>i).find(i=>actionFor({...p,pid:i},15)===kind);
    assert.ok(p.pid!=null);
    actions.update([p],p,15);
    assert.equal(actions.active.get(p).kind,kind);
    if(kind==='smoke'||kind==='phone') assert.equal(hand.children.length,n+1);
    if(kind==='wait') assert.equal(wrist.children.length,left+1);
    assert.equal(actionFor({...p,prop:3},15),'look');
    assert.equal(actionFor({...p,arch:'child'},15),'look');
    assert.equal(actionFor(p,1),'look');
    climate.rain=1;
    assert.equal(actionFor(p,15),'look');
    climate.rain=0;
    p.calm=1;
    actions.update([p],p,15);
    assert.equal(hand.children.length,n);
    assert.equal(wrist.children.length,left);
    assert.equal(actions.active.size,0);
    p.calm=0;
  }
  actions.dispose(); c.dispose();
});

test('play area uses actual rendered equipment, keeps both feet and the whole ball in bounds and avoids slopes',()=>{
  const b={x:30,z:30,dx:1,dz:0,L:24,W:17,pieces:[{u:0,v:0,a:3.3,d:1.55}]};
  const f={t:'pitch',game:'playground',_sport:b,_id:7,_home:'0,0',o:rect(30,30,12,8.5)};
  const world={terrain:ground,city:{chunkIndex:index({green:[f]})},built:new Map()};
  const sites=new PlaySites(world);
  assert.equal(sites.nearby(b,15,true,0).length,0);
  world.built.set('0,0',{userData:{sports:{7:[1,2,3,4,5]}}});
  const s=Array.from({length:10},(_,i)=>sites.nearby(b,15,true,i)[0]).find(Boolean);
  assert.ok(s && Math.abs(s.z-b.z)>2.49);
  world.built.clear();
  assert.deepEqual(sites.nearby(b,15,true,0),[]);
  world.built.set('0,0',{userData:{sports:{7:[1]}}});
  const second=Array.from({length:10},(_,i)=>sites.nearby(b,15,true,i)[0]).find(Boolean);
  assert.ok(second!==s);
  assert.deepEqual(second,s);
  const out={players:[{},{}]};
  const hits=[0,0];
  let prev;
  for(let i=0;i<3000;i++){
    passAt(s,1e7+i/60,out);
    assert.ok(out.h>=0 && out.h<1.2);
    for(const [j,q] of [...out.players,out].entries()){
      assert.ok(Math.abs(q.x-s.x)<s.a-.25 && Math.abs(q.z-s.z)<s.b-.25);
      if(q.kick>.9) hits[j]++;
      if(prev) assert.ok(Math.hypot(q.x-prev[j].x,q.z-prev[j].z)<(j<2 ? .05 : .15));
    }
    prev=[...out.players,out].map(({x,z})=>({x,z}));
  }
  assert.ok(hits.every(x=>x>20));
  assert.equal(playLane({...world,terrain:{heightAt:x=>x*2}},f,1),null);
  assert.equal(playLane({...world,collide:()=>true},f,1),null);
  assert.equal(playChance(true,23,true),0);
  assert.ok(playChance(false,15,true)<playChance(true,15,true)/8);
  assert.ok(playChance(true,10,false)<playChance(true,16,false));
});

test('play needs daylight, a dry surface and clear visibility',()=>{
  const dry={rain:0,flakes:0,snow:0,fog:0,wet:0};
  assert.equal(playWeather(14,dry),true);
  assert.equal(playWeather(3,dry),false);
  assert.equal(playWeather(19,{...dry,solar:{sl:0,sd:0,cl:1,cd:1,noon:12}}),false);
  for(const key of Object.keys(dry))assert.equal(playWeather(14,{...dry,[key]:1}),false,key);
});

test('rare lawn play requires both grass and a nearby walking path, never a driving lane',()=>{
  const cell={green:[{t:'grass',o:rect(35,35,13,14)}],roads:[{p:[[24,35],[46,35]],t:'footway'}]};
  const w={city:{chunkIndex:index(cell)},built:index({}),terrain:ground};
  const find=()=>{ const sites=new PlaySites(w);
    for(let i=0;i<500;i++){const [s]=sites.nearby({x:35,z:35},15,true,i);if(s)return s;}
  };
  assert.ok(find());
  cell.roads[0].d=1;
  assert.equal(find(),undefined);
  cell.roads.length=0;
  assert.equal(find(),undefined);
});

test('play pauses for a passer-by and noise, resumes in sync and releases both rigs and the ball',async()=>{
  const { dummyScene }=await import('../js/characters/dummy.js');
  const { prepareAvatar }=await import('../js/characters/avatars.js');
  const { catalog,setCatalog }=await import('../js/characters/cast.js');
  const { setRaceTime,overrideTod }=await import('../js/worldclock.js');
  const { Playtime }=await import('../js/playtime.js');
  const previous=catalog(), children=['cf01','cm01'].map((id,i)=>{
    const {scene,mesh}=dummyScene({female:!i}), sex=i?'m':'f';
    const meta={id,sex,kind:'child'};
    prepareAvatar({...meta,scene,mesh,material:mesh.material,family:'dummy',meta});
    return meta;
  });
  const scene=new T.Scene(), sys=new Playtime(scene,{terrain:ground,city:{chunkIndex:index({})}});
  const s={...strip(30,40,1,0,3.95,.96),field:{game:'playground'},seed:3};
  sys.sites.nearby=()=>[s];
  const focus={x:22,z:36}, th={...focus,peds:[]};
  let t=10;
  const step=n=>{for(let i=0;i<n;i++){
    t+=.025;
    setRaceTime(t);
    sys.update(.025,focus,th,{max:200});
  }};
  setCatalog([...previous,...children]);
  overrideTod(.64);
  try{
    step(1);
    assert.deepEqual(sys.kids.map(p=>p.c.avatar.id),['cf01','cm01']);
    const kids=sys.kids, ball=sys.ball;
    for (const p of kids) p.c.setLod('near');
    let disposed=false;
    ball.geometry.addEventListener('dispose',()=>{disposed=true;});
    th.peds=[{x:30,z:40}];
    step(30);
    assert.equal(sys.delay,1);
    const stop=ball.position.clone();
    th.peds=[];
    sys.scare(30,42,12);
    step(40);
    assert.ok(ball.position.distanceTo(stop)<1e-6);
    step(170);
    assert.equal(sys.kids,kids);
    assert.equal(sys.delay,0);
    const expected=passAt(s,t,{players:[{},{}]});
    assert.equal(ball.position.x,expected.x);
    assert.equal(ball.position.z,expected.z);
    for(const p of kids)assert.ok(Math.abs(p.c.parts.armR.rotation.z)<1);
    sys.sites.nearby=()=>[];
    focus.x+=120;
    step(1);
    assert.ok(disposed && !ball.parent && kids.every(p=>!p.c.group.parent));
  }finally{
    sys.dispose();
    setRaceTime(null);overrideTod(null);setCatalog(previous);
  }
});

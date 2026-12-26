import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Group } = await import('three');
const { RescueCrew } = await import('../js/rescue-crew.js');
const { RoomChanges } = await import('../js/room-changes.js');
const { sharePeople } = await import('../js/room-people.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { makeCitizen } = await import('../js/citizen.js');
const { LINES } = await import('../js/rescue-voices.js');
const { project } = await import('../js/regions.js');

function setup(t,roll=.5,playerAid=false) {
  const scene = new Scene(), cit = makeCitizen({archetype:'m30',seed:22});
  cit.group.scale.setScalar(.9);
  scene.add(cit.group);
  const p = {cit,mesh:cit.group,x:23.45,z:-19.7,heading:.87,y:0,free:1,
    pid:33,hp:0,dead:true,deadT:64,state:'dead',_robbed:1,hitCd:0,lieY:0,
    ragdollPose:cit.ragdollPose,standPose:cit.standPose};
  const job = p.rescueCase = {p,confirmed:false,loaded:false};
  const draws=[],kills=[],hits=[];
  const peds=Object.assign(Object.create(Pedestrians.prototype),{
    peds:[p],scene,terrain:{heightAt:()=>214},_spawnBlood(){},panic(){},
    onPedKilled:q=>kills.push(q), onPedHit:q=>hits.push(q),
    sharedHit:()=>assert.fail('care does not replay damage'),
  });
  const service = {scene,peds,announce(){},vehicles:{cars:[]},
    rescueRoll(){draws.push(roll); return roll;}};
  let c;
  const replace=(ticket=job)=>{
    c?.dispose();
    const car = {mesh:new Group(),x:p.x+6,z:p.z,y:214,heading:1};
    c = new RescueCrew(service,{job:ticket,car,funeral:false,playerAid});
    return c;
  };
  replace();
  t.after(()=>{c.dispose(); cit.dispose();});
  function until(done,limit=60) {
    for(let i=0;i<30*limit;i++) {
      const completed = c.update(1/30);
      if (done(c,completed)) return c;
      if (completed) break;
    }
    assert.fail('Deadline in '+c.phase+' / '+job.cpr?.stage);
  }
  const time = at=>until(()=>job.cpr?.elapsed>=at);
  return {p,job,draws,kills,hits,service,replace,until,time};
}

function checkLines(care) {
  for (const [i,[at,key]] of care.lines.entries()) {
    const next=care.lines[i+1]?.[0] ?? care.elapsed;
    assert.ok(at+LINES[key][2]/1000 < next,key+' has a clean end');
  }
}

test('two CPR periods share one failed draw even across replacement, motion and a call',t=>{
  const {p,job,draws,replace,time,until}=setup(t);
  const first=time(4), care=job.cpr;
  assert.equal(care.stage,'compress');
  const before=care.elapsed;
  p.state='rag';
  first.update(.05);
  assert.equal(first.phase,'approach');
  assert.equal(care.elapsed,before);
  p.state='dead';
  p.z+=8; p.x-=3;
  const second=replace();
  time(9);
  assert.equal(care.stage,'check');
  time(16);
  assert.equal(care.stage,'retry');
  time(32);
  assert.ok(second.actors[1].phone.visible);
  assert.equal(job.confirmed,false);
  assert.equal(job.funeralCall,undefined);
  time(42);
  assert.equal(job.confirmed,false);
  const place=job.funeralCall;
  assert.deepEqual([place.x,place.y,place.z],[p.x,214,p.z]);
  const xy=project(place.lat,place.lon);
  assert.ok(Math.hypot(xy.x-p.x,xy.z-p.z)<.001);
  assert.ok(!place.acknowledged && !place.completed);
  replace();
  time(47.3);
  assert.equal(job.cpr,care);
  assert.equal(job.funeralCall,place);
  assert.ok(place.acknowledged && !place.completed && !job.confirmed);
  until(c=>c.phase==='return');
  assert.ok(job.confirmed && place.completed && !job.loaded);
  assert.ok(p.dead && p.hp===0 && p.state==='dead');
  until((c,completed)=>completed);
  assert.equal(draws.length,1);
  checkLines(care);
});

test('a ticket reissued for the same body keeps even a partially completed call',t=>{
  const {p,job,draws,time,until,replace}=setup(t);
  time(44);
  const next=p.rescueCase={p,confirmed:false,loaded:false};
  replace(next);
  until(()=>next.confirmed,20);
  assert.equal(next.cpr,job.cpr);
  assert.equal(next.funeralCall,job.funeralCall);
  assert.ok(next.funeralCall.completed && !next.loaded && p.dead);
  assert.equal(draws.length,1);
});

test('a change of ambulance after revival preserves the pulse and prior loot state',t=>{
  const {p,job,service,draws,hits,kills,replace,time,until}=setup(t,.499999);
  p.by={}; p.cause='střela'; p.vx=7; p.brawl=true;
  time(21);
  assert.ok(p.dead && !job.confirmed);
  time(23);
  const care=job.cpr;
  assert.ok(care.revived && !p.dead && p.hp>0 && p.state==='down' && !p.deadT);
  assert.ok(!p.by && !p.cause && !p.brawl && !p.vx && !p.fall);
  service.peds._ragStep(p,100);
  assert.equal(p.state,'down');
  replace();
  until(c=>c.phase==='fetch');
  checkLines(care);
  replace();
  until((c,done)=>done);
  assert.ok(job.loaded && !job.confirmed && !job.funeralCall && !p.dead);
  assert.equal(p._robbed,1);
  assert.equal(hits.length+kills.length,0);
  assert.equal(draws.length,1);
  assert.equal(job.cpr,care);
});

test('a real fatal car impact and a later fatal kick count as separate deaths',t=>{
  const {p,job,service,draws,hits,kills,time,until}=setup(t,0);
  const sys=service.peds;
  Object.assign(p,{state:'walk',dead:false,hp:100,heading:0,pose:0,speed:0});
  const car={x:p.x,z:p.z+2.6,y:214,len:4.5,wid:1.8,speed:19,heading:0};
  assert.ok(sys._carHit(car,p,1/60));
  for(let i=0;i<600 && p.state==='rag';i++) sys._ragStep(p,1/60);
  assert.equal(p.state,'dead');
  assert.equal(p.cause,'sražení autem');
  time(23);
  assert.ok(!p.dead && p.hp>0);
  assert.equal(draws.length,1);
  const first=job.cpr;
  assert.ok(sys.hurt(p,{move:'kick',dmg:120,cause:'kop'}));
  assert.ok(p.dead && !p.hp);
  until(()=>job.cpr!==first && job.cpr.revived);
  assert.equal(job.cpr.death,2);
  assert.equal(draws.length,2);
  assert.equal(hits.length,2);
  assert.equal(kills.length,2);
  assert.equal(p._robbed,1);
  // A revived driver or officer without a route cannot start walking along
  // a nonexistent schedule if the ticket is later cancelled.
  p.rescueCase=null;
  sys._ragStep(p,8);
  assert.equal(p.state,'down');
});

test('shared walker identity gives both peers the same outcome, independent of local position',t=>{
  const a=setup(t), b=setup(t);
  b.p.x+=1.3;
  for(const s of [a,b]) {
    delete s.service.rescueRoll;
    const slot={key:'road',gen:3,seed:s.p.pid,body:null};
    s.service.peds._pool=new Map([[slot.key,slot]]);
    const changes=new RoomChanges({uid:'medic',net:{sendEvent:()=>assert.fail('no repeated damage')}});
    sharePeople(changes,s.service.peds);
    const fall=['walker','road#3',1,'driver',[0,0,0,0,true]];
    assert.ok(changes.accept(fall));
    s.time(28);
    assert.equal(slot.held,1);
    assert.equal(changes.accept(fall),false);
    assert.deepEqual([...changes.rows.values()],[fall]);
    assert.ok(!s.kills.length && !s.hits.length);
  }
  assert.equal(a.job.cpr.roll,b.job.cpr.roll);
  assert.equal(a.job.cpr.revive,b.job.cpr.revive);
  assert.equal(a.p.dead,b.p.dead);
  assert.deepEqual(a.job.cpr.lines,b.job.cpr.lines);
});

test('player care returns to RoomAid without a roll, transport, phone call or HP write',t=>{
  const {job,draws,p,until}=setup(t,0,true);
  until((c,done)=>done,20);
  assert.ok(!job.cpr && !job.confirmed && !job.loaded && !job.funeralCall);
  assert.ok(p.dead && p.hp===0);
  assert.equal(draws.length,0);
});

test('all recorded Czech lines have audible samples within their own bank offsets',async()=>{
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const bank=decoder.decode(readFileSync(new URL('../public/assets/voices/rescue-cz.mp3',import.meta.url)));
    assert.deepEqual(bank.errors,[]);
    const mono=bank.channelData[0];
    let last=0;
    for (const [id,[speaker,start,length,text]] of Object.entries(LINES)) {
      assert.ok(speaker>=0 && speaker<=2 && text.length>2 && start>=last,id);
      last=start+length;
      assert.ok(last*bank.sampleRate/1000<=mono.length);
      const samples=mono.subarray(start*bank.sampleRate/1000,last*bank.sampleRate/1000);
      assert.ok(samples.some(x=>Math.abs(x)>.2),id);
      assert.ok(samples.every(x=>Number.isFinite(x) && Math.abs(x)<1),id);
    }
  } finally { decoder.free(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {Room} from '../server-city/room.js';
import {Armory} from '../js/armory.js';
import {nowMs} from '../js/worldclock.js';
import {WORLD_EPOCH_MS} from '../js/config.js';
import {streetFrame, readStreet, StreetRoom} from '../js/streetroom.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,PerspectiveCamera,Vector3}=await import('three');
const {FootCombat}=await import('../js/foot-combat.js');
const {Combat}=await import('../js/combat.js');
const {combatEvent,hearShot,streetShot}=await import('../js/room-combat.js');
const {Pedestrians}=await import('../js/pedestrians.js');
const {buildTimeline}=await import('../js/dwell.js');
const {installDummies}=await import('../js/characters/dummy.js');
installDummies();

const seconds=at=>(at-WORLD_EPOCH_MS)/1000;
const origin={x:0,z:0};
const player={pos:origin,y:0,heading:0};
const shot=(at,extra={})=>({id:'test-'+at,at,x:-5,y:1.4,z:0,end:{x:-5,y:1.4,z:-50},...extra});

// A real walking schedule, fixed to a single pavement for the duration of
// the test. The step still includes collisions, animation and room samples.
function pavement(t,at,{seed=4,z=0,heightAt=()=>0,world={},cross=[],side=0,group=false}={}) {
  const sys=new Pedestrians(new Scene(),{roads:[]},{heightAt});
  let wt=seconds(at);
  sys.world=world;
  sys.clock=()=>wt;
  const r={p:[[-40,z],[100,z]],w:2,t:'footway',d:0};
  const s={key:'0,0/1',seed,gen:5,steps:[{r,base:0,len:140,off:0,dir:1}],span:140,speed:1.25,lat:side,cross,
    tl:buildTimeline({span:140,speed:1.25,t0:wt-32,tEnd:wt+100,seed,stops:[],cross:[]})};
  if(group){
    r.p=[[-40,z,1,0,1],[100,z,1,0,1]];
    r._pedCum=[0,140];
    s.flow={phase:40-wt*s.speed,speed:s.speed,span:s.span,steps:s.steps,offset:0,pass:0};
  }
  sys._pool.set(s.key,s);
  const p=sys._attach(s,wt);
  p.prop=0; p.arch='f30';
  // Compare the ankles in the same world frame as the first walking step.
  p.mesh.rotation.y=p.heading;
  t.after(()=>{while(sys.peds.length) sys._drop(0); sys.batches.dispose()});
  return {sys,p,step(dt=1/60){
    wt+=dt; sys._streetSweep=Math.floor(wt*4);sys._sweepT=1;
    sys.update(dt,origin);
  }};
}

function client(sys) {
  const log={fire:0,flash:0,impact:0,bang:0,palac:0,shots:[],warnings:[],reports:[],hits:0};
  const peds=sys ?? {};
  const notify=peds.onGunfire?.bind(peds);
  peds.onGunfire=e=>{log.shots.push(e);notify?.(e)};
  peds.onBang=()=>log.bang++;
  const f=Object.assign(Object.create(FootCombat.prototype),{
    combat:{now:10,peds,targets:[],bullet(){log.hits++;return 'body'}},hands:{},
    world:{interiors:{visitors:null,palac:{visitors:{panic(){log.palac++}}}}},
    traffic:{onGunfire:e=>log.warnings.push(e)},cars:()=>[],arms:new Armory(),
    fx:{fire:()=>log.flash++,impact:()=>log.impact++},sounds:{fire:()=>log.fire++},
    stats:{shots:0},hud:{feedback(){}},alertAt:0,report:kind=>log.reports.push(kind),
  });
  f.arms.equip(2,false);
  return {f,log};
}

function link(a,b) {
  const room=new Room('free','coop',13);
  const mailbox=[];
  for (const id of ['one','two']) room.add(id,{player:{world:'free'},readyState:1,send(data){
    const {ev}=JSON.parse(data);
    if (ev) mailbox.push({to:id,ev});
  }},{x:0,z:0});
  a.f.emit=e=>room.onEvent('one',e);
  b.f.emit=e=>room.onEvent('two',e);
  return mailbox;
}

test('either shooter, full burst over the local Room relay, one noise alert, never replay a hit or a fine',()=>{
  const a=client(), b=client(), mail=link(a,b);
  const camera=new PerspectiveCamera();
  camera.position.set(0,1.4,0);
  for (const [source,other,to] of [[a,b,'two'],[b,a,'one']]) {
    const remote={...origin,state:{joined:1}};
    const start=source.log.shots.length;
    for (let i=0;i<8;i++) {
      source.f.combat.now+=.096;
      source.f.fire(player,camera,0);
      assert.equal(mail.length,1);
      const packet=mail.shift();
      assert.equal(packet.to,to);
      assert.notEqual(packet.ev.from,to);
      const wire=structuredClone(packet.ev);
      hearShot(packet.ev,remote,other.f,player);
      hearShot(wire,remote,other.f,player);
    }
    assert.equal(source.log.shots.length,start+8);
    assert.deepEqual(source.log.shots,other.log.shots);
    assert.deepEqual(source.log.warnings,other.log.warnings);
    assert.deepEqual(source.log.shots,source.log.warnings);
    assert.equal(new Set(source.log.shots.map(s=>s.id)).size,start+8);
    assert.equal(source.log.fire,start+8);
    assert.equal(other.log.fire,start+8);
    assert.equal(source.log.flash,other.log.flash);
    assert.equal(source.log.palac,other.log.palac);
    assert.equal(source.log.bang,start/8+1);
    assert.equal(other.log.bang,start/8+1);
  }
  for(const c of [a,b]) {
    assert.equal(c.log.hits,0);
    assert.deepEqual(c.log.reports,['strelba']);
    assert.equal(c.f.stats.shots,8);
  }
});

for (const slot of [1,9]) test('cabin hit with slot '+slot+' gives one injury and one local crime for all pellets',()=>{
  const a=client(), b=client(), mail=link(a,b);
  const car={mesh:{userData:{}},x:0,y:0,z:-18};
  const victim={car,hp:100,x:0,z:-18};
  const source={hurt(p,blow){
    a.log.hits++;
    p.hp=Math.max(0,p.hp-blow.dmg);
    p.dead=p.hp===0;
  }};
  car.mesh.userData.traceCar=()=>({kind:'body',object:victim,source,distance:18});
  a.f.combat=new Combat({peds:a.f.combat.peds});
  const crimes=[];
  a.f.combat.onCrime((kind,x,z)=>crimes.push([kind,x,z,a.f.resolvingShot]));
  a.f.cars=()=>[car];
  a.f.arms.equip(slot,false);
  const camera=new PerspectiveCamera();
  camera.position.set(0,1.408,0);
  a.f.fire(player,camera,0);
  assert.equal(mail.length,1);
  const {ev}=mail[0];
  const r={...origin};
  hearShot(ev,r,b.f,player);
  hearShot(ev,r,b.f,player);
  assert.deepEqual(a.log.shots,b.log.shots);
  assert.equal(a.log.shots.length,1);
  assert.ok(a.log.shots[0].occupant);
  assert.equal(a.log.shots[0].end.z,-18);
  assert.deepEqual([a.log.hits,b.log.hits,a.log.reports,b.log.reports],[1,0,[],[]]);
  assert.equal(victim.hp,slot===1 ? 66 : 0);
  assert.deepEqual(crimes,[[slot===1 ? 'postreleni' : 'zabiti',0,-18,true]]);
  assert.equal(a.f.resolvingShot,false);
});

test('melee keeps the material impact, stale, malformed, out-of-range and other-region events are silent',()=>{
  const {f,log}=client(), r={...origin,state:{joined:17}};
  const a={x:0,y:1,z:0}, b={x:1,y:1,z:0};
  const punch=combatEvent(0,a,b,{material:'glass',normal:{x:-1,y:0,z:0}},false);
  streetShot(punch,f);
  hearShot(punch,r,f,player);
  const e=combatEvent(1,a,b,null,false);
  for (const extra of [{seq:-1},{at:e.at-1500},{at:e.at+500},{rg:'sc-mahe'},{start:[28,1,1]},
    {end:[0,1,900]},{end:[0,1,NaN]},{slot:100}]) hearShot({...e,...extra},r,f,player);
  hearShot(e,{...r,state:{rg:'sc-mahe'}},f,player);
  assert.deepEqual([log.impact,log.shots.length,log.warnings.length,log.fire,log.palac],[1,0,0,0,0]);
  hearShot(e,r,f,player);
  const legacy={slot:1,start:e.start,end:e.end};
  hearShot(legacy,r,f,player);
  hearShot(legacy,r,f,player);
  assert.equal(log.shots.length,2);
});

test('same identities and sloped escape at 20/60 Hz, each facing away, then recover the timetable',t=>{
  const at=Math.round(nowMs());
  const heightAt=x=>.07*x;
  const low=pavement(t,at,{heightAt}), high=pavement(t,at,{heightAt});
  const a=client(low.sys), b=client(high.sys);
  const ev=combatEvent(2,{x:-5,y:1.4,z:0},{x:-5,y:1.4,z:-50},null,false);
  ev.at=at;
  streetShot(ev,a.f);
  hearShot(ev,{x:-5,z:0},b.f,player);
  assert.deepEqual(low.p.fright,high.p.fright);
  assert.equal(low.p.fright.dir,1);
  const first=low.p.fright.start;
  let gap=0, fastest=0;
  for (let i=0;i<48;i++) {
    low.step(1/20);
    for(let k=0;k<3;k++) high.step();
    if(i===5) for(const c of [low,high]) {
      c.sys.onGunfire(shot(at+300));
      assert.equal(c.p.fright.start,first);
    }
    gap=Math.max(gap,Math.abs(low.p.x-high.p.x));
    fastest=Math.max(fastest,low.p.speed);
    assert.ok(Math.abs(low.p.mesh.position.y-heightAt(low.p.x))<.035);
  }
  assert.ok(gap<.012 && fastest>3.5 && low.p.x>6);
  assert.ok(-Math.sin(low.p.heading)>.96);
  t.diagnostic(JSON.stringify({gap,fastest,low:low.p.x,high:high.p.x}));
  for (let i=0;i<750;i++) {
    const prev=low.p.x;
    low.step(1/20);
    assert.ok(Math.abs(low.p.x-prev)<.30);
  }
  assert.equal(low.p.fright,null);
  assert.equal(low.p.rush,0);
  assert.ok(Math.abs(low.p.speed-1.25)<.001);
});

test('the visible driver matters away from the shooter, a wall changes flight to a reflex with planted feet',t=>{
  const at=Math.round(nowMs());
  const witness=pavement(t,at), blocked=pavement(t,at,{world:{buildingHitAt:x=>x<-2 && x>-3}}), far=pavement(t,at);
  const fire=shot(at,{x:-80,end:{x:-8,y:1.4,z:0},occupant:true});
  witness.sys.onGunfire(fire);
  far.sys.onGunfire({...fire,occupant:false});
  assert.equal(witness.p.fright.dir,1);
  assert.ok(!far.p.fright);
  const j=blocked.p.cit.parts;
  const foot=()=>j.footL.getWorldPosition(new Vector3());
  const start=foot();
  blocked.sys.onGunfire(shot(at));
  assert.equal(blocked.p.fright.dir,0);
  for(let i=0;i<25;i++) {witness.step();blocked.step();}
  assert.ok(j.body.position.y<-.15 && j.kneeL.rotation.x<-1.1 && j.torso.rotation.x<-.45);
  assert.ok(start.distanceTo(foot())<.01);
  assert.equal(blocked.p.x,0);
  t.diagnostic(JSON.stringify({hip:j.body.position.y,knee:j.kneeL.rotation.x,footDrift:start.distanceTo(foot())}));
});

test('a compact witness keeps identity, bends the knees and releases the rig after the danger passes',t=>{
  const at=Math.round(nowMs());
  const {p,sys,step}=pavement(t,at,{group:true,z:29,world:{buildingHitAt:x=>x<-2}});
  const pid=p.pid, model=p.cit.avatar.id;
  assert.ok(p.cit.compact);
  sys.onGunfire(shot(at,{z:29}));
  for(let i=0;i<20;i++) step();
  assert.equal(p.fright.dir,0);
  assert.equal(p.cit.avatar.id,model);
  assert.ok(p.cit.human && p.cit.parts.kneeL.rotation.x< -1.1 && p.mesh.parent===sys.scene);
  for(let i=0;i<180;i++) step();
  assert.ok(p.cit.compact && !p.fright && !p.mesh.parent);
  assert.equal(p.pid,pid);
  assert.equal(p.cit.avatar.id,model);
});

test('a wall, a car, a cliff and the kerb close escape routes, including obstacles appearing mid-run',t=>{
  const at=Math.round(nowMs());
  for (const obstacle of ['wall','gate','car','cliff','kerb','asphalt']) {
    const {p,sys,step}=pavement(t,at);
    sys.onGunfire(shot(at));
    for(let i=0;i<45;i++) step();
    assert.ok(p.x>0);
    const stop=p.x+1.5;
    if (obstacle==='wall') sys.world.buildingHitAt=x=>x>=stop;
    if (obstacle==='gate') sys.world.collide=(probe,r)=>probe.x+r>=stop;
    if (obstacle==='car') sys.hulls=[{x:stop+1,z:0,y:0,heading:0,len:4,wid:2}];
    if (obstacle==='cliff') sys.terrain.heightAt=x=>x>=stop ? -5 : 0;
    if (obstacle==='kerb') p.cross.push({g0:stop+40,g1:stop+44,a0:stop+40,a1:stop+44});
    if (obstacle==='asphalt') sys.drive.on=x=>x>=stop;
    for(let i=0;i<80;i++) {step();assert.ok(p.x<stop,obstacle)}
    assert.equal(p.speed,0);
  }
  const corner=pavement(t,at,{world:{buildingHitAt:x=>x>1}});
  corner.sys.onGunfire(shot(at));
  assert.equal(corner.p.fright.dir,0);
});

test('facing, a near miss and a repeatable range of reactions to the same shot',t=>{
  const at=Math.round(nowMs());
  const {sys,p}=pavement(t,at);
  const ahead=shot(at,{x:20,end:{x:20,y:1.4,z:-50}});
  const line=()=>Array.from({length:24},(_,pid)=>({...p,pid}));
  const before=line(), after=line().reverse();
  const back={...p,heading:p.heading+Math.PI};
  sys.peds=[...before,back,...after];
  sys.onGunfire(ahead);
  assert.deepEqual(before.map(x=>x.fright),after.reverse().map(x=>x.fright));
  assert.deepEqual(new Set(before.map(x=>x.fright.dir)),new Set([-1,0]));
  assert.equal(back.fright.dir,2);
  const local=shot(at+80,{x:40,end:{x:-50,y:1.35,z:0}});
  sys.onGunfire(local);
  assert.equal(back.fright.dir,-1);
  const previous={...back.fright};
  sys.onGunfire({...local,at:at+210});
  assert.deepEqual(back.fright,previous);
  sys.peds=[p];
});

test('people who are held, being helped, boarding, hurt or crossing are not taken over',t=>{
  const at=Math.round(nowMs()), {p,sys}=pavement(t,at);
  for (const except of [{state:'ko'},{state:'brawl'},{state:'held'},{state:'board'},{hp:40},{carried:true},
    {sidestep:{}},{dead:true},{fall:{}},{cross:[{g0:39,g1:47}]},{pose:2}]) {
    const q={...p,...except};
    sys.peds=[q];
    sys.onGunfire({...shot(at),id:JSON.stringify(except)});
    assert.ok(!q.fright);
    assert.equal(q.hp,except.hp??100);
  }
  sys.peds=[p];
  sys.onGunfire(shot(at));
  assert.ok(p.fright);
  sys.hold(p,true);
  assert.equal(p.fright,null);
  assert.equal(p.state,'held');
});

test('a second shooter ahead closes the escape, a real injury then takes priority over cover',t=>{
  const at=Math.round(nowMs()), {p,sys,step}=pavement(t,at);
  sys.onGunfire(shot(at));
  for(let i=0;i<60;i++) step();
  assert.ok(p.x>1 && p.speed>3);
  const stop=p.x, x=stop+5;
  sys.onGunfire(shot(at+1000,{x,end:{x,y:1.35,z:50}}));
  for(let i=0;i<20;i++) step();
  assert.equal(p.x,stop);
  assert.equal(p.speed,0);
  assert.ok(p.cit.parts.body.position.y<-.15);
  sys.hurt(p,{by:'bullet',dmg:34,panic:0,blood:0});
  assert.equal(p.fright,null);
  assert.equal(p.hp,66);
  sys.onGunfire(shot(at+1333));
  assert.ok(!p.fright);
});

test('street sample corrects a missing shot or wrong reflex without another alert or remote damage',t=>{
  const at=Math.round(nowMs());
  const a=pavement(t,at), b=pavement(t,at);
  b.sys.street=new StreetRoom();
  a.sys.onGunfire(shot(at,{x:6,end:{x:6,y:1,z:-23}}));
  b.sys.onGunfire(shot(at));
  assert.equal(a.p.fright.dir,-1);
  assert.equal(b.p.fright.dir,1);
  let worst=0;
  for(let i=0;i<12;i++){
    for(let k=0;k<15;k++) a.step();
    const frame=streetFrame(origin,{cars:[]},a.sys,null,a.sys.now());
    assert.equal(frame.fright.length,1);
    if(i===2) b.p.fright=null;
    for(let k=0;k<(i ? 5 : 7);k++) b.step(.05);
    b.sys.street.frame=readStreet(JSON.parse(JSON.stringify(frame)),origin,b.sys.now());
    b.step(0);
    for(let k=0;k<6;k++) a.step();
    worst=Math.max(worst,Math.abs(a.p.x-b.p.x));
    assert.equal(b.p.fright.dir,-1);
    assert.equal(b.p.hp,100);
    // Compare at the same time on the next iteration.
    for(let k=0;k<2;k++) b.step(.05);
  }
  t.diagnostic('worst position gap '+worst);
  assert.ok(worst<.10);
});

test('a later walking sample supersedes a local false alarm, a pre-shot sample cannot',t=>{
  const at=Math.round(nowMs());
  const a=pavement(t,at), b=pavement(t,at);
  b.sys.street=new StreetRoom();
  b.sys.onGunfire(shot(at));
  function sample() {
    const f=streetFrame(origin,{cars:[]},a.sys,null,a.sys.now());
    assert.ok(!f.fright);
    b.sys.street.frame=readStreet(f,origin,b.sys.now());
    b.step(0);
  }
  sample();
  assert.ok(b.p.fright);
  for (let i=0;i<35;i++) {a.step(); b.step()}
  sample();
  assert.equal(b.p.fright,null);
  assert.equal(b.p.calm,0);
  assert.equal(b.p.rush,0);
  for (let i=0;i<15;i++) {a.step(); b.step()}
  assert.ok(Math.abs(a.p.x-b.p.x)<.01);
});

test('optional reactions are bounded and malformed details cannot discard the base walking sample',t=>{
  const at=Math.round(nowMs()), {p,sys}=pavement(t,at);
  sys.onGunfire(shot(at));
  const peds=Array.from({length:65},(_,i)=>({...p,sch:{...p.sch,key:'0,0/'+i}}));
  const frame=streetFrame(origin,{cars:[]},{peds},null,sys.now());
  assert.equal(frame.fright.length,32);
  const decode=fright=>readStreet({...frame,fright},origin,sys.now()).sets[1];
  const good=decode(frame.fright);
  assert.equal(good.size,65);
  assert.ok(good.get('0,0/0').fright);
  assert.equal(good.get('0,0/32').fright,undefined);
  const row=frame.fright[0];
  for (const bad of [Array(33).fill(row),[[0,0,180,0,1,1600]],[[0,700,400,-1,-1,0]],
    [[0,0,200,1,2,1200]],[[0,0,200,1,1,NaN]],[[0,0,200,1,1,1700]],[[66,...row.slice(1)]]]) {
    const walkers=decode(bad);
    assert.equal(walkers.size,65);
    assert.ok(!walkers.get('0,0/0').fright);
  }
});

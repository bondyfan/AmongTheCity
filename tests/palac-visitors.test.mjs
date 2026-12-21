import test from 'node:test';
import assert from 'node:assert/strict';
import { Solids } from '../js/palac/physics.js';
import { H,BASE,worldAt } from '../js/palac/plan.js';
import { units } from '../js/palac/units.js';
import { hall,deck } from '../js/palac/gallery.js';
import { exterior } from '../js/palac/facade.js';
import { shop } from '../js/palac/shops.js';
import { circuits } from '../js/palac/visitor-routes.js';

const solid=new Solids();
solid.ramps(()=>220.3);
const k={solids:solid,box(u,v,y,w,d,h,col,m,kind){
  if(kind&&w>0&&d>0)solid.add(u,v,y,w,d,h,kind===true?'wall':kind);
},quad(){},sign(){}};
exterior(k);
deck(k,3);
for(const n of [0,1,2])hall(k,n);
for(const t of units)shop(k,t);

function clear(u,v,n) {
  const p=worldAt(u,v),y=BASE+n*H;
  return !solid.push(p,.38,y+.18,y+1.78) && Math.abs(solid.floor(p.x,p.z,y+.55)-y)<.03;
}
test('Both directions on every shopping trip have solid ground and clearance for a pedestrian',()=>{
  const blocked=[];
  for(const {key,level,legs} of circuits) for(const {u,v,du,dv,start,end} of legs){
    const steps=Math.ceil((end-start)/.08);
    assert.ok(steps>0);
    for(let i=0;i<=steps;i++){
      const d=(end-start)*i/steps,x=u+du*d,z=v+dv*d;
      if(!clear(x,z,level)){
        blocked.push(key+' '+[u,v]+' to '+[u+du*(end-start),v+dv*(end-start)].map(v=>v.toFixed(1))+' at '+[x,z].map(v=>v.toFixed(2)));
        break;
      }
    }
  }
  assert.equal(blocked.length,0,blocked.join('\n'));
});

import { register } from 'node:module';
import { actors,actorSource,stepActor } from '../js/npc-impact.js';
import { traceModels } from '../js/interior-ray.js';
import { Combat } from '../js/combat.js';
import { CrimeLaw } from '../js/crimelaw.js';
import { ARMS } from '../js/armory.js';
import { shotPath,segment } from '../js/foot-trace.js';
import { local } from '../js/palac/plan.js';
import { WorldRepairs,EMPTY_MS,UNUSED_MS } from '../js/world-repairs.js';
import { RoomChanges } from '../js/room-changes.js';
import { shoppers,locate,escape } from '../js/palac/visitor-motion.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { Visitors }=await import('../js/palac/visitors.js');
const { FootCombat }=await import('../js/foot-combat.js');
const { hearShot }=await import('../js/room-combat.js');
const { installDummies }=await import('../js/characters/dummy.js');
installDummies();

const start=30658912.514;
function mall(t,uid) {
  const events=[];
  const now={t:start};
  const scene=new Scene(), model={solid,bb:{minX:758,maxX:966,minZ:-720,maxZ:-475},tracePieces:solid.tracePieces.bind(solid)};
  const world={scene,interiors:{palac:model,traceImpact:(o,d,r)=>traceModels([model],o,d,r)}};
  const changes=new RoomChanges({uid,net:{sendEvent:ev=>events.push(structuredClone({...ev,from:uid}))}});
  if(uid){
    world.repairs=new WorldRepairs(()=>now.t*1000);
    world.repairs.connect(changes);
  }
  const visitors=model.visitors=new Visitors(world,solid,()=>now.t);
  t.after(()=>visitors.dispose());
  function tick(frames=1,u=96,v=23,n=0,quality=true) {
    for(let i=0;i<frames;i++){
      now.t+=1/60;
      visitors.step(1/60,scene,u,v,n,quality);
    }
  }
  return {scene,world,visitors,changes,events,now,tick};
}

test('Shared schedules cross shop doors, stop to browse and recover from panic without cutting across obstacles',()=>{
  const slots=shoppers();
  assert.ok(slots.size>=180);
  let entries=0,stops=0,runs=0;
  for(const s of slots.values()){
    const inside=()=>units.some(t=>t.level===s.level && s.u>t.u && s.u<t.u+t.w && s.v>t.v && s.v<t.v+t.d);
    locate(s,start);
    const wasInside=inside(), arc=s.arc;
    locate(s,start+1);
    if(wasInside!==inside())entries++;
    if(s.arc===arc)stops++;
    const u=s.u-s.leg.du*2,v=s.v-s.leg.dv*2;
    escape(s,start+1,u,v);
    for(let j=1;j<=120;j++){
      const before=s.arc;
      locate(s,start+1+j*.25);
      assert.ok(Math.abs(s.arc-before)<=1.05);
      if(Math.abs(s.arc-before)>.7)runs++;
      assert.ok(clear(s.u,s.v,s.level),s.id);
    }
    const late={route:s.route,phase:s.phase};
    locate(late,start+31);
    assert.equal(s.arc,late.arc);
  }
  assert.ok(entries>0 && stops>5 && runs>600);
});

test('Local density is bounded, with no actors left behind when the mall streams out',t=>{
  const {scene,world,visitors,events,tick}=mall(t,'local');
  for(const [u,v,n] of [[96,23,0],[146,67,0],[150,144,1],[147,163,2]]){
    tick(56,u,v,n);
    assert.equal(actors(scene).size,visitors.people.size);
    const same=[...actors(scene)].filter(p=>Math.abs(p.floor-BASE-n*H)<.1);
    assert.ok(same.length>=10,'only '+same.length+' near '+[u,v,n]);
    assert.ok(actors(scene).size<=42);
    for(const p of same){
      const xy=local(p.x,p.z);
      assert.ok(clear(xy.u,xy.v,n));
    }
  }
  tick(40,146,67,0,false);
  assert.ok(visitors.people.size<=23);
  assert.equal(events.length,0);
  visitors.unload();
  assert.equal(actors(scene).size,0);
  tick(10);
  assert.ok(actors(scene).size>0);
  visitors.dispose();
  assert.equal(actors(scene).size,0);
  assert.equal(world.repairs.listeners.get('palac-npc').size,0);
});

function line(world,p,offset=.9) {
  const chest=p.cit.joints().chest;
  for(let i=0;i<12;i++){
    const a=chest.clone();
    a.x+=offset*Math.cos(i*.52);
    a.z+=offset*Math.sin(i*.52);
    const {dir}=segment(a,chest);
    const hit=shotPath(world,a,dir,a,75,[],[]).hit;
    if(hit?.object===p && hit.kind==='body')return {a,dir,hit};
  }
}

test('Pistol and SMG fire use the ordinary shoulder ray, crime rules and fall on the correct deck without repairs',t=>{
  const {world,visitors,tick}=mall(t);
  tick(47,145,145,1);
  const target=[...actors(world.scene)].find(p=>p.floor>BASE+5 && p.venueWitnesses(40).length && line(world,p));
  assert.ok(target);
  const {a,dir}=line(world,target);
  const combat=new Combat(),crimes=[],wanted=[];
  const law=new CrimeLaw({wanted:{add:k=>wanted.push(k)}});
  combat.onCrime((k,x,z,p)=>{crimes.push(k);law.report(k,x,z,p);});
  const foot=Object.assign(Object.create(FootCombat.prototype),{world,combat,cars:()=>[],stats:{shots:0},
    hands:{},hud:{feedback(){}},sounds:{fire(){}},fx:{fire(){}},alertAt:0,report(){}});
  const player={pos:a,y:a.y-1.76*.8,heading:0};
  for(const slot of [1,2,2,2]){
    foot.arms={slot,gun:ARMS[slot]};
    foot.fire(player,{position:a,getWorldDirection:v=>v.copy(dir)},0);
    assert.equal(foot.stats.last.kind,'body');
  }
  assert.equal(target.hp,0);
  assert.ok(target.dead && target.fall);
  assert.deepEqual(crimes,['postreleni','postreleni','postreleni','zabiti']);
  law.update(30);
  assert.ok(wanted.includes('zabiti'));
  for(const s of visitors.slots.values())if(s.alarm)assert.equal(s.level,1);
  assert.ok([...visitors.slots.values()].filter(s=>s.alarm).length>=8);
  const frozen=target.mesh.position.clone();
  for(let i=0;i<300;i++)stepActor(target,1/60);
  assert.equal(target.state,'dead');
  assert.ok(target.cit.joints().hips.y>BASE+H);
  tick(20,145,145,1);
  assert.ok(target.mesh.position.distanceTo(frozen)<2);
  assert.notEqual(shotPath(world,a,dir,a,75,[],[]).hit?.object,target);
});

test('Real shop glass and floor slabs stop a shot before the shopper',t=>{
  const {world,tick}=mall(t);
  tick(45,34,40,0);
  const p=[...actors(world.scene)].find(p=>p.floor<BASE+1);
  const shot=(from,to)=>{
    const a={...worldAt(...from),y:BASE+from[2]},b={...worldAt(...to),y:BASE+to[2]};
    p.mesh.position.set(b.x,BASE,b.z);
    const hit=shotPath(world,a,segment(a,b).dir,a,8,[],[]).hit;
    assert.equal(hit?.source,'interiors');
    assert.equal(p.hp,100);
  };
  shot([46.5,31.5,1.2],[43.5,31.5,1.2]);
  shot([35,40,H+1.1],[35,40,1.1]);
});

test('Two clients exchange only damage, replay during streaming and replace casualties before repair',t=>{
  const a=mall(t,'a'),b=mall(t,'b');
  a.tick(48);b.tick(48);
  const [id,c]=[...a.visitors.people].find(([,c])=>line(a.world,c.casualty));
  const p=c.casualty,q=b.visitors.people.get(id).casualty;
  assert.ok(p.mesh.position.distanceTo(q.mesh.position)<.001);
  const {hit}=line(a.world,p);
  const combat=new Combat(),player={pos:hit.point};
  combat.bullet(hit,34,player);
  assert.equal(a.events.length,1);
  const event=a.events[0];
  assert.equal(event.row[1],'palac-npc:'+id);
  b.changes.receive(event);
  b.changes.receive(event);
  assert.equal(q.hp,66);
  assert.equal(b.events.length,0);
  b.visitors.unload();
  b.tick(48);
  assert.equal(b.visitors.people.get(id).casualty.hp,66);
  a.tick(48);
  combat.bullet({...hit,kind:'head'},25,player);
  assert.equal(a.events.length,2);
  b.changes.receive(a.events[1]);
  const down=b.visitors.people.get(id).casualty;
  assert.ok(down.dead);
  const fall=down.fall;
  const [,,,,[data],pos]=a.events[1].row;
  b.visitors.receive(id,data,pos);
  assert.equal(down.fall,fall);
  assert.equal(b.events.length,0);
  const late=mall(t,'late');
  late.changes.receive(a.events[1]);
  late.visitors.dispose();
  const next=new Visitors(late.world,solid,()=>late.now.t);
  next.step(.016,late.scene,96,23,0,true);
  assert.equal(next.slots.get(id).hit.hp,0);
  assert.ok(!next.people.has(id));
  next.dispose();

  b.now.t+=22;b.tick();
  assert.ok(!actors(b.scene).has(down));
  assert.ok(!b.visitors.people.has(id));
  b.now.t+=36;b.tick();
  const s=b.visitors.slots.get(id);
  b.tick(48,s.u,s.v,s.level);
  const replacement=b.visitors.people.get(id).casualty;
  assert.ok(replacement!==down && replacement.hp===100 && !replacement.dead);
  b.visitors.receive(id,data,pos);
  assert.equal(replacement.hp,100);
  b.world.repairs.tick(pos,new Map(),pos.born+UNUSED_MS);
  assert.equal(s.record,null);
  assert.equal(b.events.length,0);
});

test('Remote shots cause flight on that floor only. Invalid damage and repairs do not send events',t=>{
  const {world,tick,visitors,events}=mall(t,'peer');
  tick(45);
  const a={...worldAt(95,23),y:BASE+1.3};
  const foot={world,sounds:{fire(){}},fx:{fire(){}},combat:{}};
  const event={slot:2,start:[a.x,a.y,a.z],end:[a.x+12,a.y,a.z]};
  hearShot(event,{x:a.x,z:a.z},foot,{pos:a});
  tick(70);
  assert.ok(visitors.visible.filter(s=>s.speed>2.5).length>4);
  assert.ok(!visitors.visible.some(s=>s.level===1 && s.alarm));
  const [id,c]=visitors.people.entries().next().value;
  const p=c.casualty,pos={x:p.x,z:p.z};
  const s=visitors.slots.get(id);
  const data={hp:0,at:start,arc:s.drawn,vx:1,vz:0};
  for(const extra of [{arc:1e6},{hp:-1},{at:NaN},{hp:'0'},{vx:9},{at:start+500}])
    visitors.receive(id,{...data,...extra},pos);
  visitors.receive(id,data,{x:pos.x+3,z:pos.z});
  assert.equal(p.hp,100);
  assert.equal(events.length,0);
  actorSource(world).hurt(p,{dmg:34,by:'bullet',vx:1,vz:0});
  assert.equal(events.length,1);
  const far={x:pos.x+1500,z:pos.z};
  const time=events[0].row[5].born;
  world.repairs.tick(far,new Map(),time);
  world.repairs.tick(far,new Map(),time+EMPTY_MS);
  assert.equal(p.hp,100);
  assert.equal(s.alarm,null);
  assert.equal(events.length,1);
});

test('After a crowd is lost, nearby shops fill again in under a minute, without spawning callers or invisible targets',t=>{
  const {world,scene,visitors,now,tick,events}=mall(t,'group');
  tick(60);
  const local=[...actors(scene)].filter(p=>Math.abs(p.floor-BASE)<.1);
  assert.ok(local.length>=12);
  for(const p of local)actorSource(world).hurt(p,{dmg:100,by:'bullet',vx:1,vz:0});
  assert.equal(events.length,local.length);
  assert.ok(local.every(p=>p.dead));
  now.t+=23;
  tick(16);
  assert.ok(local.every(p=>!actors(scene).has(p)));
  now.t+=34;
  tick(60);
  const back=[...actors(scene)].filter(p=>Math.abs(p.floor-BASE)<.1);
  assert.ok(back.length>=12);
  assert.ok(back.every(p=>p.hp===100 && !p.dead && p.mesh.visible));
  assert.equal(visitors.people.size,actors(scene).size);
  assert.equal(events.length,local.length);
});

test('Counter queues separate and a repair immediately retires a falling body',t=>{
  const {world,scene,visitors,now,tick,events}=mall(t,'counter');
  tick(55,147,163,2);
  const s=visitors.slots.get('cinema-0');
  const next=visitors.slots.get('cinema-1');
  next.phase=s.phase;
  tick(35,147,163,2);
  const a=visitors.people.get(s.id).casualty,b=visitors.people.get(next.id).casualty;
  assert.ok(a.mesh.position.distanceTo(b.mesh.position)>.5);
  actorSource(world).hurt(a,{dmg:100,by:'bullet',vx:1,vz:0});
  assert.ok(a.fall);
  const pos=events[0].row[5];
  world.repairs.tick(pos,new Map(),now.t*1000+UNUSED_MS);
  assert.ok(!actors(scene).has(a));
  assert.equal(s.hit,null);
  visitors.receive(s.id,null,pos);
  tick(3,147,163,2);
  assert.equal(visitors.people.get(s.id).casualty.hp,100);
  assert.equal(events.length,1);
});

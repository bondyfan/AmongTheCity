import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Scene, Vector3 } from '../libs/three.module.js';
import { createPlayerHitFeedback } from '../js/player-hit/feedback.js';
import { createImpact } from '../js/player-hit/impact.js';
import { createDirectionHUD } from '../js/player-hit/direction.js';
import { RoomPvp } from '../js/room-pvp.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Gunfire} = await import('../js/copfire.js');
const {makeCitizen} = await import('../js/citizen.js');
let i=0;
const foot = { foot:true, x:0, y:0, z:0 };
const shot = () => ({ point:{x:0,y:1,z:0}, source:{x:0,y:1,z:8}, damage:12, armor:0, kind:'police' });

async function setup(t) {
  const vitals = await import('../js/vitals.js?hit='+ ++i);
  const scene = new Scene(), camera = new PerspectiveCamera(65,16/9);
  camera.position.set(0,1.5,4);
  const events=[], voices=[], arcs=new Set(), dry={};
  const previous = globalThis.document;
  globalThis.document = {
    getElementById:id=>id==='hud' && {append:node=>arcs.add(node)},
    createElement:()=>({style:{setProperty(k,v){this[k]=v;}},setAttribute(){},remove(){arcs.delete(this);}}),
  };
  const ctx = {
    sampleRate:48000,
    createBuffer(channels,n) {
      assert.equal(channels,1);
      const data = new Float32Array(n);
      return {getChannelData:()=>data};
    },
    createBufferSource:()=>({
      connect(bus){assert.equal(bus,dry);},
      start(){voices.push(this);}, stop(){this.stopped=true;}, disconnect(){this.disconnected=true;},
    }),
  };
  const status = {playing:true, audio:true};
  let seed=5;
  const hud = createDirectionHUD();
  const feedback = createPlayerHitFeedback({scene, enabled:()=>status.playing,
    random:()=> (seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296,
    audio:()=>status.audio && {ctx,dry},
    createDirectionHUD:()=>({...hud,hit:e=>{events.push(e);hud.hit(e);}})});
  vitals.onRevive(feedback.reset);
  const gun = new Gunfire({feedback,vitals,rnd:()=>.25});
  const step = (dt=.04) => { feedback.update(dt,camera); return scene.getObjectByName('Player hit drops'); };
  t.after(()=>{
    feedback.dispose();
    if (previous===undefined) delete globalThis.document;
    else globalThis.document=previous;
  });
  return {gun, feedback, step, vitals, camera, events, voices, arcs, status};
}

test('police: one measured loss, the actual ray, opposing spray and a camera-relative arc', async t=>{
  const {gun,feedback,step,vitals,events,voices,arcs,camera}=await setup(t);
  vitals.addArmour(5);
  assert.equal(gun.shoot(0,1.5,8,foot,false),'foot');
  const mesh=step();
  assert.equal(events.length,1);
  const e=events[0];
  assert.deepEqual(e.source,{x:0,y:1.5,z:8});
  assert.ok(Math.abs(e.point.z-.28)<1e-6);
  assert.deepEqual([e.kind,e.damage,e.armor,vitals.hp()],['police',5.25,5,94.75]);
  assert.ok(mesh.isInstancedMesh && mesh.visible && mesh.count<=9);
  const z = Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[i*16+14]);
  assert.ok(z.some(v=>v>e.point.z) && z.some(v=>v<e.point.z));
  feedback.hit(e);
  assert.equal(voices.length,1);
  assert.equal(arcs.size,1);
  const arc=[...arcs][0].style;
  assert.ok(Math.cos(parseFloat(arc['--bearing']))<-.99);
  camera.rotation.y=Math.PI;
  step(.32);
  assert.ok(Math.cos(parseFloat(arc['--bearing']))>.99);
  assert.equal(mesh.visible,false);
  step(1);
  assert.equal(arcs.size,0);
});

test('cover, miss, car shell and vest are bloodless, cabin uses the seated chest before a fatal ejection',async t=>{
  const {gun,step,vitals,events,voices,arcs}=await setup(t);
  gun.city={buildingAt:(x,z)=>z>2 && z<4};
  assert.equal(gun.shoot(0,1.5,8,foot,false),'blocked');
  gun.city=null;
  gun.rnd=()=>.5;
  assert.equal(gun.shoot(0,1.5,85,foot,false),'miss');
  const chest=new Vector3(-.32,1.09,.24);
  const car={x:0,y:0,z:0,seats:[{_cit:{joints:()=>({chest})}}]};
  const surfaces=[];
  gun.fx={fire:(o,d,end,hit)=>surfaces.push(hit?.material)};
  let draws=[.25,.25,.25,.25,.9];
  gun.rnd=()=>draws.shift()??.25;
  assert.equal(gun.shoot(0,1.5,8,{car},false),'car');
  assert.equal(car.damage,.012);
  assert.deepEqual([events.length,voices.length,vitals.hp(),step()],[0,0,100,undefined]);
  vitals.addArmour(7);
  assert.equal(gun.shoot(0,1.5,8,{car},false),'cabin');
  assert.deepEqual([events[0].damage,events[0].armor,voices.length,arcs.size,step()],[0,7,1,1,undefined]);
  vitals.damage(98);
  vitals.onDown(()=>chest.set(90,90,90));
  assert.equal(gun.shoot(0,1.5,8,{car},false),'cabin');
  assert.deepEqual(events[1].point,{x:-.32,y:1.09,z:.24});
  assert.deepEqual(surfaces,['metal',undefined,undefined]);
  assert.equal(events[1].damage,2);
  car.x+=1;
  const drops=step();
  assert.ok(drops.visible && Math.abs(drops.instanceMatrix.array[12]-.68)<.15);
  gun.shoot(0,1.5,8,foot,false);
  assert.equal(events.length,2);
  vitals.revive();
  assert.equal(arcs.size,0);
  assert.ok(!drops.visible && voices.every(v=>v.stopped && v.disconnected));
});

test('sound varies with each strike, peaks stay bounded, rapid fire, pause, mute and teardown',async t=>{
  const {feedback,step,events,voices,arcs,status}=await setup(t);
  feedback.hit({...shot(),damage:0});
  assert.equal(events.length,0);
  for (const n of [10,10,48,100]) feedback.hit({...shot(),damage:n});
  const samples=voices.map(v=>v.buffer.getChannelData(0));
  const rms=data=>Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length);
  assert.notDeepEqual(samples[0],samples[1]);
  assert.ok(rms(samples[0])>0 && rms(samples[2])>rms(samples[0]));
  assert.ok(samples.every(data=>data.length<=48000*.29 && data.every(x=>Math.abs(x)<1)));
  assert.equal(voices.filter(v=>!v.stopped).length,3);
  const mesh=step();
  assert.equal(mesh.count,24);
  status.playing=false;
  step();
  feedback.hit(shot());
  assert.equal(voices.length,4);
  assert.ok(!mesh.visible && !arcs.size && voices.every(v=>v.stopped));
  status.playing=true;
  status.audio=false;
  feedback.hit({...shot(),source:null});
  assert.ok(step().visible && !arcs.size);
  assert.equal(voices.length,4);
  feedback.dispose();
  feedback.dispose();
  feedback.hit(shot());
  assert.equal(step(),undefined);
  assert.equal(events.length,5);
});

test('PvP: only a valid incoming packet, once, at the translated pose. No feedback for the sender',async t=>{
  const {feedback,step,events,voices,vitals,arcs}=await setup(t);
  const r={state:{joined:1,x:0,y:0,z:8,pvp:12000,gun:[1]},cit:{group:new Group()}};
  const sent=[], notes=[], reports=[];
  const net={online:true,uid:'b',remotes:new Map([['a',r]]),
    net:{code:'realistic',joined:2,sendEvent:e=>sent.push(e)}};
  const cit=makeCitizen({uid:'b'});
  t.after(()=>cit.dispose());
  const player={mesh:cit.group,_cit:cit};
  const foot={world:{},cars:()=>[],hud:{feedback:(...args)=>notes.push(args)},combat:{},report:x=>reports.push(x)};
  const room=new RoomPvp(net,foot,vitals,()=>true,()=>12000);
  room.feedback=feedback;
  const ev={from:'a',slot:1,start:[0,1.4,8],end:[0,1.2,.12],pvp:{world:'realistic',joined:1,
    target:'b',entered:2,id:1,time:12000,zone:'body',origin:[0,1.4,8],sample:room.sample(player)}};
  foot.world.solidAt=(x,y,z)=>z>3 && z<4;
  assert.equal(room.receive(ev,player),false);
  delete foot.world.solidAt;
  assert.equal(room.receive(ev,player),false);
  ev.pvp.id++;
  ev.pvp.target='c';
  assert.ok(room.receive(ev,player));
  assert.equal(events.length,0);
  ev.pvp.target='b';
  ev.pvp.id++;
  vitals.addArmour(40);
  assert.ok(room.receive(ev,player));
  assert.equal(step(),undefined);
  assert.deepEqual([events[0].damage,events[0].armor,sent.length],[0,34,0]);
  player.mesh.position.x=2;
  ev.pvp.id++;
  assert.ok(room.receive(ev,player));
  assert.equal(room.receive(ev,player),false);
  assert.ok(step().visible);
  assert.deepEqual(events[1],{source:{x:0,y:1.4,z:8},point:{x:2,y:1.2,z:.12},damage:28,armor:6,kind:'pvp'});
  assert.deepEqual(sent,[{type:'pvp-hit',id:4,joined:1,down:false}]);
  assert.equal(voices.length,2);
  feedback.reset();
  const outgoing={};
  room.attach(outgoing,{kind:'body',point:new Vector3(0,1,8),direction:new Vector3(0,0,1),
    object:{peer:r,mesh:r.cit.group}},new Vector3(0,1,0));
  for(let i=0;i<2;i++) room.confirm({from:'a',id:outgoing.pvp.id,joined:2,down:false});
  assert.deepEqual(notes,[['Zásah']]);
  assert.deepEqual(reports,['postreleni']);
  assert.deepEqual([events.length,voices.length,arcs.size,step().visible],[2,2,0,false]);
});

test('police rounds commit one pane stage after cover, even on a cabin hit, never a phantom panel', async t=>{
  const {gun,events,voices,step}=await setup(t);
  const mesh=new Group(), car={mesh,x:0,y:0,z:0};
  const stages=[], repairs=[];
  const pane={key:'0/1',sign:1,i:0}, localHit={p:[0,1.2,-1],n:[0,0,-1]};
  mesh.geometry={userData:{panes:[{view:'top',poly:[[-.62,-1],[.62,-1],[.54,-.48],[-.54,-.48]]}]}};
  let strikes=0, blocked=true;
  mesh.userData.traceCar=()=>strikes<3 ? {
    distance:5,material:'glass',part:'glass',anchor:mesh,pane,localHit,
    apply(hit){
      assert.equal(hit.object,car);
      assert.equal(hit.pane,pane);
      assert.equal(hit.localHit,localHit);
      car.damage=(car.damage??0)+.016;
      return {pane:true,stage:++strikes};
    },
  } : null;
  gun.fx={fire(o,d,end,hit){
    stages.push(hit?.paneStage);
    if (hit?.paneStage!==3) return;
    assert.ok(hit.glass.hx>.3 && hit.glass.hx<.62 && hit.glass.hy<.1);
    hit.point.x+=4;
    car.heading=Math.PI/2;
    assert.equal(hit.glass.x,hit.point.x);
    assert.equal(hit.glass.yaw,car.heading);
  }};
  gun.city={buildingAt:()=>blocked,carRepairs:{hit:c=>repairs.push(c.damage)}};
  const fire=roll=>{
    const draws=[.25,.25,.25,.25,roll,.25];
    gun.rnd=()=>draws.shift()??.25;
    return gun.shoot(0,1.43,-6,{car},false);
  };
  assert.equal(fire(.1),'blocked');
  assert.equal(strikes,0);
  blocked=false;
  assert.equal(fire(.9),'car');
  assert.equal(step(),undefined);
  assert.equal(fire(.1),'cabin');
  assert.equal(fire(.1),'cabin');
  assert.equal(fire(.1),'miss');
  assert.deepEqual(stages,[1,2,3,undefined]);
  assert.deepEqual(repairs.map(d=>Math.round(d*1000)),[12,24,36]);
  assert.equal(strikes,3);
  assert.deepEqual([events.length,voices.length,gun.stats.hitCar,gun.stats.hitCabin],[2,2,3,2]);
});

test('one close voice uses the wound reel only on actual wounds and clears the avatar on reset',()=>{
  const wounds=[], cleared=[], samples=[], voices=[];
  const group=new Group(),scene=new Scene();
  const reel=new Float32Array(48000*1.6);
  for (let i=0;i<4;i++) reel.fill(.25,i*19200,i*19200+15840);
  const feedback=createPlayerHitFeedback({scene,random:()=>.45,createDirectionHUD:()=>null,
    skin:{group:()=>group,wound:(g,p,d)=>wounds.push([g,p,d.clone()]),clearWounds:g=>cleared.push(g)},
    sample:name=>{samples.push(name);return {sampleRate:48000,duration:1.6,getChannelData:()=>reel};},
    audio:()=>({dry:{},ctx:{
      sampleRate:44100,createBuffer(_,n){const a=new Float32Array(n);return {getChannelData:()=>a};},
      createBufferSource(){return {playbackRate:{},connect(){},disconnect(){},stop(){},start(){voices.push(this.buffer.getChannelData(0));}};}
    }})});
  feedback.hit({...shot(),damage:0,armor:12});
  assert.equal(wounds.length+samples.length,0);
  const event=shot();
  feedback.hit(event);
  feedback.hit(event);
  assert.deepEqual(samples,['player-wounds']);
  assert.equal(voices.length,2);
  assert.equal(wounds.length,1);
  assert.equal(wounds[0][0],group);
  assert.equal(wounds[0][1],event.point);
  assert.ok(wounds[0][2].z<0);
  assert.ok(voices[1].every(x=>Math.abs(x)<.8));
  assert.equal(voices[1].at(-1),0);
  feedback.reset();
  feedback.dispose();
  assert.deepEqual(cleared,[group]);
});

test('wound takes rotate without repeats, stay within cuts and respond to damage, vest and cabin',()=>{
  const sr=44100, reel=new Float32Array(sr*1.6).fill(NaN);
  for(let i=0;i<4;i++) reel.fill((i+1)*.2,i*17640,i*17640+15435);
  const graph={dry:{},ctx:{
    createBuffer(_,n,rate){
      assert.equal(rate,sr);
      const data=new Float32Array(n);
      return {getChannelData:()=>data};
    },
    createBufferSource:()=>({playbackRate:{},connect(bus){assert.equal(bus,graph.dry);}}),
  }};
  const bank=()=>createImpact(()=>.44,()=>({sampleRate:sr,duration:1.6,getChannelData:()=>reel}));
  const play=bank(), read=voice=>voice.buffer.getChannelData(0);
  const levels=Array.from({length:12},()=>{
    const data=read(play(graph,shot(),false));
    assert.equal(data.length,15435);
    assert.ok(data.every(v=>Number.isFinite(v) && v===data[0]));
    return data[0];
  });
  for (let i=0;i<12;i+=4) assert.equal(new Set(levels.slice(i,i+4)).size,4);
  assert.ok(levels.every((v,i)=>!i||v!==levels[i-1]));
  const normal=bank()(graph,shot(),false);
  const strong=bank()(graph,{...shot(),damage:48},false);
  const vest=bank()(graph,{...shot(),armor:16},false);
  const cabin=bank()(graph,shot(),true);
  assert.ok(read(vest)[0]<read(normal)[0] && read(strong)[0]>read(normal)[0]);
  assert.ok(cabin.playbackRate.value<normal.playbackRate.value);
  assert.ok(strong.playbackRate.value<normal.playbackRate.value);
});

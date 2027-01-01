import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, PerspectiveCamera, Vector3 } = await import('three');
const { roofOf, roofFurniture, typologyOf, hasParapet } = await import('../js/typology.js');
const { pointInPolygon } = await import('../js/geo.js');
const { classify, buildingPlan } = await import('../js/interiors.js');
const { roofGeometry } = await import('../js/meshes.js');
const { deckY, world2 } = await import('../js/prologue-roof.js');
const { roofWalk } = await import('../js/prologue-ladder.js');
const { roofFrame } = await import('../js/prologue-route.js');
const { opening } = await import('../js/prologue-opening.js');
const { hospitalCall } = await import('../js/prologue-dialogue.js');
const { storyClock } = await import('../js/prologue-clock.js');
const { storyLights } = await import('../js/prologue-lights.js');
const { ward } = await import('../js/prologue-ward.js');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { packRoom, roomSize } = await import('../js/webgpu/room-light.js');
const { WALK } = await import('../js/config.js');
installDummies();

const asset = path => readFileSync(new URL('../public/'+path,import.meta.url));
const homes = JSON.parse(asset('data/tiles/-9_0.json')).buildings;
const block = homes.find(b=>pointInPolygon(-38968,853,b.o));
const local = p => ({
  x: (p.x-roofFrame.x)*Math.cos(roofFrame.h)-(p.z-roofFrame.z)*Math.sin(roofFrame.h),
  z: (p.x-roofFrame.x)*Math.sin(roofFrame.h)+(p.z-roofFrame.z)*Math.cos(roofFrame.h),
});
const heightAt = (x,z) => 199.7 + .002*(z-850);
function fixture(t) {
  const scene = new Scene();
  const player = new Player(scene,0,0,0,'father');
  const world = {city:{chunkIndex:{get:()=>({buildings:[block]})}}, terrain:{heightAt, ready:()=>true},heightAt};
  const lights = storyLights(scene);
  t.after(()=>{ lights.dispose(); player.dispose(); storyClock.release(); });
  return {scene,player,world,lights};
}

test('the mapped Kolín end wall alone gets a clear, parapeted deck in both roof tiers', t=>{
  const {world} = fixture(t);
  const typ = typologyOf(block,classify(block)), roof = roofOf(block,typ);
  assert.equal(roof.shape,'flat');
  assert.equal(hasParapet(typ,roof,500),true);
  assert.deepEqual(roofFurniture(block,typ,roof,4),[]);
  assert.equal(homes.filter(f=>f.t==='residential' && Math.abs(f.o[0][0]+38966)<70 &&
    roofOf(f,typologyOf(f,classify(f))).kolinDeck).length,1);
  const plan=buildingPlan(block,[],[],deckY(world)-block.h);
  assert.equal(plan.top,deckY(world));
  assert.equal(plan.roof.shape,'flat');
  const shell=roofGeometry(block,plan.top,plan.wallHex);
  assert.ok(!shell || !shell.attributes.position.count);
  shell?.dispose();
  for (const [x,z] of [[-3.6,.9],[.55,.18],[3.92,24.22],[-3.92,24.22]]) {
    const p=world2(x,z);
    assert.ok(pointInPolygon(p.x,p.z,block.o));
  }
});

test('rooftop props stop a walker without pushing through the parapet or blocking the way to the ladder', t=>{
  const {world,player}=fixture(t);
  const roof=roofWalk(world,player,{keys:new Set()});
  roof.begin();
  const top=roof.support(), opt={interior:true,yLo:top+.25,yHi:top+1.8};
  const collide=p=>roof.collide(p,WALK.radius,opt);
  for (const [x,z] of [[-1.2,1.7],[-2,1.7],[.6,2.9],[3.4,4.1],[-.9,9.7],[-3.5,14.2],
    [-3.9,8.6],[3.72,10],[.17,7.3],[1.8,2],[-2.8,5],[3.1,13.4]]) {
    const p=world2(x,z);
    assert.equal(collide(p),true,[x,z].join());
    assert.ok(roof.carrying(p.x,p.z));
    const a=local(p);
    assert.ok(Math.abs(a.x)<=4.3-WALK.radius+1e-6 && a.z>=.5+WALK.radius-1e-6);
    collide(p);
    assert.ok(Math.hypot(a.x-local(p).x,a.z-local(p).z)<1e-6);
  }
  Object.assign(player.pos,world2(.55,1.2));
  for (let i=0;i<42;i++) {
    const prev=local(player.pos);
    Object.assign(player.pos,world2(prev.x-.1,prev.z-.007));
    collide(player.pos);
    assert.ok(Math.hypot(prev.x-local(player.pos).x,prev.z-local(player.pos).z)<.12);
  }
  assert.ok(roof.near());
});

test('crossing the coping, stopping, reversing and dismounting keep body, camera target and feet together', t=>{
  const {player,world}=fixture(t), keys=new Set();
  const roof=roofWalk(world,player,{keys});
  roof.begin();
  Object.assign(player.pos,world2(-3.3,1.1));
  player.y=roof.support();
  const frames=n=>{
    for(let i=0;i<n;i++) {
      const prev={...player.pos,y:player.y};
      if (!roof.pose(1/60)) break;
      const p=local(player.pos);
      assert.ok(Math.abs(p.x+3.6)<.32);
      assert.ok(Math.hypot(prev.x-player.pos.x,prev.z-player.pos.z,prev.y-player.y)<.13);
      assert.equal(player.mesh.position.y,player.y);
      if (p.z>-.34 && p.z<.36) assert.ok(player.y>=roof.support()+.56);
    }
  };
  assert.ok(roof.mount());
  frames(130);
  keys.add('KeyS');
  frames(80);
  keys.clear();
  const here=player.y;
  frames(20);
  assert.equal(player.y,here);
  keys.add('KeyW');
  frames(270);
  assert.equal(roof.state,'roof');
  assert.equal(player.y,roof.support());
  keys.clear();
  assert.ok(roof.mount());
  keys.add('ArrowDown');
  frames(580);
  assert.equal(roof.state,'off');
  assert.equal(player.y,heightAt(player.pos.x,player.pos.z));
  assert.ok(local(player.pos).z < -1.28);
});

test('both bedside subjects stay above subtitles as the camera moves, lamps are local and the room releases them',t=>{
  const {scene,lights}=fixture(t);
  const base={house:{}};
  scene.userData.interiorVisit=base;
  const room=ward(scene,lights,-38966,157,850);
  const girl=scene.getObjectByName('Dcera'), bear=scene.getObjectByName('Medvídek');
  const camera=new PerspectiveCamera(), data=new Float32Array(roomSize);
  assert.ok(bear?.geometry.attributes.color.count>1000);
  assert.equal(scene.userData.interiorVisit,base);
  room.show(true);
  for (let i=0;i<=8;i++) {
    room.update(.8,false);
    for(const aspect of [16/9,844/390,4/3,9/16]) {
      camera.aspect=aspect;
      room.camera(camera);
      camera.updateMatrixWorld();
      const targets=[girl.localToWorld(new Vector3(0,1.17/girl.scale.y,-.06)),bear.localToWorld(new Vector3(0,.243,-.09))];
      for(const p of targets) {
        p.project(camera);
        assert.ok(Math.abs(p.x)<.94 && p.y>-.36 && p.y<.85,JSON.stringify({i,aspect,p}));
      }
    }
  }
  packRoom(data,0,camera.position,1,1,null,scene.userData.interiorVisit);
  assert.ok(data[83]>0 && data[95]>0);
  room.show(false);
  assert.equal(scene.userData.interiorVisit,base);
  room.show(true);
  room.dispose();
  assert.equal(scene.userData.interiorVisit,base);
  assert.equal(scene.getObjectByName('Medvídek'),undefined);
  assert.equal(lights.a.userData.room,undefined);
});

test('a silent replay still shows every sentence, and skipping the ward lands on the same roof',async t=>{
  const env=fixture(t), said=[];
  const hud={cinema(){},veil(){},say(who,text){if(who==='Sestra' && said.at(-1)!==text)said.push(text);},action(){},phone(){}};
  let done=0;
  const film=opening({...env,hud,done(){done++;}});
  t.after(()=>film.dispose());
  film.seek('call1',2);
  said.shift(); // seek starts the call before jumping to its requested line
  await Promise.resolve();
  const room=env.scene.getObjectByName('Nemocnice • dětský pokoj');
  for(let i=0;i<113;i++){
    film.update(.1);
    if(i===28) assert.equal(room.visible,true);
    if(i===83) assert.equal(room.visible,false);
  }
  assert.equal(said.join(' '),hospitalCall[2][2]);
  film.seek('call1',2);
  film.update(2);
  assert.equal(room.visible,true);
  assert.ok(film.skip());
  assert.equal(done,1);
  assert.equal(room.visible,false);
  assert.equal(env.scene.userData.interiorVisit,undefined);
  assert.ok(Math.abs(env.player.y-deckY(env.world)-.035)<1e-6);
  assert.equal(film.skip(),false);
});

test('the uninterrupted film holds him back through the black card, climbs only after the SMS and hands over once',async t=>{
  const env = fixture(t), camera = new PerspectiveCamera(50,16/9);
  const {scene,world,player} = env;
  const previous = {house:{}};
  scene.userData.interiorVisit=previous;
  const top = deckY(world);
  let answered=0, onRoof=false, sms=false, done=0, highest=0, atBed=0;
  const hud={
    cinema(){}, say(){},
    veil(on,title){ if (title==='O chvíli později') onRoof=true; },
    action(verb){ if (verb==='Přijmout hovor') answered++; },
    phone(name,subtitle,message){ if (message) sms=true; },
  };
  const film=opening({...env,hud,done(){ done++; }});
  t.after(()=>film.dispose());
  const room=scene.getObjectByName('Nemocnice • dětský pokoj');
  for(let i=0; i<1800 && film.running; i++) {
    await Promise.resolve();
    film.update(.1);
    film.use();
    if (!film.running) break;
    film.pose(.1);
    film.camera(camera,.1);
    if (room.visible) atBed++;
    if (!onRoof) continue;
    if (!sms) assert.ok(Math.abs(player.y-top-.035)<1e-6);
    highest=Math.max(highest,player.y-top);
    assert.ok(camera.position.y>top);
    assert.notEqual(scene.userData.interiorVisit,previous);
  }
  assert.equal(done,1);
  assert.equal(answered,2);
  assert.ok(atBed>=63 && atBed<=65);
  assert.ok(Math.abs(highest-.60)<1e-6);
  assert.ok(Math.abs(player.y-top-.035)<1e-6);
  assert.equal(scene.userData.interiorVisit,previous);
  assert.equal(env.lights.b.intensity,0);
});

test('the two Czech replies keep the auditioned edits without the English lead-ins',()=>{
  // The files are constant-rate mono 128 kb/s. Bound the durations with
  // room for the encoder header, and catch restoration of the longer takes.
  for(const [id,seconds] of [['dad-07',3.08],['dad-08',2.82]]) {
    const bytes=asset('assets/last-train/'+id+'.mp3');
    assert.ok(Math.abs(bytes.length/16000-seconds)<.1,id);
  }
});

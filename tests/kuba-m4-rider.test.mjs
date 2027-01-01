import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {dialogue} from '../js/welcome/story/m4/dialogue.js';
import {seatedKuba} from '../js/welcome/story/m4/rider.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {dialogueChannel}=await import('../js/welcome/kuba/speech.js');
const {PerspectiveCamera,Scene}=await import('three');
const {installDummies}=await import('../js/characters/dummy.js');
const {Player}=await import('../js/player.js');
installDummies();

function ride() {
  const body=new Player(new Scene(),0,0,0,'welcome-kuba');
  const van={x:0,z:0,heading:0,mesh:{userData:{}},seats:[null,body]};
  body.inCar=van;
  body.seat=1;
  const ctx={game:{car:van},player:{pos:{x:-2,z:0}},camera:new PerspectiveCamera()};
  const actor=body._cit, p=actor.parts;
  const pose=seatedKuba(ctx,van,body);
  const scene={phase:'tail',truck:{x:0,z:-35},patrol:null};
  function advance(time,line) {
    for(let i=0;i<Math.round(time*50);i++) pose(.02,scene.phase,scene.truck,scene.patrol,line);
  }
  return {body,van,ctx,actor,p,scene,advance};
}

test('the M4 passenger alone follows real speech, including pauses, cancelled clips and the driver reply',()=>{
  const {actor,advance,body,p}=ride();
  const requests=[];
  let volume=0;
  const channel=dialogueChannel((name,options)=>{
    requests.push(options);
    return {stop(){},intensity:()=>volume};
  },()=>{},()=>true);
  const voice=dialogue({
    say(name,who,words,done,opts){
      return channel.say(name,[[0,who,words]],{...opts,caption(){},done});
    },
  });
  voice.say('scratch','joke');
  assert.equal(requests[0].meter,true);
  volume=.4;
  advance(.12,voice.line);
  assert.equal(actor.state.mouthSet,0);
  requests[0].started({currentTime:0});
  advance(.12,voice.line);
  assert.ok(actor.state.mouthSet>.9);
  volume=0;
  advance(.16,voice.line);
  assert.equal(actor.state.mouthSet,0);
  volume=.4;
  requests[0].end();
  voice.tick();
  assert.equal(requests[1].meter,false);
  requests[1].started({currentTime:2});
  advance(.9,voice.line);
  assert.equal(actor.state.mouthSet,0);
  assert.ok(p.head.rotation.y>.8 && p.chest.rotation.y>.17);
  voice.say('far');
  requests[2].started({currentTime:3});
  const old=voice.line;
  voice.say('close');
  assert.equal(old.clip.intensity(),0);
  requests[2].end();
  assert.equal(voice.line.id,'close');
  voice.stop();
  assert.ok(!voice.line && !voice.busy && !channel.active());
  body.dispose();
});

test('with voice disabled only Kuba’s own captions animate his mouth',()=>{
  const {actor,advance,body}=ride();
  const channel=dialogueChannel(assert.fail,assert.fail,()=>false);
  const voice=dialogue({
    say(name,who,words,done,opts){
      return channel.say(name,[[0,who,words]],{...opts,caption(){},done});
    },
  });
  try {
    voice.say('follow');
    advance(.1,voice.line);
    assert.ok(actor.state.mouthSet>.4);
    voice.say('question');
    advance(.1,voice.line);
    assert.equal(actor.state.mouthSet,0);
  } finally { voice.stop();body.dispose(); }
});

test('only the seated passenger moves, after the door closes, without moving his hips or legs',()=>{
  const {body,van,p,advance}=ride();
  const line={id:'follow'};
  const initial=body.mesh.position.clone();
  p.head.rotation.y=-.25;
  for (const field of ['boarding','doorAnim','exiting','ragdoll']) {
    body[field]={};
    advance(.4,line);
    assert.equal(p.head.rotation.y,-.25,field);
    body[field]=null;
  }
  body.inCar=null;
  advance(.4,line);
  assert.equal(p.head.rotation.y,-.25);
  body.inCar=van;
  van.seats[1]={};
  advance(.4,line);
  assert.equal(p.head.rotation.y,-.25);
  van.seats[1]=body;
  advance(.08,line);
  assert.ok(p.head.rotation.y>0 && p.head.rotation.y<.6);
  advance(1,line);
  assert.ok(p.head.rotation.y>.8);
  assert.deepEqual(body.mesh.position,initial);
  const legs=[p.legL,p.legR,p.kneeL,p.kneeR,p.footL,p.footR];
  const sitting=legs.map(j=>j.rotation.toArray());
  advance(3,{id:'right'});
  assert.deepEqual(legs.map(j=>j.rotation.toArray()),sitting);
  body.dispose();
});

test('Kuba returns a look from the driver, tracks bends, braces under braking and stays low and still by the patrol',()=>{
  const {van,ctx,scene,advance,p,actor,body}=ride();
  ctx.camera.lookAt(1,0,0);
  ctx.camera.updateMatrixWorld(true);
  advance(.6);
  assert.ok(Math.abs(p.head.rotation.y)<.06);
  van.mesh.userData.cabin={};
  advance(.16);
  assert.ok(Math.abs(p.head.rotation.y)<.06);
  advance(.8);
  assert.ok(p.head.rotation.y>.8);
  advance(1.7);
  assert.ok(Math.abs(p.head.rotation.y)<.1);
  scene.truck={x:14,z:-18};
  van.speed=14;
  van.yaw=.75;
  van._acc=-9;
  advance(.7);
  assert.ok(p.head.rotation.y<-.4 && p.torso.rotation.z<-.035 && p.torso.rotation.x<.025);
  const cue={id:'right',clip:{intensity:()=>.5}};
  advance(.75,cue);
  assert.ok(p.armL.rotation.x>.5);
  scene.phase='patrol';
  scene.patrol={x:-6,z:-5};
  van.yaw=van.speed=van._acc=0;
  advance(1.2,{id:'still',clip:cue.clip});
  assert.ok(actor.state.mouthSet>0 && actor.state.mouthSet<.5);
  assert.ok(p.head.rotation.y>.18 && p.head.rotation.y<.36);
  assert.ok(p.torso.rotation.x<-.06 && p.armL.rotation.x<.3);
  const head=p.head.rotation.y;
  advance(5);
  assert.equal(actor.state.mouthSet,0);
  assert.ok(Math.abs(p.head.rotation.y-head)<.02 && Math.abs(p.torso.rotation.z)<.01);
  scene.phase='restart';
  scene.patrol=null;
  advance(.9,{id:'clear'});
  assert.ok(p.torso.rotation.x>.01);
  ctx.game.car=null;
  advance(.8);
  assert.ok(p.head.rotation.y>.4);
  body.dispose();
});

// Resolve the actual m06 skin, including the ends of boots and fingers.
// The WebGPU mesh uploads packed bone matrices, not Object3D bone poses.
test('m06 stays in the passenger footwell and clears the dashboard, roof and door across the performance',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {GLTFLoader}=await import('../libs/GLTFLoader.js');
  const {prepareAvatar}=await import('../js/characters/avatars.js');
  const {seatedBody}=await import('../js/characters/seated.js');
  const {cabinSpec,seatAnchor}=await import('../js/vehicles.js');
  const {seatX}=await import('../js/seating.js');
  const {Box3,Matrix4,MeshStandardMaterial,Vector3}=await import('three');
  const bytes=await readFile(new URL('../public/assets/people/avatars/m06.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
  const parts=[];
  scene.traverse(mesh=>{
    if (mesh.isSkinnedMesh && !mesh.name.startsWith('far'))
      parts.push({mesh,name:mesh.name.startsWith('near_head')?'head':'body'});
  });
  const av=prepareAvatar({scene,parts,id:'m06',sex:'m',kind:'adult',material:new MeshStandardMaterial()});
  const actor=seatedBody(av,null,false);
  const van={kind:'van',x:0,z:0,heading:0,mesh:{userData:{}},speed:12};
  const seat=seatAnchor(van,1), cab=cabinSpec('van');
  actor.group.position.set(seatX(seat.x),actor.group.position.y+seat.y,seat.z);
  const body={inCar:van,seat:1,_cit:actor};
  van.seats=[null,body];
  const pose=seatedKuba({game:{car:van}},van,body);
  const mesh=actor.parts.cluster;
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes;
  const source=new Vector3(),point=new Vector3(),sample=new Vector3(),matrix=new Matrix4();
  const box=new Box3(),footwell=new Box3();
  for (const [id,yaw,acc] of [['bmw',-.8,-8],['close',-.8,-8],['joke',0,0],['teri',.9,8],
      ['right',1,-8],['left',-1,8],['still',0,0],['clear',0,0]]) {
    van.yaw=yaw;
    van._acc=acc;
    const line={id,driver:id==='joke',clip:{intensity:()=>.35}};
    for(let i=0;i<40;i++) {
      pose(.05,id==='still'?'patrol':'tail',{x:0,z:-35},{x:-5,z:0},line);
      if (i%5!==4) continue;
      actor.pose();
      actor.group.updateMatrixWorld(true);
      for(let v=0;v<position.count;v++) {
        source.fromBufferAttribute(position,v);
        point.set(0,0,0);
        for(let j=0;j<4;j++) {
          const weight=skinWeight.getComponent(v,j);
          if (!weight) continue;
          matrix.fromArray(mesh.skeleton.boneMatrices,16*skinIndex.getComponent(v,j));
          point.addScaledVector(sample.copy(source).applyMatrix4(matrix),weight);
        }
        point.applyMatrix4(mesh.matrixWorld);
        box.expandByPoint(point);
        if (point.y<cab.floorY+.24) footwell.expandByPoint(point);
      }
    }
  }
  actor.dispose();
  const info=JSON.stringify({box,footwell});
  assert.ok(!footwell.isEmpty() && box.min.y>=cab.floorY && footwell.min.x>.17,info);
  assert.ok(box.min.z>cab.dashZ+.045 && box.max.z<cab.backZ-.055,info);
  assert.ok(box.min.x>0 && box.max.x<cab.dwHi-.09 && box.max.y<cab.linerY,info);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { approachTime, approachFraction, pacedTime, travel, turnWalker } from '../js/pedestrian-locomotion.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { Pedestrians } = await import('../js/pedestrians.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeCitizen } = await import('../js/citizen.js');
const { SLOT } = await import('../js/characters/skeletonmap.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { bakeFar, writeWalkRows } = await import('../js/characters/farbody.js');
const { DW } = await import('../js/dwell.js');
installDummies();

const rates = [20, 30, 60, 120];
const rad = Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const close = (x,y,eps=1e-6) => assert.ok(Math.abs(x-y)<eps, x+' vs '+y);

test('both seams take two degrees, noisy half turns commit to one side and long frames never snap', () => {
  for (const sign of [-1,1]) for (const fps of rates) {
    const p = { heading:sign * 179 * rad };
    for (let i=0;i<fps;i++) {
      const last = p.heading;
      turnWalker(p,-sign * 179 * rad,1/fps);
      assert.ok(sign * (p.heading-last) >= -1e-5);
      assert.ok(Math.abs(p.heading-last)<2*rad);
    }
    close(p.heading,sign * 181 * rad,.00011);
    p.heading=0;
    for (let i=0;i<fps;i++) {
      const last = p.heading;
      turnWalker(p,Math.PI + (i<fps/5 ? (i%2 ? .009 : -.009) : 0),1/fps);
      assert.ok(p.heading<=last+.0002 && Math.abs(last-p.heading)<=7/fps+1e-9);
    }
    close(p.heading,-Math.PI,.001);
    turnWalker(p,0,2);
    assert.ok(Math.abs(p.heading+Math.PI)<.71);
  }
});

test('turn, look and step speeds agree across display rates, with a faster reflex in danger', () => {
  const sample = (fps,urgent) => {
    const p={heading:0,pid:1};
    let distance=0;
    for(let i=0;i<fps*.3;i++) {
      turnWalker(p,Math.PI,1/fps,urgent);
      distance+=travel(p,1.35,1/fps,urgent);
    }
    assert.ok(p.steering.head>p.steering.chest && p.steering.chest>0);
    return {heading:p.heading,distance};
  };
  for(const urgent of [false,true]) {
    const base=sample(120,urgent);
    for(const fps of rates) {
      const p=sample(fps,urgent);
      close(p.heading,base.heading,.06);
      close(p.distance,base.distance);
    }
  }
  assert.ok(sample(60,true).heading>sample(60,false).heading+.6);
});

test('short and long timed walks meet the exact appointment without reversing or a speed step',()=>{
  for (const duration of [.16,.8,4,36]) {
    let last = 0;
    const dt=duration/10000;
    for (let i=1;i<=10000;i++) {
      const t=pacedTime(i*dt,duration), v=(t-last)/dt;
      assert.ok(v>=0 && v<1.251);
      if(i===1 || i===10000) assert.ok(v<.012);
      last=t;
    }
    close(last,duration);
  }
});

test('off-route detours and sprints never spend the speed cap on the start and stop ramps',()=>{
  for (const [speed,ramp] of [[1.1,.28],[4.1,.22]]) for (const distance of [.08,.44,1,6]) {
    const duration=approachTime(distance/speed,0,ramp);
    for(const fps of rates){
      let prev=0;
      for(let i=1;i<=Math.ceil(duration*fps);i++){
        const x=distance*approachFraction(i/fps,duration,ramp);
        assert.ok(x>=prev && (x-prev)*fps<=speed+1e-8);
        prev=x;
      }
      close(prev,distance);
    }
  }
});

function street(t,group=false) {
  const sys=new Pedestrians(new T.Scene(),{roads:[],chunkIndex:new Map()},{heightAt:()=>0});
  const r={p:[[0,0,1,0,1],[25,0,1,0,1]],_pedCum:[0,25]};
  const steps=[{r,off:0,dir:1,base:0,len:25}];
  const s={steps,span:25,speed:1.25,lat:0,cross:[],seed:42,key:'test',side:1,
    tl:{t:[0,8,11,23,43],k:[0,DW.TALK,0,0,0],a:[0,10,10,25,0],
      d:[0,10,10,25,50],r:[-1,-1,-1,-1,-1],n:5,i:0}};
  if(group) s.flow={span:25,steps,phase:0,pass:.32,speed:1.25,offset:0};
  const p=sys._attach(s,6);
  sys.clock=()=>6;
  t.after(()=>{sys.batches.dispose();sys._drop(0);});
  return {sys,p};
}

test('a pair brakes, faces the companion at rest, stays planted and accelerates back onto the timetable',t=>{
  for(const fps of rates) {
    const {sys,p}=street(t);
    let phase, lastSpeed;
    for(let i=1;i<=7*fps;i++) {
      const time=6+i/fps, before=p.heading;
      sys._schedStep(p,1/fps,time);
      assert.ok(Math.abs(p.heading-before)<=7/fps+1e-7);
      if(i===2*fps) { close(p.x,10); assert.ok(p.speed<.19); }
      if(time>8.1 && time<=11) {
        assert.equal(p.pose,1);
        assert.equal(p.speed,0);
        phase??=p.cit.state.phase;
        close(p.cit.state.phase,phase);
        if(time>9 && time<11) close(Math.abs(wrap(p.heading)),Math.PI,.001);
      }
      if(time>11 && time<11.23) {
        assert.ok(p.speed > (lastSpeed??0));
        lastSpeed=p.speed;
      }
    }
    close(p.x,12.5);
    close(p.speed,1.25);
    close(wrap(p.heading),-Math.PI/2,.001);
  }
});

test('a chat before a return trip never starts with a turn away from the companion',t=>{
  for(const fps of rates) {
    const {sys,p}=street(t);
    p.sch.side=-1;
    p.pid=1;
    p.sch.tl={t:[0,8,9.3,17.3],k:[0,DW.TALK,0,0],a:[0,10,10,0],
      d:[0,10,10,20],r:[-1,-1,-1,-1],n:4,i:0};
    for(let i=1;i<=5*fps;i++){
      const before=p.heading;
      sys._schedStep(p,1/fps,6+i/fps);
      assert.ok(p.heading<=before+.0001);
    }
    close(p.heading,-1.5*Math.PI,.001);
  }
});

test('the last short step anticipates the reversal across both crowd swaps',t=>{
  for(const fps of rates) {
    const {sys,p}=street(t,true);
    sys._schedStep(p,.05,19);
    close(p.speed,1.25);
    close(p.stride.speed,1.25);
    for(let i=1;i<=2*fps;i++){
      const before=p.heading, time=19+i/fps;
      sys._schedStep(p,1/fps,time);
      sys.batches.begin();
      sys.batches.draw(p,p.x+(time>19.9 && time<20.1 ? 6 : 29),p.z,null);
      sys.batches.end();
      const state=p.cit.state??p.cit;
      assert.equal(state.steering,p.steering);
      assert.ok(Math.abs(p.heading-before)<=7/fps+1e-6);
      close(p.mesh.rotation.y,p.heading);
      if(time===20){
        close(p.x,25);
        assert.ok(Math.abs(Math.cos(p.heading))>.91);
        assert.ok(state.steering.head && state.steering.chest);
      }
    }
    close(wrap(p.heading),Math.PI/2,.001);
  }
});

test('the resolved rig leads with the head, keeps the leg clip and matches WebGPU crowd matrices',t=>{
  for(const archetype of ['m30','f30','m60','f60','m90']) {
    const c=makeCitizen({seed:82,archetype}), p={cit:c,heading:0};
    t.after(()=>c.dispose());
    c.setLod('near');
    const av=c.avatar, {rig}=av;
    c.walk(1,1,0,1.3);
    c.pose();
    const base=c.parts.cluster.skeleton.boneMatrices.slice();
    turnWalker(p,1.55,.09);
    c.pose();
    const after=c.parts.cluster.skeleton.boneMatrices;
    const rotation=(m,i)=>new T.Quaternion().setFromRotationMatrix(new T.Matrix4().fromArray(m,i*16));
    const delta=slot=>{
      const i=rig.slotBone[slot];
      return rotation(base,i).angleTo(rotation(after,i));
    };
    assert.ok(delta(SLOT.chest)>.08 && delta(SLOT.head)>delta(SLOT.chest)+.22);
    for(const slot of [SLOT.upperLegL,SLOT.upperLegR,SLOT.footL,SLOT.footR]) {
      const i=rig.slotBone[slot]*16;
      assert.deepEqual(after.slice(i,i+16),base.slice(i,i+16));
    }
    bakeFar(av);
    const color=new T.InstancedBufferAttribute(new Float32Array(3),3);
    writeWalkRows(av,c.state,color,0);
    const dest={bones:new Float32Array(16),boneCount:0};
    SceneDraws.prototype.pose.call(dest,{instanceColor:color,userData:{}},0,av.farTex);
    assert.ok(after.every((v,i)=>Math.abs(v-dest.bones[i])<1e-5));
  }
});

test('panic reverses progress immediately and reaches a sprint, while holds own the skeleton',t=>{
  const {sys,p}=street(t);
  const start=p.x;
  sys.panic(start+4,p.z,10);
  assert.equal(p.fleeSign,-1);
  for(let i=1;i<=30;i++) {
    const last=p.x;
    sys._schedStep(p,1/60,6+i/60);
    assert.ok(p.x<last && last-p.x<.091);
    if(i===1) assert.ok(p.speed>0 && p.speed<1);
  }
  assert.ok(p.speed>5 && p.x<start-1.6);
  assert.ok(sys.hold(p,true));
  assert.equal(p.cit.state.steering,null);
  p.heading=.7;
  sys._heldStep(p);
  close(p.mesh.rotation.y,.7);
});

test('a scheduled walker restarts gradually when a car clears and pays back the delay',t=>{
  for(const fps of rates){
    const {sys,p}=street(t);
    const x=p.x;
    let blocked=true;
    sys._kerbUnsafe=()=>blocked;
    for(let i=1;i<=3*fps;i++){
      blocked=i<=fps*.3;
      sys._schedStep(p,1/fps,6+i/fps);
      if(blocked) { close(p.x,x); close(p.speed,0); }
      if(i===fps*.3+1) close(p.x-x,.5*3.8/(fps*fps));
      if(i===fps) assert.ok(p.x>x+.75 && p.speed>1.25);
    }
    close(p.x,10);
    close(p.rush,0);
    assert.equal(p.pose,1);
  }
});

test('a free walker can stop immediately at a kerb, then takes a short first step',t=>{
  const {sys,p}=street(t);
  sys._cutLoose(p,p.sch);
  sys._kerbUnsafe=()=>true;
  sys._freeStep(p,.05);
  const x=p.x;
  assert.equal(p.pose,1);
  assert.equal(p.speed,0);
  sys._kerbUnsafe=()=>false;
  sys._freeStep(p,.05);
  assert.ok(p.x>x && p.x-x<.01);
  for(let i=0;i<20;i++) sys._freeStep(p,.05);
  close(p.speed,1.25);
  assert.ok(p.cit.state.phase>=0 && p.cit.state.phase<1);
});

test('a blast during a rest clears the sitting pose without jumping back to the path',t=>{
  const {sys,p}=street(t);
  p.pose=2;
  p.pace=0;
  p.z=p.mesh.position.z=4;
  sys.panic(p.x+4,p.z,10);
  sys._schedStep(p,.05,6.05);
  assert.equal(p.pose,0);
  assert.ok(p.calm>0 && p.z<4 && p.z>3.85);
  for(let i=2;i<=60;i++) sys._schedStep(p,.05,6+i*.05);
  close(p.z,0);
});

test('a standing pivot unloads alternate feet, hands on a pram restrict the torso',()=>{
  const p={heading:0, pid:1};
  const pram={heading:0, pid:1, cit:{hold:{L:'pram',R:'pram'}}};
  const steps=[];
  for(let i=0;i<60;i++){
    turnWalker(p,Math.PI,1/60);
    turnWalker(pram,Math.PI,1/60);
    if(i===9) assert.ok(pram.steering.chest < .15*p.steering.chest);
    steps.push(p.steering.pivot);
  }
  assert.ok(Math.max(...steps)>.03 && Math.min(...steps)<-.03);
  close(steps.at(-1),0,.0001);
  turnWalker(p,0,.09,true);
  assert.equal(p.steering.pivot,0);
});

test('a distant stop blends to the idle row, even across a detail swap, then reuses the stride',t=>{
  const {sys,p}=street(t,true);
  const draw=d=>{
    sys.batches.begin();
    sys.batches.draw(p,p.x+d,p.z,null);
    sys.batches.end();
    return [...sys.batches.batches.values()].find(m=>m.visible)?.instanceColor;
  };
  sys._schedStep(p,.04,6.04);
  const color=draw(29), phase=p.cit.phase;
  p.standPose();
  for(let i=1;i<=8;i++) {
    sys._face(p,1,0,.035,false);
    if(i===4) draw(10);
    const attr=draw(29);
    close(p.cit.phase,phase);
    if(i<8){
      assert.equal(attr,color);
      const u=i/8;
      close(attr.getZ(0),u*u*(3-2*u));
      const dest={bones:new Float32Array(16),boneCount:0};
      SceneDraws.prototype.pose.call(dest,{instanceColor:attr,userData:{}},0,p.cit.avatar.farTex);
      assert.ok(dest.bones.every(Number.isFinite));
    }else assert.equal(attr.getY(0),0);
  }
  sys._schedStep(p,.04,6.08);
  draw(29);
  assert.ok(color.getZ(0)>.8 && color.getZ(0)<1 && p.cit.phase!==phase);
});

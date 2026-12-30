import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeCitizen } = await import('../js/citizen.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { Interiors } = await import('../js/interiorsim.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { advanceCycle, walkHeight, walkStyle } = await import('../js/characters/walk-cycle.js');
const { bakeFar, writeWalkRows } = await import('../js/characters/farbody.js');
const { PLAYER_SCALE } = await import('../js/config.js');
const { RainGear } = await import('../js/street-life-rain.js');
const [man] = installDummies();
const close = (a,b,eps=1e-6) => assert.ok(Math.abs(a-b)<eps, a+' vs '+b);
const wrap = n => n - Math.floor(n);

function party(t,seed=12,speed=1.36) {
  const sys=new Pedestrians(new T.Scene(),{roads:[],chunkIndex:new Map()},{heightAt:x=>.04*x});
  const span=90, r={p:[[0,0,1,0,1],[90,0,1,0,1]],_pedCum:[0,span]};
  const flow={span,steps:[{r}],phase:10,pass:.3,speed,offset:0};
  const p=sys._attach({flow,span,steps:flow.steps,speed,seed,cross:[],lat:0},0);
  t.after(()=>{sys.batches.dispose();sys._drop(0);});
  return {sys,p};
}

test('a free walker entering without a schedule gets one persistent stride', t=>{
  const {sys,p}=party(t);
  sys.now=()=>1;
  sys._sweepT=5;
  sys._release(p);
  delete p.stride;
  const focus={x:p.x,z:p.z};
  sys.update(1/30,focus);
  const first=p.stride;
  assert.equal(first.at,1);
  assert.ok(first.speed>0);
  assert.equal(first.metres,0);
  sys.update(1/30,focus);
  assert.equal(p.stride,first);
});

test('mismatched frame and street clocks keep a constant stride at 20, 30, 60 and 120 Hz across both LOD boundaries', t=>{
  let final;
  for (const fps of [20,30,60,120]) {
    const {sys,p}=party(t);
    const {pid}=p, {style,avatar,posture}=p.cit;
    assert.ok(posture);
    let phase=p.cit.phase;
    for(let i=1;i<=fps*3;i++) {
      const dt=Math.min(.05,(i%2?.78:1.22)/fps);
      sys._schedStep(p,dt,i/fps);
      const d=i<=fps?29:i<=fps*2?14:28;
      sys.batches.begin();
      sys.batches.draw(p,p.x+d,p.z,null);
      sys.batches.end();
      const c=p.cit.state??p.cit;
      assert.equal(p.pid,pid);
      assert.equal(p.cit.avatar,avatar);
      assert.equal(!!p.cit.compact,d!==14);
      assert.equal(c.style,style);
      assert.deepEqual(c.posture,posture);
      close(p.x,10+i*1.36/fps);
      close(p.gy,p.gx*.04);
      close(c.v*PLAYER_SCALE,p.speed);
      close(c.poseV*PLAYER_SCALE,1.36);
      close(wrap(c.phase-phase),1.36/(fps*PLAYER_SCALE*c.gait.stride));
      phase=c.phase;
    }
    final??=phase;
    close(phase,final);
  }
});

test('same walker keeps its style, companions vary at the same speed and converge in a sprint',()=>{
  bakeFar(man);
  const lengths=new Set(), sprint=new Set();
  for(let id=1;id<=32;id++){
    const style=walkStyle(id,'m30');
    assert.equal(style,walkStyle(id,'m30'));
    assert.ok(Math.abs(style)<=.11);
    const st={gait:{},style,phase:.35,lastT:0};
    advanceCycle(st,man.gaits,.08,1.42,1,1,0,false);
    lengths.add(st.gait.stride.toFixed(3));
    advanceCycle(st,man.gaits,.16,4.4,1,1,0,false);
    sprint.add(st.gait.stride);
  }
  assert.ok(lengths.size>=12);
  assert.equal(sprint.size,1);
});

test('WebGPU interpolates both adjacent clips through the last frame without leaking the next clip or stale instance data',()=>{
  const table=bakeFar(man);
  const [a,b]=man.gaits, x=table.get(a.clip), y=table.get(b.clip);
  const color=new T.InstancedBufferAttribute(new Float32Array(6),3);
  const mesh={instanceColor:color,userData:{}};
  const dest={bones:new Float32Array(16),boneCount:16};
  const sample=(phase,w)=>{
    writeWalkRows(man,{gait:{a,b,w},phase},color,1);
    dest.boneCount=16;
    assert.equal(SceneDraws.prototype.pose.call(dest,mesh,1,man.farTex),2);
    assert.equal(dest.boneCount,(man.rig.n+1)*16);
    return dest.bones.slice(16,dest.boneCount);
  };
  const last=sample(1-1e-9,.55),first=sample(0,.55);
  assert.deepEqual(last,first);
  const phase=1-.5/Math.max(x.frames,y.frames);
  const ref=(e,i)=>{
    const u=e.frames*(1-phase), stride=man.farWidth*4;
    return man.farData[(e.row+e.frames-1)*stride+i]*u+man.farData[e.row*stride+i]*(1-u);
  };
  const m=sample(phase,.37);
  for(let i=0;i<man.rig.n;i++)for(let j=0;j<16;j++){
    const k=12*i+4*(j%4)+Math.floor(j/4);
    close(m[16*i+j],j%4===3?Number(j===15):.63*ref(x,k)+.37*ref(y,k),1e-5);
  }
  const left=sample(.27,.4999),right=sample(.27,.5001);
  assert.ok(left.every((v,i)=>Math.abs(v-right[i])<.001));
  color.setXYZ(1,0,0,0);
  dest.boneCount=0;
  SceneDraws.prototype.pose.call(dest,mesh,1,man.farTex);
  close(dest.bones[0],1);
  close(dest.bones[13],0);
});

test('heights ease only within one floor and a shared clock correction never spends unobserved steps',t=>{
  const {sys,p}=party(t);
  sys._schedStep(p,1/60,1/60);
  const phase=p.cit.phase;
  sys._schedStep(p,.05,12);
  close(p.cit.phase,phase);
  close(p.mesh.position.y,p.gy);
  close(walkHeight(3,4,.02),4);
  const y=walkHeight(3,3.1,.02);
  assert.ok(y>3 && y<3.05);
  close(walkHeight(y,3.1,.02),walkHeight(3,3.1,.04));
});

test('indoor occupants finish a walk in idle on both floor-check and cheap ticks, then resume on the same foot',t=>{
  const model={f:{_id:43},plan:{},supportY:()=>0,pushOut(){}};
  const cit=makeCitizen({seed:321,archetype:'m30'});
  t.after(()=>cit.dispose());
  cit.setLod('near');
  const o={cit,model,mesh:cit.group,animate:cit.walk,x:0,z:0,y:0,vy:0,tx:2,tz:0,
    wait:5,speed:1.22,heading:0,walkT:0,flee:0,chk:false};
  const sim=Object.assign(Object.create(Interiors.prototype),{occupants:[o],models:new Map([[43,model]])});
  for(let i=0;i<18;i++)sim._occupantStep(1/30);
  assert.equal(cit.state.kind,'move');
  const phase=cit.state.phase;
  o.tx=o.x;
  for(let i=0;i<16;i++){
    sim._occupantStep(1/30);
    assert.equal(cit.state.kind,'idle');
    close(cit.state.phase,phase);
  }
  o.tx=5;
  for(let i=0;i<3;i++)sim._occupantStep(1/30);
  assert.equal(cit.state.kind,'move');
  assert.ok(wrap(cit.state.phase-phase)>0 && wrap(cit.state.phase-phase)<.12);
});

test('walking, talking, hands busy and starting again do not take a missed stride',t=>{
  const gear=new RainGear(new T.Scene());
  t.after(()=>gear.dispose());
  for(const prop of ['bag','phone','pram',null]){
    const c=makeCitizen({seed:19,archetype:'f30',prop});
    t.after(()=>c.dispose());
    c.setLod('near');
    c.walk(1,1,0,1.3);
    c.walk(1.05,1,0,1.3);
    const phase=c.state.phase;
    c.standPose();
    c.talk(1);
    assert.equal(c.state.kind,'idle');
    assert.ok(c.pose().every(Number.isFinite));
    c.walk(800,1,0,1.3);
    close(c.state.phase,phase);
    if(!prop){
      const p={cit:c,arch:'f30',mesh:c.group,pid:19,heading:0,prop:0,state:'walk',umbrella:true,x:0,z:0};
      gear.update(.03,.9,[p],[],p);
      assert.equal(gear.frame.count,1);
      close(c.parts.armR.rotation.x,.52);
      close(c.parts.elbowR.rotation.x,1.75);
    } else assert.ok(c.hold.R);
    assert.ok(c.pose().every(Number.isFinite));
  }
});

test('turnaround and acceleration into a jog spend the distance on the pavement, not the change in scheduled speed', t=>{
  const {sys,p}=party(t,154,1.3);
  const dt=1/60;
  const turn=(p.sch.span-p.sch.flow.phase)/p.sch.speed;
  sys._schedStep(p,dt,turn-.25);
  let turned=0, previous=p.heading;
  for(let i=-14;i<=40;i++) {
    const last=p.cit.phase, x=p.x, z=p.z;
    sys._schedStep(p,dt,turn+i*dt);
    const d=Math.hypot(p.x-x,p.z-z);
    if(p.pose===0)close(wrap(p.cit.phase-last),d/(PLAYER_SCALE*p.cit.gait.stride));
    const yaw=Math.abs(p.heading-previous);
    assert.ok(yaw<=Math.PI*.101);
    turned+=yaw;
    previous=p.heading;
  }
  assert.ok(turned>2.9);
  p.calm=1;
  p.fleeSign=-1;
  for(let i=41;i<=70;i++) {
    const last=p.cit.poseV, phase=p.cit.phase;
    sys._schedStep(p,dt,turn+i*dt);
    assert.ok(p.cit.poseV>=last && p.cit.poseV-last<.8);
    assert.ok(wrap(p.cit.phase-phase)<.09);
  }
  assert.ok(p.cit.poseV>4.5);
});

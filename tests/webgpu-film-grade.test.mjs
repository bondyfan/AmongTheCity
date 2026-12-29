import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./three-alias.mjs',import.meta.url));
const { Color, PerspectiveCamera, Vector3 }=await import('three');
const { Post }=await import('../js/webgpu/post.js');

// Exercise the real uniform packing without a GPU or a second image pipeline.
function fixture(t) {
  const state={cinema:false,loading:false};
  const previous=globalThis.document;
  if (globalThis.GPUBufferUsage===undefined) {
    globalThis.GPUBufferUsage={UNIFORM:64,COPY_DST:8};
    t.after(()=>{delete globalThis.GPUBufferUsage;});
  }
  t.after(()=>{
    if (previous===undefined) delete globalThis.document;
    else globalThis.document=previous;
  });
  globalThis.document={
    body:{classList:{contains:name=>name==='story-cinema' && state.cinema}},
    getElementById:id=>id==='enter-overlay' && state.loading,
  };
  const post=new Post({
    createShaderModule(){},createSampler(){},
    createBuffer({size}){assert.equal(size,80*4);},
    queue:{writeBuffer(){}},
  },'bgra8unorm',(target, key, desc) => { target[key] = desc; });
  const world={draws:{outdoorDaylight:1,forestLight:{strength:0,stops:0}}};
  const frame={camera:new PerspectiveCamera(),player:{},settings:{ao:false,bloom:false,colorGrading:true},climate:{wet:0},
    sky:{sunDir:new Vector3(0,1,0),sunColor:new Color(),sunI:1,warm:0,nightK:0,exposure:1},
    grade:{gain:new Color(),lift:new Color(0),vignette:.1,sat:1},renderer:{toneMappingExposure:1},
    blur:0,vertical:1,flare:0};
  const target={};
  const passes=[];
  post.scene={width:1600,height:900};
  post.draw=(_,view)=>passes.push(view);
  function pack() {
    passes.length=0;
    post.render(null,target,frame,world);
    assert.deepEqual(passes,[target]);
    return post.data.slice();
  }
  return {state,world,frame,pack};
}

test('grading follows the checkbox in gameplay and skips other cinematics and loading frames',t=>{
  const {state,frame,pack}=fixture(t);
  const active=pack();
  assert.equal(active[74],Math.fround(.9));
  frame.settings.colorGrading=false;
  const original=pack();
  assert.equal(original[74],0);
  assert.deepEqual(active.slice(0,74),original.slice(0,74));
  frame.settings.colorGrading=true;
  assert.deepEqual(pack(),active);
  state.cinema=true;
  assert.deepEqual(pack(),original);
  state.cinema=false;
  state.loading=true;
  assert.deepEqual(pack(),original);
  state.loading=false;
  frame.player=null;
  assert.deepEqual(pack(),active);
  frame.settings.colorGrading=false;
  assert.deepEqual(pack(),original);
});

test('the first opening frame, station orbit and playable camera use identical colour',t=>{
  const {state,frame,pack}=fixture(t);
  for (const [warm,nightK,rain] of [[0,0,0],[.85,.2,0],[0,1,1]]) {
    Object.assign(frame.sky,{warm,nightK});
    frame.climate.rain=rain;
    for (const enabled of [true,false]) {
      frame.settings.colorGrading=enabled;
      frame.opening=true;
      state.cinema=state.loading=true;
      const first=pack();
      assert.equal(first[74]>0,enabled);
      state.loading=false;
      assert.deepEqual(pack(),first);
      frame.opening=state.cinema=false;
      assert.deepEqual(pack(),first);
    }
  }
});

test('grading follows the eye, forest and night without feeding back into exposure',t=>{
  const {frame,world,pack}=fixture(t);
  assert.equal(pack()[75],1);
  world.draws.forestLight.strength=1;
  assert.equal(pack()[75],Math.fround(.45));
  world.draws.forestLight.strength=0;
  for (const stops of [0,.5,1,2,1,.5,0]) {
    frame.renderer.toneMappingExposure=2**stops;
    const u=pack();
    assert.equal(u[5],Math.fround(2**stops));
    assert.equal(u[75],Math.fround(2**-stops));
  }
  frame.sky.nightK=1;
  assert.equal(pack()[75],0);
  assert.equal(pack()[72],1);
});

test('a low sun goes gold, then yields to the night even with a warm sky',t=>{
  const {frame,pack}=fixture(t);
  const palette=()=>Array.from(pack().slice(76));
  assert.deepEqual(palette(),[0,0,0,1]);
  frame.sky.warm=1;
  assert.deepEqual(palette(),[1,0,0,1]);
  frame.sky.nightK=.5;
  assert.deepEqual(palette(),[.75,.5,0,1]);
  frame.sky.nightK=1;
  frame.climate.rain=1;
  assert.deepEqual(palette(),[0,1,1,1]);
  frame.renderer.toneMappingExposure=4;
  assert.deepEqual(palette(),[0,.25,.25,.25]);
  frame.sky.nightK=0;
  frame.sky.warm=.5;
  frame.climate.rain=0;
  assert.deepEqual(palette(),[.125,0,0,.25]);
});

test('auto matches the selected Vibrant strengths on foot and in a car',t=>{
  const {frame,world,pack}=fixture(t);
  // Recorded inputs from the twelve WebGPU comparisons in gallery order.
  for (const [warm,nightK,rain,forest,eye,daylight,driving,percent] of [
    [.92466,.03581,0,0,1,0,false,40], [1,.45919,0,0,1,0,false,40],
    [.12,.97538,1,0,1,0,false,50], [.76678,0,0,0,1,.074,false,60],
    [.88515,.01181,0,0,1,0,false,50], [0,0,0,0,1,1,false,90],
    [0,0,0,1,1,.000007,false,100], [0,0,0,0,.52,0,false,100],
    [0,0,0,0,1,1,true,90], [0,0,0,0,.18,0,true,90],
    [0,0,0,0,.17,0,true,90], [0,0,0,0,1,1,true,90],
  ]) {
    Object.assign(frame.sky,{warm,nightK});
    frame.climate.rain=rain;
    frame.player.inCar=driving?{}:null;
    world.draws.outdoorDaylight=daylight;
    world.draws.forestLight.strength=forest;
    frame.renderer.toneMappingExposure=1/eye;
    const u=pack();
    assert.equal(Math.round(u[74]*100),percent);
    frame.settings.colorGrading=false;
    const off=pack();
    assert.equal(off[74],0);
    assert.deepEqual(off.slice(0,74),u.slice(0,74));
    assert.deepEqual(off.slice(75),u.slice(75));
    frame.settings.colorGrading=true;
  }
});

test('auto eases in both directions and resumes after cinema',t=>{
  const {frame,state,pack,world}=fixture(t);
  world.draws.outdoorDaylight=0;
  const strength=()=>pack()[74];
  for(const [update,sign] of [
    [k=>{frame.sky.warm=k;},-1],
    [k=>{frame.sky.nightK=k;},1],
    [k=>{frame.renderer.toneMappingExposure=1+k;},1],
  ]) {
    let last=strength();
    for(let i=1;i<=200;i++){
      update(i/200);
      const current=strength();
      assert.ok(sign*(current-last)>=0 && Math.abs(current-last)<.025);
      last=current;
    }
  }
  assert.equal(strength(),1);
  frame.renderer.toneMappingExposure=1;
  assert.equal(strength(),.5);
  state.cinema=true;
  assert.equal(strength(),0);
  state.cinema=false;
  assert.equal(strength(),.5);
});

test('open daylight fades under cover and the driving ceiling never raises a lower grade',t=>{
  const {frame,world,pack}=fixture(t);
  let last=1;
  for(let i=0;i<=100;i++){
    world.draws.outdoorDaylight=i/100;
    frame.player.inCar=null;
    const foot=pack()[74];
    assert.ok(foot<=last && last-foot<.002);
    last=foot;
    frame.player.inCar={};
    assert.equal(pack()[74],Math.fround(.9));
  }
  assert.equal(last,Math.fround(.9));
  frame.sky.warm=1;
  assert.equal(pack()[74],Math.fround(.4));
  frame.climate.rain=1;
  assert.equal(pack()[74],.5);
});

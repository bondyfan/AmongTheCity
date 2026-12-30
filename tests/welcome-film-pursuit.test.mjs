import test from 'node:test';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { crossingSigns } from '../js/streetsigns.js';
import { SIGN_M } from '../js/signfaces.js';
import { pursuitView } from '../js/welcome/film/pursuit/camera.js';
import { pursuitFocus } from '../js/welcome/film/pursuit/focus.js';
import { byName, inserts } from '../js/welcome/film/cut.js';
import { contact, drives, heading, HIT, streetTime, suspension } from '../js/welcome/film/pursuit/motion.js';
import { clearJunction } from '../js/welcome/film/pursuit/traffic.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { PerspectiveCamera, Vector3 } = await import('three');
const { lens, validView } = await import('../js/welcome/film/lens.js');
const duration = byName.pursuit.duration;
const point = (x,y,z)=>[x,y,z], flat=()=>0;
const speed = p => Math.hypot(p.vx, p.vz);
const offset = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

test('A scheduled bus cannot mask the crash, even on a multi-step frame or a skip', async ()=>{
  const bus = {x:340,z:-242,mesh:{visible:true},speed:11};
  const van = {x:214,z:-197,mesh:{visible:true}};
  const outside = {x:25,z:-122,mesh:{visible:true}};
  const prior = {x:340,z:-242,mesh:{visible:false}};
  const cars = new Set([bus,prior,outside]);
  const shadow = {visible:true}, lamps = {visible:false};
  const view = clearJunction({traffic:{cars},vehicles:{_blobs:shadow,_rear:{mesh:lamps}}},342.5,-243.7);
  const visible = ()=>[bus.mesh,van.mesh,outside.mesh,prior.mesh,shadow,lamps].map(o=>o.visible);
  const initial = visible();
  view.frame();
  cars.add(van);
  view.frame();
  assert.deepEqual(visible(),[false,false,true,false,false,false]);
  assert.deepEqual([bus.x,bus.z,bus.speed,cars.size],[340,-242,11,4]);
  await Promise.resolve();
  assert.deepEqual(visible(),initial);
  view.frame();
  view.restore();
  assert.deepEqual(visible(),initial);
  bus.mesh.visible=false;
  await Promise.resolve();
  assert.equal(bus.mesh.visible,false);
});

// Project the four car footprints on both pairs of body axes. The
// corners of these rectangles include some air around each bumper.
function clearance(a,b) {
  const u = heading(a), v = heading(b);
  const extent = angle => 2.345*Math.abs(Math.cos(angle))+.915*Math.abs(Math.sin(angle));
  return Math.max(...[u,v,u+Math.PI/2,v+Math.PI/2].map(angle =>
    Math.abs((a.x-b.x)*Math.cos(angle)+(a.z-b.z)*Math.sin(angle)) -
      extent(u-angle) - extent(v-angle)));
}

test('One continuous pursuit, the bend before the sound cue, two colliding patrols',()=>{
  assert.deepEqual(inserts.filter(c=>c.name==='pursuit'),[byName.pursuit]);
  assert.equal(drives.length,4);
  const [runner,first,second,third] = drives;
  assert.ok(runner(4.8).slip>.4 && runner(0).vx>20 && runner(duration).vz>20);
  assert.equal(streetTime(6),HIT);
  assert.ok(streetTime(6.25)-HIT<.22);
  const a=first(HIT), b=second(HIT);
  assert.ok(Math.abs(clearance(a,b))<.16);
  assert.ok(offset(a,contact)<1.6 && offset(b,contact)<2.5);
  for (const drive of [first,second]) {
    const before=drive(HIT-.0001), hit=drive(HIT);
    assert.ok(offset(before,hit)<.003);
    assert.ok(Math.abs(heading(before)-heading(hit))<.001);
    assert.ok(Math.hypot(hit.vx-before.vx, hit.vz-before.vz)>5);
    assert.ok(offset(hit,drive(HIT+.4))>1);
    assert.ok(speed(drive(duration))<.01);
  }
  assert.ok(third(duration).vz>14 && third(duration).z>30);
});

test('The driver and the avoiding patrol remain clear through the entire turn',()=>{
  let minimum=Infinity;
  for(let i=0;i<=Math.round(duration*120);i++) {
    const t=streetTime(i/120);
    const cars=drives.map(drive=>drive(t));
    for (const [a,b] of [[0,1],[0,2],[0,3],[1,3],[2,3]]) {
      assert.ok(clearance(cars[a],cars[b])>0,'overlap of '+a+' and '+b+' at '+t);
    }
    if (t<HIT-.03) assert.ok(clearance(cars[1],cars[2])>0,'premature contact at '+t);
    if (t>HIT+.24) minimum=Math.min(minimum,clearance(cars[1],cars[2]));
  }
  assert.ok(minimum>0,'patrols intersect again by '+(-minimum)+' m');
});

test('Car poses can be rehearsed, rewound and sampled again after an impact',()=>{
  for(const drive of drives){
    const pose=suspension(drive,2.7);
    const first=pose(0), after=pose(HIT+.16);
    for(let i=0;i<=Math.round(duration*60);i++)assert.ok(pose(i/60).every(Number.isFinite));
    assert.deepEqual(pose(0),first);
    assert.deepEqual(pose(HIT+.16),after);
  }
});

test('All four cars cover the longer approach in real metres before the original cue',()=>{
  assert.equal(duration,10.2);
  assert.equal(HIT,6);
  assert.equal(streetTime(5.999),5.999);
  const rates=drives.map(drive=>{
    assert.ok(speed(drive(0))*3.6>138);
    assert.ok(offset(drive(0),drive(2))>70);
    for(let i=1;i<600;i++){
      const t=i/100, before=drive(t-.0001), after=drive(t+.0001);
      const measured=offset(before,after)/.0002;
      assert.ok(Math.abs(measured-speed(drive(t)))<.01);
    }
    return Math.round(offset(drive(0),drive(.01))*360);
  });
  assert.ok(speed(drives[2](HIT-.001))*3.6>85);
  console.log('Initial km/h measured over 10 ms',rates);
});

test('Tyre paths stay on the Palackého and Hlaváčova carriageways',()=>{
  const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
  const segments=[];
  for(const road of tile.roads) {
    if(!['Palackého třída','Hlaváčova'].includes(road.n)) continue;
    for(let i=1;i<road.p.length;i++){
      const [x,z]=road.p[i-1], [endX,endZ]=road.p[i], dx=endX-x, dz=endZ-z;
      segments.push((u,v)=>{
        const k=Math.max(0,Math.min(1,((u-x)*dx+(v-z)*dz)/(dx*dx+dz*dz)));
        return Math.hypot(u-x-k*dx,v-z-k*dz)-road.w/2;
      });
    }
  }
  const theta=Math.atan2(22.2,50.3), c=Math.cos(theta), s=Math.sin(theta);
  for(const [id,drive] of drives.entries()) {
    let edge=-Infinity, peak;
    for(let i=0;i<=duration*60;i++) {
      const t=streetTime(i/60), p=drive(t), a=heading(p);
      const half=id===0 ? 1.44 : 1.343;
      for(const axle of [-half,half]) for(const side of [-.8,.8]) {
        const x=p.x+axle*Math.cos(a)-side*Math.sin(a), z=p.z+axle*Math.sin(a)+side*Math.cos(a);
        const u=342.5+c*x+s*z, v=-243.7-s*x+c*z;
        const gap=Math.min(...segments.map(distance=>distance(u,v)));
        if(gap>edge){ edge=gap; peak={id,t,x,z,edge}; }
      }
    }
    // The test uses only the straight road ribbons. The intersection
    // itself has additional asphalt in the curved corner fillets.
    assert.ok(edge<0,JSON.stringify(peak));
  }
});

test('The actual lens holds the impact and each lead subject in landscape and portrait',()=>{
  for(const aspect of [16/9,844/390,390/844]){
    const camera=new PerspectiveCamera(65,aspect,.1,900);
    const rig=lens(camera,true);
    const cuts=new Set();
    for(let i=0;i<=duration*60;i++) {
      const t=i/60;
      const view=pursuitView(t,aspect,point,flat,false);
      assert.ok(validView(view));
      cuts.add(view.name);
      rig.frame(view,byName.pursuit.start);
      if (view.focus) {
        assert.ok(view.focus.distance>5);
        if(view.name==='approach') assert.ok(camera.fov<(aspect<1?16:7));
      }
      const subjects={approach:[0],intercept:[1],pack:[0,1,2,3],drift:[0],closing:[1],
        impact:[1,2],spin:[1,2,3],escape:[3],lift:[0,3]};
      for(const id of subjects[view.name]){
        const {x,z}=drives[id](streetTime(t));
        const ndc=new Vector3(x,.79,z).project(camera);
        assert.ok(ndc.z>0 && ndc.z<1 && Math.abs(ndc.x)<.97 && Math.abs(ndc.y)<.9,
          JSON.stringify({aspect,t,id,name:view.name,ndc}));
      }
      if(t>=5.96 && t<=6.09) {
        assert.equal(view.name,'impact');
        const hit=new Vector3(contact.x,.68,contact.z).project(camera);
        assert.ok(Math.hypot(hit.x,hit.y)<.45);
      }
      rig.restore();
    }
    assert.equal(cuts.size,9);
  }
});

test('Focus survives seeking, ignores hidden rehearsal and leaves no state on a skip',()=>{
  const camera=new PerspectiveCamera(), set={visible:false};
  const pursuit=pursuitFocus(camera,set,false);
  const sample=(t,reduced=false)=>pursuitView(t,16/9,point,flat,reduced).focus;
  camera.userData.other=7;
  pursuit.set(sample(0));
  const state=camera.userData.pursuitFocus;
  assert.equal(state.mm,182);
  assert.equal(state.resolve(null,null),undefined);
  assert.deepEqual(camera.userData,{other:7});
  pursuit.set(sample(7.43));
  assert.deepEqual(camera.userData,{other:7});
  pursuit.set(sample(6.11));
  assert.equal(camera.userData.pursuitFocus.mm,110);
  assert.equal(sample(6.11,true),null);
  pursuit.dispose();
  pursuit.dispose();
  assert.deepEqual(camera.userData,{other:7});
});

test('Camera clears both Hlaváčova zebra signs throughout the collision',()=>{
  // Local coordinates of the two zebra centrelines in tile 0_-1.
  const signs=[];
  for (const z of [17.8,21.7]) crossingSigns(0,z,0,1,{w:9},()=>false,signs);
  assert.equal(signs.length,4);
  const rim=2.3+SIGN_M/2;
  for (let i=-12;i<=18;i++) {
    const {eye:[,height,z]}=pursuitView(HIT+i/60,16/9,point,flat,false);
    for (const [,post] of signs) {
      const sightline=.55+(height-.55)*(post-contact.z)/(z-contact.z);
      assert.ok(sightline>rim+.45,'no clearance over sign at '+post);
    }
  }
});

test('Original effects track has its percussive onset at the animation cue',async()=>{
  const { MPEGDecoder }=await import('mpg123-decoder');
  const decoder=new MPEGDecoder();
  await decoder.ready;
  try {
    const data=readFileSync(new URL('../js/welcome/film/montage/akce.mp3',import.meta.url));
    const {channelData:[samples],sampleRate}=decoder.decode(data);
    // Compare 10 ms of high-frequency attack to the previous siren.
    const windows=[];
    for(let i=-20;i<=20;i++) {
      const start=Math.round((HIT+i/100)*sampleRate);
      let energy=0;
      for(let j=start;j<start+sampleRate/100;j++) energy+=(samples[j]-samples[j-1])**2;
      windows.push({i,energy});
    }
    // The following spray of glass is louder than the initial crack.
    // Synchronise the first 10 dB rise above the approach, not the peak.
    const before=windows.filter(w=>w.i< -4);
    const baseline=before.reduce((sum,w)=>sum+w.energy,0)/before.length;
    const onset=windows.find(w=>w.energy>10*baseline);
    assert.ok(onset);
    console.log('Impact onset in ms relative to hit',onset.i*10);
    assert.ok(Math.abs(onset.i)<=2);
  } finally { decoder.free(); }
});

test('The depth pass places the zero-blur plane on the car and releases old views',async t=>{
  const { packDepth }=await import('../js/webgpu/view-depth.js');
  for(const name of ['GPUTextureUsage','GPUBufferUsage']) {
    if (globalThis[name]) continue;
    globalThis[name]={RENDER_ATTACHMENT:16,TEXTURE_BINDING:4,UNIFORM:64,COPY_DST:8};
    t.after(()=>{delete globalThis[name];});
  }
  const camera=new PerspectiveCamera(6.37,16/9,.045,255);
  const root={visible:true};
  const focus=pursuitFocus(camera,root,true);
  const outputs=new Set();
  const pipeline={getBindGroupLayout:()=>({})};
  let params;
  const device={
    createShaderModule:()=>({}),
    createRenderPipeline:()=>pipeline,
    createBuffer:()=>({destroy(){}}),
    createTexture() {
      const item={createView:()=>({}),destroy(){ outputs.delete(item); }};
      outputs.add(item);
      return item;
    },
    createBindGroup:({entries})=>entries,
    queue:{writeBuffer(buffer,offset,data) { params=data.slice(); }},
  };
  const post={device,sceneView:{},scene:{width:1280,height:720,format:'rgba16float'},
    inputs:[{},{},{},{}],compose:pipeline,data:new Float32Array(5),draw(){}};
  packDepth(post.data,2,camera);
  post.data[4]=camera.projectionMatrix.elements[5]*360;
  const {distance,mm,stop}=pursuitView(0,16/9,point,flat,false).focus;
  focus.set({distance,mm,stop});
  const state=camera.userData.pursuitFocus;
  const output=state.resolve(post);
  const radius=z=>params[0]*(post.data[2]/z-post.data[3])+params[1];
  assert.ok(Math.abs(radius(distance))<.001);
  assert.ok(radius(distance/2)<-2 && radius(distance*2)>2);
  assert.equal(state.resolve(post),output);
  post.sceneView={};
  assert.notEqual(state.resolve(post),output);
  assert.equal(outputs.size,1);
  root.visible=false;
  assert.equal(state.resolve(post),undefined);
  assert.equal(outputs.size,0);
  root.visible=true;
  focus.set({distance,mm,stop});
  state.resolve(post);
  assert.equal(outputs.size,1);
  focus.dispose();
  assert.equal(outputs.size,0);
  assert.equal(camera.userData.pursuitFocus,undefined);
});

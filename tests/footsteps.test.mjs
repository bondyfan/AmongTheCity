import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { MPEGDecoder } from 'mpg123-decoder';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Stride }=await import('../js/footsteps/stride.js');
const { ShoeSurface }=await import('../js/footsteps/surface.js');
const { BANK, ROWS, Variations, playStep }=await import('../js/footsteps/index.js');
const { SURF }=await import('../js/surfaces.js');
const { brookAt }=await import('../js/water/brook.js');
const { Splashes }=await import('../js/boating/effects.js');
const T=await import('three');

const dry={snow:0,wet:0,autumn:0};
const player=()=>({pos:{x:0,z:0},y:1,speed:2,grounded:true,landT:-1,_cit:{gaitState:{phase:.98}}});
function move(s,p,phase,enabled=true,dx=.1) {
  p.pos.x+=dx;
  p._cit.gaitState.phase=phase;
  return s.update(.05,p,enabled);
}

test('heel strikes alternate on phase crossings and cannot repeat in physics substeps',()=>{
  const s=new Stride(), p=player();
  assert.equal(move(s,p,.98),undefined);
  assert.equal(move(s,p,0).side,0);
  assert.equal(move(s,p,0),undefined);
  assert.equal(move(s,p,.29),undefined);
  assert.equal(move(s,p,.54).side,1);
  assert.equal(move(s,p,.92),undefined);
  assert.equal(move(s,p,.025).side,0);
  assert.equal(move(s,p,.027),undefined);
  p._cit={gaitState:{phase:.49}};
  assert.equal(move(s,p,.52),undefined);
});

test('walls, teleport, air, leap landing, riding, swim, arrest and hidden updates stay silent',()=>{
  for (const props of [{grounded:false},{jumped:true},{landT:0},{bike:{}},{inCar:{}},{swimming:true},
    {ragdoll:{}},{vault:{}},{exiting:{}},{held:0},{boarding:{phase:'sit'}},{speed:0}]) {
    const s=new Stride(),p=player();
    move(s,p,.98); Object.assign(p,props);
    assert.equal(move(s,p,.04),undefined,JSON.stringify(props));
  }
  for(const [enabled,dx] of [[false,.1],[true,0],[true,72]]) {
    const s=new Stride(),p=player();
    move(s,p,.98);
    assert.equal(move(s,p,.03,enabled,dx),undefined);
    assert.equal(move(s,p,.12),undefined);
  }
});

function setup(cell={},id) {
  const group=new T.Group();
  if (id!=null) {
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([0,1,0,0,1,120,120,1,0],3));
    geo.setAttribute('surf',new T.Float32BufferAttribute([id,id,id],1));
    group.add(new T.Mesh(geo,new T.MeshBasicMaterial()));
  }
  return {built:new Map([['0,0',group]]),mats:{},city:{chunkIndex:new Map([['0,0',cell]])},
    terrain:{heightAt:()=>1},surfaceY:()=>({y:1,road:false})};
}
const step=(w,x=5,z=5,c=dry,room=null,y=1)=>new ShoeSurface().at(w,{y},{x,z},c,room,1);

test('the actual top triangle overrides woodland even where a mapped trail crosses it',()=>{
  const wood={green:[{t:'wood',o:[[0,0],[120,0],[120,120],[0,120]]}]};
  for (const [k,v] of Object.entries({asphalt:'hard',pavers:'hard',concrete:'hard',paint:'hard',
    cobble:'hard',grass:'grass',meadow:'grass',ballast:'gravel',dirt:'earth',gravel:'gravel'})) {
    assert.equal(step(setup(wood,SURF[k])),v,k);
  }
  const w=setup(wood,SURF.dirt);
  assert.equal(step(w,5,5,{...dry,wet:.7}),'mud');
  assert.equal(step(w,5,5,{...dry,snow:1}),'snow');
  assert.equal(step(w,5,5,{...dry,snow:1},{}),'hard');
  assert.equal(step(w,5,5,dry,null,4),'hard');
  assert.equal(step(setup({},SURF.paint),5,5,{...dry,snow:1}),'hard');
});

test('Mikulovice photographic ground uses the actual woodland and meadow parcels',()=>{
  const bytes=readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url));
  const {green}=decodeMap(gunzipSync(bytes));
  const w=setup();
  for (let cx=19;cx<=20;cx++) w.city.chunkIndex.set(cx+',34',{green});
  const forest=new Set();
  for (let x=2310;x<=2320;x++) forest.add(step(w,x,4139));
  assert.ok(forest.has('leaves'));
  assert.equal(step(w,2454,4139),'grass');
});

test('pine and spruce tags soften the forest step, polygon holes remain outside',()=>{
  const w=setup({green:[{t:'wood',o:[[0,0],[20,0],[20,20],[0,20]],i:[[[1,1],[3,1],[3,3],[1,3]]]}]});
  assert.equal(step(w,2,2),'grass');
  const tree=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial(),1);
  w.mats.crown=tree.material;
  w.built.get('0,0').add(tree);
  tree.setColorAt(0,new T.Color(0,0,0));
  let x=4;
  while (x<18 && step(w,x,5)!=='leaves') x++;
  assert.ok(x<18);
  tree.setMatrixAt(0,new T.Matrix4().makeTranslation(x,10,5));
  tree.setColorAt(0,new T.Color(1/255,0,3/255));
  assert.equal(step(w,x,5),'needles');
});

test('shallow creek splashes at bed level, visual spray is silent, swimming still sounds',()=>{
  const cell={brooks:[{p:[[5,20],[100,20]],w:2.5}]}, w=setup(cell);
  const q=brookAt(cell,5,20,w.terrain);
  assert.ok(q.depth>.025);
  w.surfaceY=()=>({y:q.y,road:false});
  assert.equal(step(w,5,20,dry,null,q.y),'water');
  assert.equal(step(w,5,20,dry,null,q.y+4),'hard');
  let sounds=0;
  const fx={ensureMesh(){},drops:[],sound:{splash(){sounds++}}};
  Splashes.prototype.burst.call(fx,5,q.water,20,.14,true,false);
  assert.ok(fx.drops.length && fx.hit);
  assert.equal(sounds,0);
  Splashes.prototype.burst.call(fx,5,q.water,20,.4,true);
  assert.equal(sounds,1);
});

test('seven independent attacks per surface, protected tails and allocated slot length',async()=>{
  const file=readFileSync(new URL('../public/assets/sounds/'+BANK+'.mp3',import.meta.url));
  const decoder=new MPEGDecoder();
  await decoder.ready;
  try {
    const {channelData:[a],sampleRate,errors}=decoder.decode(file);
    assert.deepEqual(errors,[]);
    const width=Math.round(.42*sampleRate), unique=new Set();
    assert.ok(Math.abs(a.length-width*ROWS.length*7)<128);
    for(let i=0;i<ROWS.length*7;i++) {
      const row=a.subarray(i*width,(i+1)*width);
      const onset=row.findIndex(v=>Math.abs(v)>.02);
      assert.ok(onset>=0 && onset<sampleRate*.028,'attack '+i+' '+onset/sampleRate);
      assert.ok(!row.subarray(Math.floor(sampleRate*.4)).some(v=>Math.abs(v)>.002));
      unique.add(Buffer.from(row.buffer,row.byteOffset+2400,600).toString('base64'));
    }
    assert.equal(unique.size,63);
  } finally { decoder.free(); }
});

test('no repeat in the last three contacts even across surfaces, faster pace is louder and shorter',()=>{
  const v=new Variations();
  for(const material of ROWS) {
    const last=[];
    for (let i=0;i<32;i++) {
      const sample=v.choose(material,i%2 ? 2.3 : 12,()=>.5);
      assert.ok(!last.includes(sample.offset));
      last.unshift(sample.offset); last.length=Math.min(3,last.length);
      assert.equal(Math.floor((sample.offset+.001)/(.42*7)),ROWS.indexOf(material));
    }
    const walk=v.choose(material,2.3,()=>.5),run=v.choose(material,5.6,()=>.5);
    assert.ok(walk.gain<run.gain && walk.rate<run.rate && walk.release>run.release);
  }
});

test('one source enters master volume with correct initial level and releases every node',()=>{
  let disconnected=0;
  const node=()=>({connect(to){this.to=to},disconnect(){disconnected++}});
  const starts=[],src={...node(),playbackRate:{},start(...args){starts.push(args)},stop(t){this.end=t}};
  const gain={...node(),gain:{setValueAtTime(){},linearRampToValueAtTime(){}}};
  const stereo={...node(),pan:{}}, master={};
  const ctx={currentTime:3,createBufferSource:()=>src,createGain:()=>gain,createStereoPanner:()=>stereo};
  const sample=new Variations().choose('leaves',2.3);
  playStep({ctx,master},{},sample,-.13);
  assert.deepEqual(starts,[[3,sample.offset,.41]]);
  assert.equal(gain.gain.value,sample.gain);
  assert.equal(src.to.to.to,master);
  assert.equal(stereo.pan.value,-.13);
  assert.ok(src.end<3.41);
  src.onended();
  assert.equal(disconnected,3);
});

test('recorded gait waits for the actual sole, even when the visible mesh is hidden',()=>{
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-.13,0,-.27,.13,0,-.27],3));
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0],4));
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,0,0,0,0],4));
  const root=new T.Matrix4().elements;
  const rig={dims:{ankleY:.11},n:1,hips:0,topS:1,parent:[-1],restP:[0,0,0],hipInv:new T.Quaternion()};
  // The heel is still 9 cm above the floor when furthest forward.
  const clip={frames:10,q:new Float32Array(40),hip:new Float32Array(30)};
  for(let i=0;i<10;i++) {clip.q[i*4+3]=1;clip.hip[i*3+1]=i%5===1 ? 0 : .09}
  const avatar={geometry,inv:root,root,rig,gaits:[{clip,speed:2,stride:2}]};
  const p=player(),s=new Stride();
  p.heading=0;Object.assign(p._cit,{avatar,group:{visible:false,scale:{x:1}}});
  p._cit.gaitState.v=2;
  move(s,p,.97);
  assert.equal(move(s,p,.03),undefined);
  const heel=move(s,p,.12);
  assert.equal(heel.side,0);
  assert.ok(heel.x<p.pos.x && Math.abs(heel.z+.27)<1e-5);
  assert.equal(move(s,p,.48),undefined);
  assert.equal(move(s,p,.56),undefined);
  assert.equal(move(s,p,.62).side,1);
});

test('one continuous walk switches at the path edge on the next shoe',()=>{
  const w=setup({},SURF.gravel);
  const q=new ShoeSurface();
  assert.equal(q.at(w,{y:1},{x:59.82,z:60},dry,null,1),'gravel');
  assert.equal(q.at(w,{y:1},{x:60.16,z:60},dry,null,.32),'grass');
});

test('wet pavement remains hard away from real puddles',()=>{
  const w=setup({},SURF.paving), kinds=new Set();
  for(let x=2;x<80;x++) kinds.add(step(w,x,17,{...dry,wet:1}));
  assert.deepEqual(kinds,new Set(['hard','water']));
});

test('one metre litter mask overrides the base lawn while paths cut through it',()=>{
  const wood=new Uint8Array(120*120);
  const w=setup({},SURF.grass);
  w.forest={cells:new Map([['0,0',{wood}]])};
  assert.equal(step(w,9,10),'grass');
  wood[10*120+9]=255;
  assert.ok(['leaves','needles','earth'].includes(step(w,9,10)));
  assert.equal(step(w,10,10),'grass');
  const hard=setup({},SURF.asphalt);
  hard.forest=w.forest;
  assert.equal(step(hard,9,10),'hard');
});

import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { tyreContact }=await import('../js/wheelshade.js');
const { postShader }=await import('../js/webgpu/post-shader.js');
const { carShade, cityLight }=await import('../js/webgpu/city-light.js');
const { BEAM_NOSE }=await import('../js/poolspot.js');

const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} vs ${b}`);

test('a bus does not cut its own headlight beam off in a 9 m disc',()=>{
  const vehicles=[],g=new T.BoxGeometry(2.5,3.2,12).translate(0,1.6,0);
  carShade(vehicles,g,new T.Matrix4().elements,0);
  const [bus]=vehicles;
  assert.ok(BEAM_NOSE<bus.length);
  // The old roof test stopped at 95% of the ray, inside the bus even
  // for points well beyond the front bumper.
  assert.ok(9+.95*(BEAM_NOSE-9)<bus.length);
  assert.match(cityLight,/let source=abs\(local\+vec\)-box\.zw/);
  assert.match(cityLight,/\(1\.-inside\*outside\)\*fade/);
  const [,start,end]=cityLight.match(/let fade=\(1\.-smoothstep\(([\d.]+),([\d.]+),d2\)/).map(Number);
  assert.ok(start>bus.length**2 && start<end);
  assert.ok(end<=81);
  close(T.MathUtils.smoothstep(8.999**2,start,end),1);
});

test('ground AO follows the receiving plane through pitch, yaw and roll',()=>{
  assert.match(postShader,/viewUp=vec3f\(u\.up\.xy,-u\.up\.z\)/);
  assert.match(postShader,/dot\(n,viewUp\)/);
  const c=new T.PerspectiveCamera();
  for(const pitch of [0,-.41,-.8,-1.45]) {
    c.rotation.set(pitch,2.1,.18,'YXZ');
    c.updateMatrixWorld();
    const e=c.matrixWorld.elements,reflectionUp=new T.Vector3(e[1],e[5],-e[9]);
    const viewUp=reflectionUp.clone();
    viewUp.z*=-1;
    const up=new T.Vector3(0,1,0).transformDirection(c.matrixWorldInverse);
    const wall=new T.Vector3(0,0,1).transformDirection(c.matrixWorldInverse);
    close(viewUp.dot(up),1);
    close(viewUp.dot(wall),0);
  }
});

test('heel and toe rows preserve separate lifts, slope, scale and wet attenuation',()=>{
  const rows=new Float32Array(40);
  rows.set([25,221,-122,.9,.03,-.05,1,.75,
    -.13,.12,.02, -.14,-.09,.04, .16,.33,.15, .12,.15,.1],20);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{
    contacts:{value:{image:{data:rows}}},strength:{value:.8},
  }});
  const g=new T.PlaneGeometry(2,2),o=new T.InstancedMesh(g,m,2);
  const d=new SceneDraws();
  d.count=0;
  d.instance(o,g,m,1,new T.Vector3(25,224,-127));
  const a=d.instances;
  assert.deepEqual([...a.slice(12,15)],[0,-3,5]);
  close(a[0],.9*1.04);
  close(a[1],a[0]*.03);
  close(a[5],a[0]*.05);
  assert.equal(a[27],6);
  close(a[24],.6);
  close(a[25],.9);
  assert.equal(a[26],1);
  for(let i=0;i<4;i++){
    assert.equal(a[16+i*2],rows[28+i*3]);
    assert.equal(a[17+i*2],rows[29+i*3]);
    assert.equal(a[28+i],rows[30+i*3]);
  }
  rows[26]=rows[27]=0;
  d.instance(o,g,m,1,new T.Vector3());
  close(a[STRIDE],.48*.9);
  assert.equal(a[STRIDE+26],0);
  assert.equal(a[STRIDE+24],0);
});

test('the fleet draw follows steered wheel centres and drops tyre contacts in the air or at distance',()=>{
  const g=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const m=new T.MeshBasicMaterial({transparent:true,depthWrite:false});
  const o=new T.InstancedMesh(g,m,3);
  o.userData.capacity=3;
  const wheels=[[-.8,-1.34],[.8,-1.34],[-.76,1.35],[.76,1.35]].map(([x,z])=>({
    position:{x,z},rotation:{y:.22},
  }));
  const model=new T.Group();
  model.userData.wheelR=.32;
  const car={wheels,_pitch:.04,_roll:-.06,_heave:.02};
  const size=new T.Vector3(2.6,1,5.44);
  const eye=new T.Vector3(),d=new SceneDraws();
  d.count=0;
  for(let i=0;i<3;i++) {
    model.position.x=i===2?48:3;
    tyreContact(o,i,model,size,eye,car,i===1 ? .4 : 0);
    d.instance(o,g,m,i,eye);
  }
  const a=d.instances;
  assert.equal(a[27],5);
  close(a[24],m.opacity);
  wheels.forEach(({position:{x,z}},i)=>{close(a[16+i*2],x);close(a[17+i*2],z);});
  [.04,-.06,-.02,.32].forEach((v,i)=>close(a[28+i],v));
  [2.6,5.44,.22,1].forEach((v,i)=>close(a[36+i],v));
  assert.equal(a[STRIDE+39],0);
  assert.equal(a[2*STRIDE+39],0);
});

test('only the flat receiving bed uses the conservative street bias below a raised kerb',()=>{
  const g=new T.PlaneGeometry(2,2);
  g.deleteAttribute('uv');
  g.setAttribute('surf',new T.Float32BufferAttribute([8,8,8,8],1));
  const m=new T.MeshStandardMaterial(),o=new T.Mesh(g,m);
  const d=new SceneDraws(),eye=new T.Vector3();
  function receiverFlag() {
    d.count=0;
    d.instance(o,g,m,0,eye);
    assert.equal(d.instances[27],3);
    return d.instances[39];
  }
  assert.equal(receiverFlag(),0);
  o.receiveShadow=true;
  assert.equal(receiverFlag(),2);
  o.castShadow=true;
  assert.equal(receiverFlag(),1);
  o.castShadow=false;
  g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(8),2));
  assert.equal(receiverFlag(),1);
});

test('a cut refreshes a half-rate map immediately and normal motion reuses a matching projection',()=>{
  const draws=new SceneDraws(),scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-115,right:115,bottom:-115,top:115,near:1,far:402});
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun,sun.target);
  const frame={scene,camera,renderer:{shadowMap:{needsUpdate:false},info:{render:{frame:0}}},
    sky:{sun,nightK:0},climate:{},settings:{shadows:true,globalIllumination:false}};
  function move(x,z) {
    camera.position.set(x,224,z);
    sun.target.position.set(x,221,z+43);
    sun.position.set(x-39,367,z+120);
    draws.prepare(frame);
  }
  move(-128,-246);
  assert.equal(draws.refreshShadow,true);
  draws.shadowValid=true;
  const previous=draws.lightProjection.clone();
  move(-127.5,-246);
  assert.equal(draws.refreshShadow,false);
  assert.ok(previous.equals(draws.lightProjection));
  move(107,-11);
  assert.equal(draws.refreshShadow,true);
  assert.ok(!previous.equals(draws.lightProjection));
  move(25,-126.83);
  assert.equal(draws.refreshShadow,true);
  assert.ok(draws.shadowView.containsPoint(new T.Vector3(25,221,-122)));
  frame.settings.shadows=false;
  move(950,300);
  assert.equal(draws.refreshShadow,false);
});

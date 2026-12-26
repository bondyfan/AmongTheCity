import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { fitJunction } = await import('../js/brozanska-ultra/street/junction.js');
const { createLayer } = await import('../js/brozanska-ultra/street.js');
const { SURF, surfaceMaterial } = await import('../js/surfaces.js');
const { encode, decode } = await import('../js/geomcodec.js');
const { streetLighting } = await import('../js/postfx.js');
const { wallPalettes } = await import('../js/street-light.js');

function batch(material, bars = 6, disc = null) {
  const pos = [], ids = [], uv = [];
  function tri(s,a,b,c,edge=0) {
    for (const [x,z] of [a,b,c]) {
      pos.push(x-1620,222,z+3780);
      ids.push(s);
      uv.push(0,edge);
    }
  }
  const v = (s,d) => [1618.75+.98005*s-.1987*d,-3755.06+.1987*s+.98005*d];
  const a=v(.863,-5.829), b=v(-2.82,-5.795), c=v(-2.804,-3.995);
  tri(SURF.pavers,a,b,c);
  tri(SURF.pavers,a,b,c,.5); // real generated verge
  tri(SURF.concrete,a,b,c,.2); // kerb
  tri(SURF.asphalt,a,b,c);
  tri(SURF.paint,v(-14,0),v(-14,.1),v(-12,0)); // further lane dash
  for (let i=0;i<bars;i++) {
    const s=2.112+1.029*i, d=1.734+.0477*i;
    const A=v(s,d), B=v(s+.549,d+.025), C=v(s-.167,d+3.596), D=v(s+.382,d+3.621);
    tri(SURF.paint,B,A,C);
    tri(SURF.paint,B,C,D);
  }
  if (disc) {
    const [x,z,count]=disc;
    const rim=i=>[x+4.25*Math.cos(i*Math.PI/4),z+4.25*Math.sin(i*Math.PI/4)];
    for (let i=0;i<count;i++) tri(SURF.asphalt,[x,z],rim(i+1),rim(i));
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('surf',new THREE.Float32BufferAttribute(ids,1));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const mesh=new THREE.Mesh(g,material);
  mesh.userData.streetEnd = 15;
  const group=new THREE.Group();
  group.position.set(1620,0,-3780);
  group.add(mesh);
  return { mesh, group, g };
}

test('the duplicate slab and six floating bars leave the real curb, paving and dashes intact', () => {
  const {mesh,g} = batch();
  const source=g.attributes.position.array.slice();
  const fit=fitJunction(mesh,1620,-3780);
  assert.equal(fit.crossing,true);
  const a=mesh.geometry.attributes.position.array;
  assert.deepEqual(a.slice(9,45),source.slice(9,45));
  for (let i=0;i<a.length;i+=9) {
    if (i>0 && i<45) continue;
    assert.deepEqual(a.slice(i,i+3),a.slice(i+3,i+6));
    assert.deepEqual(a.slice(i,i+3),a.slice(i+6,i+9));
  }
  assert.deepEqual(g.attributes.position.array,source);
  fit.restore();
  assert.equal(mesh.geometry,g);
});

test('different crossing layouts and distant slabs are left as authored', () => {
  const {mesh,g}=batch(undefined,5);
  assert.equal(fitJunction(mesh,1730,-3790),null);
  const fit=fitJunction(mesh,1620,-3780);
  assert.equal(fit.crossing,false);
  assert.deepEqual(mesh.geometry.attributes.position.array.slice(9),g.attributes.position.array.slice(9));
  fit.restore();
});

test('worker-compressed pavement and the eastern cap are matched in world metres', () => {
  const mats={flat:new THREE.MeshStandardMaterial()};
  for (const east of [false,true]) {
    const disc=east ? [1628.29,-3753.32,8] : [1618.75,-3755.06,8];
    const {group}=batch(mats.flat,6,disc);
    const restored=decode(encode(group,mats),mats);
    const mesh=restored.children[0], original=mesh.geometry;
    assert(original.attributes.position.normalized);
    assert(mesh.scale.x>1);
    const fit=fitJunction(mesh,restored.position.x+mesh.position.x,restored.position.z+mesh.position.z,east);
    assert.equal(fit.crossing,!east);
    const pos=mesh.geometry.attributes.position.array;
    assert.deepEqual(pos.slice(-9,-6),pos.slice(-3));
    if (!east) assert.deepEqual(pos.slice(0,3),pos.slice(6,9));
    fit.restore();
    assert.equal(mesh.geometry,original);
  }
});

function fixture(t) {
  const saved=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({})})};
  t.after(()=>{if(saved)globalThis.document=saved;else delete globalThis.document;});
  const pending=[];
  t.mock.method(THREE.TextureLoader.prototype,'load',(url,cb)=>pending.push(cb));
  const ctx={
    group:new THREE.Group(),scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),
    sky:{sun:new THREE.DirectionalLight(),nightK:0,sunDir:new THREE.Vector3(.2,.8,.42)},
    renderer:{capabilities:{getMaxAnisotropy:()=>8}},world:{built:new Map()},weight:1,dt:.1,
    climate:{wet:0,snow:0,autumn:0,cloud:0},
  };
  return {pending,ctx};
}

test('live weather, shared paint, streaming, lighting and release on a real ground material', t => {
  const {pending,ctx}=fixture(t);
  const source=surfaceMaterial();
  const first=batch(source);
  ctx.world.built.set('13,-32',first.group);
  const layer=createLayer(ctx);
  layer.update(ctx);
  assert(streetLighting.has(ctx.scene));
  assert.equal(ctx.sky._streetFocus,1);
  assert.equal(first.mesh.material,source);
  let released=0;
  for (const load of pending) {
    const map=new THREE.Texture();
    map.addEventListener('dispose',()=>released++);
    load(map);
  }
  layer.update(ctx);
  const ground=first.mesh.material;
  const {vertexShader,fragmentShader}=THREE.ShaderLib.standard;
  const shader={vertexShader,fragmentShader,uniforms:{}};
  ground.onBeforeCompile(shader);
  const {uniforms,fragmentShader:frag}=shader;
  assert.equal(uniforms.uCrossing.value,1);
  const maps=ground.userData.roadMaps;
  assert.equal(maps.crossing,uniforms.uCrossing);
  assert.equal(maps.grit,uniforms.uChips);
  assert.equal(maps.repairs,uniforms.uRepairs);
  assert.equal(maps.weight,uniforms.uBrozanska);
  assert.equal(uniforms.uChips.value.flipY,false);
  assert(!source.userData.shader);
  assert.match(frag,/trafficWear\(p\)/);
  assert.match(frag,/bro\.wheels/);
  assert.match(frag,/bro\.rough/);
  assert(frag.indexOf('bro = tarmac')<frag.indexOf('snowK = drift * cover'));
  assert.equal(ctx.group.children.length,1);
  const iron=ctx.group.children[0];
  const rough=iron.material.roughness;
  ctx.climate.wet=1;ctx.sky.nightK=1;
  layer.update(ctx);
  assert(iron.material.roughness<rough);
  assert.equal(ctx.sky._streetFocus,0);
  const next=batch(source);
  ctx.world.built.set('13,-32',next.group);
  layer.update(ctx);
  assert.equal(first.mesh.material,source);
  assert.equal(first.mesh.geometry,first.g);
  assert.equal(iron.parent,null);
  assert.notEqual(next.mesh.geometry,next.g);
  layer.dispose();
  layer.dispose();
  assert.equal(released,2);
  assert.equal(next.mesh.material,source);
  assert.equal(next.mesh.geometry,next.g);
  assert.equal(ctx.group.children.length,0);
  assert(!streetLighting.has(ctx.scene));
  assert(!wallPalettes.has(ctx.world));
});

test('late texture completion cannot reattach or leak the inactive street', t => {
  const {ctx,pending}=fixture(t);
  const layer=createLayer(ctx);
  layer.update(ctx);
  layer.dispose();
  assert.equal(ctx.sky._streetFocus,0);
  let released=0;
  for (const load of pending) {
    const texture=new THREE.Texture();
    texture.addEventListener('dispose',()=>released++);
    load(texture);
  }
  layer.update(ctx);
  assert.equal(released,2);
  assert(!streetLighting.has(ctx.scene));
  assert(!wallPalettes.has(ctx.world));
});

test('only complete flat end discs covered by the loaded pad are trimmed, in either load order', t => {
  const {pending,ctx}=fixture(t);
  const source=surfaceMaterial();
  const pad=batch(source,6,[1618.75,-3755.06,8]);
  const east=batch(source,0,[1628.29,-3753.32,8]);
  const partial=batch(source,0,[1628.29,-3753.32,7]);
  const layer=createLayer(ctx);
  for (const load of pending) load(new THREE.Texture());
  ctx.world.built.set('14,-32',east.group);
  layer.update(ctx);
  assert.equal(east.mesh.geometry,east.g);
  ctx.world.built.set('13,-32',pad.group);
  layer.update(ctx);
  for (const {mesh,g} of [pad,east]) {
    const pos=mesh.geometry.attributes.position.array;
    assert.notEqual(mesh.geometry,g);
    for (let i=pos.length-72;i<pos.length;i+=9) {
      assert.deepEqual(pos.slice(i,i+3),pos.slice(i+3,i+6));
      assert.deepEqual(pos.slice(i,i+3),pos.slice(i+6,i+9));
    }
  }
  ctx.world.built.delete('13,-32');
  layer.update(ctx);
  assert.equal(east.mesh.geometry,east.g);
  assert.equal(pad.mesh.geometry,pad.g);
  const fewer=batch(source,5);
  ctx.world.built.set('13,-32',fewer.group);
  layer.update(ctx);
  assert.equal(fewer.mesh.material.userData.roadMaps.crossing.value,0);
  ctx.world.built.set('13,-32',pad.group);
  ctx.world.built.set('14,-32',partial.group);
  layer.update(ctx);
  assert.equal(pad.mesh.material.userData.roadMaps.crossing.value,1);
  assert.equal(partial.mesh.geometry,partial.g);
  ctx.world.built.set('14,-32',east.group);
  layer.update(ctx);
  assert.notEqual(east.mesh.geometry,east.g);
  layer.dispose();
  assert.equal(east.mesh.geometry,east.g);
});

test('other approaches share the same paint without re-cutting unrelated geometry', t => {
  const {pending,ctx}=fixture(t);
  const source=new THREE.MeshStandardMaterial();
  source.userData.streetSurface=true;
  const pad=batch(source),east=batch(source),north=batch(source);
  const layer=createLayer(ctx);
  for (const load of pending) load(new THREE.Texture());
  ctx.world.built.set('13,-32',pad.group);
  ctx.world.built.set('14,-32',east.group);
  ctx.world.built.set('13,-37',north.group);
  layer.update(ctx);
  const programs=[pad,east,north].map(({mesh})=>{
    const shader={uniforms:{},fragmentShader:'void main() {}'};
    mesh.material.onBeforeCompile(shader);
    return shader.uniforms.uCrossing;
  });
  assert.equal(programs[0].value,1);
  assert.equal(programs[0],programs[1]);
  assert.equal(programs[0],programs[2]);
  assert.equal(east.mesh.geometry,east.g);
  assert.equal(north.mesh.geometry,north.g);
  let shed=0;
  pad.g.addEventListener('dispose',()=>shed++);
  pad.mesh.geometry.dispose();
  ctx.world.built.delete('13,-32');
  layer.update(ctx);
  assert.equal(shed,1);
  assert.equal(programs[1].value,0);
  assert.equal(ctx.group.children.length,0);
  layer.dispose();
  for (const {mesh} of [pad,east,north]) assert.equal(mesh.material,source);
});

test('direct light and ground bounce follow rain and daylight, and release their shadow focus', t => {
  const {ctx}=fixture(t);
  const layer=createLayer(ctx);
  const palette=wallPalettes.get(ctx.world);
  const pass=streetLighting.get(ctx.scene);
  const town=palette.uniforms.uTownOrigin.value;
  const previous=town.w;
  const depth=new THREE.WebGLRenderTarget(1,1);
  const post={compositeMat:{vertexShader:'',uniforms:{}},_pass(){}};
  try {
    ctx.sky.sun.castShadow=true;
    ctx.sky.sun.shadow.map=depth;
    town.w=1/192;
    palette.dirty=false;
    layer.update(ctx);
    const clear=pass.prepare(post);
    const day=clear.uniforms.uDaylight.value.clone();
    assert(day.x>.99);
    assert.equal(day.w,0);
    ctx.climate.wet=1;
    ctx.climate.cloud=.88;
    layer.update(ctx);
    const rainy=pass.prepare(post).uniforms.uDaylight.value;
    assert(rainy.x>0 && rainy.x<day.x);
    assert.equal(rainy.w,1);
    assert(ctx.sky._streetFocus<.05);
    ctx.sky.nightK=1;
    layer.update(ctx);
    assert.equal(pass.prepare(post),undefined);
    assert.equal(ctx.sky._streetFocus,0);
  } finally {
    town.w=previous;
    depth.dispose();
    layer.dispose();
  }
});

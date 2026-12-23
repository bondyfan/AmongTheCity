import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {BAR,DOG,layout} from '../js/clubs/plan.js';
import {chainById} from '../js/stores/chains.js';
import {makeSite} from '../js/stores/site.js';
import {buildingPlan} from '../js/interiors.js';
import {roomField,contact,pool,daylight} from '../js/indoor-light/field.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {clubMaterial}=await import('../js/clubs/lighting.js');
const {lights}=await import('../js/clubs/materials.js');
const {crowd}=await import('../js/clubs/crowd.js');
const {buildShellFx,fxNight}=await import('../js/stores/shellfx.js');
const {fixtureMaterial}=await import('../js/stores/fixtures.js');
const {BuildingModel}=await import('../js/destructible.js');
const {dimmer}=await import('../js/indoor-light/core.js');

function program(m) {
  const {vertexShader,fragmentShader}=T.ShaderLib[m.isMeshBasicMaterial?'basic':'lambert'];
  const shader={vertexShader,fragmentShader,uniforms:{}};
  m.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/float indoorDim\(/);
  return shader;
}

test('light, window and contact share a bounded atlas with independent storeys',()=>{
  const f=roomField(-8,-6,8,6,3),box={u:0,v:0,w:.5,d:.5};
  pool(f.paint,{...box,n:0});
  contact(f.paint,box,1);
  daylight(f.paint,box,2);
  const mid=(n,x=0)=>4*(f.width*(f.height/3*n+f.height/6)+f.width/2+x);
  for(const [n,c] of [[0,1],[1,0],[2,2]]){
    assert.ok(f.data[mid(n)+c]>220);
    assert.ok(f.data[mid(n,29)+c]<10);
    assert.equal(f.data[mid((n+1)%3)+c],0);
  }
  assert.ok(roomField(-1000,-1000,1000,1000,8).data.byteLength<=524288);
});

test('both clubs and an unlisted club inherit the same program, shafts and contact shadows',()=>{
  const programs=new Set();
  for(const p of [BAR,DOG,{...DOG,label:'Test',width:4.7,gate:6,stage:19,end:22}]){
    const room=new T.Group(),plan=layout(p),clock={value:new T.Vector2()};
    const mat=clubMaterial(new T.MeshBasicMaterial(),p,plan,clock,room);
    const sh=program(mat);
    programs.add(mat.customProgramCacheKey());
    assert.match(sh.fragmentShader,/indoorContact\(field\)/);
    assert.equal(sh.uniforms.clubPlan.value.y,p.gate);
    assert.equal(sh.uniforms.clubTime,clock);
    const atlas=sh.uniforms.indoorAtlas.value;
    assert.ok(atlas.image.data.some((v,i)=>i%4===1&&v>220));
    const guests=crowd(room,p,plan);
    assert.ok(guests.shadows);
    guests.dispose();
    lights(room,p,plan.H)(2,.5);
    assert.equal(room.children.length,2);
    const beam=room.children.find(m=>m.geometry.type==='CylinderGeometry');
    assert.ok(room.children.every(m=>m.isInstancedMesh&&m.count===6));
    for(let i=0;i<6;i++) {
      const matrix=new T.Matrix4();
      beam.getMatrixAt(i,matrix);
      const point=y=>new T.Vector3(0,y,0).applyMatrix4(matrix);
      assert.ok(point(0).distanceTo(sh.uniforms.dxSource.value[i])<1e-5);
      assert.ok(point(-1).distanceTo(sh.uniforms.dxHit.value[i])<1e-5);
    }
    assert.match(sh.fragmentShader,/stageMirror/);
    let disposed=0;
    atlas.addEventListener('dispose',()=>disposed++);
    mat.dispose();
    assert.equal(disposed,1);
  }
  assert.equal(programs.size,1);
});

test('a restaurant, a supermarket and an unknown chain use the same lit surfaces and respect closing time',()=>{
  const keys=new Set();
  for(const kind of ['fast','market','future']){
    const chain={...chainById(kind==='market'?'lidl':'mcdonalds'),kind};
    const site=makeSite({o:[[1,3],[21,13],[15,25],[-5,15]],_id:8},chain,0);
    const fx=buildShellFx(site,210);
    const {floorMat,ceilMat,wallMat}=fx.mats;
    keys.add(floorMat.customProgramCacheKey());
    const {uniforms,fragmentShader}=program(floorMat);
    assert.match(fragmentShader,/outgoingLight=stoneFloor/);
    assert.match(program(ceilMat).fragmentShader,chain.id==='mcdonalds'?/outgoingLight=restaurantCeiling/:/outgoingLight=litCeiling/);
    assert.match(program(wallMat).fragmentShader,/outgoingLight=litWall/);
    assert.equal(program(ceilMat).uniforms.indoorAtlas,uniforms.indoorAtlas);
    const atlas=uniforms.indoorAtlas.value;
    const before=atlas.image.data.slice();
    fx.lighting.furnish([[-1,1,-1,1]]);
    assert.notDeepEqual(before,atlas.image.data);
    fx.lighting.furnish();
    assert.deepEqual(before,atlas.image.data);
    fx.lighting.setOpen(false);
    assert.equal(uniforms.shopPower.value,.25);
    fx.lighting.setOpen(true);
    fxNight(1,true);
    assert.equal(uniforms.shopExposure.value,dimmer(1));
    assert.equal(uniforms.shopPower.value,1);
    fxNight(0,true);
    let disposed=false;
    atlas.addEventListener('dispose',()=>disposed=true);
    fx.dispose();
    assert.equal(disposed,true);
  }
  assert.equal(keys.size,1);
});

test('closing one store dims its own shelves and preserves the goods sheet and portable props',()=>{
  const chain=chainById('lidl');
  const rooms=[8,9].map(_id=>buildShellFx(makeSite({o:[[0,0],[20,0],[20,18],[0,18]],_id},chain,0),210));
  const shared=fixtureMaterial();
  const mats=rooms.map(r=>r.lighting.fixture(shared));
  const [a,b]=mats.map(program);
  assert.match(a.vertexShader,/attribute vec2 aCell/);
  assert.match(a.fragmentShader,/indoorBounce\(lampTint/);
  assert.equal(mats[0].map,shared.map);
  assert.equal(mats[0].emissive,shared.emissive);
  assert.equal(shared.customProgramCacheKey(),'atc-store-fixture-v2');
  assert.equal(mats[0].customProgramCacheKey(),mats[1].customProgramCacheKey());
  rooms[0].lighting.setOpen(false);
  assert.equal(a.uniforms.shopPower.value,.25);
  assert.equal(b.uniforms.shopPower.value,1);
  assert.equal(a.uniforms.indoorAtlas,program(rooms[0].mats.floorMat).uniforms.indoorAtlas);
  assert.notEqual(a.uniforms.indoorAtlas,b.uniforms.indoorAtlas);
  for(const mat of mats)mat.dispose();
  for(const r of rooms)r.dispose();
});

test('a new multistorey mall receives lights as it streams in, only on interior pieces',()=>{
  const f={_id:808,t:'mall',h:13,lv:3,o:[[0,0],[43,0],[43,32],[0,32]]};
  const plan=buildingPlan(f,null);
  assert.equal(plan.use,'mall');
  assert.ok(plan.storeys>=2);
  for(const merged of [false,true]) {
    const m=new BuildingModel(new T.Scene(),f,plan,{}, {shellOnly:true});
    if(merged)plan.cells={pin:[.4,.4],atlas:new T.Texture()};
    else delete plan.cells;
    plan.facades=merged;
    m.addShell();
    assert.ok(!m._roomLighting);
    assert.ok(m.shellPieces>0);
    for(const _ of m.ensureInteriorGen()){}
    const mesh=m._solid??m._shell;
    const mask=mesh.geometry.attributes.aRoom;
    assert.ok(mask.array.includes(1)&&mask.array.includes(2));
    assert.ok([0,5].includes(mask.getX(0)));
    assert.ok(m.pieces[0].leaf==='ext'||m.pieces[0].kind==='ext');
    assert.equal(!!mesh.geometry.attributes.aUvRect,merged);
    assert.ok(mask.array.indexOf(1)>0);
    const {fragmentShader,uniforms}=program(mesh.material);
    assert.match(fragmentShader,/roomSurface\(outgoingLight/);
    assert.equal(uniforms.roomSize.value.w,plan.storeys);
    assert.ok(mask.array.includes(5)&&mask.array.includes(6));
    assert.ok(uniforms.roomAtrium.value.z>plan.sH);
    assert.match(program(mesh.material).vertexShader,/normal.z\*inward/);
    const tex=uniforms.indoorAtlas.value;
    const v=tex.version;
    assert.ok(tex.image.data.some((value,i)=>i%4===2&&value>100));
    const count=mesh.count;
    for(const piece of m.pieces)if(piece.kind==='glass')piece.dead=true;
    m.pieces.find(p=>p.kind==='floor').dead=true;
    m._dirty=true;
    m.sync();
    assert.ok(tex.version>v);
    assert.equal(mesh.count,count-1);
    assert.ok([0,5].includes(mask.getX(0)));
    assert.ok(!tex.image.data.some((value,i)=>i%4===2&&value));
    let disposed=0;
    tex.addEventListener('dispose',()=>disposed++);
    m.dispose();
    assert.equal(disposed,1);
  }
});

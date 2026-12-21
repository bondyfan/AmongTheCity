import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, Group, ShaderLib } = await import('three');
const { BuildingModel } = await import('../js/destructible.js');
const { buildingPlan } = await import('../js/interiors.js');
const { roofGeometry, buildingWallHex, facadeCells } = await import('../js/meshes.js');
const { createLayer } = await import('../js/miru-ultra/architecture.js');
const { PLASTER, BASE, CLAY, ZINC, PANEL } = await import('../js/miru-ultra/architecture/masonry.js');
const { facingWalls } = await import('../js/miru-ultra/architecture/glazing.js');

globalThis.document ??= {createElement:()=>({getContext:()=>null})};
const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
const { stampDistricts } = await import('../js/czech-districts.js');
const { stampPartyWalls } = await import('../js/partywalls.js');
stampPartyWalls(tile.buildings);
for (const _ of stampDistricts(tile.buildings,tile.roads)) {}
const sites = new Map([
  [141562433, [1264.2,-561.2,10]], [141558276,[1304.1,-662.9,30]],
  [141558380, [1257.9,-595.5,9]], [141562443,[1293.1,-573.3,17]],
]);
const names = {post:141558276, patio:141562433, corner:141558380, bistro:141562443};

function site(t, id) {
  const [x,z,n]=sites.get(id);
  const feature=tile.buildings.find(b=>b.o?.[0][0]===x && b.o[0][1]===z && b.o.length===n);
  assert(feature);
  const b={...feature,_id:id};
  const plan=buildingPlan(b,tile.roads,[],220);
  // The streamed cell selects this entrance with neighbouring footprints present.
  if (id===names.bistro) Object.assign(plan.entrance,{i:16,t:.5,w:2});
  plan.sign=plan.brand=null;
  plan.wallHex=buildingWallHex(b);
  plan.cells=facadeCells(b);
  plan.facades=true;
  const scene=new Scene(), model=new BuildingModel(scene,b,plan,{},{shellOnly:true});
  model.addShell();
  model.addRoof(roofGeometry(b,plan.top,plan.wallHex));
  const models=new Map([[id,model]]);
  const group=new Group(), frame={world:{interiors:{models}},group,scene};
  scene.add(group);
  const layer=createLayer(frame);
  t.after(()=>{layer.dispose();model.dispose()});
  return {model,layer,group,frame,update:()=>layer.update(frame)};
}

function patched(material,type) {
  const {vertexShader,fragmentShader}=ShaderLib[type];
  const shader={vertexShader,fragmentShader,uniforms:{}};
  material.onBeforeCompile(shader);
  return shader;
}

test('wall returns, splash course and folded zinc follow the real openings and release on exit',t=>{
  const {model,layer,group,frame,update}=site(t,names.patio);
  const original=model._glass.material;
  const instances=model._glass.instanceMatrix.array.slice();
  const shell=model._shell.instanceMatrix.array.slice();
  update();
  assert.equal(group.children.length,1);
  const {geometry,material}=group.children[0];
  const {surface,profile,position}=geometry.attributes;
  assert.equal(profile.count,position.count);
  const types=new Set();
  for(let i=0;i<surface.count;i++) {
    types.add(surface.getW(i));
    if(surface.getW(i)===PLASTER && surface.getY(i)<6.8){
      assert.ok(profile.getZ(i)>500 && profile.getZ(i)<550);
      assert.equal(Math.round((profile.getY(i)+profile.getW(i))/10),200);
    }
  }
  for(const kind of [PLASTER,BASE,ZINC,CLAY])assert.ok(types.has(kind));
  const {uStreetAir,uMortar}=patched(material,'standard').uniforms;
  Object.assign(frame,{sky:{nightK:.8},climate:{wet:.7,snow:.6}});
  update();
  assert.deepEqual(uStreetAir.value.toArray().map(x=>+x.toFixed(2)),[.7,.6,.2]);
  let releases=0;
  for(const r of [material,geometry,uMortar.value,model._glass.material])
    r.addEventListener('dispose',()=>releases++);
  assert.notEqual(model._glass.material,original);
  layer.dispose();
  layer.dispose();
  assert.equal(releases,4);
  assert.equal(model._glass.material,original);
  assert.deepEqual(model._glass.instanceMatrix.array,instances);
  assert.deepEqual(model._shell.instanceMatrix.array,shell);
  assert.equal(group.children.length,0);
});

test('street glazing keeps the source shader, lights, masks and room swaps independent',t=>{
  const {model,group,frame,update}=site(t,names.post);
  const original=model._glass.material;
  update();
  const glass=model._glass;
  const shader=patched(glass.material,'lambert');
  assert.match(shader.fragmentShader,/openMask/);
  assert.match(shader.fragmentShader,/avenueGlass/);
  assert.match(shader.fragmentShader,/gl_FrontFacing/);
  assert.ok(shader.uniforms.uNight);
  assert.doesNotMatch(patched(original,'lambert').fragmentShader,/avenueGlass/);
  assert.ok(shader.uniforms.uFirstPane.value.every(y=>y>model.plan.y0+3));
  assert.ok(group.children[0].geometry.attributes.surface.array.includes(PANEL));
  model.ensureInterior();
  update();
  if (glass!==model._glass) assert.equal(glass.material,original);
  const live=model._glass;
  assert.notEqual(live.material,original);
  const count=live.count;
  const piece=model.pieces.find(p=>p.kind==='glass' && !p.dead && p.z> -596 && p.y>224);
  assert.ok(model.breakPane(piece));
  update();
  assert.equal(model._glass.count,count-1);
  model.damaged=true;
  update();
  assert.equal(model._glass.material,original);
  assert.equal(group.children.length,0);
  model.damaged=false;
  update();
  frame.world.interiors.models.clear();
  update();
  assert.equal(group.children.length,0);
  assert.equal(model._glass.material,original);
});

test('the street gable fits the short wing without changing the source roof',t=>{
  const {model,layer,group,update}=site(t,names.corner);
  const roof=model._roof;
  const p=roof.geometry.attributes.position.array.slice();
  update();
  const proxy=group.children[0].children[0];
  assert.ok(proxy && !roof.visible);
  assert.equal(proxy.geometry,roof.geometry);
  assert.ok(proxy.matrix.determinant()>.55 && proxy.matrix.determinant()<.8);
  layer.dispose();
  assert.equal(roof.visible,true);
  assert.deepEqual(roof.geometry.attributes.position.array,p);
  assert.equal(proxy.parent,null);
});

test('a facing elevation is selected once, excluding self, rear and perpendicular segments',()=>{
  const walls=[{_id:1,o:[[0,7],[20,7],[20,8]],h:10},
    {_id:2,o:[[0,10],[20,10],[20,11],[0,11]],h:8},
    {_id:3,o:[[0,-10],[20,-10],[20,-16]],h:10}];
  const world={city:{chunkIndex:new Map([['0,0',{buildings:walls}],['-1,0',{buildings:walls}]])}};
  const hit=facingWalls(world,1,[{x:0,z:0,ux:1,uz:0,length:20}]);
  assert.deepEqual(hit.map(v=>v.b._id),[2,2]);
  assert.deepEqual(hit[0].segment.toArray(),[0,10,20,0]);
});

test('the façade leaves the café opening clear and preserves the existing interior collisions',t=>{
  const {model,group,layer,update}=site(t,names.bistro);
  const [a,b]=model.plan.ring[16], [x,z]=model.plan.ring[0];
  const check=()=>[-.4,0,.4].map(d=>{
    const point={x:(x+a)/2+d,z:(z+b)/2};
    return model.pushOut(point,.29,220.38,222.05);
  });
  assert.deepEqual(check(),[false,false,false]);
  model.ensureInterior();
  const result=check();
  update();
  const {position}=group.children[0].geometry.attributes;
  for(let i=0;i<position.count;i++) assert.ok(position.getY(i)>222.5);
  assert.deepEqual(check(),result);
  layer.dispose();
  assert.deepEqual(check(),result);
});

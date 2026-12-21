import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Scene, Matrix4, ShaderLib, Vector3 } = await import('three');
const { buildingPlan } = await import('../js/interiors.js');
const { BuildingModel } = await import('../js/destructible.js');
const { WindowDamage } = await import('../js/window-damage.js');
const { buildingWallHex, facadeCells, roofGeometry } = await import('../js/meshes.js');
const { createLayer } = await import('../js/brozanska-ultra/houses.js');
const { elevations, Batch, MORTAR, ZINC, LEAVES } = await import('../js/brozanska-ultra/houses/geometry.js');
const { dressRoof } = await import('../js/brozanska-ultra/houses/roof.js');
globalThis.document ??= {createElement:()=>({getContext:()=>null})};

const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
const { stampDistricts } = await import('../js/czech-districts.js');
const { stampPartyWalls } = await import('../js/partywalls.js');
stampPartyWalls(tile.buildings);
for (const step of stampDistricts(tile.buildings,tile.roads)) { /* each survey slice */ }
const green = 141563563, yellow = 141563488, beige = 141563524;
const anchors = new Map([[green,1610.6],[yellow,1603.7],[beige,1589.3],[141563558,1629.2]]);
function house(id,anchor=anchors.get(id)) {
  const b = tile.buildings.find(b=>b.o?.[0][0]===anchor && Math.abs(b.o[0][1]+3753)<26);
  assert.ok(b);
  const f = {...structuredClone(b),_id:id};
  const roads = tile.roads.filter(r=>r.p.some(([x,z])=>Math.hypot(x-1618,z+3755)<90));
  const plan = buildingPlan(f,roads,[],221.35);
  plan.wallHex = buildingWallHex(f);
  plan.cells = facadeCells(f);
  plan.facades = true;
  const m = new BuildingModel(new Scene(),f,plan,{}, {shellOnly:true});
  const xs=f.o.map(p=>p[0]), zs=f.o.map(p=>p[1]);
  m.bb={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  m.addShell();
  m.addRoof(roofGeometry(f,plan.top,plan.wallHex));
  return m;
}
function context(...models) {
  return {
    group:new Group(), weight:1, settings:{preset:'ultra'}, climate:{snow:0,wet:0,autumn:0,bare:false},
    camera:{position:new Vector3(1618,224,-3755)},
    world:{terrain:{heightAt:()=>221.46},interiors:{models:new Map(models.map(m=>[m.plan.id,m]))}},
  };
}

test('the actual projections on the green house drain into the walls and clear windows and door', t=>{
  const m=house(green);
  t.after(()=>m.dispose());
  const edges = elevations(m.plan,m.pieces);
  assert.equal(edges.length,8);
  assert.equal(edges.flatMap(e=>e.panes).length,m.pieces.filter(p=>p.kind==='glass').length);
  const slopes = dressRoof(new Batch(),m,edges,()=>.1,0x756861);
  assert.equal(slopes.length,2);
  assert.ok(slopes[0].out.dot(slopes[1].out)<-.999);
  for (const s of slopes) {
    assert.ok(s.up.y>4 && s.up.dot(s.out)<0);
    assert.ok(Math.abs(s.a.y-s.b.y)<.001);
    assert.ok(s.cols>30 && s.rows>16);
  }
  assert.equal(edges.flatMap(e=>e.pipes).length,2);
  for (const e of edges) for (const x of e.pipes) {
    if (e.door) assert.ok(Math.abs(e.door.s-x)>e.door.w*.5+.35);
    for (const w of e.panes) assert.ok(Math.abs(w.s-x)>w.p.hx+.15);
  }
});

test('street frontage, recessed frames, planters and real pitched rows leave the entry clear',t=>{
  for (const id of anchors.keys()) {
    const m=house(id), frame=context(m), layer=createLayer(frame);
    t.after(()=>{layer.dispose();m.dispose();});
    frame.camera.position.set(m.plan.fr.cx,238,m.plan.fr.cz);
    layer.update(frame);
    const detail=frame.group.getObjectByName('front:'+id);
    assert.ok(detail);
    const {position,finish} = detail.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    const types = new Set();
    const d = m.plan.entrance;
    let blocking = 0;
    for (let i=0;i<position.count;i++) {
      types.add(finish.getX(i));
      const x=position.getX(i)-d.x,z=position.getZ(i)-d.z,y=position.getY(i)-m.plan.y0;
      const out=x*d.nx+z*d.nz, side=x*d.nz-z*d.nx;
      if (Math.abs(side)<d.w*.5-.004 && out>-.21 && out<.94 && y>.31 && y<2.69) blocking++;
    }
    assert.equal(blocking,0,'obstruction at '+id);
    assert.ok(types.has(MORTAR) && types.has(ZINC));
    if (id===green) assert.ok(types.has(LEAVES));
    const tiles = frame.group.getObjectByName('tiles:'+id+':0');
    if (id===beige) {
      assert.equal(m.plan.roof.style,'metal');
      assert.equal(tiles,undefined);
    } else {
      assert.ok(tiles.count>200);
      const mat = new Matrix4();
      tiles.getMatrixAt(0,mat);
      assert.ok(mat.determinant()>0);
      assert.ok(mat.elements[5]>.08);
      assert.ok(tiles.instanceMatrix.array.every(Number.isFinite));
    }
  }
});

test('streamed rooms, shattered lights and structural damage return ownership to the model', t=>{
  const m=house(green), frame=context(m), layer=createLayer(frame);
  t.after(()=>{layer.dispose();m.dispose();});
  const first=m._shell, initial=first.material, glass=m._glass.material;
  layer.update(frame);
  assert.notEqual(first.material,initial);
  assert.notEqual(m._glass.material,glass);
  assert.equal(m._roof.visible,false);
  m.ensureInterior();
  const current=m._shell;
  assert.notEqual(current,first);
  layer.update(frame);
  assert.equal(first.material,initial);
  assert.notEqual(current.material,initial);
  const window=m.pieces.find(p=>p.kind==='glass' && !p.plain);
  const damage=new WindowDamage();
  for (let i=0;i<3;i++) damage.hit(m,window,window,1);
  layer.update(frame);
  assert.equal(window.openMask,2);
  const geometry=frame.group.getObjectByName('front:'+green).geometry;
  assert.equal(m.breakPane(window),true);
  layer.update(frame);
  assert.notEqual(frame.group.getObjectByName('front:'+green).geometry,geometry);
  assert.equal(window.dead,true);
  assert.ok(m.blast(window.x,window.y,window.z,1.3)>0);
  layer.update(frame);
  assert.equal(frame.group.children.length,0);
  assert.equal(current.material,initial);
  assert.equal(m._glass.material,glass);
  assert.equal(current.customDepthMaterial,undefined);
});

test('local scope, LOD, unload and repeated disposal preserve the shared shell',t=>{
  const m=house(green), frame=context(m), layer=createLayer(frame);
  t.after(()=>{layer.dispose();m.dispose();});
  const original=m._shell.material;
  frame.settings.preset='high';
  layer.update(frame);
  assert.equal(m._shell.material,original);
  frame.settings.preset='ultra';
  frame.weight=0;
  layer.update(frame);
  assert.equal(frame.group.children.length,0);
  frame.weight=1;
  layer.update(frame);
  const tiles=frame.group.children.find(c=>c.isInstancedMesh);
  const events=[];
  for (const obj of [tiles,tiles.geometry,tiles.material,m._shell.material,m._shell.customDepthMaterial,m._glass.material])
    obj.addEventListener('dispose',()=>events.push(obj));
  frame.camera.position.x+=49;
  layer.update(frame);
  assert.equal(tiles.visible,false);
  frame.camera.position.x-=49;
  layer.update(frame);
  assert.equal(tiles.visible,true);
  frame.world.interiors.models.delete(green);
  layer.update(frame);
  assert.equal(frame.group.children.length,0);
  assert.equal(m._shell.material,original);
  assert.equal(m._roof.visible,true);
  layer.dispose();
  layer.dispose();
  assert.equal(events.length,6);
  assert.equal(new Set(events).size,6);
});

test('flowers leave with their shadows in winter, roof visibility follows the camera',t=>{
  const m=house(green), frame=context(m), layer=createLayer(frame);
  t.after(()=>{layer.dispose();m.dispose();});
  const visibleSlopes = () => frame.group.children.filter(c=>c.isInstancedMesh && c.visible);
  const pos=frame.camera.position;
  pos.set(m.plan.fr.cx,238,m.plan.fr.cz);
  layer.update(frame);
  const front=frame.group.getObjectByName('front:'+green).geometry;
  assert.equal(visibleSlopes().length,2);
  const full=front.drawRange.count;
  frame.climate.bare=true;
  frame.climate.snow=1;
  pos.set(1625,224,-3752);
  layer.update(frame);
  assert.equal(visibleSlopes().length,1);
  assert.ok(front.drawRange.count<full);
  for (let i=0;i<front.drawRange.count;i++)
    assert.notEqual(front.attributes.finish.getX(front.index.getX(i)),LEAVES);
  frame.climate.bare=false;
  layer.update(frame);
  assert.equal(front.drawRange.count,full);
});

test('one lot is replaced without touching other nearby houses or the old model',t=>{
  const a=house(green), b=house(yellow), c=house(green);
  const frame=context(a,b), layer=createLayer(frame);
  t.after(()=>{layer.dispose();a.dispose();b.dispose();c.dispose();});
  const initial=a._shell.material;
  const models=frame.world.interiors.models;
  models.set(-123,c);
  layer.update(frame);
  layer.update(frame);
  assert.equal(c._shell.material,initial);
  const yellowWall=b._shell.material;
  assert.notEqual(yellowWall,initial);
  models.set(green,c);
  layer.update(frame);
  assert.equal(a._shell.material,initial);
  assert.equal(a._roof.visible,true);
  assert.notEqual(c._shell.material,initial);
  assert.equal(b._shell.material,yellowWall);
  frame.settings.preset='high';
  layer.update(frame);
  assert.equal(frame.group.children.length,0);
  assert.equal(c._shell.material,initial);
  assert.equal(b._shell.material,initial);
});

test('the glass extension keeps the game’s reflection, light, interior and damage paths',t=>{
  const m=house(green), frame=context(m), layer=createLayer(frame);
  t.after(()=>{layer.dispose();m.dispose();});
  const sample = material=>{
    const shader={...ShaderLib.lambert,uniforms:{}};
    material.onBeforeCompile(shader);
    return shader;
  };
  const shared=m._glass.material;
  const before=sample(shared);
  layer.update(frame);
  const local=sample(m._glass.material);
  assert.match(local.fragmentShader,/blind=brozanskaFabric\(/);
  for (const token of ['openMask','fxReflect','insidePane','uNight','discard'])
    assert.ok(local.fragmentShader.includes(token),token);
  assert.equal(local.uniforms.uNight,before.uniforms.uNight);
  assert.equal(sample(shared).fragmentShader,before.fragmentShader);
  const shell=sample(m._shell.material);
  const texture=shell.uniforms.uGrain.value;
  let released=0;
  texture.addEventListener('dispose',()=>released++);
  Object.assign(frame.climate,{snow:.87,wet:.9});
  layer.update(frame);
  assert.equal(shell.uniforms.uClimate.value.x,.87);
  assert.equal(shell.uniforms.uClimate.value.y,.9);
  layer.dispose();
  assert.equal(released,1);
});

test('both irregular roofs follow their own outline and have no rectangular tile arrays',t=>{
  for (const [id,x] of [[141563555,1580],[141563453,1657.4]]) {
    const m=house(id,x);
    t.after(()=>m.dispose());
    assert.equal(m.plan.roof.shape,'cap');
    const edges=elevations(m.plan,m.pieces), batch=new Batch();
    const tiles=dressRoof(batch,m,edges,()=>.13,m.plan.roof.hex);
    assert.equal(tiles.length,0);
    assert.ok(edges.filter(e=>e.pipes.length).length>=3);
    const xs=m.plan.ring.map(p=>p[0]), zs=m.plan.ring.map(p=>p[1]);
    const xmin=Math.min(...xs)-2, xmax=Math.max(...xs)+2;
    const zmin=Math.min(...zs)-2, zmax=Math.max(...zs)+2;
    for (let i=0;i<batch.pos.length;i+=3) {
      assert.ok(batch.pos[i]>=xmin && batch.pos[i]<=xmax);
      assert.ok(batch.pos[i+1]>m.plan.y0 && batch.pos[i+1]<m.plan.top+8);
      assert.ok(batch.pos[i+2]>=zmin && batch.pos[i+2]<=zmax);
    }
  }
});

test('a gravel roof stays flat and an unloaded pitched roof leaves no local fittings',t=>{
  const flat=house(141563474,1678.7), pitched=house(green);
  const frame=context(flat,pitched), layer=createLayer(frame);
  t.after(()=>{layer.dispose();flat.dispose();pitched.dispose();});
  const original=pitched._shell.material;
  assert.equal(flat.plan.roof.shape,'flat');
  layer.update(frame);
  layer.update(frame);
  assert.ok(frame.group.getObjectByName('front:141563474'));
  assert.ok(!frame.group.children.some(c=>c.name.startsWith('tiles:141563474:')));
  const first=frame.group.getObjectByName('front:'+green);
  assert.ok(first);
  pitched.dropRoof();
  layer.update(frame);
  assert.equal(pitched._shell.material,original);
  assert.equal(first.parent,null);
  assert.ok(!frame.group.children.some(c=>c.name.includes(green)));
  pitched.addRoof(roofGeometry(pitched.f,pitched.plan.top,pitched.plan.wallHex));
  layer.update(frame);
  assert.ok(frame.group.getObjectByName('front:'+green));
  assert.equal(pitched._roof.visible,false);
});

test('a moving camera can cross the junction both ways without remounting the same houses',t=>{
  const homes=Array.from(anchors.keys(),id=>house(id));
  const frame=context(...homes), layer=createLayer(frame), seen=new Map();
  t.after(()=>{layer.dispose();homes.forEach(m=>m.dispose());});
  const original=homes.map(m=>m._shell.material);
  const move=s=>{
    frame.camera.position.set(1618.75+.98005*s,224,-3755.06+.1987*s);
    layer.update(frame);
  };
  for (const dir of [-1,1]) {
    for (let k=-160;k<=160;k++) {
      move(dir*k*.22);
      for (const obj of frame.group.children) {
        if (seen.has(obj.name)) assert.equal(obj,seen.get(obj.name));
        seen.set(obj.name,obj);
      }
    }
    for (const m of homes) assert.equal(m._roof.visible,false);
  }
  assert.ok(seen.size>homes.length);
  move(152);
  assert.equal(frame.group.children.length,0);
  for (const [i,m] of homes.entries()) {
    assert.equal(m._shell.material,original[i]);
    assert.equal(m._roof.visible,true);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {applySurface,trace} from '../js/foot-trace.js';
import {WindowDamage} from '../js/window-damage.js';
import {chainById} from '../js/stores/chains.js';
import {makeSite} from '../js/stores/site.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {Vehicles,setCarLod,cabinSpec}=await import('../js/vehicles.js');
const {setDoor}=await import('../js/cardoor.js');
const {straighten}=await import('../js/garage.js');
const {dentCar}=await import('../js/crumple.js');
const {restoreParts}=await import('../js/shot-car.js');
const {glassFor,glazing}=await import('../js/driver-pose/glazing.js');
const {windscreen}=await import('../js/driver-rain.js');
const {packVertices}=await import('../js/webgpu/geometry.js');
const {buildShellFx}=await import('../js/stores/shellfx.js');
const {BuildingModel}=await import('../js/destructible.js');

function ray(car,origin,direction) {
  const part=car.mesh.userData.carState.body;
  return trace({},part.localToWorld(new T.Vector3(...origin)),
    new T.Vector3(...direction).transformDirection(part.matrixWorld),18,[car]);
}
function shoot(car,at) {
  for(let stage=1;stage<=3;stage++) {
    const h=at();
    assert.ok(h?.pane,JSON.stringify([h?.part,stage,car.kind]));
    const hit=applySurface({},h,'bullet',34);
    assert.equal(hit.stage,stage);
    assert.equal(hit.destroyed,stage===3);
    assert.equal(car.glassMarks.get(h.pane.key)?.length??0,stage<3?2*stage:0);
    if(stage===3) return h.pane;
  }
}
const rim=m=>m.getObjectByName('Broken glass');
function checkSurface(part,pane,mesh=rim(part)) {
  assert.ok(mesh);
  mesh.onBeforeRender();
  const g=mesh.geometry, p=g.attributes.position;
  const {start,end}=part.geometry.userData.panes[pane.i];
  const a=part.geometry.attributes.position, ix=part.geometry.index.array;
  const triangles=[];
  for(let i=0;i<ix.length;i+=3) if(ix[i]>=start && ix[i]<end) {
    if(pane.sign!==Math.sign(a.getX(ix[i])) && part.geometry.userData.panes[pane.i].view==='side') continue;
    triangles.push(new T.Triangle().setFromAttributeAndIndices(a,ix[i],ix[i+1],ix[i+2]));
  }
  assert.ok(triangles.length);
  const q=new T.Vector3(), nearest=new T.Vector3();
  const tolerance=mesh.material===glazing ? .00001 : .00151;
  for(let j=0;j<p.count;j++) {
    q.fromBufferAttribute(p,j);
    assert.ok(triangles.some(t=>t.closestPointToPoint(q,nearest).distanceTo(q)<tolerance),'off pane '+q.toArray());
  }
  if(mesh.material!==glazing) return;
  const packed=packVertices(g.attributes);
  assert.equal(mesh.material,glazing);
  assert.ok(!mesh.material.depthWrite && mesh.material.side===T.DoubleSide);
  assert.ok(packed.every(Number.isFinite));
  assert.ok(new Set(g.attributes.finish.array).size>14);
  for(let j=0;j<p.count;j++) {
    assert.ok(packed[j*12+3]>=1);
    assert.ok(packed[j*12+6]>=0 && packed[j*12+7]>=0);
  }
  return mesh;
}

test('a grazing hit stays inside the same pillar in both detail levels until the third shot',()=>{
  const fleet=new Vehicles(new T.Scene());
  const car=fleet.add('octavia',0,0,0);
  const {body,far}=car.mesh.userData.carState;
  for(const [stage,z] of [[1,-.32],[2,-.16],[3,-.25]]) {
    setCarLod(car.mesh,stage===2);
    const hit=ray(car,[1.98,1.15,z],[-1,0,0]);
    assert.equal(applySurface({},hit,'bullet',34).stage,stage);
    const marks=car.glassMarks.get(hit.pane.key)??[];
    for(const part of [body,far]) {
      const onPane=marks.filter(m=>m.parent===part);
      assert.equal(onPane.length,stage===3?0:stage);
      for(const m of onPane) {
        assert.ok(m.geometry.index.count>30);
        checkSurface(part,hit.pane,m);
      }
    }
  }
  fleet.remove(car);
});

test('the same wedges stay on the curved near and far panes, through dents, door swing and repair',()=>{
  const fleet=new Vehicles(new T.Scene());
  const car=fleet.add('octavia',0,0,0), peer=fleet.add('octavia',6,1,.74);
  const state=car.mesh.userData.carState;
  const spec=cabinSpec(car.kind);
  const before=glassFor(state.body.geometry,spec);
  const side=sign=>ray(car,[3*sign,1.14,-.3],[-sign,0,0]);
  const pane=shoot(car,()=>side(-1));
  assert.equal(side(-1).pane.sign,1);
  assert.ok(!rim(peer.mesh));
  const next=glassFor(state.body.geometry,spec);
  assert.equal(before.count,next.count);
  assert.ok(next.geo.index.count<before.geo.index.count);
  const near=checkSurface(state.body,pane), far=checkSurface(state.far,pane);
  const pattern=m=>[...new Set(m.geometry.attributes.finish.array)];
  assert.deepEqual(pattern(near),pattern(far));
  for(const distant of [true,false]) {
    setCarLod(car.mesh,distant);
    const shown=[];
    car.mesh.traverseVisible(o=>{if(o.name==='Broken glass') shown.push(o);});
    assert.deepEqual(shown,[distant?far:near]);
    assert.equal(side(-1).pane.sign,1);
  }
  setDoor(car,0,.8);
  car.mesh.updateMatrixWorld(true);
  near.onBeforeRender();
  assert.ok(near.matrixWorld.equals(state.leaf.matrixWorld));
  setDoor(car,0,0);
  const old=near.geometry;
  dentCar(car,-.9,1,-.3,1,0,.19);
  checkSurface(state.body,pane);
  assert.notEqual(near.geometry,old);
  assert.ok(near.matrixWorld.equals(state.body.matrixWorld));
  const record={damage:car.damage,panes:structuredClone(car.panes)};
  restoreParts(peer,record);
  restoreParts(peer,record);
  const other=peer.mesh.userData.carState.body;
  assert.equal(other.children.filter(o=>o.name==='Broken glass').length,1);
  assert.deepEqual(pattern(near),pattern(checkSurface(other,pane)));
  shoot(car,()=>side(1));
  assert.equal(side(1),null);
  let disposed=0;
  for(const m of [near,far]) m.geometry.addEventListener('dispose',()=>disposed++);
  straighten(car);
  assert.equal(disposed,2);
  assert.ok(!rim(car.mesh) && rim(peer.mesh));
  assert.equal(side(-1).pane.sign,-1);
  fleet.remove(peer);
  assert.ok(!rim(peer.mesh));
  fleet.remove(car);
});

test('front and rear break separately, with no full windscreen overlay or second film after the third round',()=>{
  const fleet=new Vehicles(new T.Scene());
  for(const [kind,z,y] of [['octavia',-6,1.12],['octavia',6,1.18],['van',6,1.42]]) {
    const car=fleet.add(kind,10,5,.75);
    const {body,far}=car.mesh.userData.carState;
    const screen=windscreen(cabinSpec(kind));
    const at=()=>ray(car,[.35,y,z],[0,0,-Math.sign(z)]);
    const pane=shoot(car,at);
    for(const part of [body,far]) checkSurface(part,pane);
    screen.update(.04,car,false);
    assert.equal(screen.mesh.visible,z>0);
    assert.notEqual(at()?.pane?.key,pane.key);
    const {spans,geo}=glassFor(body.geometry,cabinSpec(kind));
    assert.ok(spans.every(Number.isFinite));
    assert.ok(geo.index.array.every(i=>i<geo.attributes.position.count));
    straighten(car);
    screen.update(.04,car,false);
    assert.ok(screen.mesh.visible);
    assert.ok(!rim(car.mesh));
    assert.equal(at().pane.key,pane.key);
    fleet.remove(car);
  }
});

test('an open architectural pane keeps its own rim through restore and releases it on repair',()=>{
  for(const plain of [true,false]) {
    const windows=new WindowDamage();
    function load() {
      const b={kind:'glass',plain,windowId:5,x:1,y:2,z:3,hx:.64,hy:1.04,hz:.025,yaw:.81};
      const model=Object.assign(Object.create(BuildingModel.prototype),
        {group:new T.Group(),pieces:[b],f:{_id:9},alive:1,sync(){},fx:{}});
      windows.restore(model);
      return model;
    }
    const model=load(), b=model.pieces[0];
    for(let i=1;i<=3;i++) assert.equal(windows.hit(model,b,b,plain?undefined:2).stage,i);
    const part=plain?b:b.sections[2];
    assert.ok(part.dead && part.cracks===rim(model.group));
    if(!plain) assert.equal(b.openMask,4);
    const p=part.cracks.geometry.attributes.position;
    for(let i=0;i<p.count;i++) {
      const x=Math.abs(p.getX(i))/part.hx, y=Math.abs(p.getY(i))/part.hy;
      assert.ok(Math.max(x,y)>.52 && Math.max(x,y)<1.001);
    }
    const copy=load();
    assert.deepEqual(rim(copy.group).geometry.attributes.position.array,p.array);
    windows.repair(9,plain?5:'5#2',copy);
    assert.ok(!rim(copy.group) && !copy.pieces[0].dead && !copy.pieces[0].openMask);
  }
});

test('storefront and sliding door glass stay with the correct leaf and vanish after repair',()=>{
  const chain=chainById('mcdonalds');
  const f={_id:12,n:chain.label,u:'fast_food',t:'residential',h:13.6,lv:4,o:[[0,0],[38,0],[38,14],[0,14]]};
  const site=makeSite(f,chain,0);
  const fx=buildShellFx(site,203), windows=new WindowDamage();
  const m={...fx,f,site,store:true,pieces:fx.boxes};
  for(const leaf of [false,true]) {
    const b=fx.boxes.find(b=>b.kind==='glass' && !!b.leaf===leaf);
    for(let j=1;j<=3;j++) assert.equal(windows.hit(m,b,b).stage,j);
    assert.ok(b.dead && rim(m.group)===b.cracks);
    fx.setDoor(.8);
    const at=b.cracks.getWorldPosition(new T.Vector3());
    assert.ok(at.distanceTo(new T.Vector3(b.x,b.y,b.z))<1e-5);
    windows.repair(f._id,b.windowId,m);
    assert.ok(!b.dead && !rim(m.group));
  }
  fx.dispose();
});

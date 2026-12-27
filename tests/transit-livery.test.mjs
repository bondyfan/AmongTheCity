import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {scheduledPaint,fleetIndex,livery}=await import('../js/transit/fleet.js');
const {campaigns,busRotation}=await import('../js/ads/campaigns.js');
const {budgetColor,makeGhostCars}=await import('../js/netvehicles.js');
const {Vehicles,makeCarMesh,cabinSpec,setCarLod,bodySurface,dentCar}=await import('../js/vehicles.js');
const {straighten}=await import('../js/garage.js');
const {glassFor}=await import('../js/driver-pose/glazing.js');
const {leaves}=await import('../js/transit/urban.js');
const {sweepPrints}=await import('../js/transit/film.js');
const {signText,DestSigns}=await import('../js/destsign.js');
const {doorsOf}=await import('../js/transitbody.js');
const {RealLines}=await import('../js/realtransit.js');
const {SceneDraws}=await import('../js/webgpu/scene.js');
const {installDummies}=await import('../js/characters/dummy.js');
const red=0xb5271f;
const real=new RealLines({},null);
real.addFile('test',JSON.parse(readFileSync(new URL('../public/data/routes/0_-1.json',import.meta.url))));
const line=real.lines.find(l=>l.id===406440);
const paint=seed=>scheduledPaint(line,seed,red);
const bus=seed=>makeCarMesh(paint(seed),'bus',1).group;
const print=car=>car.getObjectByName('Transit print');

test('only mapped Pardubice bus services get the city palette',()=>{
  assert.equal(line.ref,'8');
  assert.equal(line._route.nw,'MHD Pardubice');
  assert.equal(signText(line)[1],line.stops.at(-1).n);
  for(const other of [{...line,trolley:true},{...line,_route:{nw:'MHD Brno'}},{}, {_route:{nw:'IREDO'}}])
    assert.equal(scheduledPaint(other,44,red),red);
  assert.equal(fleetIndex('trolleybus',paint(1)),-1);
  assert.equal(print(makeCarMesh(red,'bus').group),undefined);
  assert.equal(print(makeCarMesh(paint(2),'trolleybus').group),undefined);
  const variants=new Map();
  for(let seed=0;seed<1000;seed++){
    const color=paint(seed), index=fleetIndex('bus',color);
    assert.ok(index>=0);
    assert.equal(budgetColor('bus',color),color);
    assert.equal(color,scheduledPaint({...line,stops:line.stops.slice(2)},seed,red));
    variants.set(index,livery(index));
    assert.equal(livery(index,{...busRotation,coverage:0}).id,null);
  }
  assert.equal(variants.size,48);
  const all=[...variants.values()];
  assert.equal(all.filter(v=>v.format==='wide').length,18);
  assert.deepEqual(new Set(all.map(v=>v.id)),new Set(campaigns.map(c=>c.id)));
  for(const {id} of campaigns) assert.deepEqual(new Set(all.filter(v=>v.id===id).map(v=>v.format)),
    new Set(['wide','short','rear']));
});

test('one shared lit print follows the suspension and survives LOD and recycling',()=>{
  const a=bus(127), b=bus(127), c=bus(3);
  assert.equal(print(a).parent,a.userData.body);
  const mesh=print(a);
  assert.equal(mesh.geometry,print(b).geometry);
  assert.equal(mesh.material,print(c).material);
  assert.ok(mesh.material.isMeshStandardMaterial && !mesh.material.emissive.getHex());
  assert.equal(a.userData.lod.near.children[0].geometry,c.userData.lod.near.children[0].geometry);
  const normal=makeCarMesh(red,'bus').group;
  assert.notEqual(a.userData.members[0].spec.key,normal.userData.members[0].spec.key);
  assert.equal(a.userData.members[0].spec.key,c.userData.members[0].spec.key);
  const scene=new T.Scene();
  scene.add(a,b);
  for(const far of [true,false,true,false]){
    setCarLod(a,far);
    assert.equal(print(a),mesh);
    assert.ok(mesh.visible && mesh.parent.visible);
  }
  const m=mesh.material.map;
  let disposed=0;
  m.addEventListener('dispose',()=>disposed++);
  scene.remove(a);sweepPrints();assert.equal(disposed,0);
  scene.remove(b);sweepPrints();assert.equal(disposed,1);
  assert.deepEqual(print(bus(127)).userData.livery,mesh.userData.livery);
});

test('a remote driver keeps the campaign through removal and a fresh packet',()=>{
  const scene=new T.Scene(), ghosts=makeGhostCars(scene);
  const msg={k:'car',kd:'bus',cl:paint(44) | (1<<24),x:974,z:-635,h:.21,sp:6,st:0};
  const local=bus(44);
  for (let i=0;i<2;i++) {
    ghosts.sync('fixture',msg);
    ghosts.update(1/60);
    const remote=ghosts.proxyOf('fixture');
    assert.equal(remote.color,paint(44));
    assert.equal(remote.look,1);
    assert.deepEqual(print(remote.mesh).userData.livery,print(local).userData.livery);
    setCarLod(remote.mesh,true);
    assert.equal(print(remote.mesh).geometry,print(local).geometry);
    ghosts.drop('fixture');
    assert.equal(scene.getObjectByName('Transit print'),undefined);
  }
  ghosts.dispose();
});

test('a dent affects the print of one bus only and a repair restores the shared geometry',t=>{
  const vehicles=new Vehicles(new T.Scene());
  const color=Array.from({length:100},(_,i)=>paint(i)).find(c=>livery(fleetIndex('bus',c)).format==='wide');
  const a=vehicles.add('bus',0,0,0,color,1), b=vehicles.add('bus',8,0,0,color,1);
  t.after(()=>{vehicles.remove(a);vehicles.remove(b);});
  const original=print(b.mesh).geometry, before=original.attributes.position.array.slice();
  assert.equal(original,print(a.mesh).geometry);
  dentCar(a,0,.98,5.5,0,-1,.26,.3);
  const bent=print(a.mesh).geometry;
  assert.notEqual(bent,original);
  assert.ok(bent.attributes.position.array.some((v,i)=>i%3===2 && before[i]-v>.15));
  assert.deepEqual(original.attributes.position.array,before);
  straighten(a);
  assert.equal(print(a.mesh).geometry,original);
});

test('outward UV orientation, no door, arch, plate or lamp intersections',()=>{
  const seen=new Set();
  for(let seed=0;seed<100;seed++) {
    const mesh=print(bus(seed)), format=mesh.userData.livery.format;
    if(seen.has(format)) continue;
    seen.add(format);
    const {position:p,normal:n,uv}=mesh.geometry.attributes;
    for(let k=0;k<mesh.geometry.index.count;k+=6){
      const i=mesh.geometry.index.getX(k);
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      assert.ok(uv.getY(i+1)>uv.getY(i));
      if(z>5.4) {
        assert.ok(y>.9 && p.getY(i+1)<1.61 && Math.abs(x)<=.81);
        assert.ok(n.getZ(i)>.97 && uv.getX(i+2)>uv.getX(i));
        continue;
      }
      const end=p.getZ(i+2);
      assert.ok(x*n.getX(i)>1.24);
      assert.ok(x*(uv.getX(i+2)-uv.getX(i))<0);
      if(x>0) for(const [a,b] of leaves) assert.ok(end<a || z>b);
      for(const axle of [-3.4,3.4]) assert.ok(end<axle-.55 || z>axle+.55 || y>1);
      assert.ok(p.getY(i+1)<1.26);
    }
  }
  assert.deepEqual(seen,new Set(['short','wide','rear']));
});

test('boarding points and three working destination housings are retained',()=>{
  const body=bus(11).userData.body;
  const {front,mid}=doorsOf({kind:'bus'});
  for(const [i,d] of [front,mid].entries())
    assert.ok(Math.abs((leaves[i][0]+leaves[i][1])/2+5.5-d)<1e-6);
  const signs=new DestSigns();
  const face=signs.attach(body,'bus',bodySurface('bus'),line);
  assert.equal(face.children.length,3);
  const glow=face.children[0].material;
  signs.update(1);
  assert.ok(glow.isMeshBasicMaterial && glow.color.r>0 && glow.color.r<1);
  assert.equal(signs.attach(new T.Group(),'trolleybus',bodySurface('trolleybus'),line).children.length,3);
});

test('the close crew pass opens the panes, adds two rear riders and releases them',()=>{
  installDummies();
  const scene=new T.Scene(), vehicles=new Vehicles(scene), camera=new T.PerspectiveCamera(60,1,.05,160);
  const car=vehicles.add('bus',0,-8,0,paint(1),1);
  car.ai={};
  camera.position.set(6,1.8,-8);camera.lookAt(0,1.6,-8);camera.updateMatrixWorld(true);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const draws=new SceneDraws(),crew=draws.seats.crew;
  const hull=car.mesh.userData.carState.body;
  const glass=glassFor(hull.geometry,cabinSpec('bus'));
  assert.equal(glass.count,19);
  assert.ok(glass.spans.every(Number.isFinite));
  vehicles.update(.016);scene.updateMatrixWorld(true);
  crew.prepare(scene,camera,frustum,null,{preset:'medium'},1);
  draws.count=draws.boneCount=0;
  draws.instance(hull,hull.geometry,hull.material,0,camera.position);
  const entry=crew.active.get(hull);
  assert.ok(entry?.shown && entry.glass.visible);
  assert.equal(entry.riders.length,2);
  assert.ok(entry.root.getObjectByName('Transit seats'));
  assert.equal(draws.instances[29],19);
  vehicles.remove(car);
  crew.prepare(scene,camera,frustum,null,{preset:'medium'},2);
  assert.equal(crew.active.size,0);
  for(const rider of entry.riders) assert.equal(rider.group.children.length,0);
});

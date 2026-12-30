import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Raycaster,Vector3}=await import('three');
const {Vehicles,setCarLod,dentCar}=await import('../js/vehicles.js');
const {Traffic}=await import('../js/traffic.js');
const {straighten}=await import('../js/garage.js');
const {setDoor}=await import('../js/cardoor.js');
const {updateBlink}=await import('../js/semitrailer.js');
const {setEpoch,resetClock}=await import('../js/worldclock.js');
const {WORLD_EPOCH_MS}=await import('../js/config.js');

function fleet(t) {
  const vehicles=new Vehicles(new Scene());
  const traffic=new Traffic({roads:[],signals:[],onTileLoaded(){}},vehicles);
  t.after(()=>{for(const car of vehicles.cars) vehicles.remove(car);});
  return {vehicles,patrol:()=>traffic.spawnPatrol(0,0)};
}

// Local contact observed at the corner of the building in Pardubice, 69 km/h.
const wall=car=>dentCar(car,-.205,.55,-2.145,-.18346,.98303,.82,.7503);
const positions=mesh=>mesh.geometry.attributes.position;

function profile(body,rest) {
  const p=positions(body);
  const mid=[];
  for(let i=0;i<rest.count;i++) {
    const z=rest.getZ(i), y=rest.getY(i);
    if (z>-.85) {
      assert.equal(p.getZ(i),z);
      assert.equal(p.getY(i),y);
    }
    if (Math.abs(rest.getX(i))>1e-5 || z>-.86 || y<.7 || y>.995) continue;
    if (!body.geometry.attributes.cfx.getX(i)) continue;
    mid.push([z,p.getZ(i),p.getY(i)-y]);
  }
  mid.sort((a,b)=>a[0]-b[0]);
  assert.ok(mid.length>=10);
  let peaks=0;
  for(let i=1;i<mid.length;i++) {
    const [z,bent,lift]=mid[i],prev=mid[i-1];
    assert.ok(bent-prev[1]>.22*(z-prev[0])-1e-5,'bonnet sections folded back');
    if(lift>prev[2] && lift>(mid[i+1]?.[2]??0)) peaks++;
    assert.ok(lift<.18 && lift>-.11);
  }
  assert.equal(peaks,1);
  assert.ok(Math.max(...mid.map(p=>p[2]))>.06);
}

test('patrol bumper, badge, bonnet film, plate, lamps and guard retreat with the shell',t=>{
  const {patrol}=fleet(t), car=patrol(), peer=patrol();
  const {body,far}=car.mesh.userData.carState;
  const film=car.mesh.getObjectByName('patrol-markings'), guard=car._cop.l.parent.children[0];
  const parts=[body,far,film,guard], originals=parts.map(m=>m.geometry);
  const saved=parts.map(m=>positions(m).array.slice());
  assert.ok(setDoor(car,0,.7));
  wall(car);
  assert.equal(car.mesh.userData.carState.leaf.geometry,body.geometry);
  assert.equal(car.brokenLamps,3);
  assert.equal(car.flatTyres,3);
  assert.ok(car.crush.power>.3);
  profile(body,originals[0].attributes.position);
  for(const [j,m] of parts.entries()) {
    assert.notEqual(m.geometry,originals[j]);
    const p=positions(m),base=originals[j].attributes.position;
    let moved=0;
    for(let i=0;i<p.count;i++) {
      if(base.getZ(i)<-2.04) {
        assert.ok(p.getZ(i)-base.getZ(i)>.48,'fixed nose vertex on part '+j);
        moved++;
      } else if (m===guard) {
        for(const k of ['getX','getY','getZ']) assert.equal(p[k](i),base[k](i));
      }
    }
    assert.ok(moved>10);
  }
  const {position,cfx,duv}=originals[0].attributes;
  let plate=0, lamps=0;
  for(let i=0;i<position.count;i++) {
    if(position.getZ(i)>-1.9) continue;
    if(duv.getZ(i)) plate++;
    else if(cfx.getY(i)) lamps++;
    else continue;
    assert.ok(positions(body).getZ(i)-position.getZ(i)>.5);
  }
  assert.ok(plate>=6 && lamps>0);
  for (const z of [-1.34,-1.26,-1.16]) {
    const ray=new Raycaster(new Vector3(0,2,z),new Vector3(0,-1,0));
    const distance=m=>ray.intersectObject(m,false)[0]?.distance;
    const gap=distance(body)-distance(film);
    assert.ok(gap>0 && gap<.012,'bonnet film offset '+gap+' at '+z);
  }
  for(let i=0;i<3;i++)wall(car);
  profile(body,position);
  assert.equal(peer.mesh.userData.carState.body.geometry,originals[0]);
  for(const [j,g] of originals.entries())assert.deepEqual(g.attributes.position.array,saved[j]);
  straighten(car);
  for(const [j,m] of parts.entries())assert.equal(m.geometry,originals[j]);
  assert.equal(car.mesh.userData.carState.leaf.geometry,body.geometry);
  setDoor(car,0,0);
  wall(car);
  profile(body,position);
  straighten(car);
  for(const [j,m] of parts.entries())assert.equal(m.geometry,originals[j]);
});

test('one-sided impact moves the corresponding indicator in both LODs, even before first use',t=>{
  const {vehicles}=fleet(t);
  const c=vehicles.add('octavia',0,0,0);
  const {indicator}=c.mesh.userData;
  c.ai={};
  t.after(()=>resetClock());
  for(const side of [-1,1]) {
    dentCar(c,side*.73,.55,-2.1,0,1,.62);
    for(const far of [false,true])for(const direction of [side,-side]) {
      setCarLod(c.mesh,far);
      c.blink=direction;
      resetClock();setEpoch(WORLD_EPOCH_MS+100);updateBlink(c);
      const lamp=c._bl[direction<0?'L':'R'][0];
      assert.ok(lamp.visible);
      const base=(far?indicator.far:indicator.near).attributes.position;
      let changed=0;
      for(let i=0;i<base.count;i++) {
        const shift=positions(lamp).getZ(i)-base.getZ(i);
        if(direction===side && base.getZ(i)<0) {
          assert.ok(shift>.3,"shift "+shift+" at "+base.getZ(i)); changed++;
        } else assert.equal(shift,0);
      }
      if(direction===side)assert.ok(changed);
    }
    straighten(c);
    assert.equal(c._bl.L[0].geometry,indicator.far);
    assert.equal(c._bl.R[0].geometry,indicator.far);
  }
});

test('the plate stays in front of its mount across opposite corner strikes and repair',t=>{
  const c=fleet(t).patrol(), body=c.mesh.userData.carState.body;
  const {duv,position:base}=body.geometry.attributes;
  const plate=[];
  for(let i=0;i<base.count;i++) if (duv.getZ(i) && base.getZ(i)<0) plate.push(i);
  assert.equal(plate.length,6);
  function visiblePlate() {
    const p=positions(body);
    // Probe the interior of both triangles, including their common diagonal.
    for(const i of [0,3]) {
      const corners=plate.slice(i,i+3).map(j=>new Vector3().fromBufferAttribute(p,j));
      for(const weights of [[.33,.34,.33],[.1,.45,.45],[.45,.1,.45],[.45,.45,.1]]) {
        const sample=new Vector3();
        weights.forEach((v,j)=>sample.addScaledVector(corners[j],v));
        const hit=new Raycaster(sample.clone().setZ(-3),new Vector3(0,0,1)).intersectObject(body,false)[0];
        assert.ok(hit && duv.getZ(hit.face.a),'trim obscures plate at '+sample.toArray());
      }
    }
  }
  visiblePlate();
  for(const side of [-1,1]) {
    const corner=()=>dentCar(c,.73*side,.55,-2.145,-.14*side,1,.72);
    corner();
    const first=positions(body).array.slice();
    visiblePlate();
    dentCar(c,-.68*side,.55,-2.145,.18*side,1,.69,.1);
    visiblePlate();
    straighten(c);
    visiblePlate();
    corner();
    assert.deepEqual(positions(body).array,first);
    straighten(c);
  }
});

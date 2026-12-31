import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { classicCabin } from '../js/classic-gauges.js';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE=await import('three');
const { attachCabin,detachCabin,cabinSpec,VEHICLE_KINDS }=await import('../js/vehicles.js');
const { seat }=await import('../js/driver-optics.js');
const { windscreen }=await import('../js/driver-rain.js');
const { climate }=await import('../js/climate.js');
const { dashboardMaterial }=await import('../js/dashboard.js');

function ride(kind) {
  const mesh=new THREE.Group();
  mesh.userData.body=new THREE.Group();
  mesh.add(mesh.userData.body);
  const car={kind,mesh,speed:0};
  attachCabin(car);
  return car;
}

test('pane meets both pillars and the cowl, including raked and upright windscreens',()=>{
  try {
    for(const kind of VEHICLE_KINDS) {
      const car=ride(kind),s=cabinSpec(kind);
      seat(car,.016);
      const screen=car.mesh.getObjectByName('Driver rain');
      const p=screen.geometry.attributes.position, u=screen.material.uniforms;
      assert.equal(screen.parent,car.mesh.userData.cabin);
      assert.equal(screen.visible,true);
      assert.equal(screen.material.depthWrite,false);
      assert.equal(screen.material.depthTest,true);
      assert.equal(u.amount.value,0);
      assert.equal(u.dash.value.x,screen.parent.userData.steering.position.x);
      for(let i=0;i<4;i++){
        const foot=s.g ? Math.max(s.iwF+.017,s.pillarX) : s.pillarX;
        const expected=new THREE.Vector3((i%2 ? 1 : -1)*(i<2 ? foot : s.pillarX),
          i<2 ? s.scrY : s.roofY, i<2 ? s.cowlZ : s.hdrZ);
        assert.ok(expected.distanceTo(new THREE.Vector3().fromBufferAttribute(p,i))<1e-6,kind);
      }
      const up=new THREE.Vector3(0,s.roofY-s.scrY,s.hdrZ-s.cowlZ);
      assert.ok(Math.abs(up.dot(u.normalIn.value))<1e-6);
      assert.ok(Math.abs(up.length()-u.pane.value.x)<1e-6);
      const mount=screen.parent.userData.phone;
      assert.equal(!!mount,classicCabin(kind),kind);
      let pieces=0, jaws=0, phones=0;
      screen.parent.traverse(m=>{
        if(m.material!==dashboardMaterial)return;
        const a=m.geometry.attributes;
        for(const name of ['position','uv','pbr','normal']){
          assert.equal(a[name].count,a.position.count);
          assert.ok(a[name].array.every(Number.isFinite),kind+' '+name);
        }
        if(mount?.jaws.includes(m)){
          // Both clamp jaws have two non-metallic finishes, rubber and plastic.
          const roughness=new Set();
          for(let i=0;i<a.pbr.count;i++){
            assert.equal(a.pbr.getY(i),0,kind);
            roughness.add(a.pbr.getX(i));
          }
          assert.equal(roughness.size,2,kind);
          jaws++;
        }else{
          assert.ok(new Set(a.pbr.array).size>4,kind);
          if(m===mount?.phone)phones++;
          else pieces++;
        }
      });
      assert.equal(pieces,4);
      assert.equal(phones,mount ? 1 : 0,kind);
      assert.equal(jaws,mount ? 2 : 0,kind);
      detachCabin(car);
    }
  } finally {seat(null)}
});

test('sweep count advances at rest and in motion, rain off completes and parks the blades',()=>{
  const rain=climate.rain;
  const screen=windscreen(cabinSpec('octavia')), car={speed:0};
  const u=screen.mesh.material.uniforms;
  try {
    climate.rain=1;
    for(const [low,speed] of [[false,0],[true,32]]){
      car.speed=speed;
      const start=u.cycle.value+u.phase.value;
      for(let i=0;i<160;i++)screen.update(.05,car,low);
      const distance=u.cycle.value+u.phase.value-start;
      assert.ok(Math.abs(distance-(speed ? .59 : .45)*8)<1e-6);
      assert.equal(u.low.value,+low);
      assert.equal(u.amount.value,1);
    }
    for(let i=0;i<100 && (u.phase.value<.1||u.phase.value>.2);i++)screen.update(.05,car,true);
    assert.ok(u.phase.value<=.2);
    climate.rain=0;
    const lap=u.cycle.value;
    screen.update(.05,car,true);
    assert.ok(u.phase.value<.3 && u.amount.value<1 && u.amount.value>0);
    for(let i=0;i<50;i++)screen.update(.05,car,true);
    assert.equal(u.phase.value,1);
    assert.equal(u.amount.value,0);
    assert.equal(u.cycle.value,lap);
    assert.ok(screen.mesh.visible);
    climate.rain=1;
    screen.update(.05,car,false);
    assert.equal(u.cycle.value,lap+1);
    assert.ok(u.amount.value>0 && u.amount.value<1);
  } finally {climate.rain=rain}
});

test('switching seats releases the old glass and lenses without disposing shared door trim',()=>{
  const a=ride('octavia'), b=ride('van');
  try {
    seat(a,.05);
    const pane=a.mesh.getObjectByName('Driver rain');
    const card=a.mesh.userData.cabin.userData.doorCards[0];
    const trim=card.getObjectByName('Driver door trim').geometry;
    let disposed=0;
    for(const obj of [pane.geometry,pane.material]) obj.addEventListener('dispose',()=>disposed++);
    seat(a,.05);
    assert.equal(a.mesh.getObjectByName('Driver rain'),pane);
    seat(b,.05);
    assert.equal(disposed,2);
    assert.ok(!a.mesh.getObjectByName('Driver lens -1'));
    assert.equal(card.children.length,0);
    assert.ok(b.mesh.getObjectByName('Driver rain'));
    detachCabin(b);
    assert.ok(!b.mesh.getObjectByName('Driver lens -1'));
    seat(a,.05);
    assert.equal(card.getObjectByName('Driver door trim').geometry,trim);
    seat(null);
    assert.ok(!a.mesh.getObjectByName('Driver rain'));
    assert.equal(card.children.length,0);
  } finally {seat(null)}
});

test('snow wipes follow driving speed, mixed rain changes cadence, settled snow stays dry',()=>{
  const {rain,flakes,snow}=climate;
  const screen=windscreen(cabinSpec('roadster')), car={speed:8};
  const u=screen.mesh.material.uniforms;
  try {
    Object.assign(climate,{rain:0,flakes:0,snow:1});
    screen.update(.05,car,false);
    assert.deepEqual([u.amount.value,u.phase.value],[0,1]);
    climate.flakes=1;
    for(let i=0;i<36;i++)screen.update(1/30,car,false);
    assert.equal(u.slush.value,1);
    assert.ok(Math.abs(u.amount.value-(.54+.43*car.speed/32))<1e-6);
    assert.equal(u.cycle.value,1);
    const snowRate=.09+.16+.18*car.speed/32;
    assert.ok(Math.abs(u.phase.value-1.2*snowRate)<1e-6);
    Object.assign(climate,{rain:.4,flakes:.6});
    for(let i=0;i<12;i++)screen.update(1/30,car,true);
    assert.equal(u.slush.value,.6);
    const rainRate=.17+.28*climate.rain+.14*car.speed/32;
    assert.ok(Math.abs(u.phase.value-(1.2*snowRate+.4*rainRate))<1e-6);
    Object.assign(climate,{rain:0,flakes:0});
    for(let i=0;i<64;i++)screen.update(1/30,car,false);
    assert.deepEqual([u.amount.value,u.slush.value,u.phase.value],[0,0,1]);
  } finally {Object.assign(climate,{rain,flakes,snow})}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { fill } from '../js/fuel.js';
import { octaviaCabin, octaviaDisplay } from '../js/octavia-display.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Vehicles, attachCabin, detachCabin, eyeAnchor }=await import('../js/vehicles.js');
const { seat }=await import('../js/driver-optics.js');
const { dashboardMaterial }=await import('../js/dashboard.js');
const { makeInstruments }=await import('../js/instruments.js');

test('both Octavia bodies and their earlier save names keep the two-spoke wheel and both displays',()=>{
  const fleet=new Vehicles(new T.Scene());
  for(const kind of ['octavia','octaviaCombi','sedan','kombi']){
    assert.ok(octaviaCabin(kind));
    const car=fleet.add(kind,0,0,0,0xeceee9);
    const root=attachCabin(car);
    const {steering,panel,badge}=root.userData;
    const {path,tube}=steering.geometry.userData.grip;
    assert.equal(panel.mesh.geometry.attributes.position.count,8);
    assert.ok(tube>.016 && tube<.02);
    for(let i=0;i<path.length;i+=2){
      assert.ok(Math.abs(Math.hypot(path[i],path[i+1])-.175)<.002);
    }
    const ray=new T.Raycaster();
    const local=new T.Mesh(steering.geometry,steering.material);
    const onWheel=(x,y)=>{
      ray.set(new T.Vector3(x,y,.2),new T.Vector3(0,0,-1));
      return !!ray.intersectObject(local).length;
    };
    assert.ok(onWheel(-.124,.01) && onWheel(.124,.01));
    assert.ok(!onWheel(0,-.116) && !onWheel(0,.116));
    try {
      seat(car,.016);
      assert.equal(badge.visible,false);
      assert.ok(root.getObjectByName('Driver rain'));
      for(const steer of [-.54,0,.54]){
        car.steer=steer;
        fleet.update(.016);
        assert.equal(steering.rotation.z,-steer*11);
      }
    } finally {seat(null);detachCabin(car);fleet.remove(car)}
  }
  for(const kind of ['fabia','golf4','bmw','tesla','hatch','suv'])assert.ok(!octaviaCabin(kind));
});

test('both digital dials, central speed and Columbus map clear the dash from the driver eye',()=>{
  const fleet=new Vehicles(new T.Scene());
  for(const kind of ['octavia','octaviaCombi']){
    const car=fleet.add(kind,0,0,0,0x2061aa);
    const root=attachCabin(car);
    const {panel,steering}=root.userData;
    const {x,y,z}=eyeAnchor(car);
    const eye=new T.Vector3(x,y,z), ray=new T.Raycaster();
    const fascia=root.children.find(m=>m.material===dashboardMaterial && m!==steering);
    const p=panel.mesh.geometry.attributes.position;
    root.updateMatrixWorld(true);
    function exposed(i,u,v) {
      const row=j=>new T.Vector3().fromBufferAttribute(p,j).lerp(new T.Vector3().fromBufferAttribute(p,j+1),u);
      const target=row(i).lerp(row(i+2),v);
      ray.far=target.distanceTo(eye)-.0001;
      ray.set(eye,target.sub(eye).normalize());
      const hits=ray.intersectObjects([fascia,steering]);
      assert.equal(hits.length,0,[kind,i,u,v,hits[0]?.object===steering?'rim':'trim'].join(' '));
    }
    for(const x of [.26,.5,.74])for(const y of [.35,.5,.68])exposed(0,x,y);
    for(const x of [.19,.5,.85])for(const y of [.06,.5,.94])exposed(4,x,y);
    detachCabin(car);
  }
});

test('fuel level, silent engine, map, turn, radio and gear feed the Octavia displays',()=>{
  for(const kind of ['octavia','octaviaCombi']){
    const labels=[], images=[];
    const context=document.createElement('canvas').getContext('2d');
    const g=new Proxy(context,{get:(obj,key)=>key==='fillText' ? t=>labels.push(t) :
      key==='drawImage' ? image=>images.push(image) : obj[key]});
    const car={kind,speed:14,driveLoad:.35,ignition:'running'};
    const chart={}, radio={station:{name:'Rádio'},status:'live',volume:32};
    fill(car,Infinity);
    const page=octaviaDisplay(g,car);
    const drive=page.step(null,1/30);
    assert.ok(drive.rpm>800 && Number.isInteger(drive.gear));
    const draw=()=>{
      labels.length=0;images.length=0;
      page.draw(drive,50,'D3','17:12',chart,{waypoint:{},nav:{nextTurn:{dir:'right',dist:214}}},
        'třída Míru',radio);
    };
    draw();
    assert.ok(images.includes(chart));
    for(const t of ['50','D3','17:12','32 %','Rádio','↱  214 m','třída Míru',kind==='octavia'?'658 km':'696 km']){
      assert.ok(labels.includes(t),t);
    }
    car.ignition='off';draw();
    assert.ok(!images.includes(chart));
    assert.deepEqual(labels,['17:12','50']);
  }
});

test('recessed footwells have a closed firewall below the two knee panels',()=>{
  const fleet=new Vehicles(new T.Scene());
  for(const kind of ['octavia','octaviaCombi']){
    const car=fleet.add(kind,0,0,0);
    const root=attachCabin(car), s=root.userData.spec;
    const fascia=root.children.find(m=>m.material===dashboardMaterial && m!==root.userData.steering);
    const ray=new T.Raycaster();
    root.updateMatrixWorld(true);
    // The Combi's lower door lining sits further inboard than the glass.
    // Start the parallel rays inside it. The oblique rays below go beyond
    // the glass width to test the returns at the actual corners.
    const span=Math.min(s.iwF,s.dw-.046);
    for(let i=-17;i<=17;i++)for(let row=0;row<14;row++){
      const eye=new T.Vector3(span*i/17,s.floorY+.01+row*.04,s.dashZ+.2);
      ray.set(eye,new T.Vector3(0,0,-1));
      const hit=ray.intersectObject(fascia)[0];
      assert.ok(hit && hit.point.z>=s.cowlZ,[kind,i,row].join(' '));
      // Outside the pedals and the dead pedal, the eye sees all the way
      // to the carpet behind the former flat panel on both sides.
      if(Math.abs(i)===16 && row===1) {
        const first=ray.intersectObjects(root.children.filter(m=>m.isMesh))[0];
        assert.ok(first.point.z<s.dashZ-.03,[kind,i,first.point.z].join(' '));
      }
    }
    for(const side of [-1,1])for(let row=0;row<12;row++){
      const eye=new T.Vector3(-s.seatX,s.eyeY,s.seatZ);
      const target=new T.Vector3(side*(s.iwF+.01),s.floorY+.01+row*.04,s.cowlZ+.066);
      ray.far=target.distanceTo(eye);
      ray.set(eye,target.sub(eye).normalize());
      assert.ok(ray.intersectObject(fascia).length,[kind,side,row].join(' '));
    }
    detachCabin(car);
  }
});

test('the actual dashboard atlas uses ground speed, reverse gear, driver time and night dimming',()=>{
  const original=document.createElement, labels=[];
  let chartUpdates=0;
  const radar={drawDashboard(){ chartUpdates++; return true; }};
  document.createElement=()=>{
    const canvas=original('canvas');
    const ctx=canvas.getContext('2d');
    canvas.getContext=()=>new Proxy(ctx,{get:(obj,key)=>key==='fillText' ? t=>labels.push(t) : obj[key]});
    return canvas;
  };
  try {
    for (const kind of ['octavia','octaviaCombi']){
      const car={kind,speed:5,vGround:10.28,ignition:'running'};
      const panel=makeInstruments(new T.BufferGeometry(),car);
      labels.length=0;
      panel.update(.12,{gear:2,rpm:1720},radar,'třída Míru',.5,0);
      assert.ok(labels.includes('37') && labels.includes('D3') && labels.includes('12:00'));
      labels.length=0;
      car.speed=-4;car.vGround=4;
      panel.update(.12,null,radar,'třída Míru',.75,1);
      assert.ok(labels.includes('14') && labels.includes('R') && labels.includes('18:00'));
      assert.ok(panel.mesh.material.color.r<1);
      panel.dispose();
    }
    assert.equal(chartUpdates,4);
  } finally {document.createElement=original}
});

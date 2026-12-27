import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Box3, Vector3 }=await import('three');
const { makeEngine }=await import('../js/incidents/fire-service-engine.js');

const pose={x:0,y:0,z:0,pitch:0,heading:0};
test('CAS keeps road clearance, tyre contact and the existing hose sockets',()=>{
  const {root,show}=makeEngine();
  const wheels=root.children.filter(c=>c.name==='CAS wheel');
  assert.equal(wheels.length,4);
  const z=wheels.map(m=>m.position.z);
  assert.equal(new Set(z).size,2);
  assert.ok(Math.abs(Math.max(...z)-Math.min(...z)-4.55)<.001);
  const bounds=new Box3().setFromObject(root);
  assert.ok(bounds.min.z>=-4.11 && bounds.max.z<=4.1);
  assert.ok(bounds.min.y>-.01 && bounds.min.y<.01);
  const body=root.getObjectByName('CAS 20').geometry.attributes.position;
  for(const s of [-1,1]) {
    const target=new Vector3(s*1.34,.9,.68),v=new Vector3();
    let closest=Infinity;
    for(let i=0;i<body.count;i++)closest=Math.min(closest,v.fromBufferAttribute(body,i).distanceTo(target));
    assert.ok(closest<.03);
  }
  show(pose,Math.PI*.535,1,true,undefined,0);
  for(const wheel of wheels)assert.ok(Math.abs(wheel.rotation.x+Math.PI)<.001);
});

test('CAS crew handoff, hinged glass, fade and independent warning lights',()=>{
  const {root,show}=makeEngine(),dispatcher=new Group(),operator=new Group();
  operator.name='HZS nozzle operator';
  operator.visible=false;
  dispatcher.add(root,operator);
  const seated=root.getObjectByName('CAS occupants'),glass=root.getObjectByName('CAS windscreen').material;
  show(pose,0,.03,true,undefined,0,.4);
  assert.ok(seated.visible && glass.transparent);
  assert.equal(glass.opacity,.4);
  assert.ok(root.getObjectByName('CAS beacon').material.color.b>1);
  operator.visible=true;
  show(pose,0,.38,true,1,1);
  assert.ok(!seated.visible && glass.transparent && !glass.depthWrite);
  assert.equal(glass.opacity,1);
  assert.ok(!root.getObjectByName('CAS 20').material.transparent);
  const doors=root.children.filter(c=>c.name==='CAS door');
  assert.equal(doors.filter(o=>o.rotation.y>1).length,2);
  assert.ok(doors.every(d=>d.getObjectByName('CAS side window').material.transparent));
  show(pose,0,.6,true,1,0);
  assert.ok(!seated.visible);
  operator.visible=false;
  show(pose,0,.72,false,1,0);
  assert.ok(seated.visible && doors.every(d=>!d.rotation.y));
  assert.ok(root.getObjectByName('CAS beacon').material.color.b<1);
});

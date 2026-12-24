import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {consist} from '../js/railfleet/fleet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {makeCoach,COACH} = await import('../js/railcoach.js');
const {FLOOR} = await import('../js/prologue-deck.js');

const families={comfortjet:10,railjet:8,pendolino:7,rychlik:8,regiojet:6};
test('lengths, closed traction ends and seat plans use a single coordinate frame',()=>{
  for (const [family,count] of Object.entries(families)) {
    const set=consist(family);
    assert.equal(set.length,count);
    assert.equal(set.filter(s=>!s.passenger).length,family==='pendolino'?0:1);
    for(const s of set){
      assert.equal(s.pitch,s.front-s.back);
      assert.ok(s.mid+s.bogie<s.front && s.mid-s.bogie>s.back);
      assert.equal(s.rise,COACH.rise);
      assert.equal(!!s.doors.length,s.passenger);
      assert.equal(!!s.seats.length,s.passenger);
      if(!s.passenger) continue;
      assert.equal(s.cabF!=null,!set[s.index-1]?.passenger);
      assert.equal(s.cabB!=null,!set[s.index+1]?.passenger);
      for(const u of s.doors) {
        assert.ok(u-0.75>(s.cabB??s.back) && u+0.75<(s.cabF??s.front));
        assert.ok(u-0.75>s.hi||u+0.75<s.lo);
      }
      for(const x of [...s.seats,...s.riders.map(p=>p.x)]) assert.ok(x>s.lo && x<s.hi);
      assert.ok(s.riders.every(p=>Math.abs(p.z)>0.88));
    }
  }
  assert.equal(consist('pendolino').reduce((n,s)=>n+s.pitch,0).toFixed(1),'185.3');
  assert.equal(makeCoach().spec,undefined);
});

const cost = group => {
  let triangles=0, draws=0;
  group.traverseVisible(o=>{
    if(o.isMesh) {draws++;triangles+=o.geometry.index.count/3;}
  });
  return {triangles,draws};
};
for (const family of Object.keys(families)) test(family+' geometry, boarding, lighting and LOD',()=>{
  let near=0,far=0;
  for (const spec of consist(family)) {
    const v=makeCoach({spec});
    assert.equal(v.lod(1),true);
    assert.equal(v.model.position.z,spec.mid);
    assert.equal(v.model.position.y,spec.rise);
    assert.ok(v.model.getObjectByName('shell'));
    const triangles=cost(v.model).triangles;
    near+=triangles;
    v.model.traverse(o=>{
      if(!o.isMesh) return;
      const g=o.geometry;
      assert.ok(Number.isFinite(g.boundingSphere?.radius??0),o.name);
      assert.ok(g.attributes.position.array.every(Number.isFinite),o.name);
      if(g.attributes.uv) assert.equal(g.attributes.uv.count,g.attributes.position.count);
      if(o.name==='shell'){
        g.computeBoundingBox();
        assert.ok(g.boundingBox.min.y>=-spec.rise-0.001);
        assert.ok(g.boundingBox.max.x<=spec.front+0.35);
        assert.ok(g.boundingBox.min.x>=spec.back-0.35);
        if(spec.passenger) assert.ok(g.attributes.position.array.some((p,i)=>i%3===1&&Math.abs(p-FLOOR)<0.0001));
      }
    });
    if(spec.passenger) {
      const door=v.model.getObjectsByProperty('name','door');
      assert.equal(door.length,spec.doors.length*2);
      v.doors(0,-1,[true,false]);
      assert.ok(door[0].position.z<0);
      assert.equal(door[1].position.z,0);
      for(const d of door.slice(2)) assert.equal(Math.abs(d.position.z),0);
      v.doors(1);
      assert.equal(door[0].position.x,spec.doors[0]);
    }
    const lamp=v.model.getObjectByName('lamps');
    if (v.first||v.last) {
      const initial=lamp.material;
      v.lamps(1); assert.notEqual(lamp.material,initial);
      v.lamps(0); assert.equal(lamp.material,initial);
    }
    v.lod(80);
    if(spec.passenger) assert.ok(cost(v.model).triangles<triangles);
    assert.equal(v.lod(110),true);
    assert.equal(v.lod(250),false);
    assert.equal(v.lod(110),false);
    const shell=cost(v.model);
    assert.ok(shell.draws<=3);
    far+=shell.triangles;
    v.dispose();
  }
  console.log(family,{near,far});
  assert.ok(far<near*0.15);
});

test('identical coaches reuse meshes and keep separate door states across LOD changes',()=>{
  const front=makeCoach({family:'pendolino',index:0});
  assert.equal(front.first,true);
  front.lod(5);
  assert.ok(front.model.getObjectByName('windows'));
  const [a,b]=[4,5].map(index=>makeCoach({family:'comfortjet',index}));
  a.doors(0,1,[true]);
  for(const car of [a,b]) car.lod(3);
  assert.equal(a.model.getObjectByName('shell').geometry,b.model.getObjectByName('shell').geometry);
  const steps=car=>car.model.getObjectsByProperty('name','steps').map(o=>o.visible);
  assert.deepEqual(steps(a),[false,true]);
  assert.deepEqual(steps(b),[false,false]);
  a.lod(500);
  a.doors(0,-1,[false]);
  a.lod(15);
  assert.deepEqual(steps(a),[false,false]);
  a.doors(0,0);
  assert.deepEqual(steps(a),[true,true]);
  for(const car of [a,b,front]) car.dispose();
});

test('the drawn shell leaves the aisle, bellows and each released doorway clear',async()=>{
  const {Vector3,Raycaster}=await import('three');
  for(const family of Object.keys(families)) for(const spec of consist(family)) {
    if (!spec.passenger) continue;
    const v=makeCoach({spec});
    v.lod(2);
    function blocked(a,b){
      v.model.updateWorldMatrix(true,true);
      const start=v.model.localToWorld(new Vector3(a[0],1.61,a[1]));
      const end=v.model.localToWorld(new Vector3(b[0],1.61,b[1]));
      const ray=new Raycaster(start,end.clone().sub(start).normalize(),0,start.distanceTo(end));
      const meshes=[];
      v.model.traverseVisible(o=>{if(o.isMesh&&o.material.colorWrite)meshes.push(o);});
      return ray.intersectObjects(meshes,false)[0]?.object.name;
    }
    const label=family+' '+spec.type;
    assert.equal(blocked([(spec.cabB??spec.back)+0.12,0],[(spec.cabF??spec.front)-0.12,0]),undefined,label);
    for(const d of [-1,1]) {
      v.doors(0,d);
      for(const x of spec.doors) {
        assert.equal(blocked([x,d*2.7],[x,0]),undefined,label);
        assert.equal(blocked([x,-d*2.7],[x,0]),'door',label);
      }
    }
    v.dispose();
  }
});

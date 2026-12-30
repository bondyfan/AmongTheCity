import test from 'node:test';
import assert from 'node:assert/strict';
import { bake,lightWalls,pixel,width,height,density } from '../js/palac/irradiance.js';
import { diagonal,H,onFlight,rotunda } from '../js/palac/plan.js';

const address=(u,v,n)=>pixel(Math.floor((u+11)*density),Math.floor((v+2)*density),n);
const boxes=[{kind:'wall',u:70,v:13,y:0,w:.5,d:1.55,top:4.7,du:1,dv:0},
  {kind:'wall',u:137,v:66,y:H,w:.4,d:2,top:H+1.6,du:1,dv:0},
  {kind:'slab',u:73,v:13,y:0,w:4,d:4,top:1,du:1,dv:0}];
const lights=bake(boxes,[{u:150,v:115,n:1,w:.1,d:1.2}]);
const read=(u,v,n,c)=>lights[address(u,v,n)*4+c];

test('The three storeys and two wings occupy distinct texels, including the last shop',()=>{
  assert.equal(lights.length,width*height*4);
  const seen=new Set();
  for(let n=0;n<3;n++)for(const [x,z] of [[-9,9],[170,1],[148,65.9],[148,66],[178,196]]){
    const i=address(x,z,n);
    assert.ok(i>=0&&i<width*height&&!seen.has(i));
    seen.add(i);
  }
  assert.ok(read(137,65.9,1,0)>215&&read(137,66,1,0)>215);
  assert.equal(read(137,66,0,0),0);
});

test('Contact falls off outside the footprint and slabs do not shade the concourse',()=>{
  assert.ok(read(70,13,0,0)>215);
  assert.ok(read(70.75,13,0,0)<read(70,13,0,0));
  assert.equal(read(73,13,0,0),0);
  assert.equal(read(70,13,1,0),0);
  assert.ok(read(150,115,1,1)>240);
  assert.equal(read(150,115,2,1),0);
});

test('The atrium admits daylight while the sloping truss casts a variable penumbra',()=>{
  assert.equal(read(rotunda.u,rotunda.v,0,2),255);
  assert.equal(read(113,8,0,2),0);
  const shadow=(t,q,n=0)=>read(...onFlight(diagonal,t,q),n,3);
  assert.ok(shadow(1,0)>shadow(9,0));
  assert.ok(shadow(8,0)>shadow(8,3));
  assert.equal(shadow(1,0,1),0);
});

test('Palác wall footprints cross the worker boundary without copying combat state',()=>{
  const fixture={hit:()=>true};
  const wall={...boxes[0],du:.6,dv:.8,fixture};
  fixture.boxes=[wall];
  const solids=new Set([wall,boxes[1],wall]);
  const lamps=[{u:150,v:115,n:1,w:.1,d:1.2}];
  assert.throws(()=>structuredClone(solids),{name:'DataCloneError'});
  const copy=structuredClone({boxes:lightWalls(solids),lamps});
  assert.equal(copy.boxes.length,2);
  assert.ok(!('fixture' in copy.boxes[0]));
  assert.deepEqual(bake(copy.boxes,copy.lamps),bake(solids,lamps));
  assert.equal(wall.fixture.hit(),true);
});

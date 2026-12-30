import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { holdIfBlocked, makeRoom } from '../js/traffic-clearance.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { VehicleDodge } = await import('../js/vehicle-dodge.js');
const level = 219.2;

function driver() {
  return {
    sx:0, sz:0, sy:level, sh:0, edge:{}, reverse:1.2,
    body:{x:0, z:.25, heading:0, speed:-1, len:4.6, wid:1.9},
  };
}

function checkReversing(people, passengers, blocked) {
  const sys={people,busPassengers:{people:passengers},_obst:[]};
  const a=driver(), b=driver();
  assert.equal(holdIfBlocked(sys,a,[]),blocked);
  assert.equal(a.body.z,blocked ? 0 : .25);
  b.body.z=b.sz;
  makeRoom(sys,b,[],.05);
  assert.equal(b.body.speed===0,blocked);
  assert.equal(b.reverse===1.2,blocked);
}

test('a reversing driver compares a walker’s foot height with the road deck',()=>{
  const walker={x:0,z:3.1,gy:level,y:0};
  checkReversing([walker],[],true);
  walker.gy+=5;
  checkReversing([walker],[],false);
  walker.gy=level;
  walker.carried=true;
  checkReversing([walker],[],false);
});

test('a bus passenger occupies the kerb during boarding and on exit, never inside the bus',()=>{
  const rider={x:0,z:3.1,mesh:{position:{y:level}}};
  for (const state of ['wait','board','ride','exit','leave']) {
    rider.state=state;
    checkReversing([],[rider],state!=='ride');
  }
  rider.mesh.position.y+=5;
  checkReversing([],[rider],false);
});

test('a dodge path avoids a waiting passenger even when the landing is clear',()=>{
  const passenger={state:'wait',x:1,z:0,mesh:{position:{y:level}}};
  const sys={peds:[],world:{collide:()=>false,supportY:()=>level},busPassengers:{people:[passenger]}};
  const dodge=new VehicleDodge(sys);
  dodge.begin({x:0,z:0},null);
  const route=()=>dodge.route({},0,level,0,2,0,.5,.4);
  assert.equal(route(),undefined);
  passenger.state='ride';
  assert.equal(route(),level);
  passenger.state='exit';
  assert.equal(route(),undefined);
  passenger.mesh.position.y+=5;
  assert.equal(route(),level);
});

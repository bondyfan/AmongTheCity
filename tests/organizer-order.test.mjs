import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { FINISH } from '../server-city/races/course.js';
import { finishOrder } from '../js/race/timing.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { organizerFinishMs }=await import('../js/race/organizer-driver.js');

test('No deadline or wait for the other car, including a stationary player',()=>{
  assert.equal(finishOrder(null,null),null);
  assert.equal(finishOrder(null,103456.3),'loss');
  assert.equal(finishOrder(601000,null),'win');
  assert.equal(finishOrder(0,null),'win');
});

test('Two actual crossings in one step are ordered before rounding',()=>{
  const at=x=>({x:FINISH.x+x,z:FINISH.z});
  const cross=x=>organizerFinishMs(at(x),at(x+2),231000,231050);
  const a=cross(-9), b=cross(-9.01);
  assert.equal(Math.round(a),Math.round(b));
  assert.equal(finishOrder(a,b),'win');
  assert.equal(finishOrder(b,a),'loss');
  assert.equal(finishOrder(a,cross(-9)),'draw');
});

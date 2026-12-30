import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { boardingMode } from '../js/premium/rail/boarding.js';
import { Tickets } from '../js/tickets.js';
import { setPlayRules } from '../js/playrules.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { installRide } = await import('../js/trainride.js');

test('only an active campaign allows boarding without Premium', () => {
  for (const stage of ['offer','done','missed','ringing',undefined]) {
    assert.equal(boardingMode(false,false,{stage},false),'restricted');
  }
  for (const stage of ['pickup','drive','race']) {
    assert.equal(boardingMode(false,false,{stage},false),'tickets');
    assert.equal(boardingMode(true,true,{stage},false),'restricted');
  }
  assert.equal(boardingMode(false,true,null,false),'tickets');
  assert.equal(boardingMode(true,false,null,true),'premium');
  assert.equal(boardingMode(false,false,null,true),'premium');
});

test('saved tickets, a previous validation and relaxed rules never unlock the doors', () => {
  class Train {}
  installRide(Train);
  const ride = new Train(), tickets = new Tickets();
  const t = {id:34,express:true};
  ride.opts = {canBoard:train=>tickets.canBoard(train)};
  tickets.baseRailMode = () => boardingMode(false,false,null,false);
  tickets.rail = {mode:()=>'tickets'};
  tickets.held.r = 3;
  tickets.validOn = t.id;
  for (const realistic of [true,false]) {
    setPlayRules({mode:'single',freeroam:true,realistic});
    assert.equal(ride._mayBoard(t),false);
    assert.equal(tickets.board(t),false);
    assert.equal(tickets.buy('os').reason,'restricted');
    assert.equal(tickets.held.r,3);
  }
  ride.riding = t;
  assert.ok(ride._mayBoard(t));
  ride.riding = null;
  tickets.baseRailMode = () => boardingMode(false,true,null,false);
  assert.ok(ride._mayBoard(t));
  setPlayRules({});
});

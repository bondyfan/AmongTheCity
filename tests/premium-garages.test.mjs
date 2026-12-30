import test from 'node:test';
import assert from 'node:assert/strict';
import { atDoor, available, fleetRows, publicCars, guestRows, selectDisplayed } from '../js/premium/garages/model.js';
import { bays, bench, depth, edge, walk, nearest, atBench, atExit } from '../js/premium/garages/layout.js';
import { normalizeAppearance } from '../js/premium/tuning/model.js';
import { attachGarages, garageSpace, enterGuest, hostSnapshot, stepGuests, onGarageStep } from '../js/premium/garages/visits.js';
import { garageActions, registerGarageAction, garageOpen } from '../js/premium/garages/api.js';
import { catalog } from '../js/premium/homes/catalog.js';

const row = { id:'car1', kind:'fabia', color:0x102033, look:24, active:true };
const saved = { ...row, active:false, id:'car2', look:52 };
const roster = cars => ({ activeCarId:()=>row.id, listCars:()=>cars });

test('only a grounded walker outside an intact home on the same level can enter', () => {
  const home = catalog[0];
  const ctx = {
    game:{mode:'play'}, graphicsApi:'webgpu', player:{ pos:{ x:home.x, z:home.z }, y:208, grounded:true },
    signal:new AbortController().signal, world:{ interiors:{ models:new Map() }, surfaceY:()=>({y:208}) },
    regionId:()=>home.region, profileKey:()=>'profile', isBusy:()=>false,
  };
  assert.ok(available(ctx) && atDoor(ctx,home));
  for (const change of [{ bike:{} }, { boarding:{} }, { inCar:{} }, { grounded:false }, { held:0 },
    { transitRide:{} }, { ragdoll:true }, { doorAnim:{} }, { exiting:{} }]) {
    assert.ok(!available({ ...ctx, player:{ ...ctx.player, ...change } }));
  }
  for (const change of [{ game:{mode:'play',car:{}} }, { graphicsApi:null }, { isBusy:()=>true },
    { profileKey:()=>null }, { wanted:{stars:()=>1} }, { waterPlay:{active:true} }]) {
    assert.ok(!available({...ctx, ...change}));
  }
  assert.ok(!atDoor(ctx,{...home,x:home.x+6}));
  assert.ok(!atDoor(ctx,{...home,y:211}));
  assert.ok(!atDoor(ctx,{...home,region:'mahe'}));
  ctx.world.interiors.modelAt = () => ({});
  assert.ok(!atDoor(ctx,home));
  ctx.world.interiors.modelAt = () => null;
  ctx.world.interiors.models.set(home.buildingId,{ damaged:true });
  assert.ok(!atDoor(ctx,home));
});

test('ten unique bays, identical models keep separate identities, archive never appears', () => {
  const cars = [row,row,saved,{ ...row,id:'stale' },{ ...saved,id:'archive',archived:true }];
  const two = fleetRows(roster(cars));
  assert.deepEqual(two,[row,saved]);
  assert.notEqual(two[0], row);
  const ten = fleetRows(roster([...cars,...bays.map(b => ({ ...saved,id:b.number }))]));
  assert.equal(ten.length,10);
  assert.equal(ten.filter(c=>c.active).length,1);
  assert.deepEqual(fleetRows(roster([])),[]);
});

test('public snapshot contains only cosmetics and masks, guest data cannot select or disclose a car', () => {
  const owner = { ...saved, x:1,z:7,h:4,seed:42,fuel:3,flatTyres:2,brokenLamps:1,
    appearance:{ plate:'PRA12345',paint:'#AbC012', wrap:'ice', rims:'bronze6', privateId:'never' } };
  const shared = publicCars(Array(10).fill(owner), normalizeAppearance);
  assert.ok(JSON.stringify(shared).length < 10240);
  assert.deepEqual(Object.keys(shared.cars[0]).sort(),['appearance','brokenLamps','color','flatTyres','kind','look']);
  const rows = guestRows(shared,normalizeAppearance);
  assert.equal(rows[0].appearance.plate,'PRA12345');
  assert.equal(rows[0].appearance.paint,'#abc012');
  assert.equal(rows[0].appearance.rims,'bronze6');
  assert.equal(rows[0].flatTyres,2);
  assert.equal(rows[0].look,52);
  assert.ok(!JSON.stringify(rows).includes('never'));
  assert.deepEqual(guestRows({v:1,cars:[]},normalizeAppearance),[]);
  assert.equal(guestRows({v:2,cars:[]},normalizeAppearance),null);
  assert.equal(guestRows({v:1,cars:Array(11).fill(saved)},normalizeAppearance),null);
  for (const change of [{kind:'__proto__'},{kind:'semi'},{look:-1},{color:0x1000000},{color:'red'},{flatTyres:16}])
    assert.equal(guestRows({v:1,cars:[{ ...saved, ...change }]},normalizeAppearance),null);
  const [untrusted] = guestRows({v:1,cars:[{ ...owner,appearance:{plate:'<b>',paint:'url(fake)'} }]},normalizeAppearance);
  assert.ok(!untrusted.id && !untrusted.appearance.plate && !untrusted.appearance.paint);
});

test('selection rechecks role, distance, identity and access and serializes repeated requests', async () => {
  let calls = 0, active = row.id, finish;
  const fleet = { ...roster([row,saved]), activeCarId:()=>active, selectCar(id) {
    calls++;
    return new Promise(resolve=>{ finish=()=>{ active=id; resolve(true); }; });
  } };
  const owner = { authorized:()=>true, fleet, near:()=>true };
  for (const change of [{guest:true},{authorized:()=>false},{near:()=>false},{fleet:roster([row])}])
    assert.equal(await selectDisplayed({...owner,...change},saved),false);
  assert.equal(await selectDisplayed(owner,row),false);
  assert.equal(await selectDisplayed(owner,{...saved,color:1}),false);
  assert.equal(calls,0);
  const first = selectDisplayed(owner,saved);
  assert.equal(await selectDisplayed(owner,saved),false);
  assert.equal(calls,1);
  finish();
  assert.ok(await first);
  assert.equal(owner.pending,false);
  assert.equal(await selectDisplayed(owner,saved),false);
  assert.equal(calls,1);
});

test('walking reaches every bay, leaves space on all sides and cannot clip cars, worktop or walls', () => {
  const boxes = bays.map(b=>({...b,w:5.4,d:2.1}));
  for (const box of boxes) {
    const p = {x:0,z:-1.32};
    walk(p,boxes,0,box.z-p.z);
    assert.equal(nearest(p,boxes),null);
    walk(p,boxes,box.side*10,0);
    assert.equal(nearest(p,boxes),box);
    assert.ok(Math.abs(p.x)<Math.abs(box.x)-box.w/2);
    walk(p,boxes,0,2);
    walk(p,boxes,box.side*10,0);
    assert.ok(Math.abs(p.x)>Math.abs(box.x)+box.w/2 && Math.abs(p.x)<edge);
    walk(p,boxes,0,-2);
    assert.equal(nearest(p,boxes),box);
  }
  const p = {x:0,z:-1.32};
  assert.ok(!atExit(p));
  walk(p,boxes,0,-30);
  assert.ok(atBench(p) && p.z > bench.z+bench.d/2);
  walk(p,boxes,0,30);
  assert.ok(atExit(p) && p.z < 0);
  walk(p,boxes,30,0);
  assert.ok(!atExit(p) && p.x < edge);
  walk(p,boxes,0,-40);
  assert.ok(p.z > -depth);
});

test('guest adapter needs a live invitation, world replacement and teardown release previous hooks', async () => {
  const invitation = new AbortController();
  const off = attachGarages({ snapshot:()=>null, space:()=>null, enter:()=>false });
  let calls = 0;
  const space = { guest:true };
  const stop = attachGarages({ snapshot:()=>null, space:()=>space, enter:()=>{ calls++; return true; } });
  off();
  assert.equal(await enterGuest({}),false);
  assert.equal(await enterGuest({},invitation),true);
  invitation.abort();
  assert.equal(await enterGuest({},invitation),false);
  assert.equal(calls,1);
  assert.equal(garageSpace(),space);
  assert.ok(garageOpen());
  assert.equal(hostSnapshot({}),null);
  let dt = 0;
  const release = onGarageStep(t=>{dt+=t;});
  stepGuests(.02,space);
  release();
  stepGuests(.02,space);
  assert.equal(dt,.02);
  stop();
  assert.ok(!garageOpen());
  const action = { id:'work', title:'Dílna', open:()=>true };
  const unregister = registerGarageAction(action);
  assert.deepEqual(garageActions(),[action]);
  unregister();
  assert.deepEqual(garageActions(),[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../js/worldmap.js';
import { drawPeers, drawWaypoint } from '../js/minimapchrome.js';
import { mountRoute } from '../js/worldmap/itinerary.js';

function setup() {
  const minimap = { setWaypoint(wp) { this.waypoint = wp; } };
  const cv = { width: 600, height: 400, classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({width:600, height:400, left:0, top:0}) };
  const map = Object.assign(Object.create(WorldMap.prototype), {
    cv, minimap, _dpr:1, k0:1, zoom:1, cx:0, cz:0, _px:0, _pz:0,
    _peerLabels:[], _labelCount:0, _ps:{}, _peers:[], waypoint:null, followUid:null,
  });
  const click = (x,z,button=0,moved=0) => {
    const e = {pointerId:1, button, clientX:x, clientY:z, stopPropagation(){}, preventDefault(){}};
    map._onDown(e);
    map._dragMoved = moved;
    map._onUp(e);
  };
  return { map, minimap, click };
}

const canvas = log => new Proxy({measureText: s => ({width:s.length*7})}, {
  get: (target, key) => target[key] ?? ((...args) => log.push([key, ...args])),
});

test('each map click toggles the goal, panning preserves it, right click cancels', () => {
  const {map, minimap, click} = setup();
  click(350,200);
  assert.deepEqual(map.waypoint,{x:50,z:0});
  click(410,225);
  assert.equal(minimap.waypoint,null);
  click(350,200);
  click(370,230,0,15);
  assert.deepEqual(map.waypoint,{x:50,z:0});
  click(350,200,2);
  assert.equal(map.waypoint,null);
});

test('the flag takes priority over overlapping places and players, then releases the next click', () => {
  const {map, minimap, click} = setup();
  map.zoom = 2;
  map.cx = 80;
  click(350,200);
  const shop = {x:105,z:-8};
  map.poi = {hit:(x,y)=>Math.hypot(x-350,y-184)<13 ? shop : null};
  click(350,185); // top of the flag over a shop
  assert.equal(map.waypoint,null);
  assert.equal(minimap.waypoint,null);
  click(350,184);
  assert.deepEqual(map.waypoint,shop);
  const peer = {uid:'p',x:105,z:-12};
  map._peers = [peer];
  click(350,176);
  assert.equal(map.followUid,null);
  assert.equal(minimap.waypoint,null);
  click(191,310);
  assert.deepEqual(minimap.waypoint,{x:25.5,z:55});
  map._peers = [];
  click(350,184);
  assert.deepEqual(minimap.waypoint,shop);
});

test('touch jitter is a tap, while moving away and back is still a pan', () => {
  const {map, minimap, click} = setup();
  map._clampView = () => {};
  map._dpr = map.k0 = 1.25;
  map.cv.width = 750;
  map.cv.height = 500;
  const drag = xs => {
    const e = {pointerId:6,pointerType:'touch',button:0,clientX:350,clientY:200,
      stopPropagation(){},preventDefault(){}};
    map._onDown(e);
    for (const x of xs) map._onMove({...e,clientX:x});
    map._onUp(e);
  };
  click(350,200);
  drag([375,350]);
  assert.deepEqual(minimap.waypoint,{x:50,z:0});
  drag([351,349,352,349,354,350]);
  assert.equal(minimap.waypoint,null);
  assert.equal(map.cx,0);
  click(161,226);
  assert.deepEqual(minimap.waypoint,{x:-139,z:26});
});

test('cancel is available during routing and following, even with no visible pin', t => {
  const {map, minimap} = setup();
  const buttons = [];
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = {createElement:()=>({})};
  map.body = {append:(...nodes)=>buttons.push(...nodes)};
  const update = mountRoute(map);
  const cancel = buttons.find(b=>b.title==='Zrušit cíl');
  update();
  assert.equal(cancel.hidden,true);
  map.nav = {planning:true};
  map.setWaypoint(2000,3000);
  update();
  assert.equal(cancel.hidden,false);
  cancel.onclick();
  update();
  assert.equal(cancel.hidden,true);
  assert.equal(minimap.waypoint,null);
  map.followUid = 'friend';
  const peers = [{uid:'friend',x:5000,z:100}];
  map.update(null,null,null,peers);
  update();
  assert.equal(cancel.hidden,false);
  cancel.onclick();
  map.update(null,null,null,peers);
  assert.equal(map.followUid,null);
  assert.equal(minimap.waypoint,null);
});

test('a chosen player moves with the map closed, cancellation and departure clear the target', () => {
  const {map, minimap, click} = setup();
  const a = {uid:'anna', name:'Anna', x:30, z:18};
  const b = {uid:'bob', name:'Bob', x:4, z:1};
  map.update(null,null,null,[a,b]);
  assert.equal(map.waypoint,null);
  map._peers = [a,b];
  click(330,218);
  assert.equal(map.followUid,a.uid);
  a.z += .2;
  map.update(null,null,null,[b,a]);
  assert.deepEqual(minimap.waypoint,{x:30,z:18.2});
  map._peers = [b,a];
  click(330,218);
  assert.equal(map.followUid,null);
  map.update(null,null,null,[b,a]);
  assert.equal(minimap.waypoint,null);
  map._peers = [a,b];
  click(330,218);
  map.update(null,null,null,[b]);
  assert.equal(map.followUid,null);
  assert.equal(minimap.waypoint,null);
});

test('close players have separate clickable labels even at a shared map position', () => {
  const {map, click} = setup();
  map._peers = [{uid:'a', name:'Anna', x:0, z:0}, {uid:'b', name:'Bob', x:0, z:0}];
  map._drawPeers(canvas([]),600,400,1);
  const [a,b] = map._peerLabels;
  assert.ok(Math.abs(a.y-b.y) >= a.h);
  for (const box of [a,b]) {
    click(box.x+box.w/2, box.y+box.h/2);
    assert.equal(map.followUid,box.uid);
  }
  click(300, b.y+2);
  assert.equal(map.followUid,null);
});

test('a distant player alone gets no direction arrow, a selected pin always gets one', () => {
  const T = {cx:100, cy:100, c:1, s:0, k:1}, calls = [], g = canvas(calls);
  drawPeers(g,T,95,[{x:800,z:20}],0,0,10,'12px sans-serif');
  assert.ok(!calls.some(c=>c[0]==='rotate'));
  for (const x of [18,800]) {
    calls.length=0;
    drawWaypoint(g,T,95,{x,z:0},0,0,10);
    assert.ok(calls.some(c=>c[0]==='rotate' && c[1]===0));
  }
});

test('the map distinguishes another region from a missing position, then clears both', () => {
  const {map} = setup();
  Object.assign(map, {_open:true, bs:1, stat:{}, _draw(){this._status();}});
  map.update(null,null,null,[],2,1);
  assert.match(map.stat.textContent,/v jiném regionu 1/);
  assert.match(map.stat.textContent,/čekám na polohu \(1\)/);
  map.update(null,null,null,[{uid:'a',x:3,z:2}],1,0);
  assert.match(map.stat.textContent,/1 hráč na mapě/);
  assert.doesNotMatch(map.stat.textContent,/v jiném regionu|čekám na polohu/);
});

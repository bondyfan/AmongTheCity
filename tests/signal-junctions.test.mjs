import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stubVehicles } from './flow-harness.mjs';
register(new URL('./three-alias.mjs', import.meta.url));
const { Traffic } = await import('../js/traffic.js');
const { RoadLaw, SIGNAL_BUFFER, projectEdge } = await import('../js/roadlaw.js');
const { Poles } = await import('../js/poles.js');
const wanted = await import('../js/wanted.js');

const road = (p, t='primary', extra={}) => ({p, t, w:7, d:1, ...extra});
const make = (roads, signals=[], world) => new Traffic({roads,signals}, stubVehicles(), world);
const lightTime = (e, u) => 50 - e.sig.off + (e.sigPh ? 12.5 : 0) + u;
const at = (e, s) => {
  let i = 0;
  while (e.cum[i+1] < s && i < e.pts.length-2) i++;
  const [x,z] = e.pts[i], dx = e.pts[i+1][0]-x, dz = e.pts[i+1][1]-z;
  const k = (s-e.cum[i])/(e.cum[i+1]-e.cum[i]);
  return {x:x+dx*k,z:z+dz*k,heading:Math.atan2(-dx,-dz)};
};

function hradecka() {
  const url = new URL('../public/data/regions/cz/tiles/0_-1.atc', import.meta.url);
  const data = decodeMap(gunzipSync(readFileSync(url)));
  const near = ([x,z]) => Math.hypot(x-1244,z+2770) < 120;
  const signals = data.signals.filter(near);
  assert.equal(signals.length,4);
  const traffic = make(data.roads.filter(r => r.p.some(near)),signals);
  const through = traffic.edges.filter(e => e.road.n === 'Hradecká' && e.ldz < 0);
  const start = through.find(e => projectEdge(e,1214.5,-2699.3,{}).d < 1);
  assert.ok(start && !start.sig);
  const split = start.b.out.find(e => through.includes(e));
  const entry = split.b.out.find(e => through.includes(e));
  const middle = entry.b.out.find(e => through.includes(e));
  const exit = middle.b.out.find(e => through.includes(e));
  return {traffic,start,split,entry,middle,exit};
}

test('Cihelna, Hradecká has one crossing with four approaches, no light at the fork or inside', () => {
  const {traffic:t,split,entry,middle,exit} = hradecka();
  assert.equal(t._junctions.length,1);
  const j = t._junctions[0];
  assert.equal(j.sigs.length,4);
  assert.deepEqual(t.edges.filter(e => e.sig).map(e => e.eid).sort(),j.sigs.map(s => s.edge.eid).sort());
  assert.equal(entry.sig,j);
  for (const e of [split,middle,exit,...middle.b.out]) assert.equal(e.sig,null);
  const main = j.sigs.filter(s => s.edge.road.n === 'Hradecká');
  assert.equal(main.length,2);
  t._cullSignals(1,1214.5,-2699.3);
  for (const [u,expected] of [[3,0],[11.3,1],[15,2],[25,0]]) {
    const time = lightTime(entry,u);
    t._tickSignals(time);
    for (const s of j.sigs) {
      const e = s.edge;
      assert.equal(s._st,t.lightOf(e,time));
      assert.equal(t._sigBatch.mesh.geometry.attributes.sigState.array[s._slot],s._st);
      assert.equal(s._st,main.includes(s) ? expected : expected === 2 ? 0 : 2);
      assert.ok(Math.abs(projectEdge(e,s.x,s.z,{}).s - e.sigStop - SIGNAL_BUFFER) < .001);
      // Pedestrians have a clearance interval at both phase boundaries.
      assert.equal(t.walkWait(s.x,s.z,e.ldx,e.ldz,time) === 0,s._st === 2 && (u===3 || u===15));
    }
  }
});

test('actual Hradecká route with a witness, including a change to red while clearing the crossing', () => {
  const {traffic:t,start,split,entry,middle,exit} = hradecka();
  assert.ok(entry.sig);
  t.patrols.add({x:1244,z:-2770});
  for (const [u,stars] of [[5,0],[11.5,0],[16,1]]) {
    wanted.reset();
    const law = new RoadLaw({traffic:t,wanted});
    const car = {speed:10};
    for (const e of [start,split,entry,middle,exit]) {
      for (let s = e===start ? projectEdge(start,1214.5,-2699.3,{}).s : 0; s < e.len; s+=.5) {
        Object.assign(car,at(e,s));
        t._wt = lightTime(entry,e===middle || e===exit || (e===entry && s>entry.sigStop+4) ? 16 : u);
        law.update(.05,car);
      }
    }
    assert.equal(wanted.stars(),stars);
    if (stars) assert.equal(wanted.lastCrime(),'jízda na červenou');
  }
  wanted.reset();
});

test('independent intersections 22 m apart retain separate controls, including a witnessed second red', () => {
  const t = make([road([[-70,0],[0,0],[22,0],[90,0]]),
    ...[0,22].map(x => road([[x,-60],[x,0],[x,60]],'secondary'))],[[0,0],[22,0]]);
  const [first,second] = t.edges.filter(e => e.ldx>.9 && e.sig);
  assert.equal(t._junctions.length,2);
  assert.notEqual(first.sig,second.sig);
  t.patrols.add({x:10,z:5});
  const law = new RoadLaw({traffic:t,wanted});
  wanted.reset();
  const car = {speed:10};
  for (let x=-40; x<=24; x++) {
    t._wt = x<0 ? lightTime(first,3) : lightTime(second,17);
    Object.assign(car,{x,z:0,heading:-Math.PI/2});
    law.update(.1,car);
    if (x<=0) assert.equal(wanted.stars(),0);
  }
  assert.equal(wanted.stars(),1);
  wanted.reset();
});

test('a seam between carriageways cannot create a second light inside a divided intersection', () => {
  const t = make([road([[-60,0],[0,0],[11,0]]),road([[11,0],[22,0],[90,0]]),
    road([[11,0],[11,35]],'service',{w:3}),
    road([[0,-60],[0,0],[0,60]],'secondary',{ow:1}),
    road([[22,60],[22,0],[22,-60]],'secondary',{ow:1})],[[0,0],[22,0]]);
  assert.equal(t._junctions.length,1);
  assert.equal(t._junctions[0].sigs.length,4);
  assert.ok(t.edges.every(e=>e.len>22 || !e.sig));
});

test('only the two offset halves of the same cross street use one cycle', () => {
  for (const name of ['Šumavská','Jiná']) {
    const t = make([road([[-70,0],[0,0],[15,0],[90,0]]),
      road([[0,-65],[0,0]],'tertiary',{n:'Šumavská'}),
      road([[15,0],[15,60]],'residential',{n:name})],[[0,0],[15,0]]);
    assert.equal(t._junctions.length,name==='Šumavská'?1:2);
    if (name==='Šumavská') assert.equal(t._junctions[0].sigs.length,4);
  }
});

test('a late lane change inside a cleared junction cannot charge a second approach, but returning can', () => {
  const j = {x:0,z:0,radius:30};
  const signals = [[[-50,0],[-10,0]],[[-10,0],[10,0]]].map(pts=>({
    road:{w:7},pts,sig:j,sigStop:pts[1][0]-pts[0][0]-7,speed:14,
  }));
  const traffic = {
    patrols:new Set([{x:0,z:5}]),
    lightOf:e=>e===signals[0] ? 0 : 2,
    edgesNear(x,z,visit) { signals.forEach(visit); },
  };
  const law = new RoadLaw({traffic,wanted});
  const car = {z:0,speed:10,heading:-Math.PI/2};
  const step = x => { car.x=x; law.update(.12,car); };
  wanted.reset();
  for (let x=-40;x<10;x++) step(x);
  assert.equal(wanted.stars(),0);
  step(40);
  for (let x=-9;x<10;x++) step(x);
  assert.equal(wanted.stars(),1);
  wanted.reset();
});

test('a standalone crossing split between two ways is one stop per direction, even after streaming', () => {
  const roads = [road([[-60,0],[0,0]]),road([[0,0],[60,0]])];
  const t = make(roads,[[-5,0]]);
  t.addTile({signals:[[5,0]]});
  assert.equal(t._junctions.length,1);
  const controlled = t.edges.filter(e=>e.sig);
  assert.equal(controlled.length,2);
  assert.equal(controlled[0].sigPh,controlled[1].sigPh);
  assert.equal(controlled[0].ldx,-controlled[1].ldx);
});

test('a remote bend does not give a two-way pedestrian crossing opposite greens', () => {
  const t = make([road([[-60,0],[40,0],[40,60]])],[[0,0]]);
  const [a,b] = t.edges;
  assert.ok(a.sig && a.sig === b.sig);
  assert.equal(a.sigPh,b.sigPh);
  assert.equal(t.lightOf(a,0),t.lightOf(b,0));
});

test('skewed roads straddling a compass boundary, repeated map points, unrelated service road', () => {
  const t = make([road([[-80,-77],[0,0],[77,80]]),road([[80,-95],[0,0],[-80,95]],'secondary'),
    road([[-52,-32],[-22,-2]],'service')], [[0,0],[-10,-9.6],[-15,-14.5],[-10,-9.6]]);
  assert.equal(t._junctions.length,1);
  const j = t._junctions[0];
  assert.equal(j.sigs.length,4);
  for (const e of t.edges) {
    if (e.road.t==='service' || e.a.x===0) assert.equal(e.sig,null);
    else assert.equal(e.sigPh === j.sigs[0].b,e.road === j.sigs[0].edge.road);
  }
});

test('duplicate inbound ways share the mast and both remain controlled', () => {
  const approach = () => road([[-60,0],[0,0]],'primary',{ow:1});
  const t = make([approach(),approach(),road([[0,0],[60,0]]),road([[0,-60],[0,0],[0,60]])],[[0,0]]);
  const inbound = t.edges.filter(e=>e.a.x===-60);
  assert.equal(inbound.length,2);
  assert.equal(t._junctions[0].sigs.length,4);
  assert.ok(inbound[0].sigPole);
  assert.equal(inbound[0].sigPole,inbound[1].sigPole);
  assert.equal(inbound[0].sigStop,inbound[1].sigStop);
});

test('a width change between the surveyed line and the junction does not create another stop', () => {
  const t = make([road([[-70,0],[-14,0]]),road([[-14,0],[0,0],[70,0]],'primary',{w:9}),
    road([[0,-60],[0,0],[0,60]])],[[-18,0]]);
  const incoming = t.edges.filter(e=>e.ldx>.9 && e.sig);
  assert.equal(incoming.length,1);
  assert.equal(incoming[0].sigPole.x,-18);
  assert.equal(t._junctions.length,1);
  assert.equal(t._junctions[0].sigs.length,4);
});

test('nominal drivers wait at a polyline vertex and restart when the displayed light changes', () => {
  const t = make([road([[-70,0],[-15,0],[0,0],[70,0]]),road([[0,-60],[0,0],[0,60]])]);
  const e = t.edges.find(e => e.sig && e.ldx>.9);
  assert.equal(e.sigStop,e.cum[1]);
  for (const u of [2,15]) {
    const time = lightTime(e,u);
    const p = {route:[{e,base:0,turnIn:0,turnOut:0}],routeM:e.len,routeEnd:e.len,
      ni:0,nseg:0,nt:time,na:e.sigStop-2,vMax:10,nvOut:8,nwait:0};
    t._nomTo(p,time+1);
    if (u===2) assert.equal(p.nwait,0);
    else {
      assert.equal(p.na,e.sigStop);
      assert.ok(p.nwait>0);
      assert.equal(t.lightOf(e,p.nt),2);
      const depart = p.nt+p.nwait;
      assert.equal(t.lightOf(e,depart+.01),0);
      t._nomTo(p,depart+1);
      assert.equal(p.nwait,0);
    }
  }
});

test('a late surveyed approach replaces synthesis, survives redelivery and leaves no stale collision', () => {
  const poles = new Poles(null);
  const roads = [road([[-70,0],[0,0],[70,0]]),road([[0,-60],[0,0],[0,60]])];
  const signals = [[-22,0],[-17,0],[-22,0]];
  const t = make(roads,[],{poles});
  const before = t._junctions[0].sigs.find(s => s.edge.ldx>.9).mesh.position;
  t.addTile({signals});
  assert.equal(poles.near(before.x,before.z,1).length,0);
  const j = t._junctions[0];
  t.addTile({roads,signals});
  assert.equal(t._junctions[0],j);
  assert.equal(j.sigs.length,4);
  assert.equal(poles.near(0,0,50).length,4);
  const snapshot = tr => tr._junctions.map(j => [j.x,j.z,j.off,...j.sigs.map(s => [s.x,s.z,s.b,s.edge.sigStop])]);
  const other = make([],signals.slice().reverse());
  other.addTile({roads:roads.map(({p})=>road(p)).reverse()});
  assert.deepEqual(snapshot(t),snapshot(other));
  t.releaseTile({roads,signals,rect:[-100,-100,100,100]});
  assert.equal(t._junctions.length,0);
  assert.equal(poles.near(0,0,50).length,0);
  assert.equal(t._sigBatch.groups.size,0);
});

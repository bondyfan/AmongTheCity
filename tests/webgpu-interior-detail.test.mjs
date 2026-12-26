import test from 'node:test';
import assert from 'node:assert/strict';
import { interior } from '../js/webgpu/interior.js';

// These scalar WGSL bodies also run as JS with the built-ins below.
// Exercise the actual equations without duplicating them or needing a GPU.
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const builtins={
  clamp,abs:Math.abs,min:Math.min,max:Math.max,
  step:(edge,x)=>Number(x>=edge),
  smoothstep(a,b,x) {
    const t=clamp((x-a)/(b-a),0,1);
    return t*t*(3-2*t);
  },
};
function scalar(name,scope={}) {
  const source=interior.split('fn '+name+'(')[1];
  const params=source.slice(0,source.indexOf(')')).split(',').map(p=>p.split(':')[0]);
  const body=source.slice(source.indexOf('{')+1,source.indexOf('}'));
  const env={...builtins,...scope};
  return new Function(...Object.keys(env),...params,body).bind(null,...Object.values(env));
}

// Sloping windscreen, tapered sides and a fascia 27 cm behind the cowl.
const frame={
  screen:{x:.03,y:.53,z:-1,w:1},
  trim:{x:.8,y:.3,z:.18,w:.95},
  sill:{x:0,w:-.73},
};
const cabPaneEdge=scalar('cabPaneEdge');
const openPane=scalar('openPane',{frame,cabPaneEdge});
const cabinGlint=scalar('cabinGlint');

function through(p,x,y,z) {
  const r=Math.hypot(x-p.x,y-p.y,z-p.z);
  return openPane(p,{x:(x-p.x)/r,y:(y-p.y)/r,z:(z-p.z)/r},Math.sign(x));
}

test('cabin apertures pass front and side lamps but block the roof and both pillars',()=>{
  const p={x:0,y:0,z:0};
  assert.equal(through(p,0,.28,-.75),1);
  assert.equal(through(p,0,1,0),0);
  for (const side of [-1,1]) {
    const x=side*.725;
    assert.equal(through(p,x,.28,-.75),0);
    assert.equal(through(p,x,.28,-.3),1);
    assert.equal(through(p,x,.28,.18),0);
    assert.equal(through(p,x,.28,.5),1);
  }
});

test('the same patch of glass lights the dash top and grip but not the recess below',()=>{
  const front=(y,z)=>through({x:0,y,z},0,.18,-.85);
  assert.equal(front(-.002,-.70),1);
  assert.equal(front(-.11,-.70),0);
  assert.equal(front(-.11,-.51),1);
});

test('the penumbra widens away from the glass and stays bounded at grazing angles',()=>{
  assert.equal(cabPaneEdge(-.01,.05,1),0);
  const soft=cabPaneEdge(-.01,1,1);
  assert.ok(soft>0 && soft<.5);
  assert.equal(cabPaneEdge(-.056,10,1),0);
  assert.equal(cabPaneEdge(.1,-1,1),0);
  assert.equal(cabPaneEdge(.1,1,0),0);
});

test('a broad highlight falls off more slowly without increasing its peak',()=>{
  assert.ok(cabinGlint(.94,.12)>cabinGlint(.94,.02));
  for (const width of [.012,.02,.12,.34]) {
    assert.equal(cabinGlint(1.00001,width),1);
    assert.ok(cabinGlint(-1,width)<cabinGlint(0,width));
    assert.ok(cabinGlint(0,width)<cabinGlint(.94,width));
  }
});

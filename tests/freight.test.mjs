import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';
import { packLook } from '../js/carlook.js';
import { townKind, trailerType } from '../js/traffic-models.js';
import { CENTRE_BASE } from '../js/traffic-centres.js';
import { mwKind, HEAVY_LIM, CL_HEAVY } from '../js/mwtraffic.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Traffic } = await import('../js/traffic.js');

test('through roads carry progressively fewer semis and local streets keep their fleet', () => {
  function count(sample) {
    let n=0;
    for (let i=0;i<1000;i++) if (sample((i+.5)/1000)==='semi') n++;
    return n;
  }
  function road(t,v,w=9,len=170,rb=false) {
    const speed=v/3.6;
    const edge={road:{t,w,rb},len,speed};
    return count(business=>townKind(speed,.2,business,.68,true,edge));
  }
  assert.equal(count(mwKind),210);
  assert.equal(road('trunk',110),150);
  assert.equal(road('primary',90),60);
  assert.equal(road('secondary',70),25);
  assert.equal(road('primary',50),10);
  for (const t of ['residential','service','unclassified','primary_link','motorway_link','tertiary'])
    assert.equal(road(t,70),0,t);
  assert.equal(road('primary',30),0);
  assert.equal(road('primary',90,5.5),0);
  assert.equal(road('primary',90,9,20),0);
  assert.equal(road('primary',90,9,95,true),0);
});

test('load depends only on the saved variant, independent of wear and paint finish', () => {
  for (let i=0;i<8;i++) {
    const type=i<5?'curtain':i<7?'tanker':'carrier';
    for (let bits=0;bits<32;bits++)
      assert.equal(trailerType(packLook(bits&3,bits>>2,i,bits&16)),type);
  }
  assert.equal(trailerType(undefined),'curtain');
});

function scene(reverse=false) {
  function way(t,w,v,a,b) { return {t,w,v,d:1,p:[a,b]}; }
  const roads=[
    way('trunk',10,110,[-1000,0],[0,0]), way('trunk',10,110,[0,0],[240,0]),
    way('primary',9,50,[240,0],[1500,0]), way('residential',6,50,[240,0],[240,1200]),
  ];
  const t = new Traffic({roads:reverse?roads.reverse():roads,signals:[]},stubVehicles());
  const e = t.edges.find(e=>e.a.x===0 && e.b.x===240);
  const c = {ci:0,cj:0,edges:[e],_entry:e};
  function trip(seed,k=0,police=0) {
    t._birth('0,0/'+k,c,k,seed,3,100,100,police);
    return t._pool.get('0,0/'+k);
  }
  return {t,e,trip};
}

test('reconstructed expressway trips keep their load, speed limiter and main route', () => {
  const a=scene(), b=scene(true);
  const types=new Set();
  for(let i=0;i<400;i++){
    const p=a.trip(i), q=b.trip(i);
    assert.equal(p.kind,q.kind);
    if(p.kind!=='semi') continue;
    assert.equal(p.mwc,CL_HEAVY);
    assert.equal(p.vMax,q.vMax);
    assert.ok(p.vMax<=HEAVY_LIM && p.vMax>70/3.6);
    assert.equal(p.route[1].e.road.t,'primary');
    assert.equal(q.route[1].e.eid,p.route[1].e.eid);
    assert.ok(a.t._desire(p,p.route[1].e)<=50/3.6);
    for(const [t,trip] of [[a.t,p],[b.t,q]]) {
      t._attach(trip,100,t._nomPose(trip,100));
      assert.equal(trip.car.len,16.5);
      assert.equal(trip.body.wid,2.55);
    }
    assert.equal(p.car.look,q.car.look);
    types.add(trailerType(p.car.look));
    a.t._detach(p);
    b.t._detach(q);
    assert.notEqual(a.trip(i,CENTRE_BASE).kind,'semi');
    assert.notEqual(a.trip(i,0,1).kind,'semi');
  }
  assert.deepEqual(types,new Set(['curtain','tanker','carrier']));
});

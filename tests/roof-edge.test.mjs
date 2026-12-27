import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlan } from '../js/interiors.js';
import { shellPieces } from '../js/pieces.js';
import { PARAPET_H } from '../js/typology.js';
import { pointInPolygon, distPointToSegment } from '../js/geo.js';

// The two adjoining residential wings by the court in Pardubice. Their
// longest walls are nearly parallel, but their ends differ by up to 20 cm.
const wings = [
  [[528.7,-135.6],[524.9,-135.7],[516.3,-135.8],[516.4,-145.1],
    [516.9,-174.5],[517.5,-208.8],[530.1,-208.6],[528.7,-135.7]],
  [[524.7,-123.3],[524.9,-135.7],[528.7,-135.6],[528.7,-135.7],
    [543.3,-135.4],[543.2,-123],[533.9,-123.1]],
];

function shell(o, extra={}) {
  const plan=buildingPlan({o,h:16.7,lv:5,t:'residential',r:'flat',_id:42,...extra},[],[],220);
  const pieces=shellPieces(plan);
  return {plan,deck:pieces.filter(p=>p.kind==='roof'),rim:pieces.filter(p=>p.kind==='ext' && p.y>plan.top)};
}

test('roof deck stays behind the facade but reaches inside the parapet on rotated blocks', () => {
  for (const ring of [...wings, wings[0].toReversed(), [[0,0],[12,0],[12,48],[0,48]]]) {
    const {plan,deck,rim}=shell(ring);
    assert.ok(deck.length && rim.length);
    const {fr}=plan;
    for (const p of deck) {
      assert.ok(Math.abs(p.y+p.hy-plan.top)<1e-6);
      for (const du of [-p.hx,p.hx]) for (const dv of [-p.hz,p.hz]) {
        const x=p.x+fr.ux*du+fr.vx*dv, z=p.z+fr.uz*du+fr.vz*dv;
        assert.ok(pointInPolygon(x,z,ring),'a deck tile pokes through the facade');
        for (let i=0;i<ring.length;i++) {
          const d=distPointToSegment(x,z,...ring[i],...ring[(i+1)%ring.length]);
          assert.ok(d>.01,'deck and wall share a face');
        }
      }
    }
    const area=deck.reduce((a,p)=>a+4*p.hx*p.hz,0);
    const thickness=rim[0].hz*2;
    assert.ok(area>=4*(fr.hu-thickness)*(fr.hv-thickness),'gap inside the parapet');
    for (const p of rim) {
      assert.ok(p.y-p.hy<plan.top,'parapet floats above deck');
      assert.ok(Math.abs(p.y+p.hy-plan.top-PARAPET_H)<1e-6);
    }
  }
});

test('a gable and a recessed courtyard keep their original outer deck boundary', () => {
  const house=shell([[0,0],[12,0],[12,24],[0,24]],{t:'house',r:'gabled',h:7,lv:2,rl:1});
  assert.notEqual(house.plan.roof.shape,'flat');
  const court=shell([[0,0],[32,0],[32,15],[22,15],[22,10],[10,10],[10,15],[0,15]]);
  assert.ok(court.rim.length);
  for (const {plan:{fr},deck} of [house,court]) {
    const extent=Math.max(...deck.map(p=>Math.abs((p.x-fr.cx)*fr.ux+(p.z-fr.cz)*fr.uz)+p.hx));
    assert.ok(Math.abs(extent-fr.hu)<1e-6);
  }
});

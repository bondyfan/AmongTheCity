import { at } from '../propkit.js';
import { standSite } from './stand/site.js';
import { timber } from './stand/timber.js';
import { hide } from './stand/hide.js';

const RIGHT = [1,0,0], FRONT = [0,0,1];

function tower(kit, a, b, feet, rnd) {
  const { box, beam, plank, frame, stain } = kit;
  for (const [index, { foot, head }] of feet.entries()) {
    // The part next to damp soil is tarred. Cut on the same axis as the leg.
    const length = .45 + .18*rnd(38+index);
    const join = foot.map((v, i) => v + (head[i]-v) * length / (head[1]-foot[1]));
    beam(foot, join, .145, .145, RIGHT, stain);
    beam(join, head, .145, .145, RIGHT, frame);
  }
  // Tie to the actual tapered frame, even when one pair of legs is longer.
  const tie = (i, t, offset) => {
    const { foot, head } = feet[i];
    return foot.map((v, j) => v + t*(head[j]-v) + offset[j]);
  };
  for (const side of [-1, 1]) {
    const i = side < 0 ? 0 : 2;
    for (const face of [-1, 1]) {
      const start = face < 0 ? i : i+1, end = face < 0 ? i+1 : i;
      const off = [face*.086, 0, 0];
      beam(tie(start,.2,off), tie(end,.92,off), .112,.036,RIGHT,plank(2+i+face,.82));
    }
    const j = side < 0 ? 0 : 1, off = [0, 0, side*.085];
    beam(tie(j,.18,off), tie(j+2,.9,off), .12,.04,FRONT,plank(6+j,.78));
    box(side*a,-.234,0, .158,.18,2*b+.21, frame);
    box(0,-.213,side*b, 2*a-.14,.158,.09, plank(8+i,.7));
  }
  const depth = 2*b+.24, n = Math.round(depth/.18);
  for (let i=0; i<n; i++) {
    box(0,-.055,depth*((i+.5)/n-.5), 2*a+.25+rnd(25+i)*.03,.055,depth/n-.014, plank(10+i));
  }
}

function ladder({ beam, plank, frame }, rails) {
  for (const { foot, head } of rails) beam(foot, head, .104,.072, RIGHT, frame);
  const height = -Math.max(...rails.map(r => r.foot[1])) - .16;
  const count = Math.round(height/.29);
  for (let i=1; i<count; i++) {
    const y = -height*i/count;
    // On a cross slope the stiles have different lengths. Both ends of
    // each rung meet their stile at exactly the same height.
    const ends = rails.map(({ foot, head }) => [
      head[0], y, head[2]+(foot[2]-head[2])*(y-head[1])/(foot[1]-head[1])-.052,
    ]);
    beam(ends[0], ends[1], .067,.075, FRONT, plank(20+i,.94));
  }
}

export function draw(sink, x, y, z, h, col, deco, rnd, plaza, f, cell, terrain) {
  const site = standSite(f, cell ?? {}, x, z, h, rnd);
  if (!site) return;
  const { x: px, z: pz, h: yaw } = site;
  const ground = (u, v) => {
    const [gx, gz] = at(px, pz, yaw, u, v);
    return terrain?.heightAt(gx, gz) ?? y;
  };
  // Rail seat, windbreak, open lean-to or a boarded kazatelna.
  const metres = value => parseFloat(String(value).replace(',', '.'));
  const height = metres(f?.meta?.height);
  const choice = f?.meta?.building === 'cabin' ? 1 : height < 3.9 ? rnd(0)*.4 : rnd(0);
  const style = choice < .22 ? 0 : choice < .4 ? 1 : choice < .69 ? 2 : 3;
  const width = metres(f?.meta?.width);
  const a = width >= 1.48 && width <= 1.8 ? (width-.26)/2 : .615 + style*.032 + rnd(1)*.05;
  const b = .51 + style*.039 + rnd(2)*.036;
  const access = (rnd(3) < .5 ? -1 : 1) * (a-.35);
  const feet = [], rails = [];
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      const u = side*(a+.28), v = face*(b+.27);
      feet.push({ foot:[u, ground(u,v), v], head:[side*a, -.11, face*b] });
    }
    const u = access + side*.233, v = -b-.92;
    rails.push({ foot:[u, ground(u,v), v], head:[u, -.04, -b-.15] });
  }
  const supports = feet.concat(rails);
  const levels = supports.map(s => s.foot[1]);
  const high = Math.max(...levels), low = Math.min(...levels);
  if (!Number.isFinite(high-low) || high-low > 2.5) return;
  const suggested = height - [1.055, 1.055, 2.07, 2.17][style];
  const rise = height > 0 ? Math.max(1.55,Math.min(4.7,suggested)) : 2.25+style*.21+rnd(5)*.81;
  const center = px === x && pz === z ? y : ground(0,0);
  const deck = Math.max(center+rise, high+1.55);
  if (!Number.isFinite(deck) || deck-low > 6) return;
  for (const { foot } of supports) foot[1] -= deck+.16;

  const kit = timber(sink, px, deck, pz, yaw, col, rnd);
  tower(kit, a, b, feet, rnd);
  ladder(kit, rails);
  hide(kit, a, b, access, style, col, rnd);
}

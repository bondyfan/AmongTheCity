import { box, drum, part } from '../propkit.js';
import { SURF } from '../surfaces.js';
import { site } from './guidepost/site.js';
import { labelLines, lettering } from './guidepost/lettering.js';

const TRAIL_COLOURS = [0xc52921, 0x1261b8, 0x188342, 0xf6b700];

// Coordinates in the sign's plane, right and up, then depth towards the reader.
function frame(x, y, z, h) {
  const c = Math.cos(h), s = Math.sin(h);
  return (u, t, v) => [x + c*u + s*v, y + t, z - s*u + c*v];
}

function mast(sink, p, top, col, rnd, plaza, meta) {
  const { x, y, z, h } = p;
  const material = meta?.material;
  const wood = material === 'wood' || (!material && !plaza && rnd(0) < .3);
  const stone = material === 'concrete' || material === 'stone';
  const boot = col(0x39413e), zinc = col(0x929994);
  drum(sink, x, z, y-.16, y+.075, .139, .116, 8, ...col(0x989588));
  drum(sink, x, z, y+.075, y+.31, .092, .089, 8, ...boot);
  drum(sink, x, z, y+.29, y+.334, .099, .099, 8, ...zinc);
  if (wood || stone) {
    const colour = stone ? 0x918c7e : rnd(1)<.5 ? 0x92663d : 0x79502f;
    box(sink, x, y+.32, z, .104, top-y-.32, .104, h, ...col(colour));
  } else {
    const paint = rnd(1)<.5 ? 0x275547 : 0x355345;
    drum(sink, x, z, y+.32, top, .061, .054, 9, ...col(paint), 0);
  }
}

// Folded sheet hood, including the underside seen from the walking camera.
function hood(sink, p, y, col, rnd, half) {
  const { x, z, h } = p;
  const P = frame(x, y, z, h);
  const red = col(rnd(2) < .75 ? 0xa53520 : 0x813422);
  const w = half+.043;
  const a = P(-w,0,.273), b = P(w,0,.273), c = P(w,0,-.183), d = P(-w,0,-.183);
  const l = P(-.226,.114,.045), r = P(.226,.114,.045);
  sink.quad(...a,...b,...r,...l,...red);
  sink.tri(...b,...c,...r,...red);
  sink.quad(...c,...d,...l,...r,...red);
  sink.tri(...d,...a,...l,...red);
  part(sink,x,y-.029,z,h,0,.045,2*w,.029,.456,...col(0x582e24),true);
}

// A horizontal stroke needs to move by at least one Float32 step on
// either world axis. The other axis can be much coarser on distant tiles.
const spacing = n => 2 ** (Math.floor(Math.log2(Math.abs(n)+1))-23);

function plaque(sink, p, y, col, meta, ink, enamel, lift) {
  const { x, z, h } = p, P = frame(x, y, z, h);
  const pitch = 1.01*Math.min(spacing(x)/Math.abs(Math.cos(h)), spacing(z)/Math.abs(Math.sin(h)));
  const lines = labelLines(meta, pitch);
  const half = Math.max(.36, ...lines.map(l => l.width*pitch/2 + .065));
  const steel = col(0x576057);
  part(sink,x,y-.045,z,h,0,.044,.27,.09,.078,...steel,true);
  part(sink,x,y-.146,z,h,0,.102,2*half,.292,.044,...ink,true);
  function rect(a,b,c,d,colour = ink, v = .124 + 2*lift) {
    if (c-a < pitch) { a = (a+c-pitch)/2; c = a+pitch; }
    sink.quad(...P(a,b,v),...P(c,b,v),...P(c,d,v),...P(a,d,v),...colour);
  }
  rect(.016-half,-.133,half-.016,.133,enamel,.124+lift);
  lettering(rect, lines, pitch);
  for (const u of [.04-half,half-.04]) rect(u-.01,-.01,u+.01,.01,steel);

  // The point layer supplies no colour-to-branch relation. Show a key
  // on the location plate, never a made-up trail colour on an arrow.
  const white = col(0xffffff);
  for (let i=0; i<TRAIL_COLOURS.length; i++) {
    const u = (i-1.5)*.09;
    rect(u-.035,-.12,u+.035,-.099,white);
    rect(u-.035,-.099,u+.035,-.077,col(TRAIL_COLOURS[i]));
    rect(u-.035,-.077,u+.035,-.056,white);
  }
  return half;
}

// A pressed blade with a dark return, enamel on both sides and an inlaid
// point. The hiker faces the tip when viewed from either side of the path.
function arrow(sink, p, y, yaw, ink, enamel, steel, lift) {
  const P = frame(p.x,y,p.z,yaw);
  drum(sink,p.x,p.z,y-.04,y+.04,.082,.082,8,...steel,2);
  const profile = [[.057,-.08],[.56,-.08],[.66,0],[.56,.08],[.057,.08]];
  const front = profile.map(([u,t]) => P(u,t,.018));
  const back = profile.map(([u,t]) => P(u,t,-.018));
  for (let i=0; i<5; i++) {
    const j = (i+1)%5;
    sink.quad(...back[i],...back[j],...front[j],...front[i],...ink);
  }
  for (const side of [1,-1]) {
    const [a,b,c,d,e] = side > 0 ? front : back;
    if (side > 0) {
      sink.quad(...a,...b,...d,...e,...enamel);
      sink.tri(...b,...c,...d,...ink);
    } else {
      sink.quad(...e,...d,...b,...a,...enamel);
      sink.tri(...d,...c,...b,...ink);
    }
    // Slanted strips in the vertical plane. The two shorter ones bolt
    // the blade to the collar, the last narrow strip is a walking stick.
    const strip = (u,b,w,t,lean=0,colour=ink) => {
      const v = side*(.018+lift), d = side*w/2;
      sink.quad(...P(u-d,b,v), ...P(u+d,b,v), ...P(u+lean+d,t,v), ...P(u+lean-d,t,v), ...colour);
    };
    for (const t of [-.04,.04]) strip(.106,t-.01,.02,t+.01,0,steel);
    strip(.208,.032,.024,.056);
    strip(.189,-.011,.023,.03,.013);
    strip(.166,-.054,.018,-.008,.022);
    strip(.217,-.054,.018,-.008,-.027);
    strip(.172,.002,.018,.03,.008);
    strip(.23,-.001,.041,.013,-.009);
    strip(.248,-.054,.019,.026,-.008);
    strip(.39,-.009,.187,.009);
    strip(.493,-.044,.033,0,.052);
    strip(.545,0,.033,.044,-.052);
  }
}

export function draw(sink, x, y, z, h, col, deco, rnd, plaza, f, cell, terrain) {
  const p = site(x,y,z,h,f,cell,terrain);
  if (!p) return;
  const ink = col(0x193834), steel = col(0x747c78);
  const enamel = col(rnd(3) < .5 ? 0xfff8de : 0xf4efd9);
  // Absolute positions hit a Float32 buffer before the chunk is rebased.
  // Give the ink enough separation even at the eastern edge of the map.
  const lift = Math.max(.002, 1.4*spacing(p.x), 1.4*spacing(p.z));
  // On a cross slope the low blade may overhang the uphill path.
  let base = p.y;
  for (const yaw of p.arms) {
    const under = terrain?.heightAt?.(p.x+.66*Math.cos(yaw), p.z-.66*Math.sin(yaw));
    if (Number.isFinite(under)) base = Math.max(base, Math.min(under, p.y+.5));
  }
  const bottom = base + 2.08 + rnd(4)*.06;
  const label = bottom + p.arms.length*.19 + .15;
  const top = label + .21;
  sink.at(SURF.concrete);
  mast(sink,p,top,col,rnd,plaza,f?.meta);
  sink.at(SURF.paint);
  const half = plaque(sink,p,label,col,f?.meta,ink,enamel,lift);
  hood(sink,p,top,col,rnd,half);
  p.arms.forEach((yaw,i) => arrow(sink,p,bottom+.08+i*.19,yaw,ink,enamel,steel,lift));
  sink.at(SURF.concrete);
}

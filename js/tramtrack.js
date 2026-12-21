// Prague's embedded track. All surfaces go into the existing ground batch.
// Stations, mitres, absolute heights and mast anchors come from railWay.
import { Color } from 'three';
import { chunkKey, distPointToSegment } from './geo.js';
import { inPrague, oldTownK } from './praguezone.js';
import { SURF } from './surfaces.js';
import { bar, drum } from './propkit.js';
import { TRACK_HALF as H, RUNNING_Y, WIRE_H } from './trambody.js';

const color = new Color();
const STONE = [SURF.cobble, 0x90897f], SLAB = [SURF.concrete, 0x827f78];
const TAR = [SURF.asphalt, 0x605e5a], PAVERS = [SURF.pavers, 0x887e72];

// The tile has no infill tag on the rails. Prefer the mapped street running
// along them, skipping transverse streets even in the middle of a crossing.
function surface(cell, x, z, nx, nz, bridge) {
  let nearest = Infinity, tag;
  for (const road of cell?.roads ?? []) {
    if (!road.s || (!road.d && road.t !== 'pedestrian') || !!road.br !== bridge) continue;
    const reach = (road.w ?? 5) / 2 + 0.6;
    for (let i = 1; i < road.p.length; i++) {
      const [a,b] = road.p[i-1], [c,d] = road.p[i];
      if (x < Math.min(a,c)-reach || x > Math.max(a,c)+reach ||
          z < Math.min(b,d)-reach || z > Math.max(b,d)+reach) continue;
      if (Math.abs((c-a)*nx + (d-b)*nz) > 0.55 * Math.hypot(c-a,d-b)) continue;
      const r = distPointToSegment(x,z,a,b,c,d);
      if (r <= reach && r < nearest) { nearest = r; tag = road.s; }
    }
  }
  if (tag === 'cobble') return STONE;
  if (tag === 'paving') return PAVERS;
  if (tag === 'asphalt') return TAR;
  if (!tag && !bridge && oldTownK(x,z) > .5) return STONE;
  return SLAB;
}

// The common approach owns the turnout fittings. At a through joint average
// the two normals with the same mitre both ways, including reversed OSM ways.
function joint(f, fr, cell, i) {
  const [x,z] = fr.q[i], n = fr.per[i], dir = i ? -1 : 1;
  let sx = 0, sz = 0, count = 0, back = 0;
  for (const r of cell?.rails ?? []) {
    if (r === f || r.t !== 'tram' || !(r.p?.length > 1)) continue;
    for (const j of [0,r.p.length-1]) {
      if (r.p[j][0] !== x || r.p[j][1] !== z) continue;
      const [a,b] = r.p[j ? j-1 : 1], l = Math.hypot(a-x,b-z);
      if (l < .01) continue;
      // normal of the other run pointing back into this node
      const u = dir*(z-b)/l, v = dir*(a-x)/l;
      count++;
      if (n[0]*u+n[1]*v < .65) continue;
      back++; sx += u; sz += v;
    }
  }
  if (back === 1 && count === 1) {
    const k = 1/(1+sx*n[0]+sz*n[1]);
    fr.per[i] = [(n[0]+sx)*k,(n[1]+sz)*k];
  }
  return count >= 2 && back === count;
}

// Positions on a drawn chord, including its varying perpendicular. In particular
// the inspection plates and switch blades follow the grade instead of floating.
function patch(sink, fr, g, base, i, start, end, a, b, c, d, h, hex) {
  const L = fr.along[i+1]-fr.along[i];
  const point = (s,o) => {
    const t = (s-fr.along[i])/L;
    const axis = j => (fr.q[i][j]+o*fr.per[i][j])*(1-t)+(fr.q[i+1][j]+o*fr.per[i+1][j])*t;
    return [axis(0),base+g[i]*(1-t)+g[i+1]*t+h,axis(1)];
  };
  color.setHex(hex);
  sink.at(SURF.paint);
  sink.quad(...point(start,a),...point(end,c),...point(end,d),...point(start,b),color.r,color.g,color.b);
}

function fittings(sink,fr,g,base,i,reverse) {
  const lo = fr.along[i], hi = fr.along[i+1], length = fr.len;
  function plate(s,t,a,b,h,hex,c=a,d=b) {
    const start = reverse ? length-t : s, end = reverse ? length-s : t;
    if (lo >= end || hi <= start) return;
    const l = Math.max(start,lo), r = Math.min(end,hi);
    const u = (v) => ((reverse ? length-v : v)-s)/(t-s);
    patch(sink,fr,g,base,i,l,r,a+(c-a)*u(l),b+(d-b)*u(l),a+(c-a)*u(r),b+(d-b)*u(r),h,hex);
  }
  for (const sign of [-1,1]) {
    const x = sign*H, a = x-sign*.093, b = x-sign*.20;
    plate(.04,3.8,a-.033,a+.033,.009,0x35312d,b-.039,b+.039);
    plate(.04,3.8,a-.006,a+.006,.011,0xb8b3a5,b-.021,b+.021);
  }
  plate(.28,1.19,-.475,.475,.004,0x332f2c);
  plate(.32,1.15,-.439,.439,.006,0x635c51);
  for (let s=.40; s<1.12; s+=.108) plate(s,s+.023,-.4,.4,.008,0x413d36);
  plate(1.34,1.45,-.58,.58,.005,0x423e37);
}

export function pragueTramInto(sink,f,fr,g,base,cell,city,wire) {
  const {q,per,along,len} = fr;
  if (!inPrague(...q[0])) return false;
  const near = (x,z) => city?.chunkIndex?.get(chunkKey(x,z)) ?? cell;
  const last = q.length-1;
  const start = joint(f,fr,near(...q[0]),0), end = joint(f,fr,near(...q[last]),last);
  for (let i=0; i<last; i++) {
    const [x,z] = q[i], [u,v] = q[i+1], [nx,nz] = per[i], [mx,mz] = per[i+1];
    const y = g[i]+base, w = g[i+1]+base, cx = (x+u)/2, cz = (z+v)/2;
    const [mat,hex] = surface(near(cx,cz),cx,cz,nx,nz,!!f.br);
    const tint = .95 + .01 * (Math.abs(Math.floor(cx)+Math.floor(cz)*3) % 10);
    // Sorted offsets give every top face the same winding. No full-width
    // concrete quad under the grooved steel: the flange really runs below it.
    function band(a,b,ha,hb,layer,col,k=1) {
      if (a>b) { const t=a; a=b; b=t; const h=ha; ha=hb; hb=h; }
      color.setHex(col);
      sink.at(layer);
      sink.quad(x+nx*a,y+ha,z+nz*a, u+mx*a,w+ha,v+mz*a,
        u+mx*b,w+hb,v+mz*b, x+nx*b,y+hb,z+nz*b, color.r*k,color.g*k,color.b*k);
    }
    band(-.555,.555,0,0,mat,hex,tint);
    for (const sign of [-1,1]) {
      const rail = (a,b,ha,hb,col) => band(sign*(H+a),sign*(H+b),ha,hb,SURF.paint,col);
      // Grout, check lip, inner flangeway, worn running band and oxidised edge.
      band(sign*.555,sign*(H-.12),0,.002,SURF.asphalt,0x48433d);
      rail(-.12,-.085,.002,.005,0x878078);
      rail(-.085,-.081,.005,-.014,0x4c4239);
      rail(-.081,-.038,-.014,-.014,0x211d1c);
      rail(-.038,-.032,-.014,RUNNING_Y,0x766359);
      rail(-.032,.023,RUNNING_Y,RUNNING_Y,0xb3b4b1);
      rail(.023,.04,RUNNING_Y,.003,0x827567);
      rail(.04,.098,.003,0,0x453c35);
      band(sign*(H+.098),sign*1.21,0,0,mat,hex,tint*.92);
      band(sign*1.21,sign*1.26,0,-.004,SURF.asphalt,0x49443d);
      band(sign*1.26,sign*1.42,-.004,-.074,mat,hex,.71);
      if (!f.br && (mat===SURF.cobble || mat===SURF.pavers)) {
        // Continue the setts below pavement level, across the narrow sliver
        // left between separately mapped tracks and the adjoining pavement.
        band(sign*1.42,sign*1.91,-.074,-.092,mat,hex,.78);
        band(sign*1.91,sign*2.08,-.092,-.251,mat,hex,.6);
      }
    }
    if (mat===SURF.concrete) {
      for (let s=3*Math.floor(along[i]/3)+3; s<=along[i+1]; s+=3) {
        const a = Math.max(s-.028,along[i]);
        for (const [l,r] of [[-1.21,-.817],[-.555,.555],[.817,1.21]])
          patch(sink,fr,g,base,i,a,s,l,r,l,r,.002,0x494740);
      }
    }
    if (start && along[i]<3.8) fittings(sink,fr,g,base,i,false);
    if (end && len-along[i+1]<3.8) fittings(sink,fr,g,base,i,true);
    if (wire) {
      // A solid contact wire has an underside even looking straight up.
      sink.at(SURF.paint);
      bar(sink,x,y+WIRE_H+.014,z,u,w+WIRE_H+.014,v,.028,.044,.036,.031);
      if ((start && i===0) || (end && i===last-1)) {
        const j = start && i===0 ? i : i+1, h = g[j]+base+WIRE_H;
        drum(sink,q[j][0],q[j][1],h+.026,h+.116,.123,.09,6,.11,.095,.08);
      }
    }
  }
  return true;
}

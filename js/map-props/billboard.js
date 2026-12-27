import { at, bar, drum, part } from '../propkit.js';
import { SURF } from '../surfaces.js';
import { place } from './billboard/placement.js';
import { poster, POSTERS } from './billboard/posters.js';

function frame(sink, q, col, rnd, timber) {
  const { x, z, bottom, yaw, width, height, feet, span } = q;
  const zinc = rnd(17) < .5 ? 0x929797 : 0x79868d;
  const dark = 0x424d55, strut = timber ? 0x805034 : dark, cap = 0xc3c6c2;
  const piece = (u, y, v, w, h, d, paint, base = true) =>
    part(sink,x,y,z,yaw,u,v,w,h,d,...col(paint),base);
  const brace = (u, y, a, b) => {
    const [ax,az] = at(x,z,yaw,u,-.056);
    const [bx,bz] = at(x,z,yaw,a,-.056);
    bar(sink,ax,y,az,bx,b,bz,.068,...col(strut));
  };
  const single = span.length === 1;
  for (let i=0; i<span.length; i++) {
    const u = span[i], y = feet[i], size = single ? .84 : .54;
    piece(u,y-.27,0,size,.44,size,0x93928b,false);
    piece(u,y+.17,0,size*.79,.058,size*.79,dark);
    if (single) {
      const radius = bottom-y > 6 ? .36 : .25;
      drum(sink,x,z,y+.22,bottom-.12,radius,radius*.83,10,...col(zinc));
      piece(0,bottom-.29,0,width*.67,.29,.4,dark);
    } else {
      piece(u,y+.21,0,.175,bottom+height-y-.3,.2,strut);
      piece(u,y+.24,0,.217,.255,.24,zinc);
    }
  }
  // Shallow folded case, aluminium drip edges and vertical rear ribs.
  piece(0,bottom,.19,width,height,.16,0x929a9c);
  for (const u of [-1,1]) piece(u*(width/2-.03),bottom,.201,.06,height,.214,dark);
  piece(0,bottom+height,.17,width+.06,.057,.276,cap);
  piece(0,bottom-.068,.17,width+.06,.068,.28,dark);
  for (let i=-2; i<=2; i++) piece(i*width*.215,bottom+.04,.085,.054,height-.08,.066,cap);
  for (const rise of [.13,.84]) {
    piece(0,bottom+height*rise,.016,width-.15,.106,.12,zinc);
    if (!span.length) for (const side of [-1,1])
      piece(side*width*.33,bottom+height*rise,-.11,.16,.106,.21,dark);
  }
  if (!span.length) return;
  for (const sign of [-1,1]) {
    const u = width*sign;
    if (single) {
      piece(u*.29,bottom-.13,-.028,.116,height+.09,.15,dark);
      brace(u*.29,bottom+height*.14,0,bottom+height*.86);
      brace(0,bottom-.96,u*.22,bottom-.17);
    } else {
      brace(u*.29,bottom+height*.85,0,bottom+height*.14);
    }
  }
}

function print(sink, q, col, index) {
  const { x, z, yaw, bottom, width, height } = q;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const sx = (width-.12)/510, sy = height/240;
  const px = x + s*.299, pz = z + c*.299, top = bottom + height;
  // The street mesh rounds to float32 before drape recomputes normals.
  // At 140 km a 16 mm snap can reverse a long, narrow piece of lettering.
  // Check winding on those same rounded vertices, dropping edge-on slivers.
  const { fround } = Math;
  // Matte printed faces share the street's lighting, including headlamps.
  // No emissive rectangle, separate texture or per-board night update.
  sink.at(SURF.paint);
  for (const {color, triangles:t} of poster(index)) {
    const [r,g,b] = col(color);
    for (let i=0; i<t.length; i+=3) {
      const a = t[i], m = t[i+1], e = t[i+2];
      const u = (a.x-255)*sx, v = (m.x-255)*sx, w = (e.x-255)*sx;
      const ax = fround(px+c*u), ay = fround(top-sy*a.y), az = fround(pz-s*u);
      const bx = fround(px+c*v), by = fround(top-sy*m.y), bz = fround(pz-s*v);
      const cx = fround(px+c*w), cy = fround(top-sy*e.y), cz = fround(pz-s*w);
      const ab = c*(bx-ax)-s*(bz-az), ac = c*(cx-ax)-s*(cz-az);
      const area = ab*(cy-ay)-ac*(by-ay);
      if (area > 1e-10) sink.tri(ax,ay,az,bx,by,bz,cx,cy,cz,r,g,b);
      else if (area < -1e-10) sink.tri(ax,ay,az,cx,cy,cz,bx,by,bz,r,g,b);
    }
  }
  sink.at(SURF.concrete);
}

export function draw(sink, x, y, z, h, col, deco, rnd, plaza, f, cell, terrain) {
  const q = place(x,y,z,h,rnd,f,cell,terrain);
  if (!q) return;
  frame(sink,q,col,rnd,f?.meta?.material === 'wood');
  print(sink,q,col,Math.min(POSTERS-1, Math.floor(rnd(0)*POSTERS)));
}

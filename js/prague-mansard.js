// The two light wells and the narrow projections on the facade of
// Kinsky Palace constrain the common inset to 60 cm. Keep that lower
// mansard and its courtyards, then build the shallower roofs of its
// wings up to the mapped height. All dimensions below are in metres.
import { PIN_U, PIN_V, roofPin } from './typologycells.js';
import { ridgeRoof } from './roofridge.js';
import { ridgeTrim, chimney, windowOnSlope } from './prague-roof.js';

export function palaceWings(sink, f, roof, top, lower, rgb, opts, box) {
  if (f.i?.length!==2 || !(roof.rise>lower+1) ||
      !f.o.some(([x,z]) => Math.hypot(x+95620.6,z+6272.6)<.12)) return false;
  const dx = .263, dz = Math.sqrt(1-dx*dx);
  // From the north corner of the square frontage, u into the block,
  // v along the row of windows. Stay inside the actual two yard rims.
  function wing(u,v,length,width,high,cross,stacks,windows) {
    const x = -95620.6+u*dz+v*dx, z = -6272.6-u*dx+v*dz;
    const ux = cross ? dz : dx, uz = cross ? -dx : dz;
    const vx = uz, vz = -ux;
    const S = {L:length,W:width,ux,uz,vx,vz,cu:x*ux+z*uz,cv:x*vx+z*vz};
    const base = top+lower-.24;
    sink.pinTo?.(...roofPin('pantile'));
    const fr = ridgeRoof(sink,S,base,1,0,rgb,null,false,false,{rise:top+high-base});
    sink.pinTo?.(PIN_U,PIN_V);
    if (!fr || opts?.bare) return;
    if (opts?.soffit) {
      ridgeTrim(sink,fr,rgb,null,0);
      for (const pos of windows) windowOnSlope(sink,fr,pos,-width*.30);
    }
    for (const [a,b] of stacks) {
      const px=x+a*ux+b*vx, pz=z+a*uz+b*vz;
      const bottom = top+high-Math.abs(b)*fr.tan-.5;
      if (opts?.soffit) chimney(sink,box,fr,px,pz,ux,uz,bottom,top+high+.71,false);
      else box(sink,px,pz,ux,uz,.32,.32,bottom,top+high+.71,0xd3c2a8);
    }
  }
  const h = Math.min(7,roof.rise);
  wing(8.35,18.65,37.25,17.1,h,false,[[-10,-1.7],[.42,-1.35],[9.6,-1.8]],[-7,3.8,9]);
  wing(23.9,-3.3,17.4,15.4,h-.6,false,[[-1.4,1.58]],[]);
  wing(19,32.15,24.3,6.6,h-1.42,true,[[-3.4,1.25]],[-6.3,4.2]);
  wing(32.4,16.3,29,6.6,h-.85,false,[[1.6,-1.26]],[]);
  return true;
}

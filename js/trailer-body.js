// Fixed fittings share the trailer's coloured, indexed body. The WebGPU
// renderer can skip the last indices (small fittings) beyond 35 metres.
import { Color } from 'three';
import { Soup } from './carbody.js';

export const finish = (hex, r, m = 0) => ({ c: new Color(hex).toArray(), r, m });
export const F = {
  dark: finish(0x191c21,.65,.14), rubber: finish(0x131416,.9),
  satin: finish(0xc0c6cc,.33,.79), hub: finish(0x989ea4,.4,.7),
  steel: finish(0x53616b,.4,.64), red: finish(0xc4261a,.27,.15),
  yellow: finish(0xffbb27,.32,.1), white: finish(0xfaf8ed,.3,.1),
};
export const FRONT = -1.2, LENGTH = 13.6, REAR = FRONT + LENGTH, CENTRE = FRONT + LENGTH/2;
export const WIDTH = 2.55, FLOOR = 1.22, TOP = 4;
export const sides = [-1,1];

export function trailerBody() {
  const d = new Soup(true), fine = [], glazing = [];
  function close(draw) {
    const start = d.i.length;
    draw();
    fine.push(...d.i.splice(start));
  }
  // Faces keep sharp edges. A panel carries only its exposed triangles.
  function face(mat, nx, ny, nz, points) {
    const base = d.p.length/3;
    for (const [x,y,z] of points) d.v(x,y,z,null,mat);
    if (mat.glass) glazing.push([base,base+points.length]);
    for (let i=2;i<points.length;i++) d.tri(base,base+i-1,base+i,nx,ny,nz);
  }
  function box(mat,w,h,l,x,y,z,angle=0) {
    const a = w/2, b = h/2, c = l/2, sin = Math.sin(angle), cos = Math.cos(angle);
    const at = (u,v,t) => [x+u,y+v*cos-t*sin,z+t*cos+v*sin];
    for (const s of sides) {
      face(mat,s,0,0,[at(s*a,-b,-c),at(s*a,b,-c),at(s*a,b,c),at(s*a,-b,c)]);
      face(mat,0,s*cos,s*sin,[at(-a,s*b,-c),at(a,s*b,-c),at(a,s*b,c),at(-a,s*b,c)]);
      face(mat,0,-s*sin,s*cos,[at(-a,-b,s*c),at(a,-b,s*c),at(a,b,s*c),at(-a,b,s*c)]);
    }
  }
  function beam(mat,x,y1,z1,y2,z2,w,h=w) {
    box(mat,w,h,Math.hypot(y2-y1,z2-z1),x,(y1+y2)/2,(z1+z2)/2,Math.atan2(y1-y2,z2-z1));
  }
  function build() {
    d.i.push(...fine);
    const g = d.build();
    g.userData.responseBaseCount = d.i.length - fine.length;
    return g;
  }
  return { d, face, box, beam, close, build, glazing };
}

// A taut hem with fabric pulled in at every buckle, broad shallow pleats
// running up to the roof and the last of the tension fading at the top.
export function curtain({d,box,face,close},hex) {
  const tarp = finish(hex,.79), edge = finish(0x40464b,.65,.15);
  const mid = (TOP+FLOOR)/2, front = FRONT+.06, rear = REAR-.06;
  const n = 21, spacing = (rear-front)/n;
  box(F.hub,WIDTH,.1,LENGTH,0,TOP-.05,CENTRE);
  box(F.dark,WIDTH,.15,LENGTH,0,FLOOR+.045,CENTRE);
  for (const z of [FRONT+.03,REAR-.03]) {
    box(F.white,2.44,2.6,.068,0,mid,z);
    for (const s of sides) box(F.satin,.071,TOP-FLOOR,.09,s*1.24,mid,z);
  }
  for (const s of sides) {
    const folds=[];
    let prev;
    for (let i=0;i<=n*3;i++) {
      const t = i%3, z = front+spacing*i/3;
      const fold = i===0 || i===n*3 ? 0 : t===0 ? -.035 : t===1 ? .014 : .004;
      const row = [[1.32,1,0],[1.84,.77,.033],[3.57,.27,-.036],[3.92,.52,0]].map(([y,k,drift])=>
        d.v(s*(1.231+fold*k),y,z+(i && i<n*3 ? drift*Math.sin(i*.68) : 0),null,tarp));
      if (prev) for (let j=1;j<row.length;j++) d.quad(prev[j-1],prev[j],row[j],row[j-1],s,0,0);
      folds.push(row);
      prev=row;
    }
    // A two-colour fleet mark on some curtains. Interpolate each edge
    // on the actual folds so the ink follows the fabric at grazing angles.
    if (hex===0xe2e3df || hex===0x2f5597) {
      const ink = hex===0xe2e3df ? finish(0x25517c,.71) : F.white;
      const at = (i,h)=>{
        const a=folds[i][1]*3, b=folds[i][2]*3, t=(h-1.84)/(3.57-1.84);
        return [d.p[a]+(d.p[b]-d.p[a])*t+s*.013,h,d.p[a+2]+(d.p[b+2]-d.p[a+2])*t];
      };
      for (const [i,mat] of [[13,F.yellow],[18,ink]]) for(const y of [1,-1]) {
        // Split each three-fold-wide stroke at every crease. A single
        // diagonal quad would sink behind the intervening ridges.
        let last;
        for(let k=0;k<=7;k++){
          const lo=Math.max(0,k-3), hi=Math.min(4,k);
          const vertex=h=>d.v(...at(i+k,2.69+y*.16*h),null,mat);
          const a=vertex(lo), b=lo===hi ? a : vertex(hi);
          if(last) d.quad(last[0],last[1],b,a,s,0,0);
          last=[a,b];
        }
      }
    }
    box(F.satin,.023,.042,LENGTH-.16,s*1.264,1.295,CENTRE);
    box(F.yellow,.015,.037,LENGTH-.22,s*1.27,3.913,CENTRE);
    for (let i=1;i<n;i++) {
      const z=front+i*spacing, x=s*1.253;
      face(edge,s,0,0,[[x,1.28,z-.035],[x,1.28,z+.035],[x,1.68,z+.05],[x,1.68,z-.05]]);
      close(()=>{
        box(F.satin,.023,.115,.084,x,1.411,z);
        box(F.dark,.017,.024,.059,x+s*.012,1.436,z);
      });
    }
  }
  // Door seals, locking rods and lever catches, hinge leaves, outline tape.
  box(F.dark,.04,2.55,.026,0,mid,REAR+.004);
  for (const s of sides) {
    box(F.red,.043,2.48,.012,s*1.155,mid,REAR+.007);
    for(const y of [1.39,3.83]) box(F.red,1.12,.043,.012,s*.594,y,REAR+.007);
    for (const x of [.16,.91]) {
      box(F.steel,.045,2.42,.045,x*s,mid,REAR+.019);
      close(()=>{
        for (const y of [1.48,2.56,3.73]) box(F.hub,.092,.068,.06,x*s,y,REAR+.023);
        box(F.dark,.147,.122,.031,x*s,1.97,REAR+.031);
        box(F.satin,.25,.034,.025,(x+.075)*s,1.97,REAR+.052);
      });
    }
    close(()=>{
      for (const y of [1.58,2.17,3.03,3.63]) box(F.hub,.19,.075,.042,s*1.14,y,REAR+.025);
      for (let i=0;i<3;i++) {
        const z=REAR-1.11-i*.195;
        face(F.yellow,s,0,0,[[s*1.25,3.66,z],[s*1.25,3.82,z+.094],[s*1.25,3.82,z+.21],[s*1.25,3.66,z+.116]]);
      }
    });
  }
}

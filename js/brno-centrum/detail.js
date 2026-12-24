// Metres east and south of the round-number origin of this survey.
// All models share the chunk's landmark material and wordmark atlas.
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { signQuad } from '../stores/signs.js';
import { LAYER_Y } from '../config.js';

export const X = 61000, Z = 93000;
// Keep the stone close to the floor the wheels use, below pedestrian ways.
export const floor = LAYER_Y.paved + .019;
export const tau = 2 * Math.PI;
export const stone = 0xe7d9be, iron = 0x343338, gold = 0xd4a347;

export function frame(k, x, z, nx = 0, nz = 1, y = 0) {
  return new Frame(k, X+x, Z+z, nx, nz, y);
}

export function block(F, u, v, y, w, d, h, color, kind = K.plaster, light = 0) {
  F.k.set(color,kind).gl = light;
  F.box(u-w/2,u+w/2,v-d/2,v+d/2,y,y+h,null,true,true);
}

export function round(F, u, v, shape, color, n = 10, kind = K.plaster, light = 0) {
  F.k.set(color,kind).gl = light;
  F.k.lathe(...F.xz(u,v),shape.map(([r,y])=>[r,F.y+y]),n);
}

export function label(F, marks, text, u, v, y, w, h, sign = iron, trim = 0xfff1cb) {
  signQuad(marks,{label:text,sign,trim},...F.xz(u,v),F.y+F.k.ground+y,w,h,F.nx,F.nz);
}

export function pane(F, u, v, y, w, h, color, light, nx = 2, ny = 2, dark = true) {
  const p = (s,t) => F.P(u+s*w,v,y+t*h);
  F.k.set(color,dark ? K.glassDark : K.glass).gl = light;
  F.k.pane(p(-.5,0),p(.5,0),p(.5,1),p(-.5,1),F.nx,F.nz,nx,ny);
}

// Tapered bar between arbitrary world points. Also used for the draped
// sleeves and the folded arms of the stone figures.
export function rod(k, a, b, r, s = r, n = 5) {
  const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
  const d = Math.hypot(dx,dz), l = Math.hypot(d,dy);
  if (!l) return;
  const ux = d ? dz/d : 1, uz = d ? -dx/d : 0;
  const point = (p,w,i) => {
    const c = w*Math.cos(i*tau/n), t = w*Math.sin(i*tau/n)/l;
    return [p[0]+c*ux+t*dy*uz,p[1]+t*d,p[2]+c*uz-t*dy*ux];
  };
  for (let i=0;i<n;i++) {
    const A = point(a,r,i), B = point(a,r,i+1);
    k.quad(A,B,point(b,s,i+1),point(b,s,i),
      A[0]+B[0]-2*a[0],A[1]+B[1]-2*a[1],A[2]+B[2]-2*a[2]);
  }
}

// A highlight using the same environment response as patinated roof metal.
export function sheen(k, start, gilded = false) {
  for (let i=start+1;i<k.s.uv1.length;i+=2) k.s.uv1[i] = gilded ? .9 : .5;
}

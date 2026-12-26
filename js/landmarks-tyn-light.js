// Fixed fixtures on the surrounding roofs throw shadows upwards. Bake their
// visibility into the church mesh once, leaving the time of day to WebGPU.
import { K } from './landmarkskit.js';

// Project along a beam onto the west wall (v = 30 m). Greater v is nearer
// the lamp. The depth buffer covers the two belfries and the central gable.
const W = 448, H = 416, SCALE = 10;
function westShadows(points, side, rise) {
  const depth = new Float32Array(W * H);
  const X = (u, v) => (u + side * (30 - v) + 25) * SCALE;
  const Y = (y, v) => (y - rise * (30 - v) - 11) * SCALE;
  for (let i = 0; i < points.length; i += 9) {
    const a = points[i+2], b = points[i+5], c = points[i+8];
    if (Math.max(a,b,c) < 26) continue;
    const x = X(points[i],a), y = Y(points[i+1],a);
    const bx = X(points[i+3],b)-x, by = Y(points[i+4],b)-y;
    const cx = X(points[i+6],c)-x, cy = Y(points[i+7],c)-y;
    const det = bx*cy - by*cx;
    if (Math.abs(det) < .001) continue;
    const x0 = Math.max(0, Math.ceil(x + Math.min(0,bx,cx)));
    const x1 = Math.min(W-1, x + Math.max(0,bx,cx));
    const y0 = Math.max(0, Math.ceil(y + Math.min(0,by,cy)));
    const y1 = Math.min(H-1, y + Math.max(0,by,cy));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const s = ((px-x)*cy - (py-y)*cx)/det;
      const t = ((py-y)*bx - (px-x)*by)/det;
      if (s < 0 || t < 0 || s+t > 1) continue;
      const j = py*W + px;
      depth[j] = Math.max(depth[j], a + (b-a)*s + (c-a)*t);
    }
  }
  return (u,y,v) => {
    const x = Math.floor(X(u,v)), row = Math.floor(Y(y,v));
    if (x < 0 || x >= W-1 || row < 0 || row >= H-1) return 1;
    const i = row*W+x, z = v+.095;
    return .25*((z>=depth[i]) + (z>=depth[i+1]) + (z>=depth[i+W]) + (z>=depth[i+W+1]));
  };
}

const clamp = x => Math.min(1, Math.max(0,x));
const sq = x => x*x;

export function lightTyn(F, start, far = false) {
  const { ground, s:{pos,nrm,uv,uv1} } = F.k;
  const points = new Float32Array(pos.length - start);
  for (let i=0; i<points.length; i+=3) {
    const x = pos[start+i]-F.ox, z = pos[start+i+2]-F.oz;
    points[i] = x*F.ux + z*F.uz;
    points[i+1] = pos[start+i+1]-ground;
    points[i+2] = x*F.nx + z*F.nz;
  }
  // Two overlapping beams, one steeper and stronger. The distant shell
  // has no recessed stonework so it only needs the broad light distribution.
  const left = far ? null : westShadows(points, -.58, .92);
  const right = far ? null : westShadows(points, .84, .64);
  for (let i=0, j=start/3*2; i<points.length; i+=3, j+=2) {
    const kind = uv[j]*16;
    if (kind===K.glass || kind===K.glassDark) continue;
    const u = points[i], y = points[i+1], v = points[i+2];
    const x = nrm[start+i], ny = nrm[start+i+1], z = nrm[start+i+2];
    const nu = x*F.ux + z*F.uz, nv = x*F.nx + z*F.nz;
    let light;
    if (y >= 50.24) {
      // The gallery lamps graze the helmets. Keep the gilded balls, raised
      // metal seams and side lanterns legible against the dark slate.
      const across = u - (u < -2.95 ? -12.95 : 7.35);
      const edge = clamp(Math.abs(across)*.31);
      const falloff = 1 - .68*clamp((y-51)/23);
      const incidence = clamp(.64*nv - .48*nu - .93*ny);
      light = .08 + falloff*(.19 + .52*incidence + .19*edge);
      if (kind===K.metal && uv1[j+1]===1) light = .75;
    } else {
      // Dim reflected light on the nave and rear elevations.
      light = .025 + .085*clamp((y-10)/20) + .075*Math.abs(nu);
      if (v>26 && y>11) {
        const height = clamp((y-12)/12);
        const a = .72 * clamp((nv-.58*nu-.92*ny)*.68);
        const b = .43 * clamp((nv+.84*nu-.64*ny)*.69);
        const key = 1/(1+sq((u+12)/12)+sq((y-35)/17));
        const fill = 1/(1+sq((u-8)/11)+sq((y-32)/16));
        light += height*(a*key*(far ? 1 : left(u,y,v)) + b*fill*(far ? 1 : right(u,y,v)));
        // A separate accent on the gilded relief inside its stone niche.
        if (kind===K.metal && Math.abs(u+2.95)<2.5 && y>24 && y<33)
          light = .53 + .4*clamp(.84*nv-.45*nu-.56*ny);
      }
      if (kind===K.wood) light *= .22;
    }
    uv1[j] = clamp(light);
    if (kind===K.stone) uv1[j+1] = 1;
  }
}

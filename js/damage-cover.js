// The reflection and shelter maps share a single footprint. After a blast
// keep the surviving wings, using the same oriented roof tiles as collision.
// Only the shell prefix contains the deck, even in a fully furnished model.
const paths = new WeakMap();

export function survivingRoof(m) {
  const cached = paths.get(m);
  if (cached && cached.version === m._ver) return cached.path;
  const path = new Path2D();
  for (let i=0; i<m.shellPieces; i++) {
    const p = m.pieces[i];
    if (p.dead || p.kind !== 'roof') continue;
    const {x,z,yaw,hx,hz} = p;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const u = c*hx, v = -s*hx, w = s*hz, h = c*hz;
    path.moveTo(x-u-w,z-v-h);
    path.lineTo(x+u-w,z+v-h);
    path.lineTo(x+u+w,z+v+h);
    path.lineTo(x-u+w,z-v+h);
    path.closePath();
  }
  paths.set(m,{version:m._ver,path});
  return path;
}

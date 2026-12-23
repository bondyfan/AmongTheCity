// The octagonal corner lanterns cover the ends of the parapet. Between
// them, the bell tower narrows into an open arcade below the slate skirt.
import { K, hash2 } from './landmarkskit.js';

function bay(F, w, seed) {
  const k = F.k;
  const P = (x, y, d = 0) => F.P(x, d, y);
  const x = w * .74, low = 48.23, shoulder = 49.03;
  k.set(seed < .5 ? 0xb18a63 : 0xc49f77, K.stone);
  F.face('f', -w, -x, 0, 0, low, shoulder);
  F.face('f', x, w, 0, 0, low, shoulder);
  const arch = [[-x, shoulder], [-.72*x, 49.32], [0, 49.49], [.72*x, 49.32], [x, shoulder]];
  for (let i = 0; i < 4; i++) {
    const [a, y] = arch[i], [b, z] = arch[i + 1];
    k.set(i === 1 || i === 2 ? 0xcaaa80 : 0xad8a65, K.stone);
    const edge = i < 2 ? -w : w;
    k.tri(P(a, y), P(b, z), P(edge, 49.49), F.nx, 0, F.nz);
    k.set(0x5d493b, K.stone);
    k.quad(P(a, y), P(b, z), P(b, z, -.41), P(a, y, -.41), 0, -1, 0);
  }
  k.set(0xb5906b, K.stone);
  for (const s of [-1, 1]) {
    k.tri(P(s*w, shoulder), P(s*x, shoulder), P(s*w, 49.49), F.nx, 0, F.nz);
    const [nx, nz] = F.dir(-s, 0);
    k.quad(P(s*x, low), P(s*x, shoulder), P(s*x, shoulder, -.41), P(s*x, low, -.41), nx, 0, nz);
  }
}

export function tynGallery(T, hu, hv) {
  const k = T.k;
  const belt = (extra, a, b, hex) => {
    k.set(hex, K.stone);
    T.box(-hu-extra,hu+extra,-hv-extra,hv+extra,a,b,null,true,true);
  };
  belt(.17, 47.1, 47.34, 0x524032);
  belt(.37, 47.34, 47.72, 0x987653);
  belt(.68, 47.72, 47.95, 0xd7b88c);
  belt(.45, 47.95, 48.15, 0x755a41);
  belt(.58, 48.15, 48.23, 0xcca478);
  belt(.49, 49.49, 49.89, 0xa5815c);
  belt(.58, 49.89, 50.03, 0xe7c28e);
  belt(.22, 50.03, 50.24, 0x4c3a30);
  k.set(0x362b26, K.stone);
  T.box(-hu+.35,hu-.35,-hv+.35,hv-.35,48.23,49.49,null,false);
  for (let i = 0; i < 4; i++) {
    const w = (i % 2 ? hv : hu) - .84, depth = (i % 2 ? hu : hv) + .43;
    const wall = T.sub(0, 0, 0, i * Math.PI / 2).sub(0, depth);
    const n = Math.round(2*w / 1.14);
    for (let j = 0; j < n; j++)
      bay(wall.sub((2*j+1-n)*w/n, 0), w/n, hash2(j,i,82));
  }
}

import { inPrague } from './praguezone.js';
import { CHUNK } from './config.js';

// Keep the tram body and running bands clear, including the return at the
// back of a tapered pavement. Clip each centre line in kerb coordinates.
// Looking ahead and behind covers oblique rails between sample stations.
const ROOM = 1.42;
export function tramKerb(city, road, x, z, nx, nz, width, reach) {
  if (!width || !city?.chunkIndex || road?.br || road?.tun || !inPrague(x,z)) return width;
  const len = Math.hypot(nx,nz);
  if (len < .01) return width;
  nx /= len; nz /= len;
  const half = reach + ROOM, margin = width*len + half;
  let clear = width*len;
  for (let i=Math.floor((x-margin)/CHUNK); i<=Math.floor((x+margin)/CHUNK); i++) {
    for (let j=Math.floor((z-margin)/CHUNK); j<=Math.floor((z+margin)/CHUNK); j++) {
      const rails = city.chunkIndex.get(i+','+j)?.rails;
      if (!rails) continue;
      for (const r of rails) {
        if (r.t!=='tram' || !r.p || r.br || r.tun || (r.l??0)!==(road?.l??0)) continue;
        for (let k=1; k<r.p.length; k++) {
          const a=r.p[k-1], b=r.p[k];
          const u=a[0]-x, v=a[1]-z, dx=b[0]-a[0], dz=b[1]-a[1];
          const s=u*nz-v*nx, ds=dx*nz-dz*nx;
          if (Math.min(s,s+ds)>half || Math.max(s,s+ds)<-half) continue;
          const t0 = ds ? Math.max(0, ((ds>0 ? -half : half)-s)/ds) : 0;
          const t1 = ds ? Math.min(1, ((ds>0 ? half : -half)-s)/ds) : 1;
          const d=u*nx+v*nz, dd=dx*nx+dz*nz;
          if (d+Math.max(dd*t0,dd*t1)<-ROOM) continue;
          clear = Math.min(clear,d+Math.min(dd*t0,dd*t1)-ROOM);
          if (clear<.32*len) return 0;
        }
      }
    }
  }
  return Math.min(width,clear/len);
}

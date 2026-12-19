import { APRON, CAPE_PADS } from './site.js';

// Footprints in site-local metres. Keep the whole set live for a
// fast teleport, including where the next streamed cell has no OSM buildings.
export class Structures {
  sites = [];
  apronY(x,z) {
    for(const p of CAPE_PADS) {
      if(Math.abs(x-p.x)<APRON.width/2 && Math.abs(z-p.z-APRON.z)<APRON.length/2)
        return p.groundY+APRON.top;
    }
    return null;
  }
  site(x, z, ground, reach, heading=0) {
    const boxes = [];
    this.sites.push({x,z,c:Math.cos(heading),s:Math.sin(heading),reach,boxes});
    return (cx,cz,w,d,top,base = -10) => boxes.push({
      x:cx, z:cz, w:w/2, d:d/2, top:ground+top, base:ground+base,
    });
  }
  roof(x,z,y) {
    let best = 0;
    for (const p of this.sites) {
      if (Math.abs(x-p.x)>p.reach || Math.abs(z-p.z)>p.reach) continue;
      const u=(x-p.x)*p.c-(z-p.z)*p.s, v=(x-p.x)*p.s+(z-p.z)*p.c;
      for (const b of p.boxes) {
        if (b.top>best && b.top<=y+.05 && Math.abs(u-b.x)<=b.w && Math.abs(v-b.z)<=b.d)
          best = b.top;
      }
    }
    return best;
  }
  collide(pos,r,y) {
    let hit = false;
    for (const p of this.sites) {
      if (Math.abs(pos.x-p.x)>p.reach+r || Math.abs(pos.z-p.z)>p.reach+r) continue;
      for (const b of p.boxes) {
        if (y!==undefined && (y>=b.top || y+2<b.base)) continue;
        const x=(pos.x-p.x)*p.c-(pos.z-p.z)*p.s-b.x;
        const z=(pos.x-p.x)*p.s+(pos.z-p.z)*p.c-b.z;
        const dx=b.w+r-Math.abs(x), dz=b.d+r-Math.abs(z);
        if (dx<=0 || dz<=0) continue;
        const u=dx<dz ? Math.sign(x || 1)*dx : 0;
        const v=dx<dz ? 0 : Math.sign(z || 1)*dz;
        pos.x+=u*p.c+v*p.s;
        pos.z+=v*p.c-u*p.s;
        hit=true;
      }
    }
    return hit;
  }
}

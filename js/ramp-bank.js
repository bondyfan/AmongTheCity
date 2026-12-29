// The terrain is capped by the streets at the bottom of a bridge ramp.
// The fill above it is the separate grass face drawn by vergeFacesInto.
import { LAYER_Y } from './config.js';
import { pointOn, geomOf } from './corridorgeom.js';
import { faceRun, FACE_MAX, kerbedAt, siblingTop, SIB_EPS } from './batter.js';
import { roadGradeY, streetMouth, streetOf } from './geo.js';
import { surfaceCell } from './roadlevels.js';
import { nearestSeg } from './roadsegments.js';

function section(world, r, s, side, p, deck) {
  if (kerbedAt(r,s,side>0 ? 1 : 0)) return null;
  const nx=p.tz*side, nz=-p.tx*side;
  const x=p.x+nx*r.w/2, z=p.z+nz*r.w/2;
  const entries=world._groundEntries(x,z);
  if (siblingTop(x,z,r,entries,world.terrain)>=deck-SIB_EPS) return null;
  return faceRun(x,z,nx,nz,deck,entries,world.terrain,world._shapedAt,r);
}

export function rampBankY(world,r,s,side,offset) {
  const p=pointOn(r,s);
  const grade=roadGradeY(r,s,world.terrain);
  if (grade==null) return null;
  const deck=grade+LAYER_Y.road;
  const bank=section(world,r,s,side,p,deck);
  if (!bank || offset>bank.e) return null;
  return deck+(bank.y-deck)*offset/bank.e;
}

// Only the exposed retaining wall is solid. Cars descending from above
// keep their existing suspension and the lower road stays on its own level.
const near={};
export function rampWall(world,pos,radius,y) {
  if (!Number.isFinite(y)) return false;
  const cell=surfaceCell(world.city,pos.x,pos.z);
  if (!cell) return false;
  for (const r of cell.roads) {
    if (!r._abut?.length || !r.d || r.br || r.rb) continue;
    const half=r.w/2;
    const s=nearestSeg(r,pos.x,pos.z,half+FACE_MAX+radius,near);
    if (!Number.isFinite(near.d) || streetMouth(r,s,pos.x,pos.z)) continue;
    const grade=roadGradeY(r,s,world.terrain);
    if (grade==null || grade+LAYER_Y.road<=y) continue;
    streetOf(r);
    const p=pointOn(r,s), side=near.e;
    const bank=section(world,r,s,side,p,grade+LAYER_Y.road);
    if (!bank?.wall || bank.y<=y || y<bank.toe-.2) continue;
    const dx=pos.x-p.x, dz=pos.z-p.z;
    const across=(dx*p.tz-dz*p.tx)*side;
    const depth=half+bank.e+radius-across;
    if (depth<=0) continue;
    // At a high abutment use the nearer of the end face and side wall.
    const length=geomOf(r).L;
    const sign=s<length/2 ? -1 : 1;
    const end=sign<0 ? 0 : length;
    const inset=radius+Math.abs(s-end)-sign*(dx*p.tx+dz*p.tz);
    if (inset<=0) continue;
    if (inset<depth) {
      if (!r._abut.some(a=>Math.abs(a-end)<.01)) continue;
      const joint=pointOn(r,end);
      if (siblingTop(joint.x,joint.z,r,world._groundEntries(joint.x,joint.z),world.terrain)>-Infinity ||
          !section(world,r,end,-side,joint,grade+LAYER_Y.road)?.wall) continue;
      pos.x+=p.tx*sign*inset;
      pos.z+=p.tz*sign*inset;
    } else {
      pos.x+=p.tz*side*depth;
      pos.z-=p.tx*side*depth;
    }
    return true;
  }
  return false;
}

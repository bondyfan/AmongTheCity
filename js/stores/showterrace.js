import { Color } from 'three';
import { footprintClear } from '../parkspot.js';

// Outdoor-only sales points can be a residential frontage or a single
// bay. Keep the marker and all visitor / handover spaces open. Omit the
// bench where the pavement is too narrow, steep, occupied or obstructed.
export function terraceSite(h,p,bays,obstacles) {
  const {world}=h;
  if (p.front!=null || !bays.length) return;
  const a=p.lot[0]/10000, nx=Math.sin(a), nz=Math.cos(a);
  for (const [u,v] of [[2.55,0],[-2.55,0],[0,-1.85],[0,1.85],[2.5,-2.3],[-2.5,-2.3],[2.5,2.3],[-2.5,2.3]]) {
    const x=p.x+nz*u+nx*v,z=p.z-nx*u+nz*v;
    const distance = c => Math.hypot(x-c.x,z-c.z);
    if (distance(h.player.pos)<1.7 || obstacles.some(c=>distance(c)<1.7+(c.len??5)/2) ||
        bays.some(c=>distance(c)<(bays.length===1 ? 5.7 : 4.65)) || !world.terrain.ready(x,z) ||
        world.poles?.near(x,z,1.6).length || world.trunksNear?.(x,z,1.65,undefined,[]) ||
        !footprintClear(world.city,x,z,a,1.4,3.15,{rails:true,paths:true})) continue;
    const y=world.terrain.heightAt(x,z);
    if (Math.abs(world.surfaceY(x,z,y).y-y)>.18) continue;
    const flat = [-1,1].every(s=>[-1,1].every(t=>Math.abs(world.terrain.heightAt(
      x+nz*s*1.48+nx*t*.56,z-nx*s*1.48+nz*t*.56)-y)<.12));
    if (flat) {
      const sign=v>0 ? -1 : 1;
      return {x,z,y,nx:nx*sign,nz:nz*sign,len:3.1};
    }
  }
}

const oak=new Color(0xe4aa74), slate=new Color(0x435865), leather=new Color(0xba7045);
const accent=new Color(0x95ead9), shade=new Color(0x233440), stone=new Color(0xe0d4c2);

// Same batch and coordinate frame as the parked cars and canopies.
export function drawTerrace({box},y) {
  box(-1.5,1.5,-.51,.51,y-.16,y+.14,slate);
  box(-1.5,1.5,-.5,-.36,y+.14,y+2.42,shade);
  box(-1.56,1.56,-.52,.62,y+2.42,y+2.54,slate);
  box(-1.52,1.52,.62,.635,y+2.45,y+2.5,accent);
  for (let i=0;i<24;i++) {
    const x=-1.47+.124*i;
    box(x,x+.085,-.36,-.31,y+.16,y+2.41,oak);
  }
  box(-1.36,.71,-.28,.39,y+.14,y+.41,shade);
  for (const x of [-1.34,-.32]) {
    box(x,x+1,-.28,.43,y+.41,y+.52,leather);
    box(x,x+1,-.28,-.1,y+.52,y+1.01,leather);
  }
  box(.84,1.41,-.26,.36,y+.14,y+.72,slate);
  box(.79,1.46,-.3,.39,y+.72,y+.78,stone);
  box(.97,1.24,-.16,.22,y+.78,y+.82,shade);
  box(-1.37,1.37,-.31,-.23,y+2.21,y+2.26,stone);
}

export function terraceCollision(t,pos,r,y) {
  const dx=pos.x-t.x, dz=pos.z-t.z;
  if (Math.abs(dx)>2+r || Math.abs(dz)>2+r || y>t.y+2.5 || y<t.y-1) return false;
  const u=dx*t.nz-dz*t.nx, v=dx*t.nx+dz*t.nz;
  const du=1.5+r-Math.abs(u), dv=.52+r-Math.abs(v);
  if (du<=0 || dv<=0) return false;
  const a=du<dv ? Math.sign(u||1)*du : 0, b=du>=dv ? Math.sign(v||1)*dv : 0;
  pos.x+=t.nz*a+t.nx*b;
  pos.z+=t.nz*b-t.nx*a;
  return true;
}

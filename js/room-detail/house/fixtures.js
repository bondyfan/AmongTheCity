import { INTERIOR } from '../../config.js';
import { local } from '../../panel-plan.js';

const zones=new Set(['sofa','counter','study','bed','sink']);
const within=({u,v},r,pad)=>u>=r.u0-pad && u<=r.u1+pad && v>=r.v0-pad && v<=r.v1+pad;

// In a deep room or an L-shaped wing the centre can be in the courtyard.
// Place one task fitting over a usable part of that room. The visit still
// selects just two physical lights, including the shared ceiling fixtures.
export function taskLights(model,fi,focus,items,lights,walls,style) {
  const {plan:p}=model, floor=p.floors[fi];
  const top=(p.floors[fi+1]?.y ?? floor.y+p.sH)-INTERIOR.slabT;
  if (top-floor.y<2.38) return;
  const voids=[p.core?.shaft,p.lift?.shaft,...floor.open].filter(Boolean);
  const placed=new Set();
  for (const b of model.pieces) {
    if (b.dead || b.household?.fi!==fi) continue;
    if (b.laptop && Math.hypot(b.x-focus.x,b.z-focus.z)<14) {
      // A table lamp shares the two existing visitor lights. It can light
      // the keyboard even when a dining table has no ceiling pendant.
      const yaw=b.yaw, c=Math.cos(yaw),s=Math.sin(yaw);
      const along=b.laptop*(b.hx-.486);
      const x=b.x+c*along+s*.201,z=b.z-s*along+c*.201;
      const room=floor.rooms.find(r=>within(local(p.fr,x,z),r,0));
      if (room) {
        const lamp=(y,r,h,col,style='round')=>({x,y:b.top+y,z,hx:r,hy:h/2,hz:r,yaw,col,style});
        const bulb=lamp(.476,.08,.048,0xffefcf,'diffuser');
        bulb.room=room;
        items.push(lamp(.039,.075,.039,style.ink),lamp(.293,.012,.49,style.trim),
          lamp(.547,.103,.119,style.ink),bulb);
        lights.push(bulb);
      }
    }
    if (!zones.has(b.household.variant)) continue;
    // Narrow sleeping bays may end just after the footboard. A light
    // over the foot of the bed stays in the same room as its headboard.
    const reach=style.house && b.propType==='bed' ? b.hz*.6 : b.hz+.86, yaw=b.yaw;
    const x=b.x+reach*Math.sin(yaw), z=b.z+reach*Math.cos(yaw);
    if ((x-focus.x)**2+(z-focus.z)**2>14**2) continue;
    const point=local(p.fr,x,z);
    const room=floor.rooms.find(r=>within(point,r,-.48));
    if (!room || placed.has(room) || !within(local(p.fr,b.x,b.z),room,0) ||
        lights.some(l=>Math.hypot(l.x-x,l.z-z)<(l.room===room ? 2.85 : 1.94)) ||
        voids.some(r=>within(point,r,.44)) || !p._foot(x,z,.83)) continue;
    if (walls.some(w=>{
      const c=Math.cos(w.yaw),s=Math.sin(w.yaw),dx=x-w.x,dz=z-w.z;
      return Math.abs(dx*c-dz*s)<w.hx+.42 && Math.abs(dx*s+dz*c)<w.hz+.42;
    })) continue;
    if (!model.pieces.some(lid=>{
      if (lid.dead || (lid.kind!=='ceil' && lid.kind!=='floor') || Math.abs(lid.bot-top)>.002) return false;
      const {u,v}=local(p.fr,lid.x,lid.z);
      return Math.abs(point.u-u)<lid.hx && Math.abs(point.v-v)<lid.hz;
    })) continue;
    const drop=Math.min(.52,top-floor.y-2.24);
    const mount=(y,r,h,col,style='round')=>({x,y:top-y,z,hx:r,hy:h/2,hz:r,yaw,col,style});
    const lens=mount(drop,.131,.086,0xffe6bf,'diffuser');
    lens.room=room;
    items.push(mount(.028,.102,.056,style.ink),mount(drop/2,.013,drop,style.ink),
      mount(drop-.078,.211,.107,style.trim),lens);
    placed.add(room);
    lights.push(lens);
  }
}

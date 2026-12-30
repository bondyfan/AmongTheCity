import { actorSource, actors, restoreActor } from './npc-impact.js';
import { seededRnd } from './wardrobe.js';
import { turnWalker } from './pedestrian-locomotion.js';

const keyOk=id=>typeof id==='string' && /^\d{1,15}:(?:D\d{1,3}\.\d{1,4}|n\d{1,3})$/.test(id);
const venueId=/^(?:store:\d{1,15}:(?:s\d{1,4}|v\d{1,4}:-?\d{1,12}|desk)|airport:\d{1,10})$/;
const q=x=>Math.round(x*100);

// Only public building residents and explicitly keyed venue actors participate.
// Scripts, shop transactions, player avatars and private visits stay local.
export function shareResidents(changes,world,street) {
  const sim=world.interiors,source=actorSource(world);
  const records=changes.rows;
  const health=id=>records.get('resident|'+id)?.[4][0]??100;
  const poses=new Map();
  let last;
  const shared=sim.sharedResidents=street.residents={
    health,
    seed(m,index) {
      const seed=(m.f._id^Math.imul(index+1,0x9e3779b1))>>>0;
      return {id:m.f._id+':n'+index,seed,random:seededRnd(seed)};
    },
    hit(p,blow) {
      if (!p.roomId || blow.remote || p.model?.quiet) return;
      const speed=v=>Math.max(-80,Math.min(80,Number(v)||0));
      changes.put('resident',p.roomId,[p.hp,speed(blow.vx),speed(blow.vy),speed(blow.vz)]);
    },
    packet(x,z) {
      const rows=[];
      for (const o of sim.occupants) {
        if (!o.roomId || o.seat || o.attention || !o.mesh.visible || o.dead || o.flee || o.hang || o.model.damaged ||
            o.model.quiet || Math.abs(o.x-x)>45 || Math.abs(o.z-z)>45) continue;
        const heading=Math.atan2(Math.sin(o.heading),Math.cos(o.heading));
        rows.push([o.roomId,q(o.x-x),q(o.z-z),q(heading),o.fi]);
        if (rows.length===12) break;
      }
      return rows;
    },
    follow(o,dt) {
      const f=street.frame;
      // The five-number walking packet cannot represent a seated pose.
      if (!f || !o.roomId || o.seat || o.attention || o.flee || o.hang || o.model.damaged) return false;
      if (f!==last) {
        last=f;
        poses.clear();
        if (Array.isArray(f.inside) && f.inside.length<=12) for (const r of f.inside) {
          if (!Array.isArray(r) || r.length!==5 || !keyOk(r[0]) || !r.slice(1).every(Number.isSafeInteger) ||
              Math.abs(r[1])>4500 || Math.abs(r[2])>4500 || Math.abs(r[3])>20000) continue;
          poses.set(r[0],r);
        }
      }
      const r=poses.get(o.roomId);
      if (!r || r[4]!==o.fi) return false;
      const x=f.x+r[1]/100,z=f.z+r[2]/100,b=o.model.bb;
      if (x<b.minX || x>b.maxX || z<b.minZ || z>b.maxZ) return false;
      const d=Math.hypot(x-o.x,z-o.z);
      const mix=d>1.5 ? 1 : Math.min(1,dt*12);
      o.walkT+=Math.min(.6,d*mix)*1.6;
      o.x+=(x-o.x)*mix;
      o.z+=(z-o.z)*mix;
      turnWalker(o,r[3]/100,dt);
      o.mesh.visible=true;
      o.mesh.position.set(o.x,o.y,o.z);
      o.mesh.rotation.y=o.heading;
      o.animate(o.walkT,d>.02 ? .7 : 0,0,d>.02 ? o.speed : 0);
      return true;
    }
  };
  changes.register('resident',(id,a)=>(keyOk(id) || venueId.test(id)) && a.length===4 && Number.isFinite(a[0]) &&
    a[0]>=0 && a[0]<=100 && a.slice(1).every(v=>Number.isFinite(v) && Math.abs(v)<=80),
  (id,[hp,vx,vy,vz],replay)=>{
    if (venueId.test(id)) {
      for (const p of actors(world.scene)??[]) {
        if (p.roomId!==id || p.dead || p.hp<=hp) continue;
        if (replay) restoreActor(p,hp);
        else source.hurt(p,{dmg:p.hp-hp,vx,vy,vz,remote:true});
      }
      return;
    }
    const i=sim.occupants.findIndex(p=>p.roomId===id);
    const p=sim.occupants[i];
    if (!p || p.dead || p.hp<=hp) return;
    if (replay) {
      if (!hp) sim._despawn(i);
      else p.hp=hp;
    } else source.hurt(p,{dmg:p.hp-hp,vx,vy,vz,remote:true});
  },(a,b)=>a[0]<=b[0]?a:b);
  return shared;
}

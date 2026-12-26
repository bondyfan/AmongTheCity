import { actorSource } from '../npc-impact.js';

const fallen = p => p.free && ['rag','down','ko','dead'].includes(p.state);

// Only a new blast can hurt somebody. With two breached walls in one step
// choose the strongest exposure, never two hits on the same body.
function exposure(p, site, ground) {
  const x=p.x-site.x, z=p.z-site.z;
  const y=(p.mesh.position?.y ?? ground)+.9-site.y;
  const range=Math.min(12,site.radius*1.45);
  const d=Math.hypot(x,y,z);
  if (!(d<range)) return;
  const strength=1-d/range, speed=1.5+strength*4.5;
  const scale=speed/Math.max(.5,Math.hypot(x,z));
  return {dmg:Math.round(20+125*strength),impact:7+strength*12,
    vx:x*scale,vy:1+3*strength,vz:z*scale,launch:true,panic:0,cause:'výbuch',by:'blast'};
}

// Hand the actual citizen to street physics. Upstairs residents stay under
// the building's floor and fall simulation until they reach street level.
function releaseResident(ctx,p,blow) {
  const list=ctx.world.interiors.occupants, i=list.indexOf(p);
  if (i<0 || p.hang || p.fall || !p.cit || !p.dispose) return false;
  const ground=ctx.peds.groundAt(p.x,p.z);
  if (Math.abs(p.mesh.position.y-ground)>1.2) return false;
  list.splice(i,1);
  p.model=null;
  Object.assign(p,{free:1,residentCasualty:true,dead:!!p.dead,arch:p.cit.arch?.key ?? 'm30',y:0,
    standPose:p.cit.standPose,ragdollPose:p.cit.ragdollPose,hitCd:1,_robbed:1,deadT:60,
    speed:0,vx:0,vy:0,vz:0,avx:0,avz:0,lieY:p.mesh.position.y-ground});
  ctx.peds.peds.push(p);
  if (p.dead) p.state='dead';
  else ctx.peds.hurt(p,blow);
  return true;
}

export function createLayer(ctx) {
  const seen=new Set(), pending=new Map();
  let assigned=new WeakSet(), disposed=false, retry=0, time=0;

  function assign(p,id) {
    if (!fallen(p) || p.carried) return;
    if (!p.rescueCase && ctx.ambulance.request(p)===false) {
      // The service only holds eight patients. Retry while this particular
      // person is still down. Never reopen an expired or interrupted ticket.
      return false;
    }
    if (p.rescueCase) p.rescueCase.incidentId ??= id;
    assigned.add(p);
    return true;
  }

  function update(dt,incidents) {
    if (disposed || !ctx.ambulance?.request || !ctx.peds?.peds || (!incidents.length && !pending.size)) return;
    time+=dt;
    const fresh=[];
    for (const site of incidents) {
      if (seen.has(site.id)) continue;
      seen.add(site.id);
      if (seen.size>128) seen.delete(seen.values().next().value);
      if (site.phase==='ignite' && site.age<=2 && site.intensity>0) fresh.push(site);
    }
    if (fresh.length) {
      const hits=new Map();
      function check(p,resident) {
        if (!p?.mesh || p.mesh.visible===false || p.carried || p.medic || pending.has(p)) return;
        if (fallen(p) && assigned.has(p)) return;
        if (!resident && !fallen(p) && !['walk','held','brawl'].includes(p.state)) return;
        for (const site of fresh) {
          const blow=exposure(p,site,site.groundY);
          if (!blow || blow.dmg<=(hits.get(p.mesh)?.blow.dmg ?? 0)) continue;
          hits.set(p.mesh,{p,resident,blow,id:site.id});
        }
      }
      for (const p of ctx.peds.peds) check(p,false);
      for (const p of ctx.world?.interiors?.occupants ?? []) check(p,true);
      // The normal hit/kill hooks may already have reserved a ticket by the
      // time hurt returns. Reuse it even on a simultaneous lethal impact.
      for (const row of [...hits.values()].sort((a,b)=>b.blow.dmg-a.blow.dmg)) {
        const {p,id,blow,resident}=row;
        if (resident) {
          if (!ctx.peds.hurt || !ctx.peds.groundAt || !p.cit) continue;
          if (!releaseResident(ctx,p,blow)) {
            if (!p.dead) actorSource(ctx.world).hurt(p,blow);
            // The building already applied the damage. Only transfer the
            // remaining motion when an injured occupant reaches the ground.
            pending.set(p,{id,blow:{...blow,dmg:0},until:time+18});
            continue;
          }
          if (p.roomId) ctx.world.interiors.sharedResidents?.hit(p,blow);
        } else if (!fallen(p)) {
          if (!(p.hp>0) || !ctx.peds.hurt || ctx.peds.hurt(p,blow)===false) continue;
        }
        if (assign(p,id)===false) pending.set(p,{id,until:time+90});
      }
    }
    if (!pending.size || retry>time) return;
    retry=time+.25;
    for (const [p,row] of pending) {
      if (row.until<=time) { pending.delete(p); continue; }
      if (row.blow) {
        if (!ctx.world?.interiors?.occupants?.includes(p)) { pending.delete(p); continue; }
        if (!releaseResident(ctx,p,row.blow)) continue;
        row.blow=null;
      }
      if (!ctx.peds.peds.includes(p) || assign(p,row.id)!==false) pending.delete(p);
    }
  }

  function reset() {
    seen.clear();
    pending.clear();
    assigned=new WeakSet();
    time=retry=0;
  }
  return {update,reset,dispose() { disposed=true; reset(); }};
}

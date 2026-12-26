// Citizens owned by a venue, not the street schedule. Only register gameplay
// actors explicitly. The player, remote avatars and movie extras never enter.
const venues = new WeakMap();
export function venueActor(scene,cit,floor,world,roomId) {
  let records = venues.get(scene);
  if (!records) venues.set(scene,records=new Set());
  const mesh=cit.group;
  const p=cit.casualty={cit,mesh,hp:100,state:'walk',floor,
    arch:cit.arch?.key, get x(){return mesh.position.x;},get z(){return mesh.position.z;}};
  if (roomId) {
    p.roomId=roomId;
    restoreActor(p,world?.interiors?.sharedResidents?.health(roomId)??100);
  }
  records.add(p);
  const dispose=cit.dispose;
  cit.dispose=()=>{ records.delete(p); dispose?.(); };
  return p;
}

// A streamed visitor who has already died is absent. Never replay a
// ragdoll, panic response or player penalty for a historical hit.
export function restoreActor(p,hp) {
  p.hp=hp;
  if (!hp) {
    p.dead=true;
    p.state='dead';
    p.mesh.visible=false;
  }
}

export function actors(scene) { return venues.get(scene); }

export function startFall(p,blow,world,floor) {
  const c=p.cit ?? p.body;
  if (!c?.beginFall) return;
  const v=c.state?.kind==='move' ? c.state.v * (c.group.scale.y||1) : 0;
  const yaw=c.group.rotation.y;
  const velocity=p.rideVelocity ?? {x:-Math.sin(yaw)*v,z:-Math.cos(yaw)*v,y:p.hang ? -1 : 0};
  p.rideVelocity=null;
  if (blow.bonnet !== undefined) return streetFall(c,blow,world,floor,velocity);
  return c.beginFall(blow,world,floor,velocity);
}

// Only a frontal strike can carry the torso over a bonnet. The solver
// recognises an object as a vehicle impulse and dimensions as a supporting
// surface. Keep the actual vehicle on the event for attribution.
function streetFall(c,blow,world,floor,velocity) {
  const car=blow.by;
  const panel={len:0,wid:0};
  const impulse={...blow,by:panel};
  // The roof is much steeper than a bonnet. At low speed the torso
  // rolls off the front panel before it could ride onto the roof.
  function placePanel() {
    const length=Math.min(car.len,1.65+Math.max(0,blow.impact-6)*.28);
    const forward=(car.len-length)*.5;
    panel.heading=car.heading;
    panel.x=car.x-Math.sin(car.heading)*forward;
    panel.z=car.z-Math.cos(car.heading)*forward;
    panel.y=(car.y ?? floor)-Math.max(0,9-blow.impact)*.035;
    panel.len=length;
    panel.wid=car.wid*.94;
  }
  if (blow.bonnet) placePanel();
  const surface=world?.footing;

  // Fall's room-floor guard rejects heights over 42 cm above the impact.
  // Keep the joint patch inside that band and carry the rest of a long
  // slope at the pelvis. Never follow a jump onto a different road deck.
  const {x:x0,z:z0}=c.group.position;
  function height(x,z) {
    const h=surface?.heightAt(x,z) ?? world?.heightAt?.(x,z,floor+.32);
    return Math.abs(h-floor) <= .45+.20*Math.hypot(x-x0,z-z0) ? h : floor;
  }
  const local=h=>Math.max(floor-.4,Math.min(floor+.4,h));
  const footing={heightAt:(x,z)=>local(height(x,z))};
  const step=c.beginFall(impulse,{footing,interiors:world?.interiors,stores:world?.stores},floor,velocity);
  if (!step) return;
  return dt=>{
    if (blow.bonnet) placePanel();
    const done=step(dt);
    const pos=c.group.position, h=height(pos.x,pos.z);
    pos.y+=h-local(h);
    return done;
  };
}

export function carBlow(car) {
  const speed=car.speed||0;
  const c=Math.cos(car.heading),s=Math.sin(car.heading),lat=car._lat||0;
  return {by:car,vx:-s*speed+c*lat,vz:-c*speed-s*lat,vy:Math.min(4,Math.hypot(speed,lat)*.24)};
}

export function actorSource(world) {
  return {
    local:true,
    hurt(p,blow) {
      if (p.dead) return false;
      p.hp=Math.max(0,(p.hp??100)-blow.dmg);
      if (!p.hp) {
        p.dead=true;
        const y=p.floor ?? p.y ?? p.mesh.position.y;
        p.fall=startFall(p,blow,world,y);
        p.state=p.fall?'rag':'dead';
        p.speed=p.flee=p.vy=0;
        p.hang=null;
        if(!p.fall && p.mesh.rotation) {
          p.cit?.ragdollPose?.();
          p.mesh.rotation.x=Math.PI/2;
          p.mesh.position.y=y+.16;
        }
      } else {
        p.cit?.act?.('hitChest',.11,1,'upper');
      }
      if (p.roomId) world.interiors?.sharedResidents?.hit(p,blow);
      if (!blow.remote || p.medic) p.onHurt?.(blow);
      if(!p.flee && world.interiors?.occupants?.includes(p)) world.interiors._panic?.(p.x,p.z,6);
      return true;
    }
  };
}

export function stepActor(p,dt) {
  if(!p.fall) return;
  const done=p.fall(dt);
  if(p.model) {
    p.x=p.mesh.position.x; p.z=p.mesh.position.z;
  }
  if(done) { p.fall=null; p.state='dead'; }
}

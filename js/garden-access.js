import { foldGate } from './garden-gates.js';

// Only a trajectory across the threshold calls a gate. In particular,
// following the pavement, waiting behind the fence or a dog running up to
// it does not open it. Once in use, protect the whole fold and rear bumper.
function crossing(g,p,vx,vz,car) {
  const x=p.x-g.x,z=p.z-g.z;
  if (Math.abs(x)>24 || Math.abs(z)>24 || Math.abs((p.y??p.mesh?.position.y??g.y)-g.y)>1.65) return false;
  const u=x*g.ux+z*g.uz,v=z*g.ux-x*g.uz;
  let width=.38,depth=.38;
  if (car) {
    const s=Math.sin(p.heading),c=Math.cos(p.heading);
    const along=Math.abs(s*g.ux+c*g.uz),across=Math.abs(c*g.ux-s*g.uz);
    width=(p.len*along+p.wid*across)*.5;
    depth=(p.len*across+p.wid*along)*.5;
  }
  const half=g.span*.5;
  // A stopped person in the passage or a parked car is still an obstacle.
  // Leave enough space on the inner side for the intermediate hinges.
  const pad=g.travel>0 ? .19 : .05;
  const inward=g.travel>0 ? g.length : 0;
  if (Math.abs(u)<half+width+pad && v<depth+pad && v>-(depth+pad+inward)) return true;
  const normal=vz*g.ux-vx*g.uz,along=vx*g.ux+vz*g.uz;
  if (v*normal>=0 || Math.abs(normal)<Math.max(.15,Math.abs(along)*.35)) return false;
  if (car && g.kind!=='drive' && g.span<p.wid+1) return false;
  const t=(Math.abs(v)-depth-(v<0?g.length:0))/Math.abs(normal);
  if (t>(car ? 1.12 : .85)) return false;
  return Math.abs(u+along*Math.max(0,t))<half+(car?width-.32:.05);
}

function active(g,env,cars,people,residents) {
  const {player,playerCar,vx,vz}=env;
  // This runs before Player.update. The dog's later "gone" flag uses
  // walkingFrame, which is still false here even for somebody on foot.
  if (!playerCar && player && crossing(g,player,vx,vz,false)) return true;
  if (playerCar && vehicle(g,playerCar)) return true;
  for (const list of [people,residents]) if (list) for (const p of list) {
    if (Math.abs(g.x-p.x)>10 || Math.abs(g.z-p.z)>10) continue;
    const speed=p.wait>0 ? 0 : p.speed||0;
    if (crossing(g,p,-Math.sin(p.heading)*speed,-Math.cos(p.heading)*speed,false)) return true;
  }
  if (cars) for (const p of cars) if (vehicle(g,p)) return true;
  return false;
}

function vehicle(g,p) {
  if (Math.abs(g.x-p.x)>24 || Math.abs(g.z-p.z)>24 || !p.wid || !p.len || p.air) return false;
  const s=Math.sin(p.heading),c=Math.cos(p.heading);
  return crossing(g,p,-s*p.speed+c*(p._lat||0),-c*p.speed-s*(p._lat||0),true);
}

export function updateGates(stream,dt) {
  if (!stream.gated.size || !dt) return;
  const env=stream.access;
  if (!env) return;
  const {player,peds}=env;
  env.playerCar=env.driving?.();
  const focus=env.playerCar??player;
  if (!focus) return;
  // Actual velocity also covers walking backwards and strafing. Ignore warps.
  const dx=focus.x-env.x,dz=focus.z-env.z;
  const scale=dx*dx+dz*dz<(dt*13)**2 ? 1/dt : 0;
  env.vx=scale ? dx*scale : 0;
  env.vz=scale ? dz*scale : 0;
  env.x=focus.x; env.z=focus.z;
  let cars;
  for (const item of stream.gated) for (const g of item.gates) {
    // carHulls has a 30 m radius. A parked vehicle must still hold the
    // leaves apart after the driver walks away. Sleeping gates only need
    // occasional checks for a distant resident or an approaching vehicle.
    const near=(g.x-focus.x)**2+(g.z-focus.z)**2<22**2;
    if (!near && !g.travel && !g.fresh) {
      g.sleep=(g.sleep??0)-dt;
      if (g.sleep>0) continue;
      g.sleep=.16;
    }
    if (near) cars??=stream.world.carHulls?.(focus) ?? peds?.cars ?? [];
    const traffic=near ? cars : g.travel || g.fresh ? stream.world.carHulls?.(g) ?? peds?.cars : peds?.cars;
    const inUse=active(g,env,traffic,peds?.peds,stream.world.interiors?.occupants);
    g.hold=inUse ? .85 : Math.max(0,g.hold-dt);
    const target=g.hold>0 ? 1 : 0;
    const step=dt/(target ? (g.kind==='drive' ? 1.05 : .72) : 1.24);
    const next=g.fresh ? target : target ? Math.min(1,g.travel+step) : Math.max(0,g.travel-step);
    g.fresh=false;
    if (next===g.travel) continue;
    foldGate(g,next);
    for (const p of g.leaves) if (!p.broken) {
      p.clear?.();
      stream.mountPiece(p,item.high);
    }
  }
}

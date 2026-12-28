import { counterRoom, windowDisplay } from './fixtures.js';

// Keep the shop in street space while the host swaps its distant wall for
// the detailed shell. A streamed-out or destroyed wall loses its display.
export function scanButchers(sim,focus,hosts) {
  if(!hosts.length && !sim.butchers?.size)return;
  const live=sim.butchers??new Map(),keep=new Set();
  for(const f of hosts) {
    const model=sim.models.get(f._id);
    if(model?.damaged || f.sealed || (!model && sim.world.built && !sim.world.built.get(f._home)))continue;
    for(const unit of f._butchers) {
      const {x,z,nx,nz,door}=unit.e;
      if(Math.hypot(focus.x-x,focus.z-z)>85)continue;
      if(sim.world.terrain?.ready?.(x,z)===false)continue;
      const y=sim.world.walkY(door[0]+nx*.75,door[1]+nz*.75);
      if(!Number.isFinite(y))continue;
      let display=live.get(unit);
      if(!display) {
        display=windowDisplay(unit);
        display.group.rotation.y=Math.atan2(nx,nz);
        sim.scene.add(display.group);
        live.set(unit,display);
      }
      display.group.position.set(x,y+.045,z);
      keep.add(unit);
    }
  }
  for(const [unit,display] of live)if(!keep.has(unit)) {
    display.dispose();
    live.delete(unit);
  }
  sim.butchers=live;
}

export function atButcher(sim,player) {
  if(!sim?.butchers?.size)return;
  for(const [unit,{group}] of sim.butchers) {
    if(Math.abs(player.y-group.position.y)>1.3)continue;
    const {door,nx,nz}=unit.e;
    const a=player.pos.x-door[0],b=player.pos.z-door[1],d=a*nx+b*nz;
    if(d>.05 && d<2.6 && Math.abs(a*nz-b*nx)<.98)return {...unit,room:counterRoom};
  }
}

import { CHUNK } from '../../../config.js';
import { planToWorld } from '../../../interiors.js';
import { homeDetails, nearbyFlat } from '../../../panel-home.js';
import { PanelVisit } from '../../../panel-visit.js';

// Pardubice, tile 0_-1. Identify the mapped house by its outer ring, not
// by insertion order in the city index. The latter changes with streaming.
export function findBlock(sim) {
  const x=343.6, z=-280;
  const cell=sim.city.chunkIndex.get(Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK));
  return cell?.buildings.find(f=>f.o[0][0]===x && f.o[0][1]===z && f.lv===4);
}

// Prefetch sheds distant models directly inside Interiors.update. There is
// no resident-camera list in that scan. Protect just this model for the
// synchronous scan, leaving reset, damage, stale ground and teardown alone.
function retainDuringScan(sim,model) {
  const original=sim.update, own=Object.hasOwn(sim,'update');
  let retained=model;
  function update(dt,...args) {
    if(!retained || !this.prefetch || this._scanT>dt || this.visit.house || this.visit.rooms)
      return original.call(this,dt,...args);
    const drop=this._drop, local=Object.hasOwn(this,'_drop');
    function release(id) {
      if(retained && id===retained.f._id && this.models.get(id)===retained &&
          !retained.damaged && !this._stale(retained)) return;
      return drop.call(this,id);
    }
    this._drop=release;
    try { return original.call(this,dt,...args); }
    finally {
      if(this._drop===release) {
        if(local) this._drop=drop;
        else delete this._drop;
      }
    }
  }
  sim.update=update;
  return ()=>{
    retained=null;
    if(sim.update!==update) return;
    if(own) sim.update=original;
    else delete sim.update;
  };
}

export function flatVisit(sim,stage,root) {
  const feature=findBlock(sim);
  if(!feature) return;
  const id=feature._id;
  // Keep the number of shader lights unchanged. Use only the dormant
  // pair reserved by InteriorVisit, never a player's occupied room.
  const lamps={lights:sim.visit.lights};
  let snapshot,house,unit,saved,releaseScan;
  // Only promote the same BuildingModel used for collision and street
  // rendering. Never spawn the usual residents or advance lifts/doors.
  function enter() {
    const previous=sim.models.get(id);
    if(previous?.damaged) return false;
    const model=previous ?? sim._model(feature,true);
    house=model?.house;
    if(!house) {
      if(model && !previous) sim._drop(id);
      return false;
    }
    snapshot={previous,fi:house.fi,detail:house.detail,transit:house.inTransit,
      flat:house.flat,hidden:model.roomsHidden};
    model.ensureInterior();
    model.showRooms(true);
    house.show(1,true);
    unit=house.floor.units.find(u=>u.door.num===1);
    if(!unit || unit.side!==1 || unit.depth<4 || unit.span<5.6 || !unit.windows.length) return false;
    const {door}=unit,fr=house.p.fr;
    const origin=planToWorld(fr,door.u,door.v,{});
    stage.position.set(origin.x,house.floor.y,origin.z);
    stage.rotation.y=fr.yaw;
    stage.updateMatrix();
    const inside=planToWorld(fr,door.u+1,door.v+1.6,{});
    if(nearbyFlat(house,inside)!==unit) return false;
    house.flat=unit;
    house.home.draw(homeDetails(house,unit));
    lamps.house=house;
    lamps.pos=inside;
    // The chunk immediately relinquishes this shell, even on a cut on
    // the same frame the low-detail streamer promoted the building.
    if(!previous) sim.world.hideBuilding(feature);
    releaseScan?.();
    releaseScan=retainDuringScan(sim,model);
    return true;
  }
  function show() {
    if(sim.visit.house || sim.visit.rooms) return false;
    if(!house || sim.models.get(id)!==house.m) {
      if(!enter()) return false;
    }
    if(house.m.damaged || !unit || house.flat!==unit) return false;
    house.m.showRooms(true);
    if(root.visible) {
      saved ??= lamps.lights.map(l=>({position:l.position.clone(),color:l.color.clone(),intensity:l.intensity}));
      PanelVisit.prototype.illuminate.call(lamps);
    }
    // A low preset normally retires all shells outside the walker's reach.
    // Keep only this room through the next single-model demotion pass.
    const queued=sim._demote?.indexOf(house.m) ?? -1;
    if(queued>=0) sim._demote.splice(queued,1);
    return true;
  }
  function dispose() {
    releaseScan?.();
    if(saved && !sim.visit.house && !sim.visit.rooms) lamps.lights.forEach((l,i)=>{
      l.position.copy(saved[i].position);
      l.color.copy(saved[i].color);
      l.intensity=saved[i].intensity;
    });
    if(!house || sim.models.get(id)!==house.m || sim.visit.house===house || house.m.damaged) return;
    if(!snapshot.previous) {
      sim._drop(id);
      sim.world.unhideBuilding(feature);
      return;
    }
    const {fi,detail,transit,flat,hidden}=snapshot;
    house.m.showRooms(!hidden);
    house.show(fi,detail,transit);
    house.flat=flat;
    house.home.draw(flat ? homeDetails(house,flat) : []);
  }
  return {show,dispose,get unit(){return unit;},get glass(){return house?.m._glass;},
    get model(){return house?.m;}};
}

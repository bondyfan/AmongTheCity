import { parkingCheck } from './parking.js';
import { budgetColor } from '../../netvehicles.js';
import { standsIn } from '../../parkinglots.js';
import { live, validOffer, matches, near, ticket } from './protocol.js';

const inUse = (p,c) => p.inCar === c || p.boarding?.veh === c || p.exiting?.veh === c || p.doorCar === c;

// Build a separate, empty vehicle only while the owner is publishing a
// fresh parking offer. Never borrow a public fleet object or claim by plate.
export function guestSide(ctx,alarm) {
  const publicParking = parkingCheck(ctx.world);
  const {net,player,parked,vehicles,driving,leaveCar,driverless,notify} = ctx;
  const copies = new Map(), pending = new Map();
  let active, now = 0, nextSpawn = 0;
  const local = () => ({x:player.pos.x,y:player.y,z:player.pos.z});
  const get = c => {
    const row = copies.get(c?.securityOwner);
    return row && row.car === c ? row : null;
  };

  function valid(r,confirm) {
    if (!r || r.retired) return false;
    const s = live(net,r.uid), o = s?.guard;
    if (r.joined !== s?.joined || !matches(o,r.offer) || !r.riding && !publicParking(o)) return false;
    if (o.u == null) return !confirm && !r.granted;
    return active === r && o.u === net.uid && o.n === r.req?.n &&
      (!r.req.grant || r.req.grant === o.grant);
  }
  function canAttempt(c) {
    if (!c?.securityCopy) return true;
    const row = get(c);
    return valid(row,false) && (!active || active === row);
  }
  function authorized(c) {
    return !c?.securityCopy || valid(get(c),true);
  }
  function retire(r) {
    const c = r.car;
    if (!r.retired) {
      r.retired = true;
      if (active === r) active = null;
      if (player.boarding?.veh === c) player.cancelBoarding();
      if (driving() === c) {
        // A revoked trip ends at a standstill, even on a lost socket.
        c.speed = c._lat = c.vGround = c.yaw = 0;
        leaveCar(c);
        notify('Vůz se vrací majiteli.');
      }
      alarm.stop(c);
    }
    if (inUse(player,c) || driving() === c) return;
    copies.delete(r.uid);
    driverless?.active.delete(c);
    const list = parked(), i = list.indexOf(c);
    if (i >= 0) list.splice(i,1);
    // retireFromWater owns a submerged car until it disappears.
    if (!c.sinking && vehicles.cars.has(c)) vehicles.remove(c);
  }

  function event(c,kind) {
    if (!c.securityCopy) return true;
    const r = get(c);
    if (kind === 'cancel') {
      if (r && active === r && driving() !== c) retire(r);
      return true;
    }
    if (!canAttempt(c)) return false;
    if (kind === 'attempt') {
      if (active === r) return true;
      if (!near(local(),c,5)) return false;
      active = r;
      r.req = {u:r.uid,id:r.offer.id,n:ticket(),stage:0};
      r.until = now + 5;
    }
    if (active !== r) return false;
    if (kind === 'unlock' || kind === 'drive' || kind === 'ignition') {
      if (!authorized(c)) return false;
      if (kind === 'unlock') {
        const grant = live(net,r.uid)?.guard?.grant;
        if (!grant) return false;
        r.req.grant = grant;
        r.req.stage = 1;
      }
      if (kind === 'drive') r.req.stage = 3;
    }
    return true;
  }

  function spawn(uid,s,here) {
    const o = s.guard;
    if (!validOffer(o) || o.u != null || !near(o,here,85) || near(o,here,2.7) || !publicParking(o)) return;
    const prev = pending.get(uid);
    if (!prev || !matches(o,prev.o) || prev.joined !== s.joined) {
      pending.set(uid,{o,joined:s.joined,since:now,first:s});
      return;
    }
    // A cached state received on joining does not prove a live owner.
    if (prev.first === s || now < prev.since + .25 || now < nextSpawn) return;
    const overlap = c => near(o,c,7) && standsIn(c.x,c.z,o.x,o.z,o.h,c.heading);
    if (parked().some(overlap) || (driving() && overlap(driving()))) return;
    const color = budgetColor(o.k,o.c);
    if (color !== o.c) return;
    const c = vehicles.add(o.k,o.x,o.z,o.h,color,o.l);
    if (!c) return;
    Object.assign(c,{securityCopy:true,securityOwner:uid,_lockDraw:1,y:o.y,ignition:'off'});
    c.mesh.position.y = o.y;
    parked().push(c);
    copies.set(uid,{uid,car:c,offer:o,joined:s.joined});
    nextSpawn = now + .5;
    pending.delete(uid);
  }

  function step(dt,online) {
    now += dt;
    for (const [uid,r] of copies) {
      const c = r.car;
      if (!online || !valid(r,false) || c.sinking || c.gone || c.rocketWreck || c.damage >= 1 ||
          !vehicles.cars.has(c)) { retire(r); continue; }
      if (r !== active) {
        if (!near(local(),c,115) || !near(c,r.offer,.6) || driving() === c || c.unlocked) retire(r);
        continue;
      }
      if (!r.granted && authorized(c)) {
        r.granted = true;
        r.until = now + 120;
      }
      if (now > r.until || (!r.granted && driving() === c)) { retire(r); continue; }
      if (driving() === c) {
        if (!r.riding) {
          if (r.req.stage < 1) { retire(r); continue; }
          r.riding = true;
          r.until = now + 185;
          r.req.stage = Math.max(r.req.stage,2);
        }
      } else if (r.riding || !near(local(),c,6)) retire(r);
    }
    for (const [uid,p] of pending) {
      if (!online || !net.remotes.has(uid) || now > p.since + 4) pending.delete(uid);
    }
    if (!online || copies.size >= 4 || !leaveCar || !vehicles?.add) return;
    const here = local();
    for (const [uid] of net.remotes) {
      if (copies.has(uid)) continue;
      const s = live(net,uid);
      if (s?.guard) spawn(uid,s,here);
      if (copies.size >= 4) break;
    }
  }

  function dispose() {
    for (const r of copies.values()) retire(r);
    pending.clear();
  }
  // NetGame has a separate wall clock. Boarding can finish between two
  // simulation samples. Always send the seat and the claim in the same frame.
  function claim() {
    if (!active) return;
    const {car,req} = active;
    if (driving() === car && req.stage === 1) return {...req,stage:2};
    if (req.stage >= 2 && driving() !== car) return;
    return req;
  }
  return {canAttempt,authorized,step,event,dispose,claim,mods:c=>get(c)?.offer.m ?? 0};
}

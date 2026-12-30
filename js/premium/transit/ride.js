import { safeFoot } from '../../police-station/transfer.js';
import { chunkKey } from '../../geo.js';
import { nearestSeg } from '../../roadsegments.js';
import { MODE_TRAM } from '../../tiledata.js';
import { boardingNow, cabin, currentService, doorOffer, onFoot } from './service.js';
import { canExit, distance, nextExit, platform, stopName } from './network.js';
import { boardingPath, exitPath, stride } from './passage.js';

// Prefer the pavement beside the door. Never place the rider on the far
// side of the bus, on an adjacent deck, in traffic or through a shelter.
function landing(ctx,at,stop,doorZ) {
  const c = Math.cos(at.heading), s = Math.sin(at.heading);
  function tryPlace(x,z) {
    const right = (x-at.x)*c-(z-at.z)*s;
    if (right < at.width/2+.44 || right > 13 || Math.abs((x-at.x)*s+(z-at.z)*c)>11) return null;
    const pos = safeFoot(ctx.world,x,z);
    if (!pos || Math.abs(pos.y-at.y)>1.35 || ctx.waterPlay?.waters?.entry(x,z,pos.y)) return null;
    // A neighbouring tram track may be empty now, but is no place to alight.
    const near = {};
    for (const rail of ctx.world.city.chunkIndex.get(chunkKey(x,z)).rails ?? []) {
      if (rail.t !== 'tram' || rail.tunnel || !rail.p?.length) continue;
      nearestSeg(rail,x,z,2,near);
      if (near.d<1.9) return null;
    }
    const y = ctx.world.supportY?.(x,z,pos.y+.4) ?? pos.y;
    if (!Number.isFinite(y) || Math.abs(y-pos.y)>.4) return null;
    return { x, z, y, heading:at.heading-Math.PI/2 };
  }
  if (doorZ!=null) {
    for (const along of [doorZ,doorZ+.85,doorZ-.85]) {
      for (let d=at.width/2+1.6;d<9;d+=.55) {
        const spot=tryPlace(at.x+d*c+along*s,at.z-d*s+along*c);
        if (spot) return spot;
      }
    }
    return null;
  }
  if (stop) {
    for (const offset of [0,1.1,-1.1,2.1]) {
      const spot = tryPlace(stop.x+s*offset,stop.z+c*offset);
      if (spot) return spot;
    }
  }
  for (const along of [0,1.5,-1.5]) {
    for (let d=at.width/2+1; d<9; d+=.8) {
      const spot = tryPlace(at.x+d*c+along*s,at.z-d*s+along*c);
      if (spot) return spot;
    }
  }
  return null;
}

function place(player,at) {
  const { x, z, y, heading } = at;
  player.pos.x=x;
  player.pos.z=z;
  player.y=y+(at.floor ?? 0);
  player.heading=heading;
  player.speed=player.vy=0;
  player.grounded=true;
  player.mesh.position.set(x,player.y,z);
  player.mesh.rotation.y=heading;
}

function next(service) {
  const { line,i,limit } = service;
  return nextExit(line,i - (line.mode !== MODE_TRAM && !service.halted ? 1 : 0),limit);
}

// A normal passenger never takes ownership of a vehicle, writes AI state,
// buys a train ticket or relies on an entitlement. The host steps us only
// after the live fleet moves. Leaving the phone does not end a journey.
export function makeRides(ctx) {
  let ride = null;
  const tell = message => ctx.hint?.(message);
  function crossing(walk) {
    ride.walk=walk;
    ctx.cityLife.buses.crossing=walk && {key:ride.key,walk};
  }

  function finish(spot,message) {
    const current = ride;
    if (!current) return;
    crossing(null);
    ride = null;
    const p = current.player;
    if (p.transitRide !== current) return;
    p.transitRide = null;
    if (p !== ctx.player || p.ragdoll || p.held != null || p.inCar || p.boarding ||
        p.exiting || p.bike || ctx.trains?.riding || ctx.vitals?.down?.()) return;
    place(p,spot);
    p._stand?.();
    ctx.career?.transferred?.();
    ctx.camReset?.();
    if (message) tell(message);
  }

  function cancel(message) {
    if (!ride) return;
    const { at, safe } = ride;
    // A vanished vehicle can leave the player between stops. Look for a
    // local kerb before restoring the last known safe platform.
    if (ride.walk && !ride.walk.exit && !ride.walk.clear) return finish(ride.walk.spot,message);
    const near = !ctx.signal.aborted && ride.player === ctx.player && landing(ctx,at,null);
    finish(near || safe,message);
  }

  function exitAt(service) {
    if (ride.walk || !service.open || !canExit(ride.line,service.i)) return false;
    if (ride.line.mode!==MODE_TRAM) {
      const walk=exitPath(ctx,service,z=>landing(ctx,ride.at,null,z));
      if (!walk) return false;
      ride.safe=walk.spot;
      crossing(walk);
      return true;
    }
    const spot = landing(ctx,ride.at,platform(ctx,ride.line,service.i));
    if (!spot) return false;
    finish(spot,'Výstup · '+stopName(service.line,service.i));
    return true;
  }

  function use() {
    if (!ride) return;
    if (ride.walk) return;
    const service = currentService(ctx,ride);
    if (!service) return cancel('Spoj skončil.');
    if (exitAt(service)) return;
    if (ride.stopped>45) return cancel('Výstup ze stojícího vozu.');
    const i = next(service);
    if (i < 0) return tell('Hledám volné místo k výstupu.');
    ride.target = i;
    tell('Vystoupíš na zastávce '+stopName(ride.line,i));
  }

  function board(key,target,direct=false) {
    if (ride || ctx.signal.aborted || !ctx.profileKey() || ctx.isBusy() || !onFoot(ctx))
      return 'Nastoupit můžeš pěšky ve volné hře.';
    const service = boardingNow(ctx,direct).find(s=>s.key===key);
    if (!service || (direct && service.left<2)) return 'Dveře se zavírají nebo stojíš daleko od vozu.';
    const { line,i,limit,vehicle } = service, p = ctx.player;
    const dest = target ?? nextExit(line,i,limit);
    if (!Number.isInteger(dest) || dest<=i || dest>=limit || !canExit(line,dest))
      return 'Zvol jinou výstupní zastávku na tomto spoji.';
    const at = cabin(ctx,service);
    const walk=line.mode!==MODE_TRAM && boardingPath(ctx,service,direct);
    if (line.mode!==MODE_TRAM && !walk) return 'Průchod není volný nebo už nestihneš nastoupit.';
    const safe = walk ? walk.spot : landing(ctx,at,platform(ctx,line,i));
    if (!safe) return 'U dveří není bezpečné místo. Zkus další zastávku.';
    p.transitRide = ride = { key, player:p, vehicle, line, at, safe, target:dest, from:i,
      service, checked:i, next:next(service), use, stopped:0, probe:0 };
    ctx.input?.cancelCombat?.();
    p.aimLock=p.sprinting=false;
    p._stand?.();
    p.speed=0;
    p.landT=-1;
    if (walk) crossing(walk);
    else { place(p,at); ctx.camReset?.(); }
    tell('Linka '+line.ref+' · Výstup '+stopName(line,dest)+' · E pro dřívější výstup');
    return '';
  }

  function choose(i) {
    if (ride?.walk?.exit) return false;
    const service = ride && currentService(ctx,ride);
    if (!service || !Number.isInteger(i) || i<service.i || i>=service.limit || !canExit(ride.line,i)) return false;
    if (i===service.i && (service.halted || ride.line.mode===MODE_TRAM)) return exitAt(service);
    ride.target=i;
    tell('Výstup · '+stopName(ride.line,i));
    return true;
  }

  function step(dt) {
    if (!ride) return;
    const p = ride.player;
    if (ctx.player !== p || p.transitRide !== ride || p.ragdoll || p.held != null ||
        p.inCar || p.boarding || p.bike || ctx.trains?.riding || ctx.vitals?.down?.()) return finish(ride.safe);
    if (!ctx.profileKey() || ctx.signal.aborted) return cancel();
    if (ride.walk?.kerb) {
      if (stride(ctx,ride.walk,ride.service,dt)==='done')
        finish(ride.walk.spot,'Výstup · '+stopName(ride.line,ride.walk.i));
      return;
    }
    const service = currentService(ctx,ride);
    if (!service) return cancel('Spoj skončil. Jsi zpět na bezpečném místě.');
    const { i,line,open } = service;
    const at = cabin(ctx,service);
    if (![at.x,at.z,at.y,at.heading].every(Number.isFinite) || distance(ride.at,at)>30)
      return cancel('Spoj byl přerušen.');
    ride.service=service;
    ride.at=at;
    ride.vehicle=service.vehicle;
    ride.next=next(service);
    ride.stopped=Math.abs(at.speed)<.3 ? ride.stopped+dt : 0;
    if (ride.walk) {
      const walk=ride.walk;
      const status=stride(ctx,walk,service,dt);
      if (status==='walking') return;
      if (status==='interrupted') {
        if (!walk.exit) return finish(walk.spot,'Dveře se zavřely.');
        tell('Dveře se zavřely. Vystoupíš na další zastávce.');
      } else if (walk.exit) return finish(walk.spot,'Výstup · '+stopName(line,walk.i));
      crossing(null);
      p._stand?.();
    }
    place(p,at);
    if (open && canExit(line,i) && (i !== ride.checked || (i>=ride.target && (ride.probe-=dt)<=0))) {
      ride.checked=i;
      ride.probe=.5;
      if (i>=ride.target || ride.next<0) {
        if (exitAt(service)) return;
        if (!ride.warned) {
          ride.warned=true;
          tell('Výstup je zablokovaný. Vystoupíš na nejbližším volném místě.');
        }
      } else {
        const spot=landing(ctx,at,platform(ctx,line,i));
        if (spot) { ride.safe=spot; tell(stopName(line,i)+' · E pro výstup'); }
      }
    }
    if (ride.stopped>45 && !ride.notified) {
      ride.notified=true;
      tell('Spoj stojí. Pro bezpečný výstup stiskni E nebo otevři MHD.');
    }
    if (!ride.stopped) ride.notified=false;
  }

  return { get current() { return ride; }, offer:()=>doorOffer(ctx), board, choose, use, step, dispose:()=>cancel() };
}

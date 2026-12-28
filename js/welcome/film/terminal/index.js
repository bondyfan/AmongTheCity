import { group, parts, ease } from './parts.js';
import { makeBus, boardX, stopX, laneZ, freeBerth, approachTime } from './bus.js';
import { platform } from './platform.js';
import { maskTraffic } from '../pursuit/traffic.js';
import { sweep } from './sweep.js';
import { orbit } from './orbit.js';

const mix = (a,b,u) => a+(b-a)*u;

function frame(ctx, ground, reduced, mobile, bus, t) {
  const { pos, y } = ctx.player;
  const py = y ?? ground(pos.x,pos.z);
  const dx = bus?.axle.parent.position.x ?? 0;
  const start = dx ? 5.72 : 5.32;
  const follow = orbit(ctx,py,t,mobile,reduced,start);
  if (t>=start) return follow;
  const [px,ey,pz] = follow.eye, [tx,ty,tz] = follow.target;

  // In gridlock use the real service only. Rise through the space between
  // the platform roof and the lane before crossing above the queue.
  if (!bus) {
    const pass = ease(1.7,5.25,t), pan = ease(.4,4.7,t);
    const lift = ease(0,1.8,t)*(1-ease(3.75,5.25,t));
    return {
      eye:[mix(21,px,pass),mix(ey,py+4.65,lift),mix(-133.57,pz,pass)],
      target:[mix(31,tx,pan),ty,mix(laneZ,tz,pan)],
      fov:mix(43,follow.fov,pass),
    };
  }

  // Slip past the front bumper before moving across the live lanes.
  const pull = ease(0,2.88,t), aim = ease(.48,2.86,t);
  const leave = ease(reduced ? 3.09 : 3.35,5.32,t);
  const reveal = ease(3.76,5.02,t);
  const dz = bus.axle.parent.position.z;
  const platformY = ground(boardX+dx,laneZ-2.6+dz);
  // Start beyond the real timetable case at x=22.1. Hold the queue in
  // three-quarter rear view as the bus draws level with the island.
  const x = mix(reduced ? 23.88 : 24.29,23.64,pull);
  const z = mix(reduced ? -136.93 : -136.12,-137.52,pull);
  // At the main berth, clear the timetable before crossing its kerb.
  // The shorter, reduced-motion approach already passes on the other side.
  const slip = reduced || dx ? ease(3.55,4.52,t) : ease(3.31,4.34,t);
  // The station flight ends at rest. Acquire the already moving door
  // gradually, so position, sight line and focal length all join at rest.
  const from = mix(bus.startX,bus.axle.position.x,ease(0,.64,t))-(mobile ? 4.52 : 5.01);
  const across = ease(dx<0 ? 4.52 : dx>0 ? 4.18 : 4.32,start,t);
  const view = {
    eye: [
      mix(mix(x,20.14,slip)+dx,px,across),
      mix(mix(platformY+mix(reduced ? 1.65 : 1.03,2.02,pull),py+2.05,leave),ey,ease(4,4.75,t)),
      mix(z+dz,pz,leave),
    ],
    target: [
      mix(mix(from,mobile ? 24.14 : 25.03,aim)+dx,tx,reveal),
      mix(platformY+mix(1.47,1.13,aim),ty,reveal),
      mix(mix(laneZ,laneZ-1.26,aim)+dz,tz,reveal),
    ],
    fov: mix(mix(reduced ? 34 : 26,44,ease(.12,2.54,t)),follow.fov,leave),
  };
  if (dx && t>3.64 && t<5.02) {
    // At a second berth the two subjects can be almost 20 m apart.
    // Sweep the angle instead of dragging the look point past the lens.
    const [ex,ey,ez]=view.eye;
    const turn=ease(3.64,4.59,t);
    const doorX=dx+(mobile ? 24.14 : 25.03)-ex;
    const doorZ=mix(laneZ-1.26+dz-ez,4.8,turn);
    const yaw=mix(Math.atan2(doorX,doorZ),Math.atan2(tx-ex,tz-ez),turn);
    const reach=mix(Math.hypot(doorX,doorZ),Math.hypot(tx-ex,tz-ez),turn);
    view.target[0]=ex+Math.sin(yaw)*reach;
    view.target[2]=ez+Math.cos(yaw)*reach;
    view.target[1]=mix(view.target[1],ey-.16*reach,Math.sin(Math.PI*turn));
  }
  return view;
}

export function createShot({ctx, root, reduced, mobile, ground, extended}) {
  // Reserve one photographed lane during boarding, even when the real
  // timetable has filled every berth. Never interrupt the running service.
  const boarding = extended && !reduced;
  const atIsland = car => car.x>-18 && car.x<94 && Math.abs(car.z-laneZ-.019*(car.x-22))<2.85;
  const lane = boarding && maskTraffic(ctx, atIsland);
  let service;
  const stage = group(root,'terminal-platform');
  const resources = new Set();
  let disposed = false;
  const own = resource => { resources.add(resource); return resource; };
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (lane) lane.restore();
    stage.removeFromParent();
    for (const resource of resources) resource.dispose();
    resources.clear();
  }
  try {
    const dx = boarding ? 0 : freeBerth(ctx.traffic?.cars);
    if (dx == null) return {
      sample:t=>disposed ? undefined : frame(ctx,ground,reduced,mobile,null,Math.max(0,t)),
      dispose,
    };
    const dz = .019*dx;
    stage.position.set(dx,0,dz);
    const localGround = (x,z)=>ground(x+dx,z+dz);
    const surface = ctx.world?.terrain;
    const terrain = surface?.heightAt ? {heightAt:(x,z)=>surface.heightAt(x+dx,z+dz)} : null;
    const kit = parts(own);
    const bus = makeBus(stage,kit,own,localGround);
    const busTime = !boarding && approachTime(ctx.traffic?.cars,dx);
    const island = boarding ? group(stage,'terminal-island') : stage;
    const people = platform(island,bus,kit,own,localGround,mobile,terrain,boarding);
    function sample(t) {
      if (disposed) return;
      if (boarding) {
        // At the nose the coach masks the whole berth. Pick up the
        // scheduled vehicle in its place if it is waiting here. With an
        // empty berth, close the doors and let the coach drive out of view.
        if (t < 1.8) service = undefined;
        else if (service === undefined) service = [...(ctx.traffic?.cars ?? [])].find(car =>
          atIsland(car) && (car.kind === 'bus' || car.kind === 'trolleybus') &&
          Math.abs(car.x-stopX)<1.5) ?? null;
        stage.visible = t < (service ? 3.2 : 8.6);
        if (stage.visible) {
          // The opaque side hides the island before it comes back into
          // view across the road. Only the bus continues past this point.
          island.visible = t < 2.85;
          if (t<1.8 || service) lane.frame();
          const clock = t+5.12;
          const pull = Math.max(0,t-1.6);
          const travel = service ? (stopX-service.x)*ease(1.8,3,t)
            : 1.04*(pull**2-Math.max(0,pull-3.5)**2);
          const brake = bus.sample(clock,travel,ease(.65,1.52,t));
          people(clock,brake);
        }
        return sweep(ctx,ground,t,mobile);
      }
      t = Math.max(-3.1,t);
      stage.visible = t < 6;
      if (stage.visible) people(t,bus.sample(busTime(t)));
      return frame(ctx,ground,reduced,mobile,bus,Math.max(0,t));
    }
    return { sample, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

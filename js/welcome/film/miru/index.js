import { xAt, zAt, yaw } from '../../../miru-ultra/life/walks.js';
import { BUILDING_OVERRIDES } from '../../../building-overrides.js';
import { GroundContact } from '../../../ground-contact.js';
import { ease } from '../cut.js';
import { flock } from './flock.js';
import { promenade, woman } from './promenade.js';

const gate = BUILDING_OVERRIDES.find(site=>site.id==='zelena-brana');
const entry = woman.u - .93;
const avenue = -Math.PI/2 - yaw(1,0);

// Integral of a smoothstep speed change. The camera never backs up or
// comes to a stop, even as the lens opens out from the heel close-up.
function ramp(t, from, to) {
  if (t <= from) return 0;
  if (t >= to) return t-(to+from)/2;
  const u = (t-from)/(to-from);
  return (to-from)*u*u*u*(1-.5*u);
}

function view(x, y, z, angle, pitch, fov) {
  return {
    eye:[x,y,z],
    target:[x+14*Math.cos(angle), y+14*Math.tan(pitch), z+14*Math.sin(angle)],
    fov,
  };
}

// The rig plants feet on the visible stones, which can sit a few mm
// above the walking surface. Read the same patch once for all twelve birds.
function paving(world, ground, u) {
  if (!world.built?.get) return ground;
  const surface = new GroundContact(), floor = {};
  surface.prepare(world,xAt(u,0),zAt(u,0),0);
  return (x,z) => {
    const mark = { x, y:ground(x,z), z, road:true };
    surface.read(floor,world,mark,x,z,mark);
    return floor.id != null && floor.up>.96 && Math.abs(floor.y-mark.y)<.06 ? floor.y : mark.y;
  };
}

function camera(ctx, ground, mobile, reduced) {
  const [gx,gz] = gate.at;
  if (reduced) {
    // A fixed wide shot from behind, with both the approach and the
    // tower in view from the start. Only the actors move.
    const x = xAt(woman.u-2.25,-.46), z = zAt(woman.u-2.25,-.46);
    const still = view(x,ground(x,z)+1.08,z,avenue+.115,.075,56);
    return () => still;
  }
  const canvas = ctx.renderer?.domElement;
  const top = ctx.world.terrain.heightAt(gx,gz)+gate.top;
  const startY = ground(xAt(entry,.37), zAt(entry,.37));
  const endY = ground(xAt(entry+12,-.55), zAt(entry+12,-.55));
  return (t, flockCentre) => {
    const aspect = canvas?.height ? canvas.width/canvas.height : mobile ? .46 : 16/9;
    const narrow = Math.max(0,1-aspect/1.6);
    const tall = ease(narrow,.2,.72);
    const reveal = ease(t,0,1.11), climb = ease(t,1.12,3.54);
    const u = entry + .55*t + 5.4*ramp(t,1.1,2.4) - 2.9*ramp(t,2.9,3.85);
    // Delay the sideways move on portrait screens so she stays in the
    // shot until her reaction. The camera clears her on the left.
    const v = .37 - 1.12*ease(t,.04+.72*tall,1.97+.5*tall) + .2*ease(t,2.47,3.85);
    const x = xAt(u,v), z = zAt(u,v);
    const y = startY + .18 + .69*ease(t,.16,1.15) + (2.51+endY-startY)*climb;
    // Hand the framing from her feet to her left shoulder and then the
    // climbing birds. Blend sight angles, never points 190 metres apart.
    const turn = ease(t,0,2.22+.9*tall);
    const angle = (avenue+.25)*(1-turn) + Math.atan2(gz-z,gx-x)*turn;
    const tower = Math.atan2(top-y, Math.hypot(gx-x,gz-z));
    const flight = Math.atan2(flockCentre.y-y, Math.hypot(flockCentre.x-x,flockCentre.z-z));
    const follow = .49*ease(t,1.58,2.42)*(1-ease(t,2.52,3.22));
    // Match the upward look and effective FOV at the bus stop in street.
    const tilt = ease(t,1.4,3.52), cut = ease(t,2.65,3.8);
    const pitch = .025*reveal*(1-tilt) + (.73*tower*(1-cut)+.134*cut)*tilt;
    const endFov = (31+1.6*tall)/(1+narrow*.82);
    const fov = 32 + 26*reveal - (58-endFov)*ease(t,1.54,3.8);
    return view(x,y,z,angle,pitch+(flight-pitch)*follow,fov);
  };
}

export function createShot({ctx,root,ground,mobile,reduced}) {
  const frame = camera(ctx,ground,mobile,reduced);
  const cast = promenade(root,ground,mobile);
  let birds;
  function dispose() { birds?.dispose(); cast.dispose(); }
  try {
    const first = woman.u + cast.strideLength + woman.startleDistance;
    birds = flock(root,paving(ctx.world,ground,first),first);
    root.userData.gate = gate.at;
    root.userData.worldSpaceContacts = true;
    return {
      sample(t) {
        cast.sample(t);
        return frame(t,birds.sample(t));
      },dispose,
    };
  } catch (error) { dispose(); throw error; }
}

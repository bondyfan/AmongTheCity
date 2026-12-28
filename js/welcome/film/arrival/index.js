import { freeTrack, point, railPath } from './platform.js';
import { railHead } from '../../../pardubice-paving.js';
import { pendolino } from './pendolino.js';
import { travellers } from './travellers.js';
import { braking } from './braking.js';

const CUT = 3.3, END = 6.6, STOP = 83, BRAKE_END = 6.32;
const ease = p => p * (2-p);
// Ease off the brake over the final 0.22 s. The nose is
// 5.7 metres short of its stopping mark at the platform cut.
const trainBrake = braking(-.44,BRAKE_END,.22,8.76);

// Descend along the western side of the square and straighten onto the
// lettering above the doors. Keep the low-profile flight inside two chunks
// of the player. Height is relative to the plaza, never a roof or a vehicle.
function flight(y, p, reach, compact, reduced) {
  const approach = p + .4*p*p*(1-p);
  const d = reduced ? Math.min(.53, reach) - .09*p : (1-approach)*reach;
  const back = compact ? (1-d)**2 : 0;
  return {
    eye: [21 - 42*d - 107*d*d, y + 8.7 + 37*d + 73*d*d + 2.8*back, -125 - 77*d - 44*d*d - 22*back],
    target: [21 - 54*d*d, y + 5.7 - 5*d, -93 - 76*d*d],
    fov: 32 + 18*d + 5*back,
  };
}

function platform(track, rail, nose, p, reduced, mobile, passages) {
  const q = reduced ? .68 : ease(p);
  const u = STOP + 10 - 6.3*q;
  const [,y] = rail(STOP);
  // The lens runs between the yellow stripe and the line of canopy posts.
  // Start farther in on narrow screens to retain the foreground shoulder.
  const offset = mobile ? 5.41 + .44*q + .32*Math.sin(Math.PI*q)
                        : 3.8 + (track.number === 3 ? .6 : 1.65)*q;
  const eye = point(u, 0, track.at(u) + track.side * offset);
  const floor = passages?.walkSurface(eye[0],eye[2]) ?? y;
  eye[1] = floor + 1.25 + .29*q;
  const aim = reduced ? STOP - 3.35 : nose - 1.7;
  const target = point(aim, y + 1.26 + .5*q, track.at(aim) + track.side * .4);
  return {eye, target, fov: mobile ? 38 + 10*q : 33 + 5*q};
}

export function createShot({ctx, root, reduced, mobile, ground}) {
  const compact = mobile || ctx.world?.viewChunks <= 2;
  // Keep the square within the current fog wall even on a misty morning.
  // Lock the distance at setup so auto quality changes can't move the lens.
  const reach = Math.min(compact ? .78 : 1, Math.max(.32, (ctx.sky?.edgeFar ?? 360) / 300));
  const plaza = ground(21,-112);
  const set = pendolino(root);
  const people = travellers(root,(x,z)=>ctx.world?.stationPassages?.walkSurface(x,z) ?? ground(x,z));
  let track, rail, disposed = false;
  return {
    sample(t) {
      if (disposed) return;
      t = Math.max(0, Math.min(END, t));
      const next = freeTrack(ctx.trains?.trains, track, END-t);
      if (track !== next) {
        track = next;
        rail = track && railPath(track, ground, (x,z)=>railHead(ctx.world,x,z));
      }
      set.train.visible = !!track;
      // Integrated braking distance. The last quarter second holds on the
      // stopped train, so seeking to any frame also restores suspension pose.
      const nose = STOP - trainBrake.distance(t);
      if (track) set.place(rail,nose,t-BRAKE_END,reduced,trainBrake.pressure(t-.07),track.side);
      people.sample(track,nose,t);
      if (t < CUT || !track) return flight(plaza, Math.min(t/CUT,1), reach, compact, reduced);
      return platform(track, rail, nose, (t-CUT)/(END-CUT), reduced, mobile, ctx.world?.stationPassages);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      people.dispose();
      set.dispose();
    },
  };
}

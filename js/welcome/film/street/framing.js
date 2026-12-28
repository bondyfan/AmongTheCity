import { MathUtils } from 'three';
import { shout, gunshot } from './action.js';

const { smoothstep, lerp } = MathUtils;

// Keep this a story told with hands and body weight. Compose for the
// actual canvas, compensating for the extra portrait FOV added in lens.js.
export function framing(world,canvas,mobile,reduced) {
  return t => {
    const aspect = canvas?.height ? canvas.width/canvas.height : mobile ? .46 : 16/9;
    const narrow = Math.max(0,1-aspect/1.6);
    const tall = smoothstep(narrow,.2,.72);
    const view = (eye,target,fov) => ({
      eye:world(...eye).toArray(),target:world(...target).toArray(),
      fov:fov/(1+narrow*.82),
    });
    if (reduced) return view([0,1.46,1.76],[.038,1.016,.14],28);

    if (t<1.53) {
      // Continue the upward glance from the title to the red departure
      // board at the bus stop. Let the voice precede the turn to camera right.
      const pan = smoothstep(t,shout+.13,.858);
      const dip = smoothstep(t,shout+.13,.467);
      const walk = smoothstep(t,-.6,1.16);
      const enter = smoothstep(t,.12,1.48);
      const tug = smoothstep(t,1.05,1.45);
      const x = .687-.777*walk;
      const y = 1.51-.163*dip+.089*enter;
      const z = 2.425-.31*walk-.885*enter+.13*tall;
      const dx = -.077+.132*tug-x, dz = z-.216;
      const yaw = lerp(-1.39,Math.atan2(dx,dz),pan);
      const pitch = lerp(.134,Math.atan2(.939+.254*enter-y,Math.hypot(dx,dz)),dip);
      // Interpolate angles so the jump in focus distance (14 m to a
      // metre) cannot bunch the pan into its last few frames.
      return view([x,y,z],[x+Math.sin(yaw),y+Math.tan(pitch),z-Math.cos(yaw)],
        31-7*dip+4*enter+1.6*tall);
    }

    if (t<2.31) {
      // Cut on the counter-pull to the far sleeve. Follow the moving
      // shoulder until the impact, then pick up the tipping paper rim.
      const push = smoothstep(t,1.51,2.24);
      const tip = smoothstep(t,2.02,2.36);
      return view([-.615+.127*push,1.488-.161*tip,-.576-.126*push],
        [.10+.13*push+.11*tip,1.294-.036*push-.144*tip,.015-.19*tip],23.5+1.8*tall+3*tip);
    }

    if (t<3.045) {
      // The leading drops and the stepping heel arrive on the same stone.
      // Settle before the splash and leave room below it for the subtitles.
      const fall = smoothstep(t,2.31,2.694);
      const side = smoothstep(t,2.29,3.14);
      return view([.168+.168*side,.937-.505*fall,1.238-.141*side+.186*tall],
        [.301+.119*fall,.99-.924*fall,-.072+.239*fall],31+(6+10*fall)*tall-3*fall);
    }

    // On the reply the empty palm hangs between them. The report comes
    // from frame right. One short flinch, then rise into the orbit around the bus.
    const drift = smoothstep(t,2.95,4.52);
    const delay = Math.max(0,t-gunshot-.055);
    const jolt = Math.sin(37*delay)*Math.exp(-15*delay);
    const lift = smoothstep(t,gunshot+.211,4.64);
    return view([-.239+.267*drift+.19*tall,1.43+.021*jolt+.648*lift,1.562-.105*drift+.139*tall],
      [.07+.086*drift+.169*tall+.067*jolt+.11*lift,1.102-.059*jolt-.472*lift,.117-.081*lift],
      27.5+1.4*tall+1.1*lift);
  };
}

import { Vector3 } from 'three';
import { pickGait } from '../characters/animset.js';
import { figureMatrices, skinMatrices } from '../characters/skinpose.js';
import { solesFor, readVertex } from '../characters/sole.js';

// Clips start at maximum ankle separation. In a running clip the leading
// shoe can still be airborne there. Measure the first loaded sole in each
// half-cycle once per clip. This also works when first person hides the rig.
const contacts = new WeakMap();
function touches(av, clip) {
  if (contacts.has(clip)) return contacts.get(clip);
  const { n } = av.rig, fig = new Float32Array(n*16), skin = new Float32Array(n*16);
  const p = new Vector3();
  const pair = solesFor(av).map((ids, side) => {
    const samples = [];
    let floor = Infinity;
    const start = Math.ceil(clip.frames*side/2);
    for (let f=start; f<=Math.floor(clip.frames*(side/2+.21)); f++) {
      figureMatrices(av.rig, clip.q.subarray(f*n*4,(f+1)*n*4), clip.hip.subarray(f*3,f*3+3), av.root, fig);
      skinMatrices(fig,av.inv,n,skin);
      const sample = { x:side ? .1 : -.1, y:Infinity, z:-.28, lag:f/clip.frames-side/2 };
      for (const id of ids) {
        readVertex(av.geometry.attributes,skin,id,p);
        if (p.y < sample.y) { sample.y = p.y; sample.x = p.x; sample.z = p.z; }
      }
      samples.push(sample);
      floor = Math.min(floor,sample.y);
    }
    return samples.find(s => s.y <= floor+.022);
  });
  contacts.set(clip,pair);
  return pair;
}

const ankle = new Vector3();
const lerp = (a,b,t) => a+(b-a)*t;
export class Stride {
  pick = {};
  lag = [0,0];
  last = -1;

  update(dt,p,enabled) {
    const body = p._cit, state = body?.gaitState;
    const phase = state?.phase, { x,z } = p.pos;
    const dx = x-this.x, dz = z-this.z;
    const previous = this.phase;
    const reset = body !== this.body || !(dt > 0 && dt <= .1) || !Number.isFinite(previous);
    this.x = x; this.z = z; this.phase = phase; this.body = body;
    if (reset || !enabled || !Number.isFinite(phase) || !p.grounded || p.jumped || p.landT >= 0 ||
        p.bike || p.inCar || p.swimming || p.ragdoll || p.vault || p.exiting || p.held != null ||
        (p.boarding && p.boarding.phase !== 'walk') || !(p.speed > .12)) {
      this.last = -1;
      this.lag[0] = this.lag[1] = 0;
      return;
    }
    // walkT advances before collision resolution, even against a solid wall.
    const advance = phase >= previous ? phase-previous : phase+1-previous;
    const speed = Math.hypot(dx,dz)/dt;
    if (!(advance > 0 && advance < .45)) return;
    if (!(speed > .13 && speed < p.speed*1.6+.6)) {
      this.last = -1;
      return;
    }

    const av = body.avatar;
    const scale = body.parts?.cluster?.scale.x ?? 1;
    const g = av?.gaits?.length && pickGait(av.gaits,state.v,scale,this.pick);
    const a = g && touches(av,g.a.clip), b = g && touches(av,g.b.clip);
    for (let side=0; side<2; side++) {
      const first = a?.[side], second = b?.[side];
      const lag = first && second ? lerp(first.lag,second.lag,g.w) : 0;
      const old = this.lag[side];
      this.lag[side] = lag;
      // Unwrap around this foot's strike. A new blend can shift the
      // threshold but must not trigger the same foot twice.
      const local = (phase-side*.5+1)%1;
      if (local < lag || local-advance >= old || this.last === side) continue;
      this.last = side;
      let px=x, pz=z;
      if (first && second) {
        const k = scale*body.group.scale.x, c = Math.cos(p.heading), s = Math.sin(p.heading);
        const right = k*lerp(first.x,second.x,g.w), back = k*lerp(first.z,second.z,g.w);
        const over = Math.min(1,(local-lag)/advance);
        px += c*right+s*back-over*dx;
        pz += c*back-s*right-over*dz;
      } else {
        const foot = side ? body.parts?.footR : body.parts?.footL;
        if (foot) { foot.getWorldPosition(ankle); px=ankle.x; pz=ankle.z; }
      }
      return { x:px, z:pz, side, speed:Math.min(p.speed,speed) };
    }
  }
}

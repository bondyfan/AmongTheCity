// Same driver joints for the procedural body and the retargeted human.
// The caller restores these edits before the next gait/contact pass.
const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const clamp = (x,k) => Math.max(-k,Math.min(k,x));
const sides = ['L','R'];

// Facing -Z, a positive yaw looks to the left. Only the chest and neck
// follow the source, so a glance never steers the walker or camera.
function bearing(actor, cue) {
  if (cue.x==null) return 0;
  const pos=actor.pos ?? actor;
  const x=cue.x-pos.x, z=cue.z-pos.z, h=actor.heading;
  const right=x*Math.cos(h)-z*Math.sin(h);
  const ahead=-x*Math.sin(h)-z*Math.cos(h);
  return x*x+z*z>.01 ? Math.atan2(-right,ahead) : 0;
}

export function gesturePose(edit, actor, body, cue, weight=1) {
  const j=body.parts, {kind,age:t,duration}=cue;
  const w=weight*ease(t/cue.attack)*ease((duration-t)/Math.min(.38,duration*.43));
  if (!(w>0)) return;
  const turn=cue.turn ??= bearing(actor,cue);
  const hand=body.hold?.R || body.arch?.key==='m90' ? -1 : body.hold?.L ? 1 : cue.hand;
  const beat=Math.sin(t*7.2);
  let gaze=clamp(turn,1.22), pitch=0, lean=0, roll=0;
  switch (kind) {
    case 'startle': lean=.16; pitch=-.22; break;
    case 'cover': lean=-.34; pitch=-.31; gaze*=.38; break;
    case 'dodge': lean=-.23; pitch=-.12; roll=-cue.hand*.29; break;
    case 'angry': lean=-.1; pitch=.09+.07*beat; break;
    case 'look': pitch=.045; break;
    case 'point': pitch=-.05; break;
    case 'wave': pitch=.08*Math.sin(t*5); break;
    case 'talk': pitch=.077*beat; lean=-.035; break;
    case 'scan': gaze=cue.hand*.96*(1-2*ease((t-.52)/.36)); pitch=-.08; break;
    case 'rest': gaze=.26*hand; pitch=-.24; roll=.085*hand; break;
    case 'wait': gaze=-.42*hand; pitch=-.38; break;
  }
  edit.set(j.chest,'y',gaze*.32,w);
  edit.set(j.head,'y',gaze*.68,w);
  edit.set(j.head,'x',pitch,w);
  if (lean) edit.set(j.torso,'x',lean,w);
  if (roll) edit.set(j.chest,'z',roll,w);

  for (const sd of sides) {
    const sign=sd==='R' ? 1 : -1;
    if (body.hold?.[sd] || (sign===1 && body.arch?.key==='m90')) continue;
    const lead=hand===sign;
    // Upper arm lift, twist, abduction and elbow flexion. Keep the trailing
    // arm on its walking cycle unless the gesture actually needs both hands.
    let lift, twist=0, out, bend;
    switch (kind) {
      case 'startle':
        lift=lead ? .72 : .5; twist=.4; out=.39; bend=1.47; break;
      case 'cover':
        lift=lead ? 1.56 : 1.37; twist=.43; out=.35; bend=lead ? 1.83 : 1.99; break;
      case 'dodge':
        lift=lead ? .34 : .88; twist=lead ? -.18 : .58; out=lead ? .98 : .26; bend=lead ? .58 : 1.68; break;
      case 'angry':
        lift=.36+.14*beat; twist=-.48; out=1.03+.15*beat; bend=1.14+.24*beat; break;
      case 'wave':
        if (!lead) continue;
        lift=1.24; twist=.37*Math.sin(13*t); out=1.04; bend=1.87+.22*Math.sin(13*t); break;
      case 'point':
        if (!lead) continue;
        lift=1.53; out=clamp(-turn*sign*.69,.88); bend=.13; break;
      case 'talk':
        lift=(lead ? .54 : .31)+.17*beat*sign; twist=.16; out=.29+.13*beat*sign;
        bend=(lead ? 1.28 : 1.02)+.26*Math.sin(t*8.6+sign); break;
      case 'wait':
        if (!lead) continue;
        lift=.47; twist=1.23; out=.06; bend=1.8; break;
      case 'rest':
        if (!lead) continue;
        lift=.97; twist=.36; out=.36; bend=2.28+.07*beat; break;
      default: continue;
    }
    const arm=j['arm'+sd];
    edit.set(arm,'x',lift,w);
    edit.set(arm,'y',twist*sign,w);
    edit.set(arm,'z',out*sign,w);
    edit.set(j['elbow'+sd],'x',bend,w);
  }
}

// A quick plant and catch step follows the actual displacement. Only this
// motion may touch the legs, and only while the dodge owns the feet.
export function dodgeFeet(edit, body, heading, step) {
  const j=body.parts, t=step.phase;
  if (!(t>0 && t<1)) return;
  const side=step.dx*Math.cos(heading)-step.dz*Math.sin(heading);
  const forward=-step.dx*Math.sin(heading)-step.dz*Math.cos(heading);
  for (const sd of sides) {
    const lead=sd===(side>0 ? 'R' : 'L');
    const lift=Math.sin(Math.PI*ease((t-(lead ? 0 : .36))/.64));
    const reach=(lead ? 1 : -1)*Math.sin(Math.PI*t);
    const bend=.66*lift;
    edit.set(j['leg'+sd],'z',side*.42*reach,1);
    edit.set(j['leg'+sd],'x',forward*.4*reach+bend*.55,1);
    edit.set(j['knee'+sd],'x',-bend,1);
    edit.set(j['foot'+sd],'x',bend*.45,1);
  }
}

import { addHandProp } from './characters/props.js';

const mix = (a,b,t) => a+(b-a)*t;
function ease(t) {
  t = Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

// Keep the game origin at the pelvis even after a tumbling car impact.
// The same joint driver feeds both the simple skin and the WebGPU avatars.
function supine(crew,press,breath) {
  const {p} = crew, body = p.cit;
  if (!body?.parts) return;
  body.releaseFall?.();
  body.actStop?.();
  body.sitPose(0,1,true);
  const j = body.parts, flat = Math.PI/2;
  p.mesh.rotation.set(0,p.heading,0);
  p.mesh.position.set(p.x,crew.ground(p.x,p.z),p.z);
  p.lieY = 0;
  j.body.position.y = .145-j.legL.position.y;
  j.pelvis.rotation.x = flat;
  j.legL.rotation.x = flat+.16;
  j.legR.rotation.x = flat+.09;
  j.kneeL.rotation.x = -.29;
  j.kneeR.rotation.x = -.16;
  j.footL.rotation.x = .18;
  j.footR.rotation.x = .14;
  const bend = .13*press-.095*breath;
  j.torso.rotation.x = flat+bend;
  j.chest.rotation.x = -1.65*bend;
  j.head.rotation.set(.48*bend,.12+.17*breath,0);
  j.armL.rotation.set(.08,0,-.17);
  j.armR.rotation.set(.1+.08*breath,0,.24);
  j.elbowL.rotation.x = .11;
  j.elbowR.rotation.x = .16+.18*breath;
}

function kneel(actor,k,lean,rock) {
  const body = actor.body, j = body.parts;
  // A zero seat blend selects the procedural driver without the idle clip
  // or its hand gestures taking back the wrists during a spoken line.
  body.sitPose(0,1,true);
  const thigh = .24-.14*rock;
  j.body.position.y = (.085-j.legL.position.y-j.kneeL.position.y*Math.cos(thigh))*k;
  j.body.position.z = (-.11+Math.sin(thigh)*-j.kneeL.position.y)*k;
  for (const sign of [-1,1]) {
    const side = sign<0 ? 'L' : 'R';
    j['leg'+side].rotation.set(thigh*k,0,sign*.15*k);
    j['knee'+side].rotation.x = -(1.54+thigh)*k;
    j['foot'+side].rotation.x = .88*k;
  }
  j.torso.rotation.x = -lean*k;
  j.head.rotation.x = -.31*k;
  return j;
}

// The visible hand socket of a modelled citizen carries props. The wrist
// that drives the actual skin is the hand bone under the elbow.
export function palms(actor,k) {
  const j = actor.body.parts;
  j.elbowL.children[0].rotation.z = -1.32*k;
  j.elbowR.children[0].rotation.z = 1.32*k;
}

function compressor(a,k,reach,press,t) {
  const lean = mix(.36+.04*Math.sin(t*2),.93+.17*press,reach);
  const j = kneel(a,k,lean,press);
  palms(a,reach*k);
  j.head.rotation.y = .29*(1-reach)*Math.sin(t*1.6);
  for (const sign of [-1,1]) {
    const side = sign<0 ? 'L' : 'R';
    // Both wrists meet at the sternum. Weight transfers from the shoulders,
    // with a small bend remaining in the elbows on recoil.
    j['arm'+side].rotation.set(mix(.51,1.2+.09*press,reach)*k,0,-sign*.36*reach*k);
    j['elbow'+side].rotation.x = mix(.62,.19-.055*press,reach)*k;
  }
}

function partner(b,k,check,call,t) {
  const j = kneel(b,k,.93+check*.22+.025*Math.sin(t*2.7),0);
  j.head.rotation.set(-.34*k+.18*check,.28*k*(1-check),-.12*call);
  j.armL.rotation.set((1.28+.18*check)*k,0,.1*k);
  j.elbowL.rotation.x = .36*k;
  j.armR.rotation.set((1.22+.16*check)*k+1.12*call,.05*call,.66*call-.09*k);
  j.elbowR.rotation.x = .24*k+2.7*call;
  if (call>0 && !b.phone) b.phone = addHandProp(j.handR,'phone');
  if (b.phone) b.phone.visible = call>.06;
}

export function carePose(crew,care,press,end) {
  const t = care?.elapsed ?? crew.time-2.6;
  const recover = care?.revived ? t-22.4 : 0;
  const breath = recover>0 ? Math.sin(Math.min(1,recover/.92)*Math.PI)
    + .47*Math.sin(recover*2.7)**2 : 0;
  const reach = ease((t-.52)/1.03)*(1-ease((t-8.05)/.64))
    + ease((t-12.47)/.83)*(1-ease((t-19.9)/.65));
  const check = (1-reach)*(1-ease((t-23.3)/.85));
  const stand = care && !care.revive ? ease((t-29.85)/1.05) : 0;
  const call = stand*(1-ease((t-48.16)/.76));
  const up = 1-ease((t-end+1)/.92);
  supine(crew,press,breath);
  compressor(crew.actors[0],ease((t+2.47)/.85)*up,reach,press,t);
  partner(crew.actors[1],ease((t+2.22)/.8)*up*(1-stand),check,call,t);
}

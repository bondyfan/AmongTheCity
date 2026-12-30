import {Matrix4,Quaternion,Vector3} from 'three';
import {SLOT} from './skeletonmap.js';
import {contactFloor} from './ground-probe.js';
import {solesFor, walkSole, readVertex} from './sole.js';
import {solveLeg, linkTable, adjustSkin} from './leg.js';
import {benchLift} from './bench-contact.js';

const clamp = (x,l,h)=>Math.max(l,Math.min(h,x));
const smooth = (a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const v = new Vector3(), pos = new Vector3(), across = new Vector3(1,0,0);
const inverse = new Matrix4(), posed = new Vector3();
function leg(av, i) {
  const k=i===0?SLOT.upperLegL:SLOT.upperLegR;
  const ids=solesFor(av)[i];
  return { ids, side:i, slots:av.rig.slotBone.slice(k,k+3), points:ids.map(()=>new Vector3()),
    hip:new Vector3(),knee:new Vector3(),ankle:new Vector3(),target:new Vector3(),
    upper:new Matrix4(),lower:new Matrix4(),shoe:new Matrix4(),turn:new Quaternion(),
    lock:new Vector3(),locked:false,prev:-1 };
}
export function makePlant(av) {
  const legs=[leg(av,0),leg(av,1)];
  return { legs, links:linkTable(av.rig,legs), at:-1, base:0, root:new Vector3() };
}

// Sampling and anchors use world coordinates. All IK arithmetic stays in
// figure space so metre fractions survive hundreds of kilometres from spawn.
function fit(f, av, fig, skin, mesh, world, scale, phase, moving, reset, pace, floorY = pos.y, seat = null, walk = 0) {
  const model=mesh.matrixWorld;
  const {slots,hip,knee,ankle,target,points,ids,turn}=f;
  hip.fromArray(fig,slots[0]*16+12);
  knee.fromArray(fig,slots[1]*16+12);
  ankle.fromArray(fig,slots[2]*16+12);
  const sole=walk ? walkSole(mesh.geometry,av.rig.dims.ankleY,f.side) : null;
  for (let i=0;i<ids.length;i++) {
    if (!sole?.length || i===0 || i===ids.length-1) readVertex(av.geometry.attributes,skin,ids[i],points[i]);
  }
  const heel=points[0], toe=points[points.length-1];
  // Gaits are aligned by the leading ankle in avatars.js. Catch the ball
  // as the sole loads, then hand it back to the clip as the heel lifts.
  const stance=moving ? (phase>.75 ? smooth(.83,.995,phase) : 1-smooth(.31,.625,phase)) : 1;
  const pin=moving ? smooth(.015+.05*pace,.09+.025*pace-.06*walk,phase)*
    (1-smooth(.32+.20*walk,.49+.18*walk,phase)) : 0;
  if (reset || phase<f.prev || pin===0) f.locked=false;
  f.prev=phase;
  // During a walk the heel touches first. Transfer its world-space offset
  // to the forefoot without moving the shoe when the heel starts to rise.
  const onHeel=phase<.085*walk;
  v.copy(onHeel ? heel : toe).applyMatrix4(model);
  if (f.locked && f.onHeel !== onHeel) {
    f.lock.sub(posed.copy(onHeel ? toe : heel).applyMatrix4(model)).add(v);
  }
  f.onHeel=onHeel;
  if (!f.locked) {
    f.lock.copy(v);
    f.locked=pin>0;
  }
  // Soften the limit on sharp turns. Releasing a fixed anchor in one
  // frame makes the toe jump when the runner changes direction.
  const drift = Math.hypot(f.lock.x-v.x,f.lock.z-v.z);
  const reach = drift > .12 ? (.12 + .06*Math.tanh((drift-.12)/.06))/drift : 1;
  let dx=(f.lock.x-v.x)*pin*reach,dz=(f.lock.z-v.z)*pin*reach;
  // When either shoe encounters a kerb, keep both heels on this side
  // for the rest of the visit. A toe near the corner can otherwise rest
  // partly inside the riser even when its centre misses the step.
  if (seat?.bench.tuck) {
    const tuck=clamp(seat.bench.depth-heel.z*scale-.28,0,.2)*smooth(.45,1,seat.sitK)/scale;
    dx=model.elements[8]*tuck;
    dz=model.elements[10]*tuck;
  }
  v.copy(heel).applyMatrix4(model);
  const x=v.x+dx,z=v.z+dz;
  const a=contactFloor(world,x,z,floorY);
  v.copy(toe).applyMatrix4(model);
  const b=contactFloor(world,v.x+dx,v.z+dz,floorY);
  if (seat && !seat.bench.tuck && Math.abs(b-a)>.055) seat.bench.tuck=true;
  // Keep the toe clear while the released foot swings past the support.
  let clearance=walk*.032*smooth(.51,.65,phase)*(1-smooth(.79,.98,phase));
  // Anticipate the lip before the swing toe reaches it. This extra
  // probe fades out ahead of landing, leaving the planted foot exact.
  if (moving && phase>.63 && phase<.98) {
    const lead=.31*(1-smooth(.86,.98,phase))/scale;
    const e=model.elements;
    const ahead=contactFloor(world,v.x+dx-lead*e[8],v.z+dz-lead*e[10],pos.y);
    const step=ahead-Math.max(a,b);
    if(step>.045) clearance=Math.max(clearance,Math.min(.18,step*.73)*smooth(.63,.74,phase)*(1-smooth(.91,.98,phase)));
  }
  const rise=b-a, run=Math.max(.08,Math.hypot(x-v.x-dx,z-v.z-dz));
  const slope=Math.abs(rise)<run*.38 ? Math.atan2(rise,run) : 0;
  turn.setFromAxisAngle(across,slope*stance);
  // A discontinuity is a tread, never a ramp through the edge.
  let needed=-Infinity;
  const count=sole?.length || points.length;
  for (let i=0;i<count;i++) {
    const point=sole?.length ? readVertex(mesh.geometry.attributes,skin,sole[i],posed) : points[i];
    v.copy(point).sub(ankle).applyQuaternion(turn).add(ankle);
    const u=clamp((heel.z-point.z)/(heel.z-toe.z||1),0,1);
    if (seat && Math.abs(rise)>.012) {
      // A seated shoe may straddle a kerb for a whole minute. Sample
      // the turned sole on both sides of that edge, including the ball.
      v.applyMatrix4(model);
      needed=Math.max(needed,contactFloor(world,v.x+dx,v.z+dz,floorY)-v.y);
    } else {
      const surface=Math.abs(rise)>.065 ? (u<.5?a:b) : a+rise*u;
      needed=Math.max(needed,surface-pos.y-v.y*scale);
    }
  }
  target.copy(ankle).applyMatrix4(model);
  target.x+=dx; target.z+=dz;
  target.applyMatrix4(inverse);
  f.height=Math.max(a,b);
  f.swing=moving && phase>.31 && phase<.98;
  f.stance=stance;
  f.needed=needed+.002+clearance;
}

// The seat origin is below street level. Probe from the actual exit floor
// and solve each shoe separately as it crosses the sill. Keep the seated
// hips on their authored path until both feet have come out of the car.
export function stepDown(state,av,mesh,fig,skin,world,exit) {
  const model = mesh.matrixWorld;
  const scale = pos.setFromMatrixColumn(model,1).length();
  state.at = -1;
  if (!(scale > .25) || state.legs.some(f=>!f.ids.length || f.slots.some(i=>i<0))) return;
  inverse.copy(model).invert();
  pos.setFromMatrixPosition(model);
  const k = exit.stepProgress;
  for (let i=0;i<2;i++) {
    const f = state.legs[i], lead = (i===0) === (exit.door.side<0);
    fit(f,av,fig,skin,mesh,world,scale,0,false,true,0,exit.ty);
    const load = lead ? smooth(.33,.51,k) : smooth(.68,.92,k);
    const mix = lead ? smooth(.15,.32,k) : smooth(.36,.52,k);
    const dy = clamp(f.needed,-.15*load,.36);
    f.target.y += dy/scale;
    solveLeg(f,0,mix);
  }
  adjustSkin(skin,av.rig.n,0,state.links);
}

export function plant(state,av,mesh,fig,skin,head,st,world,strength) {
  const model=mesh.matrixWorld;
  const scale=pos.setFromMatrixColumn(model,1).length();
  if (!(scale>.25) || state.legs.some(f=>!f.ids.length || f.slots.some(i=>i<0))) return 0;
  inverse.copy(model).invert();
  pos.setFromMatrixPosition(model);
  const now=performance.now()*.001,dt=now-state.at;
  const reset=state.at<0 || dt>.24 || state.root.distanceToSquared(pos)>.55;
  state.at=now;state.root.copy(pos);
  const moving=st.kind==='move';
  // The slats already support the pelvis. Bring each sole to the pavement
  // without allowing the standing solver to drag the hips off the bench.
  if (st.kind==='sit' && st.bench) {
    state.at=-1;
    for (const f of state.legs) {
      fit(f,av,fig,skin,mesh,world,scale,0,false,true,0,st.bench.y,st);
      f.target.y+=clamp(f.needed,-.24,.24)/scale;
    }
    const b=st.bench;
    let lift=st.sitK>.82 ? benchLift(state,av,skin,scale,b.y+b.height-pos.y,b.depth)*smooth(.82,1,st.sitK) : 0;
    for (const f of state.legs) solveLeg(f,lift,strength);
    lift*=strength;
    adjustSkin(skin,av.rig.n,lift,state.links);
    if(head) adjustSkin(head.boneMatrices,head.bones.length,lift);
    return lift;
  }
  const pace = smooth(2.7,3.55,st.poseV ?? st.v);
  const walk = moving && st.posture ? st.gait.footWeight ?? 0 : 0;
  for(let i=0;i<2;i++) fit(state.legs[i],av,fig,skin,mesh,world,scale,(st.phase+.5*i)%1,moving,reset,pace,pos.y,null,walk);
  const [l,r]=state.legs;
  // Follow the load transfer continuously even if the collision capsule has
  // just stepped up. The swing foot stays clear of the higher tread.
  const fraction=(r.stance+.05)/(l.stance+r.stance+.1);
  const support=l.height+(r.height-l.height)*fraction;
  state.base=reset?support:state.base+(support-state.base)*(1-Math.exp(-22*Math.max(0,dt)));
  const base=clamp(state.base-pos.y,-.46,.46);
  let lift=base/scale;
  for (const f of state.legs) {
    let dy=base+(f.needed-base)*f.stance;
    // A step can move the capsule by an entire tread in one frame.
    // Rate-limit the swing in world space, never below the current support.
    const raw=pos.y+f.ankle.y*scale;
    if (!reset && f.swing) {
      const travel=3.0*Math.max(0,dt);
      dy=clamp(dy,f.lastY-raw-travel,f.lastY-raw+travel);
    }
    dy=clamp(Math.max(f.needed,dy),-.5,.5);
    // A turn in place picks up one shoe above the measured floor.
    // Walking, seated and defensive poses keep their own contacts.
    if (!moving && st.steering?.pivot && !st.actOn)
      dy += Math.max(0, f.side ? -st.steering.pivot : st.steering.pivot);
    f.lastY=raw+dy;
    f.target.y+=dy/scale;
    const reach=f.hip.distanceTo(f.knee)+f.knee.distanceTo(f.ankle);
    const horizontal=(f.hip.x-f.target.x)**2+(f.hip.z-f.target.z)**2;
    const cap=f.target.y+Math.sqrt(Math.max(0,reach*reach-horizontal))-f.hip.y;
    if(f.stance>.1) lift=Math.min(lift,Math.max(base/scale-.16,cap));
  }
  for(const f of state.legs) solveLeg(f,lift,strength);
  lift*=strength;
  adjustSkin(skin,av.rig.n,lift,state.links);
  if(head) adjustSkin(head.boneMatrices,head.bones.length,lift);
  return lift;
}

import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { contacts } from '../car-entry-contact.js';
import { solveLeg } from '../gait.js';
import { ANIMALS, poseAnimal } from '../wildlife/models.js';

const { lerp, smoothstep: ease, clamp } = MathUtils;
const { sin, cos, PI } = Math;
const up = new Vector3(0,1,0);
const center = new Vector3(), shoulder = new Vector3(), base = new Vector3();
const target = new Vector3(), offset = new Vector3(), start = new Vector3();
const axis = new Vector3(), pole = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3();
const primary = new Quaternion(), parent = new Quaternion(), yaw = new Quaternion(), basis = new Matrix4();
const rot = new Euler(0,0,0,'YXZ');
export const smallGame = a => a.species==='rabbit' || a.species==='hare';

// For the old segmented body the control joints are the actual skeleton.
function measurements(cit) {
  if (cit.human) return contacts(cit);
  const j=cit.parts;
  const arm=side=>({
    upper:-j['elbow'+side].position.y, fore:-j['hand'+side].position.y,
    offset:j['arm'+side].parent.position,
  });
  return {spine:j.torso.position,chest:j.chest.position,L:arm('L'),R:arm('R')};
}

function anchor(j,links,sd,out) {
  return out.copy(links[sd].offset).applyQuaternion(j.chest.quaternion)
    .add(links.chest).applyQuaternion(j.torso.quaternion).add(links.spine).add(j.body.position);
}

// Two-link solve from the measured shoulder to the palm. The elbow points
// out and down, leaving the wrist free to curl around the shin.
function grasp(j,links,side,weight) {
  const sd=side<0?'L':'R', arm=j['arm'+sd], elbow=j['elbow'+sd];
  const {upper:a,fore}=links[sd], b=fore+.061;
  axis.subVectors(target,anchor(j,links,sd,base));
  const d=clamp(axis.length(),Math.abs(a-b)+.009,a+b-.002);
  axis.normalize();
  pole.set(side*.68,-1,.44);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const along=(a*a+d*d-b*b)/(2*d);
  y.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along))).normalize().negate();
  x.crossVectors(y,pole).normalize();
  z.crossVectors(x,y);
  parent.multiplyQuaternions(j.torso.quaternion,j.chest.quaternion).multiply(arm.parent.quaternion);
  primary.setFromRotationMatrix(basis.makeBasis(x,y,z)).premultiply(parent.invert());
  arm.quaternion.slerp(primary,weight);
  elbow.rotation.x=lerp(elbow.rotation.x,Math.acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1)),weight);
}

// Centre of the fallen rib cage. The wildlife origin is on the ground,
// offset sideways from the body by the final roll of its death animation.
export function restPoint(a,out=new Vector3()) {
  const def=ANIMALS[a.species], r=def.shoulder*a.scale*.186;
  return out.set(a.x+r*cos(a.heading),a.y+def.width*a.scale*.5,a.z-r*sin(a.heading));
}

export function fold(a) {
  const bones=a.root.children.find(n=>n.isSkinnedMesh).skeleton.bones;
  for(let i=6;i<18;i+=3) bones[i+1].rotation.z=bones[i+2].rotation.z=0;
  poseAnimal(a.root,{fall:1});
}

export function layDown(a,scene) {
  const root=a.root;
  if(root.parent!==scene) scene.add(root);
  root.visible=true;
  root.scale.setScalar(a.scale);
  root.position.set(a.x,a.y,a.z);
  root.rotation.set(0,a.heading,0);
  fold(a);
}

export function carryMotion(player,a) {
  const def=ANIMALS[a.species], small=smallGame(a), h=def.shoulder*a.scale;
  const mass=small ? .08 : clamp((def.width*a.scale+.05)*1.4,.51,1);
  const radius=def.width*a.scale*.5;
  const bones=a.root.children.find(n=>n.isSkinnedMesh).skeleton.bones;
  const folded=bones.map(b=>b.rotation.x);
  const control={plant:false,pace:small ? 2.45 : 2.05-.83*mass, dx:0,dz:0};
  const cit=player._cit, j=cit.parts, links=measurements(cit);
  const s=player.mesh.scale.x;
  let last=player.heading, drag=0, clock=0;
  // The gait only rewrites the X rotation of an arm and the X/Y hip offset.
  // Leave no extra twist on the next gait, car entry or combat pose.
  function reset() {
    j.armL.rotation.y=j.armL.rotation.z=j.armR.rotation.y=j.armR.rotation.z=0;
    j.body.position.z=0;
  }

  // The same motion runs backwards to put the animal down. The pelvis
  // leads on the way up, then dips again as the shoulders catch the load.
  function pose(dt,t=1,fromTrunk=null) {
    const bend=ease(t,0,.32)*(1-ease(t,.47,.86));
    const grip=ease(t,.07,.315), lift=ease(t,.35,.82);
    const rack=fromTrunk ? ease(fromTrunk.t,0,1) : ease(t,.54,.91);
    // End the knee dip exactly. Even sin(PI)'s rounding residue would keep
    // planting both feet over the stride on every frame after the lift.
    const catchK=t<1 ? sin(PI*ease(t,.81,1))*mass : 0;
    const stride=Math.min(1,player.speed/1.5);
    const cycle=(cit.gaitState?.phase ?? player.walkT)*PI*2;
    clock+=dt;
    const turn=Math.atan2(sin(last-player.heading),cos(last-player.heading));
    drag=clamp(drag*Math.exp(-dt*6.6)+turn*.24,-.16,.16);
    last=player.heading;
    const swing=.045*stride*sin(cycle-.58)+.014*sin(clock*2.7)+drag;
    const shift=.018*mass*lift*sin(clock*2.25)+.026*bend;
    if(cit.human) cit.state.kind='proc';
    cit.fist?.(grip*(small ? .4 : .73));
    const crouch=.44*bend+.049*catchK;
    if(crouch>0) {
      j.body.position.y-=crouch*j.legL.position.y;
      j.body.position.z=.118*bend;
      for(const side of [-1,1]) {
        const sd=side<0?'L':'R', hip=j['leg'+sd], knee=j['knee'+sd], foot=j['foot'+sd];
        const thigh=-knee.position.y, shin=-foot.position.y;
        solveLeg(hip,knee,foot,j.body.position.z+side*.07*bend,
          thigh+shin+j.body.position.y,0,thigh,shin,side*.074*bend);
      }
    }
    const stoop=bend*1.07+mass*(.19*lift+.095*catchK);
    j.torso.rotation.x-=stoop*.77;
    j.chest.rotation.x-=stoop*.23;
    j.torso.rotation.z+=shift+drag*.32;
    j.head.rotation.x+=stoop*.68-.16*grip*(1-rack);
    j.head.rotation.z-=shift+.055*mass*lift;

    // Work in unscaled figure space. Raise the body clear of the head,
    // roll it onto the shoulders, and let the soft parts lag behind turns.
    anchor(j,links,'R',shoulder).lerp(anchor(j,links,'L',base),.5);
    yaw.setFromAxisAngle(up,player.heading);
    restPoint(a,start).sub(player.mesh.position).applyAxisAngle(up,-player.heading).divideScalar(s);
    center.copy(shoulder);
    if(small) center.add(offset.set(.026,-.355+.016*sin(clock*2.2),-.314+swing*.1));
    else {
      center.y+=.051+radius*.93/s+.012*stride*cos(cycle*2-.5);
      center.z+=.052+radius*.70/s;
      center.x+=.028+drag*.15;
    }
    const over=sin(PI*ease(t,.49,.9));
    center.lerpVectors(start,center,lift);
    center.z-=small ? .09*over : (.44+radius*.74)*sin(PI*ease(t,.36,.91));
    center.y+=small ? .04*over : (.22+.23*mass)*over;
    const root=a.root;
    if(fromTrunk) {
      start.copy(fromTrunk.center).sub(player.mesh.position).applyAxisAngle(up,-player.heading).divideScalar(s);
      center.lerp(start,1-rack);
      center.y+=sin(PI*rack)*.045;
    }
    root.scale.setScalar(a.scale);
    root.quaternion.setFromAxisAngle(up,a.heading).slerp(
      primary.setFromEuler(rot.set(.044+swing*.42,player.heading+PI*.5+drag,.018+swing*.27)),ease(t,.35,.71));
    const body=bones[0], neck=bones[1];
    body.rotation.z=lerp(PI*.5,small ? 1.22 : .54+swing*.38,rack);
    neck.rotation.x=lerp(-.523,small ? -.65 : a.species==='stag' || a.species==='roe' ? -1.32 : -.68,rack)+swing*.52*rack;
    bones[2].rotation.x=-.157-(.25+swing)*rack;
    bones[3].rotation.x=-.39*rack+swing*.52*rack;
    for(let i=6;i<18;i+=3) {
      const near=i===9 || i===15;
      // The legs on the ground were folded under the animal. Unfold them
      // once they clear the ground and let the hooves hang past the wrists.
      const drape=small ? 0 : rack;
      bones[i].rotation.x=folded[i]*(1-drape*.84);
      bones[i].rotation.z=(near ? -.055 : .055)+drape*((near ? .54 : -.59)+swing*.63);
      bones[i+1].rotation.x=folded[i+1]*(1-drape*.80);
      bones[i+1].rotation.z=near ? -.27*drape : 0;
      bones[i+2].rotation.x=folded[i+2]*(1-drape*.89);
      bones[i+2].rotation.z=near ? (-.49+swing)*drape : 0;
    }
    root.position.copy(center).multiplyScalar(s).applyQuaternion(yaw).add(player.mesh.position)
      .sub(offset.copy(body.position).multiplyScalar(a.scale).applyQuaternion(root.quaternion));
    for(const side of [-1,1]) {
      // Take the flank from below first, then slide the grip down a leg.
      target.copy(center);
      target.x+=side*(small ? .27*h : Math.min(.25,.275*h))/s;
      target.y-=Math.min(radius*.76,.16)/s;
      target.z+=.045;
      if(!small && lift>0) {
        const hip=bones[side<0?9:15], knee=hip.children[0];
        offset.copy(knee.children[0].position).multiplyScalar(.84).applyQuaternion(knee.quaternion)
          .add(knee.position).applyQuaternion(hip.quaternion).add(hip.position)
          .applyQuaternion(body.quaternion).multiplyScalar(a.scale/s)
          .applyQuaternion(root.quaternion).applyAxisAngle(up,-player.heading).add(center);
        target.lerp(offset,ease(t,.38,.68));
      }
      grasp(j,links,side,fromTrunk ? .53+.47*rack : grip);
    }
  }
  // During a handoff the trunk drives the animal. Follow its actual bones
  // with the hands until the cargo floor takes the weight.
  function reach(t) {
    const w=1-ease(t,.54,1);
    if(cit.human) cit.state.kind='proc';
    cit.fist?.(w*.61);
    const bow=mass*.16*w+.63*sin(PI*t);
    j.torso.rotation.x-=bow*.8;
    j.chest.rotation.x-=bow*.2;
    j.head.rotation.x+=bow*.48;
    const local=v=>v.sub(player.mesh.position).applyAxisAngle(up,-player.heading).divideScalar(s);
    local(bones[0].getWorldPosition(center));
    for(const side of [-1,1]) {
      target.copy(center);
      target.x+=side*Math.min(.252,h*.27)/s;
      target.y-=Math.min(radius*.72,.12)/s;
      if(!small && t<.4) {
        const k=bones[side<0 ? 10 : 16];
        local(k.localToWorld(offset.copy(k.children[0].position).multiplyScalar(.84)));
        target.lerp(offset,1-ease(t,.02,.4));
      }
      grasp(j,links,side,w);
    }
  }
  return {pose,reach,reset,control,cit};
}

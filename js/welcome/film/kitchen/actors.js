import * as T from 'three';
import { makeCitizen } from '../../../citizen.js';
import { pickOutfit, seededRnd } from '../../../wardrobe.js';
import { ease } from './studio.js';
import { speechAt } from './faces.js';
import { walkToTable } from './steps.js';

const cast={
  gran:['f02','f60',1.64,1949],
  boy:['cm01','m30',1.32,2015],
  girl:['cf01','f30',1.17,2018],
};

// The same skinned residents as PanelVisit. The portable citizen rig is
// the game's own fallback when the optional people pack isn't resident.
function resident(stage,who) {
  const [avatar,archetype,height,seed]=cast[who];
  const outfit=pickOutfit(archetype,seededRnd(seed),{hat:null,bag:null,cane:false,top:who==='gran'?'shirt':'hoodie'});
  const c=makeCitizen({avatar,archetype,height,seed,outfit,indoors:true},{faceDetail:true});
  c.setLod('near');
  c.group.scale.setScalar(height/c.headTop);
  c.group.name=who;
  c.group.userData.avatar=c.avatar?.id ?? archetype;
  stage.add(c.group);
  return c;
}

const down=new T.Vector3(0,-1,0);

function speak(c,voice) {
  c.standPose();
  // Pre-roll can sample lines out of order. Drive the jaw from the
  // original vowel envelope even on that first frame.
  if(c.state) {
    c.state.kind='proc';
    c.state.mouth=voice;
  }
  c.mouth?.(voice);
}

function reach(c,side) {
  const J=c.parts, arm=J['arm'+side], elbow=J['elbow'+side], wrist=elbow.children[0];
  const upper=elbow.position.length(), lower=wrist.position.length();
  const shoulder=new T.Vector3(), axis=new T.Vector3(), pole=new T.Vector3(), joint=new T.Vector3();
  const target=new T.Vector3(), q=new T.Quaternion(), parent=new T.Quaternion();
  const rotation=new T.Quaternion().setFromEuler(new T.Euler(Math.PI/2,.12,side==='R'?.12:-.24,'YXZ'));
  return point=>{
    // Solve in the driver's frame, independent of the block's orientation.
    target.copy(point).sub(c.group.position).applyQuaternion(q.copy(c.group.quaternion).invert())
      .divideScalar(c.group.scale.x);
    shoulder.set(0,0,0);
    parent.identity();
    for(let b=arm.parent;b!==c.group;b=b.parent) {
      shoulder.applyQuaternion(b.quaternion).add(b.position);
      parent.premultiply(b.quaternion);
    }
    axis.subVectors(target,shoulder);
    const length=T.MathUtils.clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
    axis.normalize();
    const along=(length*length+upper*upper-lower*lower)/(2*length);
    pole.set(side==='R' ? .42 : -.52,-1,.3);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    joint.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
    q.setFromUnitVectors(down,pole.copy(joint).normalize());
    arm.quaternion.copy(parent.invert()).multiply(q);
    parent.setFromUnitVectors(down,axis.multiplyScalar(length).sub(joint).normalize());
    elbow.quaternion.copy(q.invert()).multiply(parent);
    wrist.quaternion.copy(parent.invert()).multiply(rotation);
  };
}

export function grandmother(art,stage,reduced) {
  const c=resident(stage,'gran'), J=c.parts, body=c.group;
  const right=reach(c,'R'), left=reach(c,'L');
  const hold=new T.Vector3(), rest=new T.Vector3(), error=new T.Vector3(), palm=new T.Vector3();
  const shade=art.shadow(stage,0,.019,0,.741,.58);
  // She stands diagonally between the fridge and the front burner. The
  // wrist can keep stirring while she looks over her right shoulder.
  body.rotation.y=2.57;
  function sample(t,{spoon,grip,support}) {
    const turn=ease(t,1.31,1.95)-ease(t,3.47,4.32);
    const glance=ease(t,1.19,1.8)-ease(t,3.31,4.1);
    const listen=ease(t,4.76,5.34)-ease(t,5.87,6.53);
    const voice=speechAt('gran',t);
    speak(c,voice);
    c.fist?.(.885);
    body.position.set(spoon.parent.position.x+.178,.017,-1.018);
    shade.position.set(body.position.x,.019,body.position.z);
    const shift=(reduced ? .45 : 1)*(.012*Math.sin(3*t)+.014*turn);
    const breath=.012*Math.sin(3.2*t)+.023*ease(t,1.21,1.57)*(1-ease(t,1.57,2.1));
    J.body.position.x=shift;
    J.torso.rotation.set(-.187+.083*turn,-.24*turn-.097*listen,.69*shift,'YXZ');
    J.chest.rotation.set(-.04+breath+.011*voice,-.236*turn-.188*listen,.023*turn,'YXZ');
    J.head.rotation.set(-.398+.369*glance+.238*listen+.044*voice,
      .168-.95*glance-.97*listen,.061*turn-.04*listen,'YXZ');
    // Closed fingers, socket and spoon all share one grip. Correct for
    // the difference between the generic driver and the avatar's forearm.
    hold.copy(grip);
    hold.x+=.035;
    hold.z-=.055;
    rest.copy(support);
    rest.x+=.035;
    rest.z-=.054;
    rest.y+=.011;
    for(let i=0;i<3;i++) {
      right(hold);
      left(rest);
      c.pose?.();
      if(c.human) {
        // Centre of the curled Rocketbox fingers in hand socket space.
        palm.set(.037,-.065,.01).applyMatrix4(J.handL.matrix);
        palm.multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(body.position);
        rest.add(error.subVectors(support,palm));
        palm.set(-.037,-.065,.01).applyMatrix4(J.handR.matrix);
      }
      else {
        palm.set(0,-.066,0);
        for(let b=J.handR;b!==body;b=b.parent) palm.applyQuaternion(b.quaternion).add(b.position);
      }
      palm.multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(body.position);
      error.subVectors(grip,palm);
      if(error.length()<.001) break;
      hold.add(error);
    }
    // At full extension the wrist can fall short of its target. Let the
    // spoon follow the hand instead of sliding through the fingers. Keep
    // the bowl's depth wherever the oblique shaft still has enough reach.
    const tip=spoon.parent.position;
    const axis=error.copy(palm).sub(tip).sub(spoon.position);
    const maxGrip=.238;
    if(axis.lengthSq()>maxGrip*maxGrip) {
      const horizontal=Math.hypot(axis.x,axis.z);
      const up=T.MathUtils.clamp(axis.y,-maxGrip,maxGrip);
      const k=Math.sqrt(maxGrip*maxGrip-up*up)/Math.max(.001,horizontal);
      // Share some correction with the vertical axis on a steep handle.
      axis.x*=.45+.55*k;
      axis.z*=.45+.55*k;
      axis.setLength(maxGrip);
      spoon.position.copy(palm).sub(tip).sub(axis);
    }
    axis.normalize();
    spoon.quaternion.setFromUnitVectors(down,axis.negate());
    spoon.rotateY(.24+.27*Math.sin(t*4));
  }
  return {sample,dispose:c.dispose,head:J.head,chest:J.chest};
}

export function child(art,stage,who,reduced,table) {
  const boy=who==='boy', c=resident(stage,who), body=c.group, J=c.parts;
  const stride=walkToTable(c,boy,table,reduced);
  const shade=art.shadow(stage,0,.019,0,.54,.39);
  const take=boy && reach(c,'R');
  const target=new T.Vector3(), arm=new T.Quaternion(), elbow=new T.Quaternion(), hand=new T.Quaternion();
  function sample(t,walkTime=t) {
    const voice=speechAt(who,t);
    speak(c,voice);
    const lean=boy ? ease(t,5.08,6.14) : ease(t,6.13,6.76)*.39;
    const {speed,swing,arrive}=stride(walkTime,lean);
    shade.position.set(body.position.x,body.position.y+.003,body.position.z);
    const hear=boy ? ease(t,1.81,2.38) : ease(t,2.31,2.99);
    const reply=boy ? ease(t,3.33,3.8)-ease(t,4.27,4.82) :
      ease(t,4.72,5.15)-ease(t,5.68,6.06);
    const nod=boy ? ease(t,3.92,4.17)-ease(t,4.17,4.54) :
      ease(t,5.2,5.43)-ease(t,5.43,5.81);
    const lift=hear*(1-arrive);
    J.torso.rotation.set(-.096*speed-.058*arrive-.636*lean,.072*swing,-.033*reply,'YXZ');
    J.chest.rotation.set(.013*Math.sin(t*4.3),-.128*reply,.014*swing);
    J.head.rotation.set(-.18+.31*lift+.043*voice-.116*nod-.17*arrive+.229*lean,
      -.48*lift+.138*speed-(boy ? 0 : .282*arrive+.4*reply),
      (boy ? .057 : -.064)*reply,'YXZ');

    // The first reply has one lifted hand. His sister is already moving
    // when she answers him, twisting back before she looks at the bowls.
    if(boy) {
      const wave=reply*(reduced ? .56 : 1);
      J.armR.rotation.x+=.92*wave;
      J.armR.rotation.z+=.46*wave;
      J.elbowR.rotation.x+=.91*wave;
      J.armL.rotation.x+=.34*lean;
      const grasp=ease(t,5.35,6.05);
      c.fist?.(.6*grasp);
      if(grasp>0) {
        const wrist=J.elbowR.children[0];
        arm.copy(J.armR.quaternion);
        elbow.copy(J.elbowR.quaternion);
        hand.identity();
        // Reach from the table edge. The spoon stays in the soup.
        target.set(table.x-.443,.56,table.z+.119);
        take(target);
        J.armR.quaternion.slerp(arm,1-grasp);
        J.elbowR.quaternion.slerp(elbow,1-grasp);
        wrist.quaternion.slerp(hand,1-grasp);
      } else J.elbowR.children[0].quaternion.identity();
    } else {
      J.armL.rotation.z-=.154*reply;
      J.elbowL.rotation.x+=.62*reply;
      J.armR.rotation.x+=.412*arrive;
      J.elbowR.rotation.x+=.24*arrive;
    }
    c.pose?.();
  }
  return {sample,dispose:c.dispose};
}

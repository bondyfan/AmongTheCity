import * as T from 'three';
import { makeCitizen } from '../../../citizen.js';
import { pickOutfit, seededRnd } from '../../../wardrobe.js';
import { ease, mix, tau } from './studio.js';
import { speechAt } from './faces.js';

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
  body.rotation.y=Math.PI;
  function sample(t,{spoon,grip,support}) {
    const call=ease(t,1.29,1.93), back=ease(t,3.05,3.54);
    const voice=speechAt('gran',t);
    c.standPose();
    if(c.state) c.state.kind='proc';
    c.mouth?.(voice);
    c.fist?.(.885);
    const turn=(call-back)*(reduced ? .6 : 1);
    body.position.set(spoon.parent.position.x-.038,.017,-1.11);
    shade.position.set(body.position.x,.019,-1.12);
    J.body.position.x=.019*Math.sin(3*t);
    J.torso.rotation.set(-.19+.078*turn,-.055*turn,.018*Math.sin(3*t));
    J.chest.rotation.set(-.036+.018*voice,-.097*turn,.013*turn);
    J.head.rotation.set(-.362+.332*turn+.025*voice,-.208*turn,.047*turn);
    // Closed fingers, socket and spoon all share one grip. Correct for
    // the difference between the generic driver and the avatar's forearm.
    hold.copy(grip);
    hold.z-=.066;
    rest.copy(support);
    rest.z-=.064;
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
    // Preserve the bowl in the sauce even at the end of the reach.
    const tip=spoon.parent.position;
    const axis=error.copy(palm).sub(tip).sub(spoon.position).normalize();
    spoon.quaternion.setFromUnitVectors(down,axis.negate());
    spoon.rotateY(.24+.27*Math.sin(t*4));
  }
  return {sample,dispose:c.dispose};
}

function stride(J,s,phase,speed) {
  const a=phase*tau+(s==='R'?Math.PI:0);
  const swing=Math.sin(a)*speed;
  J['leg'+s].rotation.set(.135*speed+.59*swing,0,0);
  J['knee'+s].rotation.x=-speed*(.285+.91*Math.max(0,-Math.cos(a)));
  J['foot'+s].rotation.x=.1*speed-.35*swing;
  J['arm'+s].rotation.set(-.238*speed-.523*swing,0,s==='R'?.127:-.127);
  J['elbow'+s].rotation.x=.178+speed*.965;
}

export function child(art,stage,who,reduced,table) {
  const boy=who==='boy', c=resident(stage,who), body=c.group, J=c.parts;
  const start=boy?3.29:4.39, end=boy?5.14:6.32;
  const x=table.x+(boy ? -.898 : -.121), z=table.z+(boy ? .059 : .578);
  const fromX=boy?-.932:-1.032, fromZ=boy?-1.288:-.684;
  const pathLength=Math.hypot(x-fromX,z-fromZ);
  const shade=art.shadow(stage,0,.019,0,.641,.419);
  function sample(t) {
    const travel=ease(t,start-.34,end+.1);
    const speed=ease(t,start-.4,start+.33)*(1-ease(t,end-.68,end));
    const distance=pathLength*travel, phase=distance/(boy?1.18:1.069);
    const bob=Math.cos(phase*tau*2)*speed;
    const arrive=ease(t,end-.36,end+.13);
    const voice=speechAt(who,t);
    const answer=ease(t,start+.38,start+.7)*(1-ease(t,start+1.09,start+1.59));
    const turn=boy?-.154:.157;
    const floor=.017+.044*ease(travel,boy ? .846 : .61,boy ? .94 : .87);
    body.position.set(mix(fromX,x,travel),floor,mix(fromZ,z,travel));
    body.rotation.y=mix(-Math.atan2(x-fromX,fromZ-z),boy?-1.41:-.43,arrive);
    shade.position.set(body.position.x+.041,body.position.y+.003,body.position.z);
    c.standPose();
    if(c.state) c.state.kind='proc';
    c.mouth?.(voice);
    J.body.position.x=.024*speed*Math.sin(phase*tau);
    J.body.position.y=-.018*speed-.03*bob*(reduced ? .45 : 1);
    J.torso.rotation.set(-.164*speed-.133*arrive,.093*speed*Math.cos(phase*tau),turn*answer*.31);
    J.chest.rotation.y=answer*turn;
    J.head.rotation.set(.071*speed+.096*answer+.044*voice-.36*arrive,turn*1.49*answer,.05*answer);
    stride(J,'R',phase,speed);
    stride(J,'L',phase,speed);
    const wave=answer*(boy ? .57 : .39);
    J.armR.rotation.x+=wave;
    J.armR.rotation.z+=wave;
    J.elbowR.rotation.x+=wave*.42;
    // Let him bend for the bowl once both feet have settled on the rug.
    const lean=boy ? ease(t,5.32,6.65) : 0;
    J.body.position.y-=.044*lean;
    J.torso.rotation.x-=.314*lean;
    J.head.rotation.x+=.126*lean;
    for(const side of ['L','R']) {
      J['leg'+side].rotation.x+=.398*lean;
      J['knee'+side].rotation.x-=.714*lean;
      J['foot'+side].rotation.x+=.316*lean;
    }
    J.armR.rotation.x+=.84*lean;
    J.armR.rotation.z+=.088*lean;
    J.elbowR.rotation.x+=.25*lean;
    J.armL.rotation.x+=.336*lean;
    c.pose?.();
  }
  return {sample,dispose:c.dispose};
}

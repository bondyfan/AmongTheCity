import { Group } from 'three';
import { addHandProp } from './characters/props.js';
import { Batch } from './panel-view.js';
import { PLAYER_SCALE } from './config.js';
import { clearSpot } from './resident-route.js';

const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));

function prop(o,book) {
  const root=new Group(),batch=new Batch(root),items=[];
  const put=(x,y,z,w,h,d,col,style='paint',roll=0)=>
    items.push({x,y,z,hx:w/2,hy:h/2,hz:d/2,col,style,roll,yaw:0});
  if (book) {
    // Two page blocks slope into the spine. The bookmark hangs over the cover.
    for (const sign of [-1,1]) {
      put(.093*sign,0,0,.19,.012,.27,0x77382c,'paint',sign*.22);
      put(.092*sign,.012,0,.181,.019,.258,0xf5ebca,'paint',sign*.22);
      for(let j=0;j<10;j++)
        put(.09*sign,.024,(j-4)*.021,.133-(j%4)*.009,.002,.003,0x9d8c76,'paint',sign*.22);
    }
    put(0,-.013,0,.019,.022,.268,0x4d272b);
    put(.029,.013,.117,.012,.003,.121,0xcc5937);
  } else {
    // Opaque water and overlapping foam above the moulded tub. The adult
    // stays dressed and fully rigged underneath, including during damage.
    const {hx,hz}=o.seat.b;
    root.scale.setScalar(1/PLAYER_SCALE);
    put(0,0,0,2*hz-.162,.023,2*hx-.165,0x84cccc);
    for(let i=0;i<85;i++) {
      const row=i%5, k=(i/5|0), z=(k/16-.5)*(2*hx-.36)+.013*Math.sin(i*3);
      const x=(row-2)*(hz-.196)*.5+.018*Math.sin(i*7);
      const r=.09+.058*Math.sin(i*2.7)**2;
      put(x,.019+.022*Math.cos(i)+(z>.21 ? .031 : 0),z,
        r,.068+.022*(i%3),r,i%4?0xf9fcff:0xd9eef3,'leaf');
    }
  }
  batch.draw(items);
  o.mesh.add(root);
  o.propBatch=batch;
  o.propRoot=root;
}

export function seatResident(o,seat,fold=1) {
  o.seat=seat;
  o.heading=seat.heading;
  o.x=o.tx=fold?seat.x:seat.aisle.x;
  o.z=o.tz=fold?seat.z:seat.aisle.z;
  o.phase=o.walkT;
  const {activity}=seat;
  if (activity==='bath' || activity==='reading') prop(o,activity==='reading');
  poseResident(o,0,fold);
}

export function releaseSeat(o) {
  if (!o.seat) return;
  o.propBatch?.clear();
  o.propRoot?.removeFromParent();
  o.phone?.removeFromParent();
  o.phone=null;
  o.phoneK=0;
  o.propBatch=o.propRoot=o.seat=null;
}

export function abandonSeat(o) {
  releaseSeat(o);
  if (o.dead) return;
  o.cit.standPose();
  o.mesh.position.y=o.y;
  // A seated pelvis may be inside the chair's collision footprint. Only
  // start the existing panic route from a supported, clear neighbouring spot.
  for (const r of [.58,.86,1.14]) for (const angle of [0,1.57,-1.57,3.14,.78,-.78]) {
    const x=o.x-r*Math.sin(o.heading+angle),z=o.z-r*Math.cos(o.heading+angle);
    if (!clearSpot(o.model,x,z,o.y)) continue;
    o.x=x; o.z=z;
    o.mesh.position.set(x,o.y,z);
    return;
  }
}

// Keep the hips on the cushion. The visitor draws the eyes first, then the
// shoulders. Easing back restores the original task at the same place.
export function poseResident(o,dt,fold=1) {
  const {seat,cit,mesh}=o,{activity,heading,target}=seat;
  const book=activity==='reading',work=activity==='work',bath=activity==='bath';
  const t=o.phase+=dt,watch=o.attention;
  const interrupted=watch || o.calling;
  const k=o.focusK=(o.focusK??0)+((interrupted?1:0)-(o.focusK??0))*(1-Math.exp(-dt*(interrupted?6:3)));
  const phone=o.phoneK=Math.min(1,Math.max(0,(o.phoneK??0)+dt*(o.calling?1.9:-1.6)));
  if (watch) {
    const yaw=wrap(Math.atan2(o.x-watch.x,o.z-watch.z)-heading);
    const last=o.gaze??0;
    o.gaze=last+clamp(clamp(yaw,bath?1.69:2.55)-last,dt*6.5);
  }
  const look=(o.gaze??0)*k;
  const swivel=bath?0:look*(work ? .28 : .18);
  o.heading=heading+swivel;
  o.activity=phone?'call':watch?'alert':activity;
  const p=cit.parts;
  const hips=seat.height+.083;
  const drop=(hips-p.pelvis.position.y*PLAYER_SCALE)*fold;
  mesh.position.set(o.x,o.y+drop,o.z);
  mesh.rotation.y=o.heading;
  cit.sitPose(fold,bath?1:0,true);
  const tv=activity==='television'?wrap(Math.atan2(o.x-target.x,o.z-target.z)-heading):0;
  const breath=.013*Math.sin(t*2.1);
  const lean=(bath ? .43 : work ? -.14 : book ? -.085 : .115)*(1-k);
  const twist=look-swivel;
  p.torso.rotation.set((lean+breath-.12*k)*fold-.47*Math.sin(fold*Math.PI),twist*.31,0);
  p.chest.rotation.y=twist*.23;
  p.head.rotation.set((book?-.39:work?-.09:-.055)*(1-k)-lean+.16*k,
    twist*.46*(1-.8*phone)+(1-k)*(tv+.05*Math.sin(t*1.41)),.03*Math.sin(t));
  for (const side of [-1,1]) {
    const arm=side===1?p.armR:p.armL, elbow=side===1?p.elbowR:p.elbowL;
    const tap=work ? .053*Math.sin(t*16+side*2.2)*Math.max(0,Math.sin(t*1.3)+.2) : 0;
    const reach=work ? (seat.monitor ? .82 : .77) : book ? .49 : bath ? .84 : .36;
    arm.rotation.x=fold*((reach+tap)*(1-k)+.37*k);
    arm.rotation.z=-side*(work ? .14 : book ? .11 : .045)*fold;
    elbow.rotation.x=fold*((work ? .81 : book ? 1.62 : bath ? .55 : .7)*(1-k)+.91*k);
  }
  // Follow the real pending witness call. Match the wrist and arm angles
  // used by pedestrians with a phone, even after the intruder has left.
  if (phone) {
    o.phone??=addHandProp(p.handR,'phone',null,cit.headTop/1.78);
    const arm=p.armR.rotation,elbow=p.elbowR.rotation;
    arm.x+=(1.28-arm.x)*phone;
    arm.y=.05*phone;
    arm.z+=(.66-arm.z)*phone;
    elbow.x+=(2.7-elbow.x)*phone;
  } else if (o.phone) {
    o.phone.removeFromParent();
    o.phone=null;
  }
  if (seat.b.footrest) {
    p.kneeL.rotation.x+=.23;
    p.kneeR.rotation.x+=.31;
    p.footL.rotation.x-=.21;
    p.footR.rotation.x-=.28;
  }
  if (bath) {
    // The prop shares the actor's lifetime but its surface stays at the rim.
    o.propRoot.position.set(0,(seat.b.top+.069-o.y-drop)/PLAYER_SCALE,-.29/PLAYER_SCALE);
    p.legL.rotation.x=p.legR.rotation.x=1.77;
    p.kneeL.rotation.x=p.kneeR.rotation.x=-.58;
  }
  if (book) {
    const root=o.propRoot;
    root.visible=fold>.1;
    root.scale.setScalar(fold);
    root.rotation.set(.63-.32*k+breath,twist*.55,0,'YXZ');
    const d=.418-.043*k;
    root.position.set(-Math.sin(twist*.55)*d,(p.pelvis.position.y+.369-.238*k)+breath,-Math.cos(twist*.55)*d);
  }
}

import * as T from 'three';

const {sin,cos,PI,acos,sqrt,min,max}=Math;
const smooth=k=>k<=0?0:k>=1?1:k*k*(3-2*k);
const ramp=(t,a,b)=>smooth((t-a)/(b-a));
const arc=(t,a,b,c,d)=>ramp(t,a,b)-ramp(t,c,d);
const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),dir=new T.Vector3();
const hinge=new T.Vector3(),basis=new T.Matrix4(),rotation=new T.Quaternion();
const inv=new T.Quaternion(),lower=new T.Quaternion(),chestQ=new T.Quaternion();
const shoulder=new T.Vector3(),spine=new T.Vector3(),start=new T.Vector3(),goal=new T.Vector3();
const aim=new T.Vector3(),palm=new T.Quaternion(),down=new T.Vector3(0,-1,0);

// Two rigid links in the plane selected by the outward knee or elbow.
// The wrist and ankle counter-rotate independently of the bend.
function reach(top,joint,end,a,b,sign,parent,orientation) {
  dir.subVectors(goal,start);
  const d=min(a+b,max(.001,dir.length()));
  dir.normalize();
  hinge.copy(aim).addScaledVector(dir,-aim.dot(dir)).normalize();
  const along=(a*a+d*d-b*b)/(2*d);
  const height=sqrt(max(0,a*a-along*along));
  y.copy(dir).multiplyScalar(-along).addScaledVector(hinge,-height).normalize();
  x.crossVectors(dir,hinge).normalize().multiplyScalar(sign);
  z.crossVectors(x,y);
  rotation.setFromRotationMatrix(basis.makeBasis(x,y,z));
  top.quaternion.copy(rotation);
  if(parent)top.quaternion.premultiply(inv.copy(parent).invert());
  joint.rotation.x=-sign*acos(max(-1,min(1,(d*d-a*a-b*b)/(2*a*b))));
  lower.copy(rotation).multiply(joint.quaternion);
  end.quaternion.copy(lower).invert().multiply(orientation);
}

function hand(J,D,s,upper,lift,open,wave) {
  const side=s<0?'L':'R';
  start.set(s*(D.shoulderX+.004),D.shoulderY-D.spineY,0).applyQuaternion(chestQ).add(spine);
  // A sliding grip: the palm centre, not the wrist, lies on the pole.
  // Limit its vertical reach before solving, so a dip cannot pull it off.
  const length=D.upper+D.fore+.065;
  const span=sqrt(max(0,length*length-start.x*start.x-start.z*start.z));
  const contact=upper?1.794+lift+.059*wave:1.26+lift+.075*wave;
  goal.set(0,min(start.y+span,max(start.y-span,contact)),0);
  if(open>0) {
    shoulder.copy(start).add(aim.set(s*(.384+.107*wave),-.12+.28*wave,.075));
    goal.lerp(shoulder,open);
  }
  dir.subVectors(goal,start).normalize();
  palm.setFromUnitVectors(down,dir);
  goal.addScaledVector(dir,-.072);
  aim.set(s*(1-.86*open),-.64,.29+.57*open);
  reach(J['arm'+side],J['elbow'+side],J['hand'+side],D.upper,D.fore,-1,chestQ,palm);
}

const ankle=new T.Quaternion(),tilt=new T.Euler();
function leg(J,D,s,mirror,b,walk,spin,sweep,accent) {
  const side=s<0?'L':'R',lead=s===mirror;
  // Four alternating steps around a fixed pole. A planted foot keeps its
  // floor-space heading while the hips advance above it.
  const first=lead?6:7;
  const one=ramp(b,first,first+1),two=ramp(b,first+2,first+3);
  const angle=mirror*(.74*(one+two)-walk);
  const step=sin(PI*one)**2+sin(PI*two)**2;
  const fan=lead?sweep:accent;
  const curl=lead?spin:spin*.92+sweep*.94;
  const stag=mirror<0 && lead?spin:0;
  const dx=s*(.157+.53*fan+.036*step-.056*curl+.31*stag);
  const dz=.361+.114*fan+.354*curl-.26*stag;
  const lift=.119*step+.558*curl+.496*fan+.144*stag;
  goal.set(dx*cos(angle)+dz*sin(angle),D.ankleY+lift,dz*cos(angle)-dx*sin(angle));
  start.copy(J.body.position).add(J['leg'+side].position);
  aim.set(s*(.61+curl*.92),0,-1);
  ankle.setFromEuler(tilt.set(-.33*step-.74*curl-.51*fan,angle-s*.14,0,'YXZ'));
  reach(J['leg'+side],J['knee'+side],J['foot'+side],D.thigh,D.shin,1,null,ankle);
}

// A 32-count phrase: grounded sway, walking turn, tuck, low recovery,
// then a second rotation with an extended leg. Only a two-hand hold can
// lift both feet. The second dancer mirrors and delays the entries.
export function pose({J,D},beats,index) {
  const mirror=index?-1:1;
  const b=(beats+(index?10.5:0))%32;
  const wave=sin(b*PI/2),step=sin(b*PI);
  const walk=1.48*ramp(b,6,10);
  const spin=arc(b,11.4,12.85,14.4,16.3);
  const sweep=arc(b,23.1,24.7,27.1,28.86);
  const accent=index?arc(b,2,3.6,4.1,5.6):arc(b,1,2.4,3.15,4.9);
  const dip=arc(b,17,18.9,19.5,21.8);
  const swing=spin+sweep;
  const theta=walk+PI*2*ramp(b,11.68,16.02)+(PI*2-1.48)*ramp(b,23.5,28.5);
  // Extend towards the floor, away from the protruding rock behind the mast.
  J.group.rotation.y=mirror*(theta-(index?1.2:1.26));
  const lift=-.065-.029*cos(PI*b)-.052*arc(b,5.8,6.8,9.3,10.18)-.207*dip+.236*swing;
  J.body.position.set(mirror*(.071*wave-.057*accent),lift,
    .367+.036*step+.133*spin+.155*sweep);
  J.pelvis.rotation.set(.035*step,.13*wave,.079*mirror*wave);
  J.torso.rotation.set(.062*step-.33*spin-.28*sweep-.09*dip,.24*mirror*wave,
    -mirror*(.105*wave+(index?.22:.12)*swing));
  J.chest.rotation.set(-.063*wave,mirror*(.18*step-.17*dip),.074*mirror*step);
  J.head.rotation.set(.11*step+.17*swing,mirror*(.31+.35*cos(b*PI/4)),.1*wave);
  chestQ.copy(J.torso.quaternion).multiply(J.chest.quaternion);
  spine.copy(J.chest.position).applyQuaternion(J.torso.quaternion).add(J.torso.position).add(J.body.position);
  const open=arc(b,0,1.33,4.2,5.92)+arc(b,17,18.3,20,22.35)+arc(b,29,30.2,30.6,32);
  hand(J,D,mirror,true,lift,0,wave);
  hand(J,D,-mirror,false,lift,open,wave);
  leg(J,D,-1,mirror,b,walk,spin,sweep,accent);
  leg(J,D,1,mirror,b,walk,spin,sweep,accent);
}

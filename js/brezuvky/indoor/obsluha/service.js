import { adult } from './cast.js';
import { counter, TOP, RIM, NECK } from './counter.js';

const {sin,cos,PI}=Math;
function ease(t,a,b) {
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const mix=(a,b,k)=>a+(b-a)*k;

// Coordinates are offsets from a stool's centreline and the middle of
// the slab. The two stations mirror each other away from the beer taps.
export function station(T,bar,material,index) {
  const s=index?1:-1;
  const group=new T.Group();
  group.position.set(s*1.658,0,0);
  group.name=index?'Pravá strana':'Levá strana';
  bar.add(group);
  const staff=adult(T,group,material,index,true),guest=adult(T,group,material,index,false);
  const tools=counter(T,group,material,index);
  const {cup,bottle,cloth}=tools;
  const hand=new T.Vector3(),lip=new T.Vector3(),v=new T.Vector3();

  function step(time,show) {
    // Exactly 200/180 cycles per hour, including the hall clock's wrap.
    const t=index?(time+8.8)%20*.9:time%18;
    const pulse=(a,b,c,d)=>ease(t,a,b)-ease(t,c,d);
    const order=pulse(.15,.83,1.26,1.91);
    const prepare=pulse(2.38,3.04,5.25,5.99);
    const tip=pulse(3.08,3.76,4.91,5.48);
    const serve=pulse(6.11,7.36,8.24,9.23);
    const collect=pulse(14.55,15.46,16.06,17.4);
    const wipe=pulse(9.54,10.18,13.55,14.18);
    const take=pulse(7.68,8.38,14.53,15.45);
    const lift=pulse(9,10.14,12.41,13.64);
    const sip=pulse(10.21,11.38,11.74,12.39);
    const wave=sin(t*PI/3);
    staff.dress(show);
    staff.base.position.set(s*(.226-.14*prepare-.189*(serve+collect)+.026*wave),0,
      -.686+.032*wipe);
    // Keep both feet planted as the server shifts her weight forward.
    const dx=staff.base.position.x-s*.127, dz=staff.base.position.z+.715;
    staff.J.footL.position.set(dx-.017,-staff.d.shin,dz);
    staff.J.footR.position.set(dx+.017,-staff.d.shin,dz);
    const lean=.115+.26*(serve+collect)+.175*wipe+.05*prepare;
    staff.J.torso.rotation.set(-lean,-s*(.22-.21*(serve+collect)+.025*wave),.036*wave);
    staff.J.head.rotation.set(lean-.045-.44*(prepare+wipe)-.24*(serve+collect)+.118*order*sin(t*9),
      -s*(.15+.16*prepare-.28*wipe+.08*wave),.052*wave);
    guest.J.torso.rotation.set(-.15-.29*(serve+collect)-.084*take+.06*lift,-s*.098*(1-lift),.026*wave);
    guest.J.head.rotation.set(.16+.27*(serve+collect)+.32*sip+.064*sin(t*PI*2/3),
      -s*(.116+.24*wipe)*(1-lift),-.036*wave);

    // From the back of the slab to the handoff, then the customer slides
    // the same glass closer and pivots the rim around the lower lip.
    const transfer=pulse(6.11,7.36,16.06,17.4);
    const x=-.077+.039*prepare-.026*transfer;
    const z=-.239+.071*prepare+.315*transfer+.15*take;
    cup.rotation.x=1.025*sip;
    cup.position.set(s*x,TOP+.054*prepare+.028*(pulse(6.11,6.65,6.65,7.36)+pulse(16.06,16.7,16.7,17.4)),z);
    const {J}=guest;
    lip.copy(guest.mouth).applyQuaternion(J.head.quaternion).add(J.head.position).add(J.chest.position)
      .applyQuaternion(J.torso.quaternion).add(J.torso.position).add(guest.base.position);
    lip.sub(v.set(0,RIM,.04).applyQuaternion(cup.quaternion));
    cup.position.lerp(lip,lift);

    // Rotate about the grip. During the pour the nozzle stays directly
    // above the rising surface, even while the glass is in the air.
    const angle=tip*2.08;
    bottle.rotation.z=s*angle;
    bottle.position.set(s*mix(.592,x+NECK*sin(angle),prepare*(.48+.52*tip))+.041*s*prepare*(1-tip),
      TOP+.116+.222*prepare+.068*tip,mix(-.154,z,prepare));
    cloth.position.set(s*mix(.3,.218+.117*sin(t*5.7),wipe),TOP,mix(-.335,-.08+.072*cos(t*5.7),wipe));
    cloth.rotation.y=.28*wipe*sin(t*5.7);
    tools.fill(ease(t,3.74,4.94)-ease(t,10.62,11.94),pulse(3.74,3.84,4.82,4.94));

    const pourGrip=pulse(1.94,2.38,5.99,6.43);
    const wipeGrip=pulse(9.06,9.53,14.18,14.54);
    hand.set(s*(.335+.054*order),1.184+.054*order,-.275+.061*order);
    hand.lerp(v.copy(bottle.position),pourGrip);
    hand.x+=s*.062*pourGrip*cos(angle);
    hand.y+=.062*pourGrip*sin(angle);
    hand.z-=.078*sin(PI*pourGrip);
    hand.x+=s*(.124+.166*pourGrip*pourGrip)*sin(PI*pourGrip);
    hand.lerp(v.copy(cloth.position).add(up),wipeGrip);
    staff.reach(-s,hand,bottle.quaternion);

    const staffGrip=pulse(1.8,2.34,7.4,7.84)+pulse(15.49,16,17.42,17.95);
    hand.set(-s*.176,1.195+.107*order,-.342+.068*order);
    hand.lerp(v.copy(cup.position).add(staffOffset),staffGrip);
    hand.x-=s*(.064+.082*staffGrip)*sin(PI*staffGrip);
    staff.reach(s,hand);
    const guestGrip=pulse(7.36,7.66,15.47,15.89);
    hand.set(-s*.198,1.185,.347);
    hand.lerp(v.copy(guestOffset).applyQuaternion(cup.quaternion).add(cup.position),guestGrip);
    hand.x-=s*.084*sin(PI*guestGrip);
    guest.reach(-s,hand,cup.quaternion);
    hand.set(s*(.237+.056*order),1.184+.275*order+.017*lift,.327+.117*order);
    gesture.setFromAxisAngle(horizontal,order*.72);
    guest.reach(s,hand,gesture);
    staff.rig.updateMatrixWorld(true);
    guest.rig.updateMatrixWorld(true);
  }
  const staffOffset=new T.Vector3(-s*.057,.068,0);
  const guestOffset=new T.Vector3(-s*.056,.068,.007);
  const up=new T.Vector3(0,.055,0);
  const gesture=new T.Quaternion(),horizontal=new T.Vector3(1,0,0);
  return {step,dispose(){tools.dispose();staff.dispose();guest.dispose();}};
}

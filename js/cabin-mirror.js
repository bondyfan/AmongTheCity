// The glass uses the seated camera's existing rear target. Only the occupied
// car needs a mirror head or the two-axis suspension underneath it.
import * as THREE from 'three';
import { Soup, rrect } from './carbody.js';
import { roundBox } from './cabinkit.js';
import { cabinMaterial } from './cabin-light.js';
import { finish } from './dashboard-finish.js';
import { lens } from './driver-mirror.js';
import { classicCabin } from './classic-gauges.js';

const clamp = (x,k) => Math.min(k,Math.max(-k,x));
const num = x => Number.isFinite(x) ? x : 0;

// The card's centre of mass hangs 7 cm below the pin. Positive pitch
// carries it toward the windscreen, positive roll toward the passenger
// side in a left-hand-drive car. Integrate in the moving car frame.
export function pineSwing() {
  let prevX, prevZ, prevY, prevSpeed, prevLat, prevHeading, vertical = 0;
  let pitchRate = 0, rollRate = 0, spin = 0;
  const angles = { pitch:0, roll:0, twist:0 };
  return (car,dt) => {
    const x = num(car.x), z = num(car.z), speed = num(car.speed), lat = num(car._lat);
    const y = num(car.mesh?.position.y ?? car.y) + num(car._heave), heading = num(car.heading);
    const reset = prevX == null || !(dt > 0 && dt < .25) ||
      Math.hypot(x-prevX,z-prevZ) > 2 + dt*(Math.abs(speed)+18) || Math.abs(y-prevY)>1.2;
    if (reset) {
      pitchRate = rollRate = spin = vertical = 0;
      angles.pitch = angles.roll = angles.twist = 0;
    } else {
      // Passenger proxies carry the heading but no yaw rate.
      const dh=heading-prevHeading;
      const yaw = num(car.yaw ?? clamp(Math.atan2(Math.sin(dh),Math.cos(dh))/dt,2.4));
      // A bump kicks the card at its off-centre eyelet and changes the
      // effective gravity. Reject the steady climb on a smooth slope.
      const rise = clamp((y-prevY)/dt,3);
      const bump = clamp((rise-vertical)/dt,14);
      vertical += (rise-vertical)*(1-Math.exp(-22*dt));
      const fore = clamp((speed-prevSpeed)/dt + lat*yaw,12);
      const across = clamp(speed*yaw - (lat-prevLat)/dt,11);
      const gx = across - 9.81*num(car._gr) + .17*bump;
      const gz = -fore - 9.81*num(car._gp) + .24*bump;
      const gravity = 9.81 + .48*bump;
      const n = Math.ceil(dt*120), h = dt/n;
      for(let i=0;i<n;i++) {
        const {pitch,roll,twist} = angles;
        pitchRate += h*((gz*Math.cos(pitch)-gravity*Math.sin(pitch))/.073 - 5.2*pitchRate);
        rollRate += h*((gx*Math.cos(roll)-gravity*Math.sin(roll))/.073 - 4.7*rollRate);
        spin += h*(1.9*rollRate - pitchRate + .65*bump - 3.2*spin - 24*twist);
        angles.pitch = clamp(pitch+h*pitchRate,.88);
        angles.roll = clamp(roll+h*rollRate,1.02);
        angles.twist = clamp(twist+h*spin,.65);
        if(Math.abs(angles.pitch)===.88) pitchRate=0;
        if(Math.abs(angles.roll)===1.02) rollRate=0;
        if(Math.abs(angles.twist)===.65) spin=0;
      }
    }
    prevX=x; prevZ=z; prevY=y; prevSpeed=speed; prevLat=lat; prevHeading=heading;
    return angles;
  };
}

const black=finish(0x17181a), rubber=finish(0x303136), thread=finish(0xc8bc9c);
function rod(soup, a,b, radius, mat) {
  const d=b.clone().sub(a);
  const g=new THREE.CylinderGeometry(radius,radius,d.length(),8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
  soup.add(g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2),mat);
}

let card;
function pineCard() {
  if(card) return card;
  const tree = new THREE.Shape();
  tree.moveTo(0,0);
  tree.quadraticCurveTo(.002,0,.003,-.002);
  const boughs = [[12,13,6],[16,23,9],[20,35,11],[24,49,6]];
  for(const [w,h,neck] of boughs) {
    tree.lineTo(w*.001,-h*.001);
    tree.lineTo(neck*.001,(3-h)*.001);
  }
  tree.lineTo(.005,-.054); tree.lineTo(.009,-.055);
  tree.lineTo(.009,-.059); tree.lineTo(-.009,-.059);
  tree.lineTo(-.009,-.055); tree.lineTo(-.005,-.054);
  for(const [w,h,neck] of boughs.reverse()) {
    tree.lineTo(-neck*.001,(3-h)*.001);
    tree.lineTo(-w*.001,-h*.001);
  }
  tree.lineTo(-.003,-.002);
  tree.quadraticCurveTo(-.002,0,0,0);
  const hole = new THREE.Path();
  hole.absarc(0,-.004,.00165,0,2*Math.PI,true);
  tree.holes.push(hole);
  const s=new Soup(true);
  s.add(new THREE.ExtrudeGeometry(tree,{depth:.0026,curveSegments:5,bevelSegments:1,
    bevelSize:.00035,bevelThickness:.00035}).translate(0,-.037,-.0013),finish(0xefe1b4));
  s.add(new THREE.TorusGeometry(.0018,.00043,5,12).translate(0,-.041,.0015),thread);
  // Leave the pale cut edge of the card exposed around the two inked faces.
  // Stop the ink below the eyelet so the string still passes through the hole.
  const ink=new THREE.Shape();
  ink.moveTo(0,-.006);
  const lobes=[[8,11,3],[12,21,6],[16,33,8],[20,47,3]];
  for(const [w,h,n] of lobes){
    ink.lineTo(w*.001,-h*.001);
    ink.lineTo(n*.001,(3-h)*.001);
  }
  ink.lineTo(0,-.052);
  for(const [w,h,n] of lobes.reverse()){
    ink.lineTo(-n*.001,(3-h)*.001);
    ink.lineTo(-w*.001,-h*.001);
  }
  ink.closePath();
  const forest=finish(0x126147),gold=finish(0xffbd54);
  for(const sign of [-1,1]) {
    const turn=sign>0 ? 0 : Math.PI;
    s.add(new THREE.ShapeGeometry(ink).rotateY(turn).translate(0,-.037,sign*.00176),forest);
    s.add(new THREE.BoxGeometry(.012,.002,.00025).translate(0,-.094,sign*.00174),gold);
    const end=new THREE.Vector3(0,-.041,sign*.0017);
    rod(s,new THREE.Vector3(sign*.003,0,0),end,.00072,thread);
    rod(s,end,new THREE.Vector3(0,-.041,0),.00057,thread);
    // Gold and cream chevrons printed on both faces.
    for(let i=0;i<3;i++) {
      s.add(new THREE.BoxGeometry(.012,.00165,.00032).rotateZ(sign*.52)
        .translate(-sign*.005,-.068-i*.004,sign*.00199),i===1?gold:finish(0xfff4cd));
    }
  }
  card=s.build();
  return card;
}

// The card hangs against the window, above the dashboard's shade.
const paper=cabinMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93}),false,true);
const polymer=cabinMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72}));
export function cabinMirror(s,wx,car) {
  const side=Math.sign(wx), yaw=side*.18, c=Math.cos(yaw), sn=Math.sin(yaw);
  const rake=(s.hdrZ-s.cowlZ)/(s.roofY-s.scrY);
  const glassZ=h=>s.cowlZ+(h-s.scrY)*rake;
  // Solve the distance from the seat to the inclined glass at the top
  // edge. Keep the same angular size and clearance even on a low coupe.
  const depth=(s.seatZ-glassZ(s.eyeY)-.04)/(1.05+.41*rake);
  const x=side*(s.seatX-.27*depth), y=s.eyeY+.32*depth, z=s.seatZ-depth-.014;
  const w=Math.min(.235,.49*depth), h=w*.25;
  const local=(u,v,d)=>new THREE.Vector3(x+c*u+sn*d,y+v,z-sn*u+c*d);
  const frame=new Soup(true);
  const part=(g,u,v,d,mat)=>{
    const p=local(u,v,d);
    frame.add(g.rotateY(yaw).translate(p.x,p.y,p.z),mat);
  };
  part(roundBox(w+.015,h+.012,.023,.010),0,0,0,black);
  part(roundBox(w+.004,h+.004,.007,.003),0,0,.009,rubber);
  part(roundBox(.022,.008,.016,.003),0,-h/2-.008,0,black);
  const padY=y+h/2+.033;
  const pad=new THREE.Vector3(x-side*w*.28,padY,glassZ(padY)+.002);
  frame.add(roundBox(.041,.045,.013,.005).rotateX(Math.atan(rake)).translate(pad.x,pad.y,pad.z),black);
  rod(frame,local(0,.01,-.007),pad,.008,rubber);
  const mesh=new THREE.Mesh(frame.build(),polymer);
  mesh.name='Interior mirror';
  const vertices=local(0,0,.0116).toArray(), texCoords=[.5,.5];
  for (const [u,v] of rrect(-w/2,-h/2,w/2,h/2,.006,3)) {
    vertices.push(...local(u,v,.0116).toArray());
    texCoords.push(.5+u/w,.5+v/(2*h));
  }
  const glass=lens({vertices,side:0,texCoords},car);
  // The axle midpoint is not the centre of every hull. Leave clearance
  // for the registration plate and the spare wheel on the short 4x4.
  glass.mesh.userData.tailZ=Math.max(s.K.len*.5,s.K.hull.sts.at(-1)[0],s.K.plateRz ?? 0)+.09;
  if(!classicCabin(s.kind)) {
    mesh.add(glass.mesh);
    return { mesh, glass, dispose(){ mesh.removeFromParent(); mesh.geometry.dispose(); } };
  }
  const pine=new THREE.Mesh(pineCard(),paper);
  pine.name='Hanging pine';
  pine.position.copy(local(0,-h/2-.011,0));
  const motion=pineSwing();
  mesh.add(glass.mesh,pine);
  return {mesh,glass,update(dt){
    const {pitch,roll,twist}=motion(car,dt);
    pine.rotation.set(pitch,side*.35+twist,roll,'ZXY');
  },dispose(){
    mesh.removeFromParent();
    mesh.geometry.dispose();
    // Seat release disposes all lenses. Material and card are shared.
  }};
}

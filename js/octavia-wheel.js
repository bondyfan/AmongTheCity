// Two-spoke multifunction wheel, pre-facelift Octavia IV.
// Reference: https://www.skoda-storyboard.com/en/skoda-world/the-all-new-skoda-octavia-will-get-you-in-60-seconds/attachment/dz7_1341-1/
import * as THREE from 'three';
import { fittings, hide, recess, piano, button, satin, chrome, icon } from './octavia-trim.js';
import { finish } from './dashboard-finish.js';

const alloy=finish(0xf6f7f8,.3,.43);
const shadow=finish(0x121214,.42);

function roundel({disc,ring,put}) {
  // The wheel carries a silver relief on black, unlike the green exterior badge.
  disc(recess,0,6,48,27,4,56);
  ring(chrome,0,6,50,26.3,.96,56);
  disc(piano,0,6,50,25.4,2.4,56);
  ring(alloy,0,6,52,21.8,1.45,56);
  const mark=new THREE.Shape();
  mark.moveTo(8,-9);
  mark.bezierCurveTo(13,2,10,14,2,20);
  mark.quadraticCurveTo(-3,19,-6,19);
  mark.quadraticCurveTo(0,13,1,9);
  mark.quadraticCurveTo(-6,16,-10,17);
  mark.lineTo(-16,12);
  mark.quadraticCurveTo(-9,9,-6,5);
  mark.quadraticCurveTo(-12,9,-18,9);
  mark.lineTo(-20,2);
  mark.quadraticCurveTo(-7,0,-7,-9);
  mark.lineTo(-16,-8); mark.lineTo(-14,-13);
  mark.lineTo(-9,-12); mark.lineTo(10,-12); mark.lineTo(10,-14);
  mark.lineTo(18,-10.5); mark.lineTo(10,-7); mark.lineTo(10,-9);
  mark.closePath();
  const hole=new THREE.Path();
  hole.absarc(5,1.5,2.2,0,Math.PI*2,false);
  mark.holes.push(hole);
  put(new THREE.ExtrudeGeometry(mark,{depth:1.2,bevelSize:.28,bevelThickness:.3,bevelSegments:2,curveSegments:6})
    .scale(.92,.92,1),alloy,0,6,51.4);
}

function switchBank(t,s) {
  const {plate,put,line,block,ring}=t;
  const panel=(m,points,...args)=>plate(m,points.map(([x,y])=>[s*x,y]),...args);
  // A continuous satin lip runs from the leather rim under the airbag.
  panel(hide,[[30,39],[151,40],[181,28],[183,-20],[104,-41],[50,-77],[0,-75]],14,39,14,5);
  panel(satin,[[22,43],[150,36],[170,18],[170,-17],[103,-39],[52,-77],[1,-78]],22,15,12,3);
  panel(piano,[[27,39],[148,33],[166,16],[166,-13],[100,-34],[50,-73],[4,-72]],25,12,12,2);
  panel(chrome,[[73,39],[143,34],[162,18],[163,-9],[83,-29]],29,10,9,2);
  panel(piano,[[74,37],[143,32],[160,16],[160,-7],[83,-26]],31,6,8,1.5);
  panel(button,[[93,33],[143,29],[156,16],[156,-5],[102,-19],[96,-4]],33,8,6,1);
  line(recess,98*s,4,156*s,4,33.3,2);
  line(recess,131*s,4,131*s,29,33.3,1.4);
  line(recess,133*s,4,134*s,-10,33.3,1.4);

  // Exposed horizontal knurling and polished end caps on both thumb rollers.
  const roll=(m,x,r,len)=>put(new THREE.CylinderGeometry(r,r,len,20).rotateZ(Math.PI/2),m,x*s,5,35);
  roll(shadow,114,7.8,35);
  roll(chrome,112,8,27);
  for(let i=0;i<10;i++) roll(alloy,100+i*2.35,8.5,1.1);
  for(const x of [98,124]) roll(alloy,x,8.8,2);
  const stroke=(x,y,u,v,w)=>line(icon,x*s,y,u*s,v,33.9,w,1);
  // Previous / next track and a microphone on the left. View and back
  // controls on the right, with a little assisted-driving lane symbol.
  if(s<0) {
    for(const dir of [-1,1]) {
      const cy=dir>0 ? 17 : -2;
      for(const d of [-1,1]) stroke(142+d*3,cy-dir*1.6,142,cy+dir*2.6,1.8);
      stroke(139,cy+dir*4.4,145,cy+dir*4.4,1.2);
    }
    block(icon,3,6,1,-114,21,34,0);
    stroke(110,20,114,16); stroke(118,20,114,16); stroke(114,16,114,14);
  } else {
    stroke(139,15,146,15); stroke(139,21,146,21);
    for(const x of [139,146])stroke(x,15,x,21);
    stroke(146,-2,138,-2); stroke(138,-2,141,1); stroke(138,-2,141,-5);
    for(const d of [-1,1])stroke(114+5*d,16,114+3*d,24);
    ring(icon,114,20,34,2,1,12);
  }
  for(const d of [-1,1])stroke(111,-6,114,-6+d*3);
  stroke(111,-6,119,-6);
}

function horn(t) {
  const {plate,line}=t;
  const pad=[[-72,46],[-39,50],[39,50],[72,46],[86,18],[78,-37],
    [52,-69],[28,-74],[-28,-74],[-52,-69],[-78,-37],[-86,18]];
  plate(satin,pad.map(([x,y])=>[x,y-3]),28,40,25,5);
  plate(recess,pad,33,39,25,7);
  plate(hide,pad.map(([x,y])=>[x*.98,y*.956]),47,36,23,14);
  roundel(t);
  for(const side of [-1,1]){
    const x=side*55;
    line(shadow,x-3,16,x+3,16,47.3,1);
    line(shadow,x-3,16,x-5,19,47.3,1);
    line(shadow,x+3,16,x+5,19,47.3,1);
  }
  // Blind stamp in the lower edge of the pad.
  const glyphs={A:['002640','1232'],I:['2026'],R:['0006363303','2340'],
    B:['0006363323413000','0323'],G:['460600404323']};
  [...'AIRBAG'].forEach((letter,i)=>{
    const x=-17+i*6;
    for (const pts of glyphs[letter])for(let n=2;n<pts.length;n+=2)
      line(shadow,x+Number(pts[n-2]),-45+Number(pts[n-1]),x+Number(pts[n]),-45+Number(pts[n+1]),47.3,.85,.7);
  });
}

export function octaviaWheel(parts,wheelR,grip) {
  const r=wheelR*.958,tube=.0172,n=96;
  const rim=new THREE.TorusGeometry(r,tube,16,n);
  const path=[];
  for(let i=0;i<n;i++) {
    const a=2*Math.PI*i/n;
    path.push(r*Math.cos(a),r*Math.sin(a));
  }
  // The palm rests grow towards the spokes. Keep the centreline circular
  // through the wrap joints so the hands follow it at full lock.
  const p=rim.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), L=Math.hypot(x,y);
    const palm=Math.exp(-Math.pow((Math.abs(y)-.028)/.047,2));
    const k=1+palm*(L<r ? .52 : .09)*(L-r)/L;
    p.setXYZ(i,x*k,y*k,p.getZ(i)*(1.12+.17*palm));
  }
  parts.put(rim,grip);
  const t=fittings(parts);
  for(const a of [.99,Math.PI-.99,Math.PI*1.5]) {
    const join=new THREE.TorusGeometry(tube*1000,.8,5,28).scale(1,1.12,1);
    join.rotateX(Math.PI/2).rotateZ(a);
    t.put(join,shadow,r*1000*Math.cos(a),r*1000*Math.sin(a));
  }
  for(const side of [-1,1])switchBank(t,side);
  horn(t);
  // Small bright insert at six o'clock, separated from the floating hub.
  const cap=[[-35,-154],[35,-154],[24,-176],[-24,-176]];
  t.plate(hide,cap.map(([x,y])=>[x*1.29,y+2]),17,33,9,5);
  t.plate(chrome,cap,20,9,7,2);
  t.plate(piano,cap.map(([x,y])=>[x*.84,y*.75-41]),21,7,6,1);
  const geo=parts.build();
  // Soft reflected band across the polished medal and the padded boss.
  // Store the falloff on the existing vertex colours so it turns with the rim.
  const {color,position}=geo.attributes;
  for(let i=0;i<position.count;i++){
    const z=position.getZ(i), x=position.getX(i), y=position.getY(i);
    if(z<.025 || Math.abs(x)>.086)continue;
    const k=z>.048 ? .94+.34*Math.cos(88*(y-.012)-x*11) :
      .88+.31*Math.max(-1,Math.min(1,y*18))+.23*(z-.035)*68;
    color.setXYZ(i,color.getX(i)*k,color.getY(i)*k,color.getZ(i)*k);
  }
  geo.userData.grip={path,tube,type:0};
  return geo;
}

import * as THREE from 'three';
import { finish, BACKLIT } from './dashboard-finish.js';
import { radioLCD } from './classic-gauges.js';

const padded=finish(0x323234,.79), black=finish(0x101112,.72), plastic=finish(0x242427,.52);
const rim=finish(0x5e6165,.45,.33), slot=finish(0x050608,.88);
const amber=finish(0xffad73,.43,0,BACKLIT), red=finish(0xf44924,.41,0,BACKLIT);
const cool=finish(0x667dac,.47,0,BACKLIT);

// The radio, phone and four analogue gauges share the instrument atlas.
// All the remaining pieces are solid, in one fascia draw.
export function classicDashboard(s, wx, parts, panels) {
  const {put,block}=parts;
  const {beltY:y,dashZ:z,iwF:w} = s;
  const depth=z-s.cowlZ;
  block(padded,2*w,.246,depth+.025,0,y-.123,z-depth/2,.027);
  block(black,2*w-.009,.021,.022,0,y-.114,z+.014,.008);
  block(plastic,2*w-.018,.007,.012,0,y-.113,z+.021,.003);
  const gloveX=-Math.sign(wx)*(.132+w)*.5;
  block(black,w-.147,.131,.024,gloveX,y-.177,z+.016,.01);
  block(padded,w-.155,.121,.026,gloveX,y-.177,z+.018,.011);
  block(black,.103,.028,.009,gloveX,y-.143,z+.033,.004);
  block(plastic,.092,.013,.012,gloveX,y-.138,z+.035,.005);

  function vent(x,cy,cz,width) {
    block(black,width,.069,.028,x,cy,cz,.012);
    block(slot,width-.011,.058,.015,x,cy,cz+.009,.007);
    for(let i=-2;i<=2;i++) block(finish(0x3a393b,.68),width-.016,.004,.012,x,cy+i*.01,cz+.016);
    block(plastic,.022,.01,.011,x,cy,cz+.023,.004);
    block(rim,.018,.002,.003,x,cy+.002,cz+.029);
  }
  for(const side of [-1,1]) {
    vent(side*(w-.077),y-.063,z+.021,.124);
    block(black,.282,.005,.024,side*w*.58,y-.001,s.cowlZ+.065,.002);
    for(let i=-9;i<=9;i++) block(plastic,.002,.004,.022,side*w*.58+i*.014,y+.001,s.cowlZ+.065);
    const sy=s.wheelY-.027, sz=s.wheelZ-.074;
    put(new THREE.CylinderGeometry(.009,.013,.164,10).rotateZ(Math.PI/2),black,wx+side*.11,sy,sz);
    block(plastic,.066,.029,.03,wx+side*.175,sy,sz,.012);
    for(let i=0;i<4;i++) block(rim,.001,.004,.005,wx+side*(.161+i*.004),sy+.006,sz+.013);
  }

  // Rounded upper shell follows the dial bank, with a projecting lip.
  const width=Math.min(.306,2*(w-Math.abs(wx)-.018));
  const tilt=.316, faceZ=z+.071, cy=y-.05;
  // Keep the curved shell behind the dial glass, including at the upper rim.
  block(padded,width+.038,.147,.112,wx,cy+.006,z+.004,.043,tilt);
  block(black,width+.016,.145,.024,wx,cy-.003,faceZ-.011,.011,tilt);
  panels.push({x:wx,y:cy,z:faceZ+.003,w:width,h:.134,tilt,centre:false});
  block(black,width+.024,.012,.097,wx,cy+.074,z+.017,.006,.085);
  block(padded,width+.03,.019,.106,wx,cy+.084,z+.011,.009,.085);
  for(const side of [-1,1]){
    block(black,.013,.122,.068,wx+side*(width/2+.006),cy,z+.049,.006,tilt);
    put(new THREE.CylinderGeometry(.004,.004,.028,8).rotateX(Math.PI/2),
      plastic,wx+side*.123,cy-.048,z+.101);
  }

  // Twin vents, hazard and demister keys over a removable radio.
  block(black,.261,.304,.083,0,y-.158,z+.043,.016,.112);
  for(const sign of [-1,1]) vent(sign*.061,y-.046,z+.065,.118);
  for(let i=-2;i<=2;i++) {
    const x=i*.046, by=y-.103;
    block(plastic,.041,.028,.018,x,by,z+.091,.006);
    if(!i) {
      for(let j=0;j<3;j++)
        put(new THREE.BoxGeometry(.014,.002,.002).translate(0,-.004,0).rotateZ(j*Math.PI*2/3),
          red,x,by,z+.101);
    } else if(Math.abs(i)===1) {
      for(const sign of [-1,1]) {
        block(amber,.014,.0014,.002,x,by+sign*.005,z+.101);
        block(amber,.0014,.01,.002,x+sign*.007,by,z+.101);
      }
      for(let j=-1;j<=1;j++) block(amber,.0012,.006,.002,x+j*.0035,by,z+.101);
    } else block(amber,.008,.0018,.002,x,by,z+.101);
  }
  block(slot,.236,.084,.026,0,y-.163,z+.093,.008);
  block(plastic,.224,.077,.022,0,y-.163,z+.097,.006);
  block(slot,.136,.007,.005,0,y-.132,z+.109,.002);
  panels.push({x:0,y:y-.154,z:z+.112,w:.114,h:.033,atlas:radioLCD});
  for(let i=0;i<6;i++) {
    const x=(i-2.5)*.021;
    block(black,.019,.012,.009,x,y-.186,z+.112,.002);
    block(amber,.004,.0018,.002,x,y-.186,z+.117);
  }
  function knob(x,cy,r,angle,climate) {
    const p=z+.119;
    put(new THREE.CylinderGeometry(r,r,.023,28).rotateX(Math.PI/2),black,x,cy,p);
    put(new THREE.TorusGeometry(r*.92,.0016,6,28),rim,x,cy,p+.011);
    put(new THREE.CircleGeometry(r*.79,24),plastic,x,cy,p+.012);
    put(new THREE.BoxGeometry(.0025,r*.41,.002).translate(0,r*.56,0).rotateZ(angle),amber,x,cy,p+.013);
    if(climate) for(let j=-6;j<=6;j++) {
      const col=x<0 ? j<0 ? red : cool : amber;
      put(new THREE.BoxGeometry(.002,.004,.002).translate(0,r+.005,0).rotateZ(j*.36),col,x,cy,p-.007);
    }
  }
  for(const sign of [-1,1]) knob(sign*.089,y-.16,.015,sign*.77,false);
  block(plastic,.232,.085,.029,0,y-.25,z+.095,.009);
  for(let i=-1;i<=1;i++) knob(i*.074,y-.248,.024,.56-i*.98,true);

  // Bellows and a compact shift knob standing above the tunnel.
  const floor=s.floorY+.24;
  block(black,.261,.064,.523,0,floor-.006,z+.34,.019);
  block(plastic,.253,y-.292-floor,.076,0,(y-.292+floor)/2,z+.076,.012);
  for(let i=0;i<4;i++) put(new THREE.CylinderGeometry(.053-i*.01,.063-i*.01,.019,12),
    black,0,floor+.038+i*.017,z+.24);
  block(padded,.057,.058,.064,0,floor+.126,z+.24,.026);
  block(plastic,.041,.007,.041,0,floor+.153,z+.24,.003);
}

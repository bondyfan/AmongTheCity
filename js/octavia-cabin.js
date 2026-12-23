// Octavia IV Style. Geometry from the driver's view and the launch photos:
// https://cdn.skoda-storyboard.com/2019/11/OCTAVIA_059-1440x960.jpg
// https://cdn.skoda-storyboard.com/2020/03/OCTAVIA_COMBI_043-1440x960.jpg
import * as THREE from 'three';
import { fittings, frame, hide, soft, recess, piano, button, satin, chrome, icon, ice } from './octavia-trim.js';
import { finish, BACKLIT } from './dashboard-finish.js';

const tweed=finish(0x69696e,.86);
const lip=finish(0xe4e5e6,.37,.45);
const carpet=finish(0x131318,.94);
const knee=finish(0x26262b,.77);
const blue=finish(0x568bff,.43,0,BACKLIT);
const red=finish(0xfc4946,.35,0,BACKLIT);
const fleck=finish(0x94949c,.78);

// Frame the digital instrument glass with a wide recessed hexagon. The
// top of the cowl returns into the padded dash, above the sightline to the LCD.
function binnacle(s,wx,parts,panels) {
  const {plate,block}=fittings(frame(parts,wx,s.beltY,s.dashZ));
  const brow=[[-228,-4],[-190,7],[-143,35],[-97,46],[0,49],[97,46],
    [143,35],[190,7],[228,-4],[187,-18],[133,12],[0,20],[-133,12],[-187,-18]];
  plate(hide,brow,88,196,31,6);
  const x=wx,y=s.beltY-.042,z=s.dashZ+.079,tilt=.25;
  const t=fittings(frame(parts,x,y,z,tilt));
  const contour=[[-197,-16],[-156,58],[-93,65],[0,68],[93,65],[156,58],
    [197,-16],[158,-61],[99,-61],[73,-57],[-73,-57],[-99,-61],[-158,-61]];
  const edge=(mat,sx,sy,d,depth,r)=>t.plate(mat,contour.map(([x,y])=>[x*sx,y*sy]),d,depth,15,r);
  edge(soft,1.04,1.1,-8,69,6);
  edge(chrome,1.025,1.07,-5,18,3);
  edge(recess,1,1,-2,12,2);
  // Tapered ribs on the two shrouds, flanking the fuel and temperature scales.
  for(const side of [-1,1]) {
    for(let i=0;i<9;i++) {
      const len=26-Math.abs(i-4)*4;
      block(recess,len,2,7,side*(155+len/2),-69+i*7,82);
    }
    t.line(satin,side*152,-61,side*189,-20,1,2.4);
    t.line(satin,side*75,-56,side*152,-61,1,2.3);
  }
  panels.push({x,y,z,tilt,w:.308,h:.103,centre:false});

  // Column shroud, turn signal and wiper stalks, paddles and starter ring.
  const k=fittings(frame(parts,wx,s.wheelY,s.wheelZ,s.rake));
  k.block(hide,139,92,139,0,-12,-95,30);
  for(const side of [-1,1]) {
    k.line(recess,side*41,2,side*155,16,-83,21,24);
    k.block(button,71,29,30,side*157,16,-84,10);
    for(const a of [132,172,184]) k.block(recess,2,26,32,side*a,16,-84);
    for(let i=0;i<3;i++) k.line(icon,side*146,11+5*i,side*(151+4*i),11+5*i,-68,1.2);
    k.plate(button,[[100,-21],[112,67],[137,76],[132,-23]].map(([x,y])=>[x*side,y]),-34,12,8,2);
    k.line(satin,116*side,57,127*side,57,-33,1.7);
    if(side>0)k.line(satin,121,52,121,62,-33,1.7);
  }
  const starter=fittings(frame(parts,wx-Math.sign(wx)*.151,s.beltY-.146,s.dashZ+.066,.25));
  starter.disc(piano,0,0,0,23,21);
  starter.ring(chrome,0,0,11,19,1.6);
  starter.ring(icon,0,0,11,6,1);
  starter.block(icon,2,7,1,0,7,12);
}

// Lift the trim at the shoulders of the screen and carry its blue light
// pipe to the door cards. Keep an unbroken shadow gap under the metal.
function ribbon(t,w) {
  const profile=[[0,-75],[147,-75],[222,-43],[w,-43]];
  const top=profile.slice(1).reverse().map(([x,y])=>[-x,y]).concat(profile);
  const band=(mat,y1,y2,depth,d,r)=>{
    const pts=top.map(([x,y])=>[x,y+y1]);
    for(const [x,y] of [...top].reverse())pts.push([x,y+y2]);
    t.plate(mat,pts,d,depth,18,r);
  };
  band(recess,0,-38,37,48,3);
  band(blue,-29,-34,17,50,1);
  band(ice,-29,-31,10,51,.5);
  band(satin,0,-27,33,57,5);
  band(lip,0,-21,23,59,3);
}

function vents(t,w) {
  const {line,plate,block}=t;
  for(const side of [-1,1]) {
    const inner=w-151;
    plate(piano,[[w,-4],[inner,-4],[inner+40,-40],[w,-40]].map(([x,y])=>[x*side,y]),41,21,6,2);
    for(let n=0;n<3;n++)line(soft,side*(inner+19+n*11),-12-n*10,side*(w-5),-12-n*10,43,3,7);
    block(chrome,45,5,8,side*(w-58),-22,49,2);
  }
  const base=[[-146,-140],[-111,-116],[111,-116],[146,-140],[106,-188],[-106,-188]];
  plate(recess,base,80,54,13,5);
  plate(satin,base,88,14,13,4);
  plate(piano,base.map(([x,y])=>[x*.971,y*.92-12]),90,14,12,2);
  for(let i=0;i<3;i++)block(button,260-i*19,4,9,0,-150-i*12,92,1.8);
  block(hide,9,46,16,0,-163,93,3);
  for(const side of [-1,1]) {
    block(recess,52,10,15,side*61,-159,99,4);
    block(chrome,46,4,6,side*61,-162,107,1.8);
  }
  // Bank of single-touch keys on the sloping upper edge of the twin vents.
  for(let i=-4;i<=4;i++) {
    const x=i*25;
    block(button,24,21,12,x,-130,93,2);
    block(soft,23,4,4,x,-138,99,1.3);
    if(!i) {
      line(red,-6,-133,6,-133,100,2);
      for(const side of [-1,1])line(red,0,-123,6*side,-133,100,2);
    } else if (i===1) {
      t.ring(icon,x,-126,100,3.2,1.1,10);
      block(icon,8,6,1,x,-131,100);
    } else {
      line(icon,x-4,-126,x+4,-126,100,1.4);
      line(icon,x-3,-130,x+3,-130,100,1.5);
      if(i%2) t.ring(icon,x,-128,100,4,1,10);
    }
  }
}

function columbus(s,parts,panels) {
  const x=0,y=s.beltY+.009,z=s.dashZ+.098,tilt=.174;
  const k=fittings(frame(parts,x,y,z,tilt));
  // Continuous black glass, chromed leading edge and the separate capacitive
  // volume slider. No rotary climate dials on this equipment level.
  k.block(recess,282,133,33,0,0,-19,10);
  k.block(satin,281,131,12,0,0,-8,5);
  k.block(piano,278,129,9,0,0,-5,4);
  k.block(piano,269,17,29,0,-66,-9,6);
  k.block(satin,219,1.4,2,0,-67,6);
  k.block(icon,5,1.7,2,-105,-67,7);
  k.block(icon,6,1.7,2,105,-67,7);
  k.block(icon,1.7,6,2,105,-67,7);
  k.ring(icon,-121,-67,7,3.7,.8,12);
  panels.push({x,y,z,tilt,w:.247,h:.115,centre:true});
}

function footwell(s,wx,parts) {
  const {beltY:y, floorY:f, dashZ:z, cowlZ, iwF:w}=s;
  const t=fittings(frame(parts,0,y,z));
  // Cover the complete firewall with carpet. Return the lower dash into
  // it, rounding the separate knee bolsters at the mouth of each well.
  const height=y-f-.215;
  parts.block(carpet,2*w,height,.028,0,f+height/2,cowlZ+.076,.012);
  parts.block(recess,2*w,.118,z-cowlZ+.02,0,y-.222,(z+cowlZ)/2,.027);
  for(const side of [-1,1]) {
    // At floor level the door cards are wider apart than the dash. Return
    // the carpet around both corners and overlap the cards and firewall.
    const edge=s.dw-.012, inside=w-.035;
    parts.block(carpet,edge-inside,height+.024,z-cowlZ+.182,
      side*(edge+inside)/2,f+height/2,cowlZ+(z-cowlZ+.182)/2,.012);
    const x=side*421;
    t.block(knee,538,108,119,x,-226,-26,24);
    t.block(recess,504,33,81,x,-274,-35,12);
    const mat=fittings(frame(parts,x/1000,f+.005,z+.397,Math.PI/2));
    mat.block(carpet,478,795,9,0,0,0,4);
    for(let i=0;i<14;i++)mat.block(recess,321,7,4,0,198+i*12,6);
  }
  const ped=fittings(frame(parts,wx,f+.131,cowlZ+.17,.39));
  for(const [x,width,h] of [[-8,122,68],[114,52,115]]){
    ped.block(button,21,145,17,x,72,-30,7);
    ped.block(recess,width,h,37,x,0,-12,8);
    ped.block(soft,width-7,h-8,10,x,0,7,4);
    for(let i=-2;i<=2;i++)ped.block(recess,width-11,4,4,x,i*h/6,13);
  }
  ped.block(knee,77,188,23,-173,0,-25,10);
  for(let i=-2;i<=2;i++)ped.block(recess,6,169,7,-173+i*12,0,-12,3);

  // Shoulder of the tunnel narrows into the inductive phone tray.
  const k=fittings(frame(parts,0,y-.328,z+.101,.35));
  k.plate(hide,[[-147,143],[147,143],[133,-145],[-133,-145]],20,104,17,11);
  k.plate(piano,[[-115,130],[115,130],[106,-126],[-106,-126]],24,19,12,4);
  k.block(carpet,189,218,8,0,1,25,4);
  for(const side of [-1,1]) {
    k.block(soft,30,265,54,side*129,-7,31,14);
    k.block(satin,3,242,5,side*111,-5,40,1.4);
    k.block(button,23,11,8,side*20,94,32,3);
    k.block(ice,15,5,2,side*20,94,36,1);
    k.block(recess,12,3,2,side*20,94,37,1);
  }
  k.block(button,185,10,20,0,-103,32,5);
}

function consoleTrim(s,parts) {
  const t=fittings(frame(parts,0,s.floorY+.242,s.dashZ,Math.PI/2));
  t.block(hide,311,584,68,0,-365,11,30);
  t.block(piano,221,264,16,0,-197,45,7);
  t.block(recess,192,83,8,0,-125,52,4);
  for(const side of [-1,1]) {
    t.block(soft,29,194,88,side*133,-152,60,14);
    t.block(satin,5,207,5,side*109,-174,57,2);
    t.block(ice,13,4,3,side*14,-96,57,1.4);
  }
  // Enclose the common selector core in the short shift-by-wire rocker.
  t.block(chrome,104,144,14,0,-239,56,6);
  t.block(piano,94,135,13,0,-239,61,6);
  t.block(button,75,29,13,0,-194,70,6);
  t.block(chrome,68,62,47,0,-240,82,11);
  t.block(piano,65,57,26,0,-240,104,11);
  t.block(satin,53,29,5,0,-254,115,2);
  t.block(lip,56,4,5,0,-217,115,2);
  for(let i=0;i<4;i++) t.block(icon,5,2,2,-60,-211-i*17,55);
  t.block(recess,203,222,11,19,-459,45,5);
  for(let i=0;i<21;i++)t.block(soft,136,9,8,48,-356-i*10,50,2);
  t.block(satin,91,9,8,48,-372,55,3);
  for(const d of [378,429])t.block(button,42,45,15,-52,-d,55,5);
}

export function octaviaDash(s,wx,parts,panels) {
  const {beltY:y,dashZ:z,cowlZ,iwF:w}=s;
  const t=fittings(frame(parts,0,y,z)), depth=z-cowlZ;
  // Upper moulding overlaps the existing moving scuttle below the glass.
  parts.block(hide,2*w,.246,depth+.025,0,y-.133,z-depth/2,.021);
  parts.block(soft,2*w,.045,depth+.029,0,y-.022,z-depth/2,.016);
  t.block(recess,w*2000-8,20,19,0,-12,16,4);
  t.block(tweed,w*2000-12,96,23,0,-59,24,8);
  t.block(hide,w*2000-14,168,28,0,-168,24,12);
  t.block(hide,w*2000-14,2,3,0,-34,36);
  for(let k=-68;k<=68;k++)t.block(fleck,6,1,1,k*10,-37,36);
  for(const side of [-1,1]){
    const x=side*(w-.088);
    parts.block(recess,.117,.006,.047,x,y-.001,z-.058,.003);
    for(let i=-5;i<=5;i++)parts.block(soft,.003,.004,.046,x+i*.009,y+.002,z-.058,0,.03);
  }
  // The passenger side is mirrored when the island seats are on the right.
  const gx=-Math.sign(wx)*416;
  t.block(recess,471,136,14,gx,-163,37,6);
  t.block(hide,465,130,17,gx,-164,39,8);
  t.block(recess,117,20,6,gx,-122,49,3);
  t.block(soft,108,11,6,gx,-126,52,3);
  t.block(recess,136,43,21,Math.sign(wx)*602,-116,45,8);
  for(let i=-2;i<=2;i++)t.ring(icon,Math.sign(wx)*602+i*23,-117,56,3,1,10);
  ribbon(t,w*1000-18);
  vents(t,w*1000-9);
  binnacle(s,wx,parts,panels);
  columbus(s,parts,panels);
  footwell(s,wx,parts);
  consoleTrim(s,parts);
}

export function octaviaDoor(s,side,parts) {
  const x=s.dwHi-.038, a=s.dashZ+.02, b=s.bpillarZ-.039;
  const basis=new THREE.Matrix4().makeRotationY(-side*Math.PI/2).setPosition(side*x,s.beltY,0);
  const t=fittings(parts.inFrame(basis)), len=(b-a)*1000, mid=side*(a+b)*500;
  t.block(hide,len,141,42,mid,-72,4,15);
  t.block(piano,len-12,65,9,mid,-74,24,4);
  t.block(satin,len-14,16,10,mid,-56,29,4);
  t.block(blue,len-22,3.5,6,mid,-67,30);
  const pull=side*(a+.244)*1000;
  t.plate(chrome,[[-102,-49],[-53,-79],[34,-77],[85,-43],[61,-73],[35,-90],[-48,-92]]
    .map(([u,v])=>[u*side,v]),37,19,15,4,pull);
  const rest=(s.sillY-s.beltY)*1000-88;
  t.block(hide,497,70,127,-side*75,rest,-4,27);
  t.block(button,158,12,70,-side*179,rest+34,8,5);
  for(const dz of [-31,15]) for(const u of [-12,12]){
    t.block(piano,37,9,21,side*(-170+dz),rest+41,9+u,3);
    t.block(satin,12,3,3,side*(-174+dz),rest+46,9+u);
  }
  return parts.build();
}

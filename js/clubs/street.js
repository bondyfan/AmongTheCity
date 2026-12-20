import * as T from 'three';
import { approachLength, BAR } from './plan.js';
import { studio, sign } from './materials.js';

export function exterior(root,p,clock,rise) {
  const kit=studio(root,p,clock),{box}=kit;
  const bar=p===BAR, trim=bar?0xff648e:0xffbd3b, dark=0x171723;
  const y=p.drop;
  if(bar) {
    // Restore the upper facade over the stair bay. Deep stone reveals
    // separate it from the adjacent shops on the same frontage.
    box(0,y+8.07,3.8,3.07,10.36,7.92,0xb18a70,5);
    for(const level of [4.85,8.05,11.25]) {
      box(0,y+level,-.18,1.64,2.1,.1,0x453747,5);
      box(0,y+level-.98,-.25,1.92,.17,.28,0xf1dfbc,5);
      for(const i of [-1,0,1]) box(i*.8,y+level,-.253,.075,2,.07,0xd3c0ae,5);
      box(0,y+level+.48,-.261,1.64,.073,.06,0xd3c0ae,5);
    }
  } else {
    // The angled service wing follows the rest of the mapped L behind the
    // stage. The street-facing hall has a separate roof and a clear portal.
    const wing=new T.Shape();
    const points=[[-3.67,20.78],[3.63,20.78],[3.62,26.96],[24.14,30.58],[22.52,40.02],[-3.69,35.41]];
    for(const [i,[u,v]] of points.entries()) wing[i?'lineTo':'moveTo'](u,-v);
    const shell=new T.Mesh(new T.ExtrudeGeometry(wing,{depth:5,bevelEnabled:false}),
      new T.MeshLambertMaterial({color:0x9a6548}));
    shell.rotation.x=-PI/2; shell.position.y=-1;
    root.add(shell);
    box(0,4.75,10.38,7.63,.31,21.4,dark,5);
    for(const s of [-1,1]) {
      box(s*3.63,1.78,10.4,.15,5.63,20.82,0x955f45,5);
      box(s*2.52,1.78,-.01,2.36,5.63,.19,0xad6d4e,5);
      for(let j=0;j<7;j++) box(s*3.74,1.8,1+j*3,.16,5.84,.23,0x41343e,5);
      for(let j=0;j<5;j++) box(s*(1.79+j*.42),1.42,-.141,.053,2.8,.072,dark);
    }
    box(0,3.64,-.07,7.37,1.96,.28,dark,5);
    sign(root,'LIVE','K E   K O U P A L I Š T I   6 2',-2.6,1.59,-.193,1.72,1.62,'#ffc554');
    sign(root,'CLUB','P A R D U B I C E',2.6,1.59,-.193,1.72,1.62,'#ffc554');
  }
  const APRON=approachLength(p);
  const pitch=-Math.atan2(rise,APRON);
  box(0,y-rise/2-.078,-APRON/2,2.78,.16,Math.hypot(APRON,rise)+.04,bar?0x68304e:0x585160,3,pitch);
  for(let i=1;i<APRON/.45;i++) {
    const z=-i*.45;
    box(0,y+rise*z/APRON+.006,z,2.58,.014,.017,0x211c28,5,pitch);
  }
  for(const s of [-1,1]) box(s*1.32,y-rise/2+.011,-APRON/2,.045,.02,Math.hypot(APRON,rise),trim,1,pitch);
  for(const s of [-1,1]) {
    box(s*1.41,y+1.23,-.27,.31,2.93,.62,dark);
    box(s*1.29,y+1.25,-.6,.043,2.5,.04,trim,1);
    // Two recessed, fully open leaves, including kick plates and handles.
    box(s*1.24,y+1.22,.55,.09,2.42,1.13,0x51263a);
    box(s*1.18,y+.19,.55,.039,.36,1.08,0xb79471,5);
    box(s*1.115,y+1.15,.88,.056,.61,.077,0xecc78d,5);
  }
  box(0,y+2.67,-.51,bar?3.5:5.72,.24,1.43,dark);
  box(0,y+2.53,-1.23,bar?3.49:5.72,.065,.037,trim,1);
  const marquee=y+(bar?3.29:3.72);
  box(0,marquee,-.46,bar?3.48:5.63,bar?1.07:1.35,.32,dark);
  sign(root,bar?'PROSTĚ BAR':'ŽLUTÝ PES',bar?'↓    T A N Č Í R N A    •    B A R    ↓':'M U S I C    C L U B',
    0,marquee,-.637,bar?3.44:5.52,bar?1.02:1.27,bar?'#ff8baf':'#ffce37');
  const blade=bar?-1.98:-3.15;
  box(blade,marquee,-.76,.18,1.08,2.4,dark);
  for(const s of [-1,1]) sign(root,'♫','',blade+s*.1,marquee,-1.49,1.03,1.02,bar?'#ff86ae':'#ffcd42',s*PI/2);
  kit.finish();
}
const { PI }=Math;

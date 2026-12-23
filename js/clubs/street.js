import * as T from 'three';
import { approachLength, BAR, DOG } from './plan.js';
import { portal } from './hall.js';
import { finish } from './hall-light.js';
import { studio, sign } from './materials.js';

export function exterior(root,p,clock,rise) {
  const kit=studio(root,p,clock),{box,cyl}=kit;
  const bar=p===BAR, dark=0x171723;
  const y=p.drop;
  const marquee=y+(bar?3.29:3.72);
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
    const APRON=approachLength(p),trim=0xff648e;
    const pitch=-Math.atan2(rise,APRON);
    box(0,y-rise/2-.078,-APRON/2,2.78,.16,Math.hypot(APRON,rise)+.04,0x68304e,3,pitch);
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
    box(0,y+2.67,-.51,3.5,.24,1.43,dark);
    box(0,y+2.53,-1.23,3.49,.065,.037,trim,1);
    box(0,marquee,-.46,3.48,1.07,.32,dark);
    sign(root,'PROSTĚ BAR','↓    T A N Č Í R N A    •    B A R    ↓',
      0,marquee,-.637,3.44,1.02,'#ff8baf');
  } else {
    // The angled service wing follows the rest of the mapped L behind the
    // stage. The street-facing hall has a separate roof and a clear portal.
    if(p===DOG){
      const wing=new T.Shape();
      const points=[[-3.67,20.78],[3.63,20.78],[3.62,26.96],[24.14,30.58],[22.52,40.02],[-3.69,35.41]];
      for(const [i,[u,v]] of points.entries()) wing[i?'lineTo':'moveTo'](u,-v);
      const shell=new T.Mesh(new T.ExtrudeGeometry(wing,{depth:5,bevelEnabled:false}),
        new T.MeshLambertMaterial({color:0x9a6548}));
      shell.rotation.x=-PI/2; shell.position.y=-1;
      root.add(shell);
    } else box(0,1.78,p.end+.12,p.width*2+.3,5.63,.22,0x654342,5);
    const w=p.width;
    box(0,4.75,p.end/2,2*w+.53,.31,p.end+.6,dark,5);
    for(const s of [-1,1]) {
      box(s*(w+.08),1.78,p.end/2,.15,5.63,p.end+.02,0x955f45,5);
      box(s*(w+1.49)/2,1.78,-.01,w-1.19,5.63,.19,0xad6d4e,5);
      for(let j=0;1+j*3<p.end;j++) box(s*(w+.19),1.8,1+j*3,.16,5.84,.23,0x41343e,5);
    }
    box(0,3.64,-.07,2*w+.27,1.96,.28,dark,5);
    portal(root,kit,rise,approachLength(p),p);
  }
  // Recessed entrance lamps and a pair of fluted metal jambs. Keep every
  // fitting outside the walking envelope or above a standing player.
  const rim=bar?0xed7797:0xf5a34d;
  for(const s of [-1,1]) {
    const x=s*(bar?1.46:1.415);
    for(let j=-1;j<=1;j++)
      cyl(x+j*.046,y+1.26,-.651,.032,2.5,.032,0xbd9867,finish.metal);
    for(const z of [-.54,-1.03]) {
      cyl(s*1.04,y+2.508,z,.226,.069,.226,0x44343c,finish.metal);
      cyl(s*1.04,y+2.467,z,.167,.019,.167,0xffd691,finish.bulb);
    }
    const w=bar?1.73:2.86;
    for(const sign of [-1,1])
      box(w*s,marquee+sign*.44,-.541,.062,.047,.31,rim,finish.metal);
    box(s*(bar?1.62:2.65),y+2.51,-.935,.047,.044,.66,rim,1);
  }
  const blade=bar?-1.98:-3.15;
  box(blade,marquee,-.76,.18,1.08,2.4,dark);
  for(const s of [-1,1]) sign(root,'♫','',blade+s*.1,marquee,-1.49,1.03,1.02,bar?'#ff86ae':'#ffcd42',s*PI/2);
  kit.finish();
}
const { PI }=Math;

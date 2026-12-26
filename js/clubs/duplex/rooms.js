import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';
import { studio, sign } from '../materials.js';
import { counter } from '../decor.js';
import { panels, buildWalls } from './architecture.js';
import { stage } from './plan.js';
import { mainBars, lounge } from './detailBar.js';
import { logo } from './detailBrand.js';
import { ribbons, stacks, canopy, stageRig } from './detailStage.js';
import { lights, fittings, lasers } from './show.js';

const dark=0x262533,chrome=0xabbccc,amber=0xff9944,ice=0x69fcff;
const {PI}=Math;
export const palettes=[
  null,
  {left:[1,.089,.009],right:[.83,.012,.33],beams:[0xff3111,0xfd9824,0xff0263]},
  {left:[1,.34,.052],right:[.23,.058,.48],beams:[0xffcd86,0xffecd4,0xffaa52]},
  {left:[.034,.13,1],right:[.67,.019,1],beams:[0x218bff,0x3e31ff,0xb50dfe]},
];
palettes.push(palettes[3]);

// Programme the LED walls in one fragment pass per face. Spacing and the
// moving vanishing point are in panel coordinates, independent of the view.
function video(root,clock,i,x,y,z,w,h,yaw) {
  const mat=new T.MeshBasicMaterial();
  mat.defines={USE_UV:1};
  mat.customProgramCacheKey=()=> 'duplex-wall';
  indoorProfile(mat,'dx-wall',{clock,i,rear:i===3&&h>2,...palettes[i]});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.showTime=clock;
    shader.uniforms.rearPanel={value:i===3&&h>2?1:0};
    shader.uniforms.programme={value:i};
    shader.uniforms.hueA={value:new T.Vector3(...palettes[i].left)};
    shader.uniforms.hueB={value:new T.Vector3(...palettes[i].right)};
    shader.fragmentShader='uniform vec2 showTime;uniform float programme,rearPanel;uniform vec3 hueA,hueB;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      float t=showTime.x;
      vec2 p=(vUv-.5)*vec2(2.7,1.);
      p+=.045*vec2(sin(t*1.6),cos(t));
      float a=atan(p.y,p.x),r=length(p),trail,speed;
      if(programme<1.5){
        float x=floor(abs(vUv.x-.5)*68.);
        speed=sin(x*.71+t*2.6);
        float h=.22+.09*speed+.09*cos(x*2.15+t*4.)+.24*showTime.y;
        trail=(1.-smoothstep(h,h+.025,abs(vUv.y-.5)))
          *step(.12,fract(vUv.x*68.))*step(.15,fract(vUv.y*28.));
      }else{
        float diamond=abs(p.x)*.58+abs(p.y);
        speed=sin(13.*diamond+t*3.);
        trail=pow(.5+.5*cos(31.*diamond-t*6.+speed),12.);
      }
      vec3 colour=mix(hueA,hueB,.5+.47*sin(a*3.+t));
      float grid=1.-.19*cos(vUv.x*1360.)*cos(vUv.y*645.);
      outgoingLight=(.034+trail*(1.+showTime.y)+.27*speed*speed)*colour*grid
        +vec3(.8,.9,1.)*pow(trail,8.)*(programme<1.5?.055:.49);
      float logoMask=(1.-smoothstep(.259,.39,abs(vUv.x-.5)))*smoothstep(.59,.7,vUv.y);
      outgoingLight*=1.-rearPanel*logoMask*.93;
      #include <opaque_fragment>`);
  };
  const screen=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  screen.rotation.y=yaw;screen.position.set(x,y,z);root.add(screen);
}

function booth({box,cyl},{u,v,sign:s},i) {
  const glow=i===3?0xff9639:0xff306a;
  box(u,.2,v,.97,.4,2.64,dark,7);
  box(u+s*.39,.74,v,.26,.88,2.64,dark);
  for(let j=-3;j<=3;j++){
    box(u+s*.22,.77,v+.37*j,.2,.7,.35,i===3?0x478d8a:0x454451,0,0,0,s*.14);
    box(u,.43,v+.37*j,.88,.12,.35,0x686778);
    for(const y of [.65,.89])cyl(u+s*.115,y,v+.37*j,.042,.063,.042,chrome,7,0,0,PI/2);
  }
  for(const d of [-1,1])box(u,.64,v+d*1.27,1,.46,.12,dark);
  for(const y of [.123,1.176])box(u+s*(y<1?-.49:.25),y,v,.063,.034,2.63,glow,1);
  if(i===3 && s<0){
    // Padded returns flank the tulip tables. A hanging rope closes the
    // aisle side without extending beyond the physical booth footprint.
    for(const d of [-1,1]) {
      box(u-s*.51,.69,v+d*1.255,1.92,.94,.13,0x382333);
      box(u-s*.51,1.158,v+d*1.18,1.93,.028,.03,glow,1);
      cyl(u-s*1.48,.57,v+d*1.21,.063,1.14,.063,chrome,7);
      cyl(u-s*1.48,1.14,v+d*1.21,.116,.088,.116,amber,7);
    }
    for(let n=-5;n<=5;n++){
      const z=n*.22;
      box(u-s*1.48,.76+.19*z*z,v+z,.048,.045,.243,0x9b1838,0,-Math.atan(.38*z));
    }
    box(u+s*.44,1.67,v,.071,1.36,2.68,dark);
    for(let n=-2;n<=2;n++)for(const d of [-1,1]){
      box(u+s*.36,1.85+d*.255,v+n*.51,.083,.583,.449,0x473745,7,d*.5);
      box(u+s*.315,1.85+d*.255,v+n*.51-.21,.035,.583,.022,glow,1,d*.5);
    }
  }
  const x=u-s*1.24;
  for(const d of [-.61,.61]){
    const z=v+d;
    for(let n=0;n<6;n++){
      const radius=.24+.012*n*n;
      cyl(x,.094+n*.11,z,radius,.115,radius,glow,n?1:7);
    }
    cyl(x,.71,z,.73,.046,.73,0xacf7ff,1);
    for(const step of [-1,1]) {
      cyl(x+.116*step,.819,z,.091,.17,.091,chrome,7);
      cyl(x+.116*step,.906,z,.095,.013,.095,ice,1);
    }
    cyl(x,.84,z+.147,.19,.22,.19,chrome,7);
    cyl(x,.994,z+.147,.083,.24,.093,amber,7,-.23);
  }
}

function decks(root,kit,plan,p,clock) {
  const {box,cyl}=kit;
  const {i,H}=plan,[x,z]=stage[i];
  const s=i===3?-1:1, yaw=s===1?PI:0;
  const [left,,right]=p.palette.beams;
  box(x,.214,z,7.5,.428,3.7,dark,7);
  box(x,.51,z+.52*s,4.87,.17,1.14,dark,7);
  box(x,.391,z-s*1.84,7.5,.039,.037,left,1);
  box(x,.99,z-.61*s,4.87,1.12,.99,0x171724,7);
  box(x,1.56,z-.61*s,5.08,.085,1.12,chrome,7);
  box(x,H/2,z+1.79*s,6.6,H,.11,dark);
  if(i===2){
    ribbons(root,clock,x,2.184,z+1.7,6.43,3.376,false);
    ribbons(root,clock,x,.99,z-1.12,4.81,1.02,true);
    logo(root,x,3.02,z+1.62,3.04);
  }else{
    video(root,clock,i,x,(H+.54)/2,z+s*1.7,6.43,H-.64,yaw);
    logo(root,x,H-(i===3?.94:.64),z+s*1.62,3.42,yaw);
    video(root,clock,i,x,.99,z-s*1.12,4.81,1.02,yaw);
  }
  if(i>=2)stacks(kit,x,z,i===3);
  for(const d of [-1,1]) {
    if(i===1){
      const k=x+d*3.23;
      box(k,1.67,z,1,2.64,1,dark);
      for(let j=0;j<3;j++){
        const y=.86+j*.81;
        cyl(k,y,z-s*.51,.69,.07,.69,chrome,7,PI/2);
        cyl(k,y,z-s*.57,.63,.091,.63,0x11111a,0,PI/2);
        cyl(k,y,z-s*.63,.26,.055,.26,0x54505a,7,PI/2);
      }
      for(let j=0;j<8;j++){
        const y=.66+j*.397;
        box(x+d*2.88,y,z+s*1.42,.325,.325,.33,j%2?left:right,1);
        box(x+d*2.88,y,z+s*1.239,.235,.235,.05,dark);
      }
    }
    for(let j=0;j<2;j++) {
      const u=x+d*(.78+j*.84);
      box(u,1.644,z-.61*s,.78,.08,.78,dark);
      cyl(u,1.692,z-.64*s,.49,.038,.49,chrome,7);
      cyl(u,1.724,z-.64*s,.42,.032,.42,dark);
      for(let n=0;n<5;n++)box(u-.26+n*.13,1.7,z-.31*s,.063,.04,.057,n%2?ice:amber,1);
    }
    for(let j=0;j<6;j++)box(x+d*(.052+j*.072),1.63,z-.54*s,.032,.091,.176,chrome,7);
  }
  const rig=new T.Group();
  rig.position.set(x,0,z);if(i===3)rig.rotation.y=PI;
  root.add(rig);
  const rigH=i===3?6.6:H-.32;
  if(i>=2)stageRig(kit,x,z,rigH,i===3?H:0);
  else for(let j=0;j<4;j++) {
    const v=z-s*(.65+j*2.53),h=rigH;
    for(const n of [-1,1])box(x,h-.16,v+n*.16,10.8,.069,.07,chrome,7);
    for(let n=-20;n<=20;n++)box(x+n*.26,h-.16,v,.026,.026,.41,chrome,7,0,n%2?.69:-.69);
    for(let d=-2;d<=2;d++){
      const u=x+d*2.15;
      cyl(u,h-.34,v,.297,.39,.295,dark);
      cyl(u,h-.532,v,.234,.032,.234,d%2?right:left,1);
    }
  }
  const spots=lights(rig,{...p,stage:0},rigH),scan=lasers(root,i);
  return (time,pulse)=>{spots(time,pulse);scan(time,pulse);};
}

function ceiling({box,cyl},i,H) {
  if(i===4) {
    box(2.5,H,16.5,23,.18,19,dark);
    for(let j=0;j<13;j++){
      const z=8+1.35*j;
      box(2.5,H-.17,z,22.94,.27,.15,0x544771,7);
      for(const d of [-1,1])box(3+d*3,H-.325,z,5.15,.048,.045,j%2?0x9034ff:ice,1,0,d*.19);
    }
  }
  if(i===1){
    const x=2;
    for(let j=0;j<8;j++){
      const z=10+j*3;
      box(x,H-.1,z,17.1,.19,.172,ironColor,7);
      for(const s of [-1,1]){
        box(x+s*4.15,H-.158,z+1.2,7.14,.047,.05,j%2?0xff1a94:ice,1,0,s*.29);
        cyl(x+s*6.6,H-.37,z,.028,.56,.028,chrome,7);
        cyl(x+s*6.6,H-.65,z,.144,.186,.144,amber,10);
      }
    }
  }
}
const ironColor=0x534969;

export function room(root,p,plan,clock) {
  const {i,H}=plan;
  const kit=studio(root,p,clock,plan);
  const glass=panels(root,new T.MeshBasicMaterial({transparent:true,opacity:.115,depthWrite:false}));
  buildWalls(root,kit,glass,plan);
  glass.finish();
  if(i===2)canopy(kit,H);
  else ceiling(kit,i,H);
  const mirrors=fittings(root,kit,plan);
  if(i===2) {
    mainBars(root,kit,plan.bars);
    for(const b of plan.seats)lounge(kit,b);
    sign(root,'EDM  ↑      /      URBAN  ↓','',-11.81,3.28,15.41,3.97,.45,'#adfaff');
    sign(root,'←   MAINSTREAM','',-17.35,2.74,14.4,3.15,.47,'#ffa36e');
    sign(root,'TERASA','',11.01,2.85,7.22,2.27,.39,'#ffdea2',0);
    sign(root,'VÝTAHY    ↓    EXIT','',-17.38,2.94,9.43,3.19,.47,'#8df1bc',0);
  }else{
    for(const bar of plan.bars)counter(kit,bar,H,true);
    for(const b of plan.seats)booth(kit,b,i);
  }
  if(i===3)sign(root,'T E R R A C E','',-8.91,2.77,18.55,2.6,.41,'#ffd891',PI/2);
  const animate=stage[i]?decks(root,kit,plan,p,clock):null;
  kit.finish();
  return (time,pulse)=>{animate?.(time,pulse);mirrors?.(time);};
}

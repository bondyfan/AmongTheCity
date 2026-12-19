// Adapted from the final Hotel export. All mutable rig, camera and timeline
// state belongs to this visit. Only the host owns WebGL and the frame clock.
import * as T from 'three';
import { furnish } from './interior.js';
import { dressActors } from './actors.js';
import { makeLunaTail } from './plume.js';
import { makeLunaContact, makeLunaImpact } from './contact.js';
import dialogue from './dialogue.json';
import { makeHotelMix, makeHotelTalk } from './mix.js';
export function createRoom({root,assets,suite,renderer,listen,onKey,outsidePanel,bus,low,release,cleanup,group:net,salon,signal,close}){
let hotelTalk,party=null;
const pi=Math.PI,sin=Math.sin,cos=Math.cos,V=(...a)=>new T.Vector3(...a),clamp=(n,a=0,b=1)=>Math.max(a,Math.min(n,b)),sm=x=>(x=clamp(x),x*x*(3-2*x));
const $=s=>root.querySelector("#"+s),scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.5,1800);
function group(parent=scene){let g=new T.Group();parent.add(g);return g}
function place(obj,x,y,z){obj.position.set(x,y,z);return obj}
function rgb(hex){return new T.Color(hex).convertLinearToSRGB()}
function paint(base,shadow,shine,edge='#ffc092'){
 return new T.ShaderMaterial({uniforms:{base:{value:rgb(base)},shade:{value:rgb(shadow)},shine:{value:rgb(shine)},edge:{value:rgb(edge)}},vertexShader:`
 varying vec3 n,v;void main(){n=normalMatrix*normal;vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;gl_Position=projectionMatrix*p;}`,fragmentShader:`
 varying vec3 n,v;uniform vec3 base,shade,shine,edge;void main(){
 vec3 N=normalize(n),V=normalize(v),L=normalize(vec3(-.38,.8,.54));
 float a=dot(N,L),rim=1.-abs(dot(N,V));
 vec3 c=mix(shade,base,.25*clamp(a+.65,0.,1.)+.53*smoothstep(-.19,-.12,a)+.22*smoothstep(-.1,.61,a));
 c=mix(c,shine,.4*smoothstep(.57,.63,a)+.25*smoothstep(.72,.99,a));
 c=mix(c,edge,smoothstep(.47,.55,dot(N,normalize(vec3(.4,.72,-.78))))*.56+.2*pow(rim,3.));
 c*=1.-.195*smoothstep(.77,1.,rim);
 gl_FragColor=vec4(c,1.);}`});
}
const ink=paint('#33192b','#211329','#572a33','#ba6249'),hair=paint('#522236','#27172e','#92403b','#f99063'),streak=paint('#83363b','#432236','#af5542'),dark=paint('#292139','#17152a','#513040','#c45c45'),glint=paint('#4a3041','#241728','#67404a'),gold=paint('#f6a650','#a85446','#fff1ac'),rose=paint('#c75959','#86334c','#ff9b72'),nipple=paint('#c5685a','#933b47','#ea866a'),him=paint('#e9a081','#ab5e54','#ffca9f'),her=paint('#ed9978','#b65258','#ffcd97'),warm=paint('#de8068','#b24b53','#ffae83'),maleWarm=paint('#c6765e','#9d4d47','#ef9976'),lip=paint('#a4374e','#712039','#ec585c'),femaleShade=paint('#843447','#581e36','#b94955'),darkLip=paint('#522139','#3c1830','#812938');
// Grayscale thread coverage for one repeat in the lace. Alpha is the cut edge.
function drawLace(){
 const c=document.createElement('canvas');c.width=1024;c.height=1024;
 const q=c.getContext('2d');q.scale(2,2);
 const path=(p,col,w=0)=>{q.lineWidth=w;q.strokeStyle=q.fillStyle=col;if(w)q.stroke(p);else q.fill(p)};
 const trace=(d,col,w=0)=>path(new Path2D(d),col,w);
 const dot=(x,y,r,k)=>{q.beginPath();q.arc(x,y,r,0,2*pi);q.fillStyle=k;q.fill()};
 q.lineJoin=q.lineCap='round';
 const edge=x=>22-13*cos(x*pi/64)-2.4*cos(x*pi/8);
 const top=new Path2D();top.moveTo(0,512);
 for(let i=0;i<=512;i++)top.lineTo(i,edge(i));top.lineTo(512,512);top.closePath();path(top,'#282828');
 q.save();q.clip(top);
 // Two crossed nets with small knots at the crossings.
 for(let i=-512;i<=1024;i+=10){
  trace('M'+i+' 0l400 512M'+i+' 0l-400 512','#808080',2.4);
 }
 function stem(s){
  trace(s,'#e3e3e3',9);trace(s,'#9b9b9b',2.8)
 }
 function leaf(x,y,ang,len,w){
  q.save();q.translate(x,y);q.rotate(ang);q.scale(w/24,len/62);
  const a='M0 0 Q-24 -19 0 -62 Q24 -25 0 0Z';
  trace(a,'#c7c7c7');trace(a,'#ffffff',3.3);
  trace('M0 -3Q-3 -18 0 -55','#515151',2.6);
  for(let i=0;i<5;i++){q.save();q.translate(0,-8-i*7);trace('M-8 -8L0 0L8 -8','#eeeeee',1.8);q.restore()}q.restore()
 }
 function bloom(x,y,sz,phase,n){
  q.save();q.translate(x,y);q.rotate(phase);q.scale(sz,sz);
  for(let j=0;j<n;j++){
   q.rotate(2*pi/n);
   const p='M0 -13C-20 -17 -57 -74 -24 -81C-10 -98 15 -102 24 -85C59 -72 26 -18 0 -13Z';
   trace(p,'#dedede');trace(p,'#ffffff',5);
   trace('M0 -20Q-41 -66 0 -78Q35 -68 0 -20Z','#727272');
   trace('M-1 -22Q-27 -57 -2 -82M1 -22Q28 -58 2 -82','#ffffff',3.5);
   trace('M0 -21 Q-6 -44 0 -63','#eeeeee',3.8);
   dot(0,-69,4.2,'#fafafa');
  }
  dot(0,0,21,'#ffffff');dot(0,0,15,'#737373');dot(0,0,8,'#dedede');
  for(let j=0;j<12;j++){q.rotate(pi/6);dot(0,-18,2,'#555555')}q.restore()
 }
 for(let i=-1;i<2;i++){
  q.save();q.translate(512*i,0);
  for(let l of [-1,1]){
   q.save();q.scale(l,1);
   stem('M0 348C68 308 49 177 140 172S219 79 175 89S162 136 181 121');
   stem('M20 317C70 263 64 392 133 353S109 279 102 307S121 329 119 319');
   stem('M-2 146C61 113 29 44 79 47S113 103 85 91');
   stem('M0 435Q91 346 144 399T254 370');
   leaf(39,268,0,76,39);leaf(57,235,.99,67,31);leaf(54,225,-.33,81,38);
   leaf(94,187,.36,73,30);leaf(165,353,.63,89,33);leaf(208,371,.11,56,29);
   leaf(49,407,.82,64,28);leaf(107,408,1.94,58,32);leaf(30,124,1.36,62,32);
   leaf(207,146,.62,64,32);leaf(226,148,1.32,58,26);
   for(let j=0;j<11;j++){dot(156+38*sin(j*.32),264+35*cos(j*.32),3.7,'#ffffff')}
   q.restore();
  }
  bloom(0,175,.69,.2,6);bloom(0,364,.8,0,7);bloom(256,246,1.14,.42,8);bloom(256,57,.48,.3,6);bloom(256,415,.56,.45,6);
  bloom(128,236,.36,-.09,5);bloom(384,236,.36,.15,5);
  q.restore()
 }
 for(let x=0;x<=512;x++){
  const y=edge(x);q.fillStyle='#eeeeee';q.fillRect(x,y,1,13);q.fillRect(x,y+17,1,3);
  const b=470+12*cos(x*pi/64);q.fillRect(x,b,1,9);q.fillRect(x,b+12,1,4)
 }
 for(let x=0;x<512;x+=8)dot(x,edge(x)+6,2.1,'#595959');
 q.fillStyle='#fafafa';q.fillRect(0,501,512,11);q.restore();
 const map=new T.CanvasTexture(c);map.wrapS=T.RepeatWrapping;map.wrapT=T.ClampToEdgeWrapping;map.anisotropy=8;return map
}
const embroidery=drawLace(),beltOn={value:1};
// Greywash in the unrolled thigh coordinates. The paths are drawn in the
// mirror's direction, with the outside edge of the leg to the right.
const ksLook={value:0};
function fineHair(){
 const c=document.createElement('canvas');c.width=c.height=768;
 const pen=c.getContext('2d');let seed=1127;
 const rd=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 pen.lineCap='round';pen.lineWidth=1.5;
 for(let i=0;i<1100;i++){
  const x=rd()*768,y=rd()*768,dx=22*rd()-11,dy=8+rd()*16;
  pen.strokeStyle='rgba(75,41,38,'+(.34+rd()*.56)+')';pen.beginPath();pen.moveTo(x,y);pen.quadraticCurveTo(x+dx+(.53-rd())*dy,y+dy*.39,x+dx,y+dy);pen.stroke()
 }
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t
}
const filaments=fineHair();
const hipCenter=V(),pubisCenter=V(),palmCenter=V();
function pigmentMap(){
 let seed=81293;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
 const ctx=canvas.getContext('2d'),im=ctx.createImageData(1024,1024);
 for(let i=0;i<im.data.length;i+=4){
  im.data[i]=Math.round(255*rand());im.data[i+1]=0;im.data[i+2]=0;im.data[i+3]=255;
 }
 ctx.putImageData(im,0,0);
 ctx.globalCompositeOperation='lighter';
 for(let i=0;i<120;i++){
  const centerX=1024*rand(),centerY=1024*rand(),k=rand()**3*16+1;
  for(let j=0;j<k;j++){
   const x=(1024+centerX+65*(rand()-.5))%1024,y=(1024+centerY+65*(rand()-.5))%1024;
   const r=.7+rand()**3*2.15;
   ctx.fillStyle='rgba(0,255,0,'+(.18+rand()*.63)+')';ctx.beginPath();ctx.ellipse(x,y,r,r*.79,rand()*3,0,2*pi);ctx.fill()
  }
 }
 for(let i=0;i<19;i++){ctx.fillStyle='rgba(0,0,255,'+(.44+rand()*.46)+')';ctx.beginPath();ctx.arc(1024*rand(),1024*rand(),1.7+rand()*2.9,0,2*pi);ctx.fill()}
 const texture=new T.CanvasTexture(canvas);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;return texture
}
const pigment=pigmentMap();
const closedAmount={value:0},closedPose={value:1};
const skinReaction={value:new T.Vector3()};
function enamel(m,mode,sex=0){
 const mat=new T.ShaderMaterial({uniforms:{ksLook,softShape:{value:0},closedAmount,closedPose,wear:{value:new T.Vector2(1,1)},skinReaction,fuzz:{value:filaments},passement:{value:embroidery},belt:beltOn,...m.uniforms,hipCenter:{value:hipCenter},pubisCenter:{value:pubisCenter},palmCenter:{value:palmCenter},pigment:{value:pigment}},
 defines:{MODE:mode,FEMALE:sex},vertexShader:`
 #if MODE==1
 attribute vec3 restPos;
 attribute float occ;attribute vec3 anchors,upright,skinNormal;varying vec3 clothesInfo,basePoint;
 #elif MODE==3 || MODE==4
 attribute vec3 layer;
 #endif
 varying vec3 vN,vV,vP,vWorld,vNorm;
 varying float shadeAO;
 #if MODE==3 || MODE==4
 varying vec3 tissue;
 #endif
 void main(){
  #if MODE==3 || MODE==4
  tissue=layer;
  #endif
  vec4 q=modelViewMatrix*vec4(position,1.);
  vN=normalMatrix*normal;vNorm=normal; vV=-q.xyz;vWorld=(modelMatrix*vec4(position,1.)).xyz;
  #if MODE==1
  vP=restPos;vNorm=skinNormal;shadeAO=occ;clothesInfo=anchors;basePoint=upright;
  #else
  vP=position;shadeAO=0.;
  #endif
  gl_Position=projectionMatrix*q;
 }`,fragmentShader:`
 varying vec3 vN,vV,vP,vWorld,vNorm;
 varying float shadeAO;
 #if MODE==3 || MODE==4
 varying vec3 tissue;
 #endif
 #if MODE==1
 varying vec3 clothesInfo,basePoint;
 uniform vec2 wear;
 #endif
 uniform float ksLook,softShape,closedAmount,closedPose;uniform vec3 skinReaction;uniform vec3 base,shade,shine,edge,hipCenter,pubisCenter,palmCenter;
 uniform sampler2D pigment,passement,fuzz;uniform float belt;
 vec3 ksComplexion(vec3 c){return c*vec3(.981,1.025,1.071)+vec3(.008,.003,.022);}
 float bell(vec3 d,vec3 radius){d/=radius;return exp(-dot(d,d));}
 void main(){
  vec3 N=normalize(vN),V=normalize(vV),L=normalize(vec3(-.44,.78,.56));
  if(!gl_FrontFacing)N=-N;vec3 P=vP;P.z=abs(P.z);
  float a=dot(N,L),rim=1.-abs(dot(N,V));
  float blush=0.,pig=0.,ao=shadeAO,accent=0.,crease=0.;
  vec3 weights=pow(abs(normalize(vNorm)),vec3(6.));weights/=max(.001,dot(weights,vec3(1.)));
  vec3 coord=vP/40.;
  vec3 spots=texture2D(pigment,coord.xy).rgb*weights.z+texture2D(pigment,coord.yz).rgb*weights.x+texture2D(pigment,coord.zx).rgb*weights.y;
  vec3 A=vWorld-hipCenter,B=vWorld-pubisCenter;
  #if MODE==1
   float strip=wear.x,arm=clothesInfo.z,leg=clothesInfo.y,h=clothesInfo.x;
   ao*=mix(.72-.40*max(arm,leg),1.,wear.y);
   if(wear.y<.001){
    #if FEMALE==0
     if(strip<.31 && h>1.+53.*smoothstep(.119,.31,strip) && (h<55.25 || (abs(basePoint.x)>7.1 && h<61.)))discard;
     if(strip<.33 && arm>.6 && h> -3.+50.*smoothstep(.2,.35,strip))discard;
     if(strip<.54 && arm<.42 && h<5.)discard;
     if(strip<.70 && leg>.65 && h< -44.)discard;
     if(strip<.806 && leg>.74 && h< -82.)discard;
    #else
     if(ksLook<.5 && strip<.195 && arm<.42 && h> -16. && h<39.)discard;
    #endif
   }
  #endif
  #if MODE==1
   #if FEMALE==1
    blush=.84*bell(P-vec3(-17.,6.,24.),vec3(8.,7.,6.))+.67*bell(P-vec3(-53.,25.,20.),vec3(7.))+.63*bell(P-vec3(3.,48.,13.),vec3(13.,12.,9.))+.66*bell(P-vec3(-52.,48.,18.),vec3(11.));
    pig=.28+.8*bell(P-vec3(-55.,51.,15.),vec3(20.))+.48*bell(P-vec3(1.,53.,13.),vec3(19.));
    ao+=.64*bell(vWorld-palmCenter,vec3(9.,3.,5.))+.6*bell(B-vec3(6.,4.,0.),vec3(8.,12.,15.))+.32*bell(A,vec3(7.,4.,6.));
    // Soft occlusion where the curves meet. Work entirely in rest coordinates.
    float behind=smoothstep(-3.,4.,P.x);
    float midZ=abs(basePoint.x);
    float rear0=(1.-smoothstep(-10.,-5.,basePoint.z))*bell(vec3(midZ,h,0.),vec3(.75,8.,1.));
    float rear1=behind*bell(P-vec3(6.,51.9,0.),vec3(6.,7.5,1.14));
    ao+=behind*bell(P-vec3(5.,46.5,0.),vec3(6.,3.7,.35))*.61;
    float dimple=behind*bell(P-vec3(6.6,50.35,0.),vec3(5.,1.04,.91));
    ao+=.64*mix(rear0,rear1,wear.y)+.41*dimple*wear.y;
    crease+=.14*mix(rear0,rear1,wear.y)+.1*dimple*wear.y;
    ao+=.34*behind*bell(P-vec3(5.2,43.3,1.8),vec3(9.,6.2,3.8));

    ao+=.17*bell(P-vec3(4.,42.,3.24),vec3(7.,4.9,.94));
    float lowerFront=(1.-wear.y)*smoothstep(2.,6.,basePoint.z)*bell(vec3(midZ,h+6.6,0.),vec3(4.5,6.1,1.));
    ao+=.12*lowerFront;
    blush+=.46*lowerFront;
    float foldLine=exp(-pow(midZ/.23,2.))*bell(vec3(0.,h+6.6,0.),vec3(1.,4.2,1.))*(1.-wear.y)*smoothstep(3.,6.,basePoint.z);
    crease+=.21*foldLine;
    float fuzzArea=(1.-wear.y)*smoothstep(6.,8.5,basePoint.z)*exp(-pow(midZ/(.46+smoothstep(-7.,-1.,h)*2.65),2.)-pow(abs(h+2.16)/3.72,2.));
    float speck=texture2D(fuzz,vec2(basePoint.x,h)*.102).a;
    ao+=.048*fuzzArea+speck*.21*fuzzArea;
    float lineWidth=1.73+.39*(h+9.);
    crease+=.11*lowerFront*exp(-2.2*pow(abs(midZ-lineWidth),2.));
    ao+=.28*bell(P-vec3(-29.,55.,7.),vec3(7.,4.,5.));
   #else
    blush=.73*bell(P-vec3(28.,6.,12.),vec3(9.))+.61*bell(P-vec3(22.,71.,26.),vec3(9.))+.45*bell(P-vec3(19.,97.,19.),vec3(14.));
    pig=.19+.84*bell(P-vec3(21.,99.,17.),vec3(19.));
    ao+=.81*bell(A-vec3(-3.,8.,0.),vec3(9.,13.,16.))+.42*bell(B,vec3(5.,6.,8.));
   #endif
  #elif MODE==2
   #if FEMALE==0
   blush=.50*bell(P-vec3(4.8,-1.7,7.65),vec3(2.91,2.1,3.2));
   #else
   blush=(.69+1.01*skinReaction.x)*bell(vec3(abs(P.x),P.y,P.z)-vec3(4.65,-3.35,7.8),vec3(3.23,1.95,3.8));
   blush+=.48*skinReaction.x*bell(P-vec3(0.,-3.,9.),vec3(4.6,1.5,2.));
   #endif
   pig=1.02*bell(P-vec3(3.1,-3.,8.),vec3(4.2,1.8,4.));
   ao=.31*smoothstep(4.,10.,P.y)+.22*smoothstep(6.3,9.,P.x);
   #if FEMALE==0
   ao+=.22*bell(vec3(abs(P.x),P.y,vP.z)-vec3(3.3,1.47,8.2),vec3(2.2,1.31,2.7));
   #endif
  #elif MODE==3
   ao=.64*bell(A-vec3(-1.,0.,0.),vec3(4.2,5.,6.))+.49*bell(B-vec3(2.,0.,0.),vec3(5.,5.,4.));
   accent=.28;
   float x=P.x-.33*tissue.z*exp(-.054*tissue.y*tissue.y);
   float v=atan(vP.y,vP.z);
   float path=v-.32-.17*sin(1.16*x)-.045*cos(3.7*x);
   float branch=path+.33*(x-10.)+.17*sin(x*2.);
   float vein=exp(-430.*path*path)+exp(-640.*branch*branch)*smoothstep(8.,10.,x);
   crease=.12*vein*smoothstep(3.9,6.6,x)*(1.-smoothstep(13.,17.,x));
   crease+=.074*pow(max(0.,sin(8.7*x+1.35*v+.65*sin(v*4.+.55*x))),5.)*smoothstep(3.82,4.14,x)*(1.-smoothstep(4.,6.7,x)+smoothstep(14.,19.,x));
   accent+=.49*(1.-smoothstep(3.4,3.69,tissue.x));
   ao+=.34*exp(-max(0.,tissue.y)*2.8);
   blush=.32+.3*sin(.27*x);
  #elif MODE==4
   ao=.57*bell(A-vec3(-1.,0.,0.),vec3(3.3,3.7,3.2))+.6*bell(B,vec3(5.,5.,5.));
   accent=.39;
   ao+=.27*bell(vP-vec3(-4.,2.,0.),vec3(5.,4.,5.));
   crease=.12*exp(-300.*(tissue.x-.69)*(tissue.x-.69))+.04*exp(-180.*(tissue.x-.35)*(tissue.x-.35));
   ao+=.36*smoothstep(.71,.95,tissue.x);
   blush=.09+.6*skinReaction.y+.21*skinReaction.z;
   accent+=.28*skinReaction.y;
   crease*=1.-.52*skinReaction.y;
   ao+=.12*skinReaction.z*(1.-tissue.y);
   float split=exp(-pow(abs((vP.z+.026*sin(1.7*P.y))/.17),1.6));
   float nearLine=exp(-pow(P.z/.62,2.));
   float fade=1.-smoothstep(4.75,6.3,abs(P.y+.21));
   ao=mix(ao,.018+.56*split*fade+.13*nearLine*fade+.083*smoothstep(1.65,3.14,P.z),closedAmount);
   blush=mix(blush,.03+.25*fade,closedAmount);
   crease=mix(crease,.10*split*fade+.028*nearLine*fade,closedAmount);
   accent=mix(accent,.108,closedAmount);
  #elif MODE==5
   ao=.39*bell(A-vec3(1.,0.,0.),vec3(5.,5.,5.))+.43*bell(B,vec3(6.,4.,5.));
   float wave=sin(vP.x*4.+.55*sin(vP.y*2.7)+vP.z*1.65+.65*sin(4.*vP.z+vP.y*2.));
   crease=.023*pow(max(0.,wave),5.)+.011*pow(max(0.,sin(vP.y*6.+vP.x*3.)),5.);
  #endif
  vec3 c=mix(shade,base,.43*smoothstep(-.58,.44,a)+.4*smoothstep(-.18,-.087,a)+.17*smoothstep(-.14,.86,a));
  c=mix(c,shine,.27*smoothstep(.55,.617,a)+.39*smoothstep(.55,1.,a));
  #if MODE==1 && FEMALE==1
   float ease=softShape*wear.y*smoothstep(-26.,-8.,P.x)*smoothstep(27.,41.,P.y);
   vec3 roundLight=mix(shade,base,.54*smoothstep(-.68,.46,a)+.46*smoothstep(-.41,.18,a));
   roundLight=mix(roundLight,shine,.66*smoothstep(.35,1.,a));
   c=mix(c,roundLight,.85*ease);
  #endif
  #if MODE==3
   float head=1.-smoothstep(3.54,3.665,tissue.x);
   c=mix(c,c*vec3(.971,.913,1.076)+vec3(.019,.011,.036),head);
   c*=1.-.21*exp(-205.*(tissue.x-3.655)*(tissue.x-3.655));
   c+=vec3(.047,.036,.027)*exp(-110.*(tissue.x-3.38)*(tissue.x-3.38));
  #elif MODE==4
   float depth=ksLook>.5?smoothstep(.15,.64,tissue.x):1.;
   c=mix(c,c*vec3(1.036,1.027,.963),closedAmount*depth);
   c*=mix(vec3(1.),vec3(.859,.684,.742),smoothstep(.0,.69,tissue.x)*(1.-closedAmount));
   c+=vec3(.065,.027,.039)*smoothstep(.7,1.,tissue.y)*(1.-closedAmount);
  #endif
  c+=vec3(.04,-.083,-.044)*blush;
  c-=vec3(.28,.225,.157)*min(1.,pig*spots.g+.86*spots.b*min(1.,pig*4.));
  c+=vec3(.046,.036,.038)*(spots.r-.5);
  c-=vec3(.87,.75,.49)*crease;
  float spec=dot(N,normalize(L+V));
  float glimmer=.18*smoothstep(.921,.987,spec)+.35*smoothstep(.985,.993,spec);
  c=mix(c,vec3(1.,.876,.703),glimmer*(.46+accent));
  c=mix(c,edge,smoothstep(.437,.52,dot(N,normalize(vec3(.44,.69,-.8))))*.57+.12*pow(rim,2.));
  c*=1.-.19*smoothstep(.72,1.,rim);
  c=mix(c,c*vec3(.54,.28,.45),clamp(ao*1.27,0.,.92));
#if MODE==4
   float lowerSide=mix(vP.y,-vP.y,closedPose);
   float foldShade=exp(-pow(P.z/.168,2.))*(1.-smoothstep(4.2,6.18,abs(vP.y)));
   float upper=1.-smoothstep(.26,4.87,lowerSide);
   vec3 tint=mix(vec3(.762,.414,.350),vec3(.562,.252,.248),closedPose);
   tint+=mix(vec3(.026,.017,.013),vec3(-.052,-.053,-.026),smoothstep(.86,3.06,P.z));
   tint+=vec3(.038,.024,.016)*smoothstep(.1,1.26,P.z)*(1.-smoothstep(1.26,2.46,P.z));
   vec3 gentle=mix(c,tint,.28+.69*upper);
   gentle-=vec3(.29,.215,.17)*foldShade*(.27+.47*upper);
   gentle*=mix(vec3(1.),vec3(.91,.83,.86),closedPose*(.6+.4*upper));
   c=mix(c,gentle,closedAmount*depth);
   if(ksLook>.5){
    c=ksComplexion(c);
    // Keep the soft shadow of the adjacent skin over the shared boundary.
    float soft=(1.-depth)*(1.-.75*closedAmount*(1.-closedPose));
    float join=1.-smoothstep(.025,.215,tissue.x);
    vec3 sharedShade=ksComplexion(shade)*vec3(.918,.856,.943);
    c=mix(c,sharedShade,soft*(.23+.62*join)*(1.-.7*closedAmount));
   }
#endif
#if MODE==1 && FEMALE==1
  if((P.x>-30.0 && P.y<61.) || (wear.y<1. && arm<.01 && h<18.)){
   float lit=clamp(.17+.83*dot(N,normalize(vec3(-.25,.78,.62))),0.,1.);
   vec3 thread=mix(vec3(.067,.053,.114),vec3(.177,.159,.219),lit)+vec3(.072,.059,.067)*glimmer;
   vec3 satin=thread+vec3(.062,.04,.05)*smoothstep(.85,1.,spec);
   if(ksLook<.5 && P.x>-28. && P.y<39.4 && P.z>7.5){
    vec2 polar=vec2(P.x+10.94-.3*(P.y-33.),P.z-17.25+.32*(P.y-33.));
    float theta=atan(polar.x,polar.y);
    float h=34.62-P.y-.109*polar.x+.176*polar.y;
    float t=theta*.954929659+.49;
    float d=h/9.7;
    vec2 uv=vec2(t,clamp(1.-d,0.,1.));
    vec4 lace=textureGrad(passement,uv,vec2(dFdx(theta)*.95493,-dFdx(d)),vec2(dFdy(theta)*.95493,-dFdy(d)));
    vec3 stocking=mix(thread*.67,c*vec3(.75,.87,1.),.14+.112*lit)+vec3(.052,.037,.047)*glimmer;
    float knit=sin(23.*P.y+12.*P.x)*sin(23.*P.y-12.*P.x);
    stocking+=.013*knit*(1.-smoothstep(.10,.23,fwidth(P.y)));
    vec3 baseNet=mix(c,thread*.58,.455+.27*rim);
    vec3 woven=mix(baseNet,thread*(.87+.28*lace.r),pow(lace.r,.84));
    float shadowEdge=1.-smoothstep(.28,.65,abs(h-.48));
    c*=1.-.16*shadowEdge;
    c=mix(c,woven,lace.a*smoothstep(-.03,.01,d));
    c=mix(c,stocking,smoothstep(.994,1.,d));
   }
   if(belt>0.5&&ksLook<.5){
    float band=mix(13.-h,P.x+22.5-.22*(P.y-47.)-.24*P.z,wear.y);
    if(abs(band)<3.6 && ((wear.y<.8 && arm<.01 && leg<.3 && h<19.) || (P.x< -13. && P.x> -29. && P.y>35. && P.y>37. + max(0.,P.z-10.)*.56))){
     float v=mix(atan(-basePoint.z,abs(basePoint.x)),atan(P.y-47.,P.z),wear.y)*1.78;
     vec4 pat=texture2D(passement,vec2(v,.98-(band+3.)/6.));
     vec3 textile=mix(c*.58,thread,.84*pat.r+.16);
     float edgeMask=1.-smoothstep(2.82,3.,abs(band));
     c=mix(c,textile,edgeMask);
     c=mix(c,satin,1.-smoothstep(.17,.24,abs(abs(band)-2.77)));
    }
    if((P.z>14. && P.y>32.2 && P.y<51.8) || (wear.y<1. && h<13. && h> -18. && abs(basePoint.x)>11. && arm<.01)){
     float s=(P.y-34.)/17.8;
     float delta=P.x+10.6+6.85*s-.28*sin(s*3.14159);
     float over=clamp((h+15.)/27.,0.,1.);
     delta=mix(basePoint.z-2.7-2.1*sin(3.14159*over),delta,wear.y);
     float w=abs(delta);
     float sag=smoothstep(32.3,32.62,P.y)*(1.-smoothstep(50.7,51.25,P.y));
     sag=mix(smoothstep(-17.7,-16.3,h)*(1.-smoothstep(11.,12.,h))*smoothstep(11.,13.,abs(basePoint.x)),sag,wear.y);
     float thick=.85+.25*(1.-smoothstep(0.,2.55,abs(P.y-34.6)));
     c*=1.-.18*sag*(1.-smoothstep(thick,thick+.45,w));
     vec3 strip=mix(satin,thread*.32,.7*smoothstep(.45,.7,w));
     c=mix(c,strip,sag*(1.-smoothstep(thick-.06,thick+.055,w)));
     vec2 b=vec2(delta,mix(h+7.,P.y-40.9,wear.y));
     vec2 q=abs(b)-vec2(.96,.64);
     float line=length(max(q,0.))+min(max(q.x,q.y),0.)-.14;
     vec3 brass=mix(vec3(.68,.35,.18),vec3(1.,.865,.61),.65+.35*sin(4.*b.y+2.*delta));
     float clasp=min(abs(line),max(w-.94,abs(b.y)));
     c=mix(c,brass,sag*(1.-smoothstep(.078,.16,clasp)));
     c=mix(c,brass,sag*(1.-smoothstep(.33,.46,length(vec2(delta,mix(h+15.,P.y-34.36,wear.y)*.88)))));
    }
   }
  }
#endif

  #if MODE==1 && FEMALE==1
  if(ksLook>.5){
   float X=basePoint.x,Z=basePoint.z,H=basePoint.y,U=abs(X);
   float lum=clamp(.36+.67*a,0.,1.);
   float white=step(1.5,ksLook);

   vec3 cloth=mix(vec3(.052,.057,.091),vec3(.132,.137,.183),lum)+glimmer*.078;
   vec3 cotton=mix(vec3(.563,.461,.523),vec3(.959,.925,.913),lum);
   vec3 textile=mix(cloth,cotton,white);
   c=ksComplexion(c);
   if(H>36. && H<46. && Z>12. && arm<.12){
    float r=length(vec2(U-8.08,H-40.9));
    float areola=1.-smoothstep(1.64,2.13,r+.105*(spots.r-.5));
    float tip=1.-smoothstep(.44,.77,r);
    vec3 rose=c*vec3(.795,.623,.724)+vec3(.018,.014,.025);
    rose=mix(rose,rose*vec3(.88,.77,.84),tip);
    rose+=vec3(.052,.031,.029)*exp(-9.*r*r);
    c=mix(c,rose,areola*smoothstep(.24,.325,strip));
   }
   float angle=atan(U-9.85,Z);
   if(H< -16. && arm<.25 && white<.5){
    float dh=-H-18.7+.23*(U-10.);
    vec4 lace=texture2D(passement,vec2(angle*.932,clamp(1.-dh/8.35,.001,.999)));
    float cover=dh>8.35? .47+.25*rim:max(.46,lace.a*(.69+.31*lace.r));
    c=mix(c,cloth*.8,cover*smoothstep(-.075,.035,dh));
   }
   float gone=smoothstep(.33,.64,strip);
   float band=-2.7+8.23*pow(clamp(U/18.,0.,1.),1.79)+3.*(1.-smoothstep(-6.,3.,Z))-44.*gone;
   float trim=2.29+7.86*(1.-smoothstep(.8,13.8,U))+(1.-smoothstep(-7.,-1.,Z))*(3.25+3.8*smoothstep(1.,9.,U))*(1.-smoothstep(10.,19.5,U));
   float edge=min(band-H,H-band+trim);
   if(arm<.26 && edge>-.2 && strip<.65){
    vec3 silk=textile*(.923+.082*smoothstep(.1,.2,abs(edge-.38)))+.038*glimmer;
    c=mix(c,silk,smoothstep(-.13,.09,edge)*(1.-smoothstep(.51,.65,strip)));
   }
   if(Z>4. && H>2. && H<18. && arm<.01){
    float navel=exp(-pow(abs(X)/.475,2.)-pow(abs(H-10.)/.85,2.));
    c-=vec3(.27,.21,.17)*navel;
    c+=vec3(.104,.063,.029)*exp(-pow(abs(X)/.63,2.)-pow(abs(H-8.99)/.46,2.));
   }
   float bottom=20.5+.66*cos(.27*X)+31.*smoothstep(.015,.32,strip);
   float neckline=52.7+.047*X*X;
   if(white>.5)neckline=Z>0.?47.35+6.6*smoothstep(5.,11.5,U):43.+4.*smoothstep(3.,11.,U);
   float diff=min(H-bottom,neckline-H);
   if(white>.5)diff=max(min(2.15-abs(U-11.65),H-43.),min(diff,15.2-U));
   if(white>.5 && arm>.115)diff=-1.;
   if(white<.5&&arm>.32)diff=min(H-35.2-15.*smoothstep(.0,.27,strip),H-bottom);
   if(diff>-.18&&strip<.355){
    vec4 lace=texture2D(passement,vec2(X*.094+H*.057,fract(H*.131)));
    vec3 woven=textile*(1.+.037*cos(H*2.7+.065*X*X)+.012*sin(X*12.));
    if(white>.5)woven*=.86+.25*lace.r;
    woven*=1.-.25*exp(-abs(diff-.54)*7.);
    c=mix(c,woven,smoothstep(-.1,.07,diff)*(1.-smoothstep(.225,.355,strip)));
   }
  }
  #endif

  #if MODE==1 && FEMALE==0
   float mask=1.-smoothstep(41.,55.,P.y);
   mask+=.48*smoothstep(56.,65.,P.y)*(1.-smoothstep(73.,80.,P.y))*smoothstep(14.,21.,P.z);
   vec2 st=vec2(P.x+.32*P.z,P.y-.19*P.x)/24.;
   st+=vec2(.02,.015)*sin(st.yx*6.);
   float hair=texture2D(fuzz,st).a;
   c*=1.-.158*hair*mask;
   float chestArea=(1.-smoothstep(14.,21.,P.x))*smoothstep(61.,77.,P.y)*(1.-smoothstep(96.,101.,P.y));
   float growth=bell(vec3(P.z,P.y-89.,0.),vec3(9.8,7.7,1.))+.72*bell(vec3(P.z,P.y-81.,0.),vec3(3.1,11.,1.));
   vec2 local=vec2(vP.z,P.y-1.23*abs(vP.z))*.047;
   float ch=texture2D(fuzz,local).a+.55*texture2D(fuzz,local*1.52+vec2(.31,.1)).a;
   c*=1.-(.57*ch+.12)*min(1.,growth)*chestArea;
   float mark=bell(vP-vec3(14.,92.,-3.),vec3(6.,.24,.22))+bell(vP-vec3(14.,87.9,5.3),vec3(6.,.22,.19))+bell(vP-vec3(14.,85.3,7.3),vec3(6.,.29,.21));
   c*=1.-.49*mark;
  #endif
  gl_FragColor=vec4(c,1.);
 }`});
 return mat
}
const faceA=enamel(her,2,1),faceB=enamel(him,2);

function mesh(p,geo,mat){let o=new T.Mesh(geo,mat);p.add(o);return o}
let sphere=new T.SphereGeometry(1,32,22);
function oval(p,m,pos,scale,rot=[0,0,0]){let o=place(mesh(p,sphere,m),...pos);o.scale.set(...scale);o.rotation.set(...rot);return o}
function surface(n,k,fn){const g=new T.BufferGeometry(),a=[],i=[];for(let u=0;u<=n;u++)for(let v=0;v<=k;v++){a.push(...fn(u/n,v/k));if(u<n&&v<k){let s=u*(k+1)+v,b=s+k+1;i.push(s,b,s+1,b,b+1,s+1)}}
g.setIndex(i);g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.computeVertexNormals();return g}
function strand(p,m,points,radii,k=10){
 const spline=new T.CatmullRomCurve3(points.map(q=>V(...q))),n=points.length*5,frames=spline.computeFrenetFrames(n,false);
 const ring=surface(n,k,(u,v)=>{let ix=Math.round(u*n),s=u*(radii.length-1),j=Math.min(Math.floor(s),radii.length-2),r=radii[j]+(radii[j+1]-radii[j])*(s-j);
 return spline.getPointAt(u).addScaledVector(frames.normals[ix],r*cos(-v*2*pi)).addScaledVector(frames.binormals[ix],r*sin(-v*2*pi)).toArray()});
 return mesh(p,ring,m)
}
function face(f){
 const features=[],earrings=[];const root=group(),p=group(root),skin=f?her:him,h=f?hair:dark,h2=f?streak:glint,blush=f?warm:maleWarm;
 p.scale.setScalar(f?1:1.04);
 const rows=[[-11,.1,4,0],[-10.4,3.5,4,4],[-8.5,f?5.8:6.7,2.4,6.65],[-5,7.55,.8,8.85],[-1,8.45,0,9.52],[4,8.8,-.4,9.65],[8,7.1,-.7,8],[10,4.6,-.6,5.6],[11,.01,-.5,.1]];
 const prof=new T.CatmullRomCurve3(rows.map(row=>V(row[1],row[0],row[3]))),mid=new T.CatmullRomCurve3(rows.map(row=>V(0,row[0],row[2])));
 const skull=surface(50,72,(u,v)=>{const a=2*pi*v,q=prof.getPoint(u);return [q.x*sin(a),q.y,mid.getPoint(u).z+q.z*cos(a)]});

 skull.setIndex(Array.from(skull.index.array).reverse());skull.computeVertexNormals();mesh(p,skull,f?faceA:faceB);
 for(let i of [-1,1]){
  oval(p,skin,[8*i,-2,-.25],[1.68,2.68,1.5],[.25,0,0]);oval(p,blush,[8.92*i,-2,.42],[.77,1.64,.8]);
  if(f){oval(p,gold,[8.89*i,-4.05,.44],[.49,.54,.5]);let ring=mesh(p,new T.TorusGeometry(1.7,.18,12,32),gold);place(ring,9.54*i,-5.66,.52);ring.rotation.y=.99*i;ring.rotation.z=.45*i;earrings.push({ring,i})}
  const eye=place(group(p),3.51*i,-1.36,8.61);eye.rotation.y=.46*i;
  oval(eye,blush,[0,.23,-.14],[2.12,.83,.44]);
  strand(eye,ink,[[-1.85*i,.06,0],[-.85*i,-.16,.33],[.4*i,-.23,.36],[1.54*i,-.04,.12],[(f?2.45:2.08)*i,.43,-.03]],[.05,.15,.19,f?.19:.14,.015]);
  if(f)strand(eye,ink,[[1.31*i,-.08,.16],[1.84*i,-.05,.2],[2.35*i,.06,.24]],[.11,.12,.01]);
  const brow=strand(eye,h,[[-2.15*i,2.41,.03],[-1.39*i,2.7,.23],[.32*i,2.87,.29],[1.55*i,2.68,.13],[2.28*i,2.24,-.08]],[.08,f?.32:.48,f?.34:.53,.24,.02]);
  features.push({eye,brow,i});
  if(f){
   strand(eye,ink,[[1.49*i,-.04,.18],[2.01*i,.17,.22],[2.27*i,.51,.21]],[.11,.065,.01]);
   strand(eye,ink,[[1.10*i,-.15,.22],[1.55*i,-.21,.26],[1.99*i,-.15,.22]],[.085,.06,.008]);
   strand(eye,nipple,[[-1.53*i,.67,.08],[.09*i,.89,.26],[1.61*i,.74,.12]],[.021,.067,.012]);
  }
  if(f)for(let [x,y] of [[.25,-1.38],[.96,-1.12],[1.42,-1.53],[-.45,-1.61]])oval(eye,nipple,[x*i,y,.02],[.093,.082,.095]);
 }
 oval(p,skin,[0,-2.14,9.41],[.88,2.02,.91],[-.32,0,0]);oval(p,blush,[0,-3.35,10.06],[1.1,.72,.95]);
 for(let i of [-1,1])oval(p,f?lip:femaleShade,[.68*i,-3.77,10.45],[.24,.1,.18]);
 // Five continuous strips share the same boundaries as the jaw opens.
 const mouth=place(group(p),0,-5.88,9.43);
 const lipStrips=[lip,paint('#fff0dc','#bd7e72','#ffebda'),paint('#42192c','#2b1220','#5b2338'),paint('#ba4c54','#7b233e','#e66c68'),rose];
 const strips=lipStrips.map(m=>{
  const g=surface(36,5,()=>[0,0,0]);
  g.setIndex(Array.from(g.index.array).reverse());const part=mesh(mouth,g,m);part.frustumCulled=false;m.side=T.DoubleSide;
  return g;
 });
 const softLight=strand(mouth,warm,[[-1,-.38,.42],[-.53,-.42,.55],[.05,-.433,.57]],[.004,.047,.01]);
 const jawRest=skull.attributes.position.array.slice(),sk=skull.attributes.position;
 root.userData.features=features;root.userData.update=(load,pulse,inhale,dip,tilt)=>{
  const ease=clamp(.05+.76*load+.22*pulse+.14*inhale);
  const baseJaw=clamp((ease-.16)*1.21);
  const parted=baseJaw+(f ? .43 : 0)*(1-baseJaw)*Math.max(sound.mouth(),hotelTalk?.mouth||0);
  const gape=.105+1.53*parted,smile=.44+.17*inhale-.20*parted;
  for(const {eye,brow,i} of features){
   eye.position.y=-1.36+.19*load+.065*pulse;
   eye.rotation.z=i*(.021+.075*load+.032*pulse);
   eye.position.z=8.61+.057*load;
   brow.position.y=.69*load+.16*inhale+.12*i*tilt;
   brow.rotation.z=-i*(.18*load+.08*pulse+.048*i*tilt);
   brow.position.z=-.064*load;
  }
  for(let j=0;j<sk.count;j++){
   const y=jawRest[3*j+1],w=sm((-y-4.9)/5);
   sk.setY(j,y-w*parted*.91);sk.setZ(j,jawRest[3*j+2]-w*parted*.25);
  }
  sk.needsUpdate=true;skull.computeVertexNormals();
  for(let i=0;i<=36;i++){
   const u=i/18-1,x=u*(2.45-.51*parted);
   const v=1-u*u,w=v**(.83-.23*parted),mid=smile*u*u-.26*parted*u*u+.035*u*tilt;
   const top=mid+.19*gape*w,low=mid-.81*gape*w;
   const teeth=.18*sm((parted-.07)/.65)*v;
   const heights=[top+(.42+.21*exp2((Math.abs(u)-.36)/.24))*w,top,top-teeth,low+.24*parted*v,low,low-.57*w];
   const z=.52-(.77-.18*parted)*u*u;
   const zs=[z-.32*v,z,z-.054*v,z-.087*v,z-.12*parted*v,z-(.45+.27*parted)*v];
   for(let j=0;j<5;j++){
    const attr=strips[j].attributes.position;
    for(let k=0;k<=5;k++){
     const q=k/5;
     attr.setXYZ(6*i+k,x,heights[j]+q*(heights[j+1]-heights[j]),zs[j]+q*(zs[j+1]-zs[j])+[.22,.012,-.022,.031,.24][j]*sin(pi*q)*w);
    }
   }
  }
  for(const g of strips){g.attributes.position.needsUpdate=true;g.computeVertexNormals()}
  softLight.position.y=-1.15*parted;softLight.position.z=.104-.14*parted;
  for(const {ring,i} of earrings){ring.rotation.z=.45*i+.18*dip+.06*tilt;ring.rotation.x=.14*dip}
 };
 oval(p,h,[0,3,-2.35],[9.67,9.54,10.14]);
 oval(p,h,[0,7.9,.45],[8.93,5.15,8.92],[0,0,-.16]);
 if(f){
  if(suite===0){
   oval(p,h,[0,7.3,-11],[8.03,7.1,7.85]);
   oval(p,h,[.7,10.3,-10.3],[6.62,5.52,6.72]);
  }else{
   // A bob and a swept copper cut, both attached to the animated skull.
   for(let j=-7;j<=7;j++){
    const t=j*.19,x=8.1*sin(t),z=-2.3-7*cos(t);
    const length=suite===1?13+1.4*cos(t*3):6+2.7*sin(t*3);
    strand(p,h,[[x*.62,8,z*.8],[x,3,z],[x*1.12,-4,z*1.1],
     [x*1.04,-length,z*.95]],[2.25,2.4,2.2,1.05],9);
   }
   for(let j=0;j<7;j++){
    const x=(j-3)*1.84;
    strand(p,h,[[2,11,1],[x*.65,9.3,6],[x,6.8,9],[x-1.6,suite===1?2.45+.35*sin(x):4.4+.31*x,9.65-Math.abs(x)*.39]],[2.1,2.05,1.78,.16],10);
   }
  }
  for(let i of [-1,1]){
   strand(p,h,[[1,8,7.65],[4.4*i,7.18,7.61],[7.63*i,4.45,4.33],[8.64*i,2,.61],[8.33*i,3,-5.6],[3.6*i,6,-11]],[1.6,2.6,2.65,1.72,1.8,.4],18);
   strand(p,h2,[[.7,8.1,9.26],[4.8*i,7.61,10.01],[8.75*i,4.7,6.5],[10.22*i,2.65,1.41],[8.7*i,4.63,-5.2]],[.03,.32,.35,.21,.03]);
   strand(p,h,[[7.2*i,4,4],[8.3*i,.9,3.4],[8.63*i,-3.8,4.33],[8.64*i,-7,4.06],[8.11*i,-9,3.4]],[1.45,.85,.53,.27,.01]);
   if(suite===0)strand(p,h2,[[3*i,14.4,-7],[6.72*i,11.44,-10],[7.7*i,7,-13],[5*i,3,-15]],[.02,.28,.24,.02]);
  }
 }else{
  oval(p,h,[0,8.6,3.6],[9.9,5.12,8.21],[0,0,-.16]);
  for(let i of [-1,1]){
   oval(p,h,[7.85*i,3.4,1.69],[1.95,5.11,4.15],[.17,0,.17*i]);
   strand(p,h,[[8*i,.2,2.4],[7.94*i,-3.95,2.96],[6.32*i,-7.15,4],[3.83*i,-9.6,6.03],[0,-10.27,6.8]],[.71,.75,1,1.24,1.47],16);
   strand(p,h,[[.03*i,-4.83,9.52],[1.38*i,-4.99,9.56],[2.61*i,-5.49,9.14],[3.18*i,-6.47,8.39]],[.15,.42,.31,.05])
  }
  for(let j=0;j<4;j++)strand(p,j%2?h2:h,[[-6+j,8+j*.9,7],[-2,7+j*1.17,11.05],[5,7+j*.99,9.57],[8.9,7.5,4.2]],[.05,.54,.37,.025]);
  strand(p,h,[[4,9,7],[1,6.8,10],[-3,5.5,10.3],[-5,3.1,9.6]],[1.8,1.7,.96,.04]);
 }
 return root;
}

// Generic illustrated faces, built from the same shapes as the original base rig.
// The custom portraits and identifying body art are intentionally absent.
function portrait(extra=false){
 const head=face(false),part=head.children[0];
 part.scale.set(extra?1.09:1.015,extra?.99:1.06,1.02);
 const move=head.userData.update;
 const iris=paint(extra?'#684535':'#436372','#2f2031','#bb9f7a');
 const sclera=flat('#ffe6d9');
 const lids=head.userData.features.map(({eye,i})=>{
  const lid=group(eye);
  oval(lid,sclera,[0,.12,.19],[1.56,.64,.41]);
  oval(lid,iris,[-.16*i,.12,.53],[.58,.62,.22]);
  oval(lid,ink,[-.16*i,.12,.67],[.29,.37,.11]);
  oval(lid,sclera,[-.16*i-.15,.32,.79],[.1,.1,.06]);
  return lid;
 });
 head.userData.update=(t,phase)=>{
  move(.11,.12+.07*sin(phase),.32+.15*sin(t),0,0);
  const blink=sm(Math.abs(t%2.65-1.53)/.12);
  for(const lid of lids)lid.scale.y=Math.max(.015,blink);
 };
 return head
}
const lady=face(true),gent=portrait();
const bodySkins=[];
function updateLunaNormals(g){
  const normals=g.attributes.normal,ids=g.index.array,p=g.attributes.position.array;
  // Accumulate area-weighted normals directly in the existing buffer.
  const n=normals.array;
  n.fill(0);
  for(let i=0;i<ids.length;i+=3){
   const a=3*ids[i],b=3*ids[i+1],c=3*ids[i+2];
   const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2];
   const r=p[c]-p[a],s=p[c+1]-p[a+1],t=p[c+2]-p[a+2];
   const dx=v*t-w*s,dy=w*r-u*t,dz=u*s-v*r;
   n[a]+=dx;n[a+1]+=dy;n[a+2]+=dz;
   n[b]+=dx;n[b+1]+=dy;n[b+2]+=dz;
   n[c]+=dx;n[c+1]+=dy;n[c+2]+=dz;
  }
  for(let i=0;i<n.length;i+=3){
   const x=n[i],y=n[i+1],z=n[i+2],inv=1/Math.sqrt(x*x+y*y+z*z+1e-22);
   n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv;
  }
  normals.needsUpdate=true;
}
// The same affine scale across the dome keeps its cross-section convex.
// Taper it far from the silhouette into the lumbar spine and the knees.
// Both rigs share vertex indices. Shape once in the neutral torso's local space.
// Positive depth is forward while upright and downward on the mattress.
function ksTorsoProfile(neutral,seams,bed=false){
 const result=new Float32Array(neutral.length);
 for(let i=0;i<neutral.length;i+=3){
  const x=neutral[i+(bed?2:0)],u=Math.abs(x);
  const h=bed?-8-neutral[i]:neutral[i+1],z=bed?47-neutral[i+1]:neutral[i+2];
  const arm=seams[i+2];
  if(h<=26||h>=54||z<=4||u>=18||(!bed&&arm>=1))continue;
  const mask=sm((h-26)/7)*sm((54-h)/6)*sm((z-4)/5)*(bed?sm((18-u)/6)*sm((28-z)/7):sm((16-u)/5)*(1-sm(arm/.65)));
  const height=z-(10.98-.017*u*u);
  const relief=.5*(height+Math.sqrt(height*height+.5));
  const reach=mask*sm((z-6)/9);
  const r2=(u-8.08)**2+(h-40.9)**2;
  // The small profile and its colour sit on the same triangles as the torso.
  result[i]=-.09*(x-Math.sign(x)*7.8)*reach*sm(u/4);
  result[i+1]=-.14*(h-40.3)*reach;
  result[i+2]=mask*(-.645*relief+.18*Math.exp(-r2/2.6)+.52*Math.exp(-r2/.48));
 }
 return result
}
function compileKsFit(rest,geo){
 const pairs=[];
 for(let i=0;i<rest.length;i++){
  const {x,y,z,b}=rest[i];
  const thigh=sm((x+40)/28)*sm((y-6)/36);
  const mid=sm((-x-3)/22)*sm((x+65)/35);
  const width=thigh*.082+mid*.074;
  const front=sm((-x-14)/41);
  const shift=sm((y-24)/20)*sm((x+5)/12)*sm((Math.abs(z)-1.75)/6);
  pairs.push(3*i,-.77*shift,(front*.029+.031*thigh)*Math.max(0,y-33),1-width-.047*b);
 }
 const w=new Float32Array(pairs);
 return arr=>{
  const delta=geo.userData.ksBed;
  for(let n=0;n<w.length;n+=4){
   const i=w[n];arr[i]+=w[n+1]-delta[i+1];arr[i+1]-=w[n+2]+delta[i+2];arr[i+2]=(arr[i+2]+delta[i])*w[n+3]
  }
 }
}
function fitKsPose(){
 lady.position.y-=.8;
}

function compileIrisFit(rest,female,faces){
 const offsets=[],n=rest.length,raw=new Float32Array(3*n);
 const mask=new Float32Array(n);
 for(let i=0;i<n;i++){
  const {x,y,z,b}=rest[i],w=Math.abs(z);
  if(!female){
   if(b>0&&z>0){
    const wrist=b*sm((78-y)/15);
    if(wrist>0)offsets.push(3*i,0,-1.26*wrist,-2.14*wrist);
   }
   continue
  }
  raw.set([x,y,z],i*3);
  if(b>0||x< -38||y<10)continue;
  const zone=sm((x+38)/22)*sm((y-10)/32);
  const mid=Math.exp(-z*z/24-((y-42)**2)/54);
  const depth=.171*(x+3.1)*sm((x+17)/17)*sm((y-24)/21)*(1-.91*mid);
  const spread=.166*zone;
  const height=zone*(y-45)*.087*sm((y-31)/16);
  raw[3*i]-=depth;
  raw[3*i+1]-=height;
  raw[3*i+2]-=spread*z;
  mask[i]=sm((w-1.6)/4.3)*sm((x+25)/16)*sm((y-26)/13);
 }
 if(female){
  // Relax the triangulated rest surface once, leaving the central seam
  // and joint anchors intact. No time filtering or per-frame allocation.
  const sum=new Float32Array(raw.length),degree=new Uint16Array(n);
  for(const i of faces)degree[i]+=2;
  for(let pass=0;pass<8;pass++){
   sum.fill(0);
   for(let j=0;j<faces.length;j+=3){
    const a=3*faces[j],b=3*faces[j+1],c=3*faces[j+2];
    if(!mask[a/3]&&!mask[b/3]&&!mask[c/3])continue;
    for(let k=0;k<3;k++){
     sum[a+k]+=raw[b+k]+raw[c+k];sum[b+k]+=raw[c+k]+raw[a+k];sum[c+k]+=raw[a+k]+raw[b+k];
    }
   }
   for(let i=0;i<n;i++)if(mask[i]&&degree[i]){
    const f=.49*mask[i];
    for(let j=i*3;j<i*3+3;j++)raw[j]+=f*(sum[j]/degree[i]-raw[j]);
   }
  }
  for(let i=0;i<n;i++){
   const {x,y,z,b}=rest[i];
   if(b>0||x< -38||y<10)continue;
   offsets.push(3*i,raw[3*i]-x,raw[3*i+1]-y,raw[3*i+2]-z);
  }
 }
 const data=new Float32Array(offsets);
 return arr=>{
  for(let n=0;n<data.length;n+=4){
   const i=data[n];
   arr[i]+=data[n+1];arr[i+1]+=data[n+2];arr[i+2]+=data[n+3]
  }
 }
}

function body(f,blob){
 const data=blob,n=new Uint32Array(data,0,1)[0],raw=new Int16Array(data,4,n*4),faces=new Uint16Array(data,4+n*8);
 const geo=new T.BufferGeometry(),a=new T.BufferAttribute(new Float32Array(n*3),3);geo.setIndex(new T.BufferAttribute(faces,1));geo.setAttribute('position',a);
 const baked=new Uint8Array(f?assets.occlusion1:assets.occlusion2);
 geo.setAttribute('occ',new T.BufferAttribute(baked,1,true));
 geo.setAttribute('restPos',new T.BufferAttribute(new Float32Array(n*3),3));
 geo.setAttribute('normal',new T.BufferAttribute(new Float32Array(3*n),3));
 const o=mesh(scene,geo,enamel(f?her:him,1,f?1:0));o.frustumCulled=false;o.userData.isLead=f;bodySkins[+f]=o;
 let rest=[];
 for(let i=0;i<n;i++){
 let [x,y,z,b]=Array.from(raw.subarray(i*4,i*4+4),(q,j)=>q/(j===3?1000:160));
 geo.attributes.restPos.setXYZ(i,x,y,z);
 const ha=sm((x+58)/51)*sm((y-6)/35),breath=sm((y-22)/16)*(1-sm((x+54)/36));
 const leg=sm((y-5)/39),arm=sm(z>0?(y-61)/29:(y-59)/33),wt=leg*(1-b)+b*arm,lean=sm((y-51)/57),arm2=b*(1-arm);
 const zone=1-sm((y-10)/31),nearHip=sm((y-12)/30)*(1-sm((y-48)/9));
 const thigh=f&&x>-29&&y<40;
 if(thigh){
  let xx=x+10.94-.3*(y-33),zz=Math.abs(z)-17.25+.32*(y-33);
  let edge=34.62-y-.109*xx+.176*zz,groove=.029*Math.exp(-((edge-1.25)**2)/3.2)+.012*Math.exp(-((edge-9.5)**2)/2.5);
  x-=xx*groove;z-=Math.sign(z)*zz*groove;
  x+=4.5*zone*sm((17-x)/24);
  if(x>27){x+=1.46*sm((x-27)/10);z+=Math.sign(z)*.21*sm((x-27)/10)}
 }else if(!f&&y<44){
  x+=2.7*zone*sm((64-x)/28);
 }
 if(!f && y>55){
  const k=sm((y-55)/15)*(1-sm((y-97)/11));
  const mid=30.9-.243*Math.max(0,y-62);
  const midArm=z>0?21.:Math.max(-12.,(y-76)*1.12-3.);
  const tone=sm((y-62)/12)*(1-sm((y-89)/10));
  x-=k*(.115*(x-mid)*(1-b)+b*.15*(x-midArm)*tone);
  z*=1-.079*k*(1.-b);
  const deltaZ=Math.abs(z);
  const slender=sm((y-60)/13)*(1-sm((y-101)/6));
  z-=Math.sign(z)*slender*(2.5*sm((deltaZ-15.)/11.)+.57*b);
  x-=.19*(x-(z>0?22.:midArm))*tone*b;
  if(y>96){z*=1-.08*sm((y-96)/7);x-=.11*(x-17)*sm((y-96)/8)}

 }
 if(f&&x>-6&&y>35&&y<64){
  const seam=sm((x+5)/10)*sm((y-39)/8)*sm((64-y)/7);
  const r=Math.abs(z);
  const roundPad=Math.exp(-((r-5.3)**2)/14-((y-44.6)**2)/20)*sm((x+4)/6);
  x+=1.72*roundPad;
  y-=1.58*roundPad;
  x+=seam*(.72*Math.exp(-((r-5.3)**2)/14)-1.48*Math.exp(-r*r/2.5));
  x-=.66*seam*Math.exp(-((y-50.35)**2)/1.57-r*r/1.49);
  y+=.58*sm((x+6)/7)*Math.exp(-((y-38)**2)/11-(r*r/33));
 }
 if(f && x> -30 && y<48){
  const innerThigh=sm((48-y)/11)*sm((Math.abs(z)-2)/8.5)*sm((x+30)/12);
  z-=Math.sign(z)*innerThigh*(.72+3.1*Math.exp(-((y-31)**2)/177))
 }
 const crush=nearHip*sm((x+1.)/9)*sm((16-Math.abs(z))/13.);
 const flex=f?sm((y-10)/26)*sm((-x-14)/41):0;
 const thighW=f?sm((y-8)/28)*sm((62-y)/17)*sm((x+28)/18)*sm(Math.abs(z)/8):0;
 const rim=f?sm((x+3)/10)*sm((14-Math.abs(z))/8)*Math.exp(-((y-43)**2)/69):0;
 const spine=f?Math.exp(-(((x+32)/14)**2))*sm((y-28)/15):0;
 rest.push({x,y,z,b,ha,breath,leg,wt,lean,arm2,crush,flex,thighW,rim,spine})}
 const secondary=f?makeLunaImpact(rest):null;
 const contour=compileIrisFit(rest,f,faces);
 const ksContour=f?compileKsFit(rest,geo):null;
 return vars=>{
 const {dx,dy,hx,hy,breathe,bend,p,phase,lift,sway,spread,arch,hard,drive,gap=0}=vars;
 const pressure=sm((p-.65)/.35),lag=.34*Math.tanh(2.4*sin(phase-.58));
 for(let i=0;i<n;i++){
 const {x,y,z,b,ha,breath,leg,wt,lean,arm2}=rest[i];
 if(f){
   const {flex,thighW,rim,crush,spine}=rest[i];
   const recoil=pressure*(1.12+.72*hard+.54*drive)+lag*(1+.36*hard);
   a.setXYZ(i,x+ha*hx-recoil*crush+sway*flex-.39*spread*rim,
    y+ha*hy+breath*breathe+flex*lift-(2.85+arch)*spine+.25*rim*spread,
    z+Math.sign(z)*(spread*(thighW+.48*rim)+.58*pressure*crush))
 }
 else a.setXYZ(i,x+dx*wt+lean*bend+hx*arm2*(z>0?1:.52)+gap*arm2*(z>0?.5:.91),y+dy*wt+lean*breathe+hy*arm2*(z>0?1:.58)+gap*arm2*(z>0?-.078:.19),z)
 }
 if(isIris)contour(a.array);
 if(isSalome&&f)ksContour(a.array);
 if(secondary)secondary(a.array,vars);
 a.needsUpdate=true;
 if(!vars.deferNormals)updateLunaNormals(geo);
 }
}
const animateF=body(true,assets.skin1),animateM=body(false,assets.skin2);
function hand(f,l){
 const root=group(),m=f?her:him;
 oval(root,m,[-2.65,.21,0],[5.65,2.33,4.27]);
 for(let j=0;j<4;j++){
  const z=(j-1.5)*1.94*l,len=[12.45,13.07,12.33,10.94][j];
  let p=[-len,f?-.88:-1.82,z*(f?1.35:1.13)];
  strand(root,m,[[-5,0,z],[-8,-.4,z*1.13],[-10,f?-.74:-.94,z*(f?1.21:1.12)],p],[1.37,1.08,.94,.84]);oval(root,m,p,[.86,.84,.83]);
  if(!f)oval(root,maleWarm,[p[0]+.43,p[1]+.8,p[2]],[.78,.11,.52],[0,0,.25]);if(f)oval(root,lip,[p[0]+.43,p[1]+.76,p[2]],[.78,.16,.52])
 }
 strand(root,m,[[-1,0,-2*l],[-4,-.31,-4.2*l],[-7,-1,-5.7*l]],[1.92,1.41,.94]);oval(root,m,[-7,-1,-5.7*l],[1,.99,.96]);return root
}
const femaleHands=[];
for(const i of [-1,1]){
 const h=hand(true,i);femaleHands.push(h);h.userData.isLead=true;place(h,-73,2.65,21*i);h.rotation.y=.27*i;
}
const hands=[hand(false,1),hand(false,-1)];
hands[0].rotation.set(-.60,-.18,.032);hands[1].rotation.set(.51,.12,.038);
const chest=group(),hips=group(),pelvis=group();
for(let i of [-1,1]){
 oval(chest,nipple,[-50,27.72,7.88*i],[2.65,.96,2.58],[0,0,-.16]);
 oval(chest,lip,[-50.25,26.86,7.93*i],[.94,.76,.92]);
 oval(pelvis,maleWarm,[11.88,88.62,9.73*i],[.73,1.37,1.34],[0,0,.14]);
}
const fold=group(hips),shaft=group(),sac=group();
const sheath=enamel(paint('#cc8566','#873b3e','#f3b78a'),3),
 tip=enamel(paint('#cf6866','#8c3946','#f59d86'),3),
 outer=enamel(paint('#e49579','#a44a48','#ffc293'),4),
 lining=enamel(paint('#d45b67','#8b324a','#ff9c86'),4),
 inner=enamel(paint('#a83956','#64233e','#dc6369'),4),
 pouch=enamel(paint('#b96551','#843845','#db845f'),5);
function shell(parent,mat,n,k,fn){
 const geom=surface(n,k,fn);
 const normals=geom.attributes.normal;
 for(let i=0;i<=n;i++){
  const a=i*(k+1),b=a+k;
  const N=V().fromBufferAttribute(normals,a).add(V().fromBufferAttribute(normals,b)).normalize();
  normals.setXYZ(a,N.x,N.y,N.z);normals.setXYZ(b,N.x,N.y,N.z)
 }
 const m=mesh(parent,geom,mat);mat.side=T.DoubleSide;return m
}
function loft(parent,mat,rows,fn){
 const path=new T.CatmullRomCurve3(rows.map(row=>V(...row)),false,'catmullrom',.36);
 return shell(parent,mat,(rows.length-1)*6,80,(u,v)=>{const a=2*pi*v;const q=path.getPoint(u);return fn(q.x,q.y,q.z,a,u)})
}
// A single local frame follows the two moving attachment points.
const contactPose=new T.Vector4(), tau=2*pi;
const profile=[
 [0,.025],[.06,.515],[.28,.97],[.75,1.42],[1.55,1.89],[2.43,2.21],[3.22,2.32],[3.46,2.33],
 [3.59,2.23],[3.66,2.07],[3.75,2.02],[4.13,2.095],[5.3,2.145],[7.6,2.19],[10.6,2.24],[13.,2.28],[15.,2.24],[16.4,2.29],[18.4,2.64],[20,3.19],[21.5,3.72],[23.5,4.35],[25,4.4],[27,3.15],[28,.04]
];
const radii=new Float32Array(2801);
for(let i=0;i<profile.length-1;i++){
 const [a,r]=profile[i],[b,s]=profile[i+1],[c,q]=profile[Math.max(0,i-1)],[d,u]=profile[Math.min(profile.length-1,i+2)];
 const m=(r-q)*(s-r)>0?(s-q)*(b-a)/(b-c):0,k=(s-r)*(u-s)>0?(u-r)*(b-a)/(d-a):0;
 for(let j=Math.round(100*a);j<=Math.round(100*b);j++){
  const t=(j/100-a)/(b-a);
  radii[j]=r+(s-r)*sm(t)+t*(1-t)*((1-t)*m-t*k)
 }
}
function radius(x){
 const s=clamp(x*100,0,2799.999),k=Math.floor(s);
 return radii[k]+(radii[k+1]-radii[k])*(s-k)
}
const count=80,ringSamples=Array.from({length:count+1},(_,j)=>{
 const theta=j*tau/count,y=cos(theta),z=sin(theta),flank=Math.abs(z);
 return {y,z,flank,theta,edge:.42*y-.37*y*y+.12*flank+.047*sin(theta*5+.9),
 ripple:.065*sin(5*theta)+.043*sin(8*theta-.4),roll:-.45*y+.07*sin(2*theta)}
});
function smoothSeam(g,N){
 const norm=g.attributes.normal;
 for(let i=0;i<=N;i++){
  const u=(count+1)*i,v=u+count;
  let x=norm.getX(u)+norm.getX(v),y=norm.getY(u)+norm.getY(v),z=norm.getZ(u)+norm.getZ(v),w=1/(Math.hypot(x,y,z)||1);
  norm.setXYZ(u,x*w,y*w,z*w);norm.setXYZ(v,x*w,y*w,z*w)
 }
}
function membrane(parent,mat,n){
 const geometry=surface(n,count,()=>[0,0,0]),p=geometry.attributes.position;
 const info=new T.BufferAttribute(new Float32Array(p.count*3),3);
 geometry.setAttribute('layer',info);p.setUsage(T.DynamicDrawUsage);
 const m=mesh(parent,geometry,mat);mat.side=T.DoubleSide;m.frustumCulled=false;
 return {p,info,finish(){p.needsUpdate=info.needsUpdate=true;updateLunaNormals(geometry);smoothSeam(geometry,n)}}
}
const baseLength=19.9,stretchStart=4.13,stretchEnd=16.4;
let lengthDelta=0,girthScale=1;
const axial=[];
for(let i=0;i<profile.length-1;i++){
 const a=profile[i][0],b=profile[i+1][0],steps=Math.max(2,Math.ceil((b-a)*6));
 for(let j=0;j<steps;j++)axial.push(a+(b-a)*j/steps)
}
axial.push(28);
// Stretch only the middle. Preserve both end profiles and the buried attachment.
const restAxial=axial.slice();
function sizePercent(value,current){
 const n=Number(value);
 return Number.isFinite(n)?clamp(n,70,130)/100:current
}
const sizeControl={
 set(lengthPercent,girthPercent){
  girthScale=sizePercent(girthPercent,girthScale);
  const delta=baseLength*(sizePercent(lengthPercent,1+lengthDelta/baseLength)-1);
  if(delta===lengthDelta)return;
  lengthDelta=delta;
  for(let i=0;i<axial.length;i++){
   const x=restAxial[i];
   axial[i]=x+delta*clamp((x-stretchStart)/(stretchEnd-stretchStart))
  }
 }
};
// The contact surface samples the same profile in its original coordinates.
function profileX(x){
 return x-lengthDelta*clamp((x-stretchStart)/(stretchEnd-stretchStart+lengthDelta))
}
const stem=membrane(shaft,sheath,axial.length-1);
const exp2=x=>Math.exp(-x*x);
function profileLayer(u,a){
 return u-a.roll*sm(u/2.5)*(1-sm((u-3.75)/2.5))
}
function radial(x,a,d,u,thickness=girthScale){
 const t=profileLayer(u,a);
 const h=x-d-a.edge,w=sm(x/.85);
 const r=radius(t)*(1-.089*exp2((h+.03)/.83)+.033*exp2((h-1.09)/1.01))
  +w*(.016*sin(a.theta*4+t*.6)+.012*sin(a.theta*7-t*.85)+.132*sm((-.83-a.y)/.17)*sm((t-2.6)/1.77))
 return r*(1+(thickness-1)*(1-sm((u-stretchEnd)/(baseLength-stretchEnd))))
}
// Outer contours blend into the hips. Inner rings follow the live profile at each angle.
const rows=[
 [-11.4,3.95,2.98,0,0],[-8.2,4.1,4.12,0,0],[-5.94,4.24,4.96,.05,0],[-3.72,4.18,5.08,.09,0],
 [-2.18,4.01,4.64,.13,0],[-1.28,3.66,4.11,.16,.08],[-.65,3.24,3.62,.21,.23],
 [-.53,2.99,3.51,.34,.31],[-.66,2.84,3.32,.63,.44],[-.55,2.86,3.2,.73,.60],
 [-.19,2.85,3.04,.56,.74],[.04,2.59,2.68,.56,.93],[.07,2.38,2.38,.54,1.],
 [-.025,2.16,2.16,.71,1.],[-.19,2.015,2.015,.91,1.],[-.44,1.65,1.65,1.,1.]
];
const contour=[];
for(let i=0;i<rows.length-1;i++)for(let j=0;j<4;j++){
 const t=j/4;
 contour.push(rows[i].map((r,k)=>{
  const a=rows[Math.max(0,i-1)][k],b=rows[i+1][k],c=rows[Math.min(rows.length-1,i+2)][k];
  return r+(b-r)*sm(t)+t*(1-t)*.43*((b-a)*(1-t)-(c-r)*t)
 }))
}
contour.push(rows.at(-1));
const wrap=membrane(fold,outer,contour.length-1);
const ksOriginalTone=['base','shade','shine','edge'].map(key=>[key,outer.uniforms[key].value]);
function adapt(d,angle,drag,press,wide,drive,stress,shared){
 let idx=0;
 for(let i=0;i<axial.length;i++){
  const x=axial[i],u=restAxial[i];
  for(let j=0;j<=count;j++,idx++){
   const a=ringSamples[j],r=radial(x,a,d,u);
   stem.p.setXYZ(idx,x,r*a.y+4.4*sm((u-17.8)/10.2),r*a.z*1.024);
   stem.info.setXYZ(idx,profileLayer(u,a),x-d-a.edge,drag)
  }
 }
 if(!shared)stem.finish();
 const sn=sin(angle),cs=cos(angle);
 idx=0;
 for(let i=0;i<contour.length;i++){
  const [offset,width,height,tint,lock]=contour[i],pull=sm((offset+9)/8);
  for(let j=0;j<=count;j++,idx++){
   const a=ringSamples[j],{y,z,flank,edge,ripple}=a;
   const shift=offset+edge;
   const r=radial(d+shift,a,d,profileX(d+shift));
   const one=1-lock;
   // The inner contact line stays on the live mesh. Displace the softer region around it.
   const radialGain=(wide*(1.11+.28*flank)+.39*stress+.34*drive)*pull;
   const bulge=sm((offset+6.6)/5.7);
   const stretch=drag*(pull-1)-(.46*press+.48*drive)*pull+bulge*(.76*wide+.44*stress+.28*drag*stress);
   const gather=1-.46*wide-.23*stress;
   const pinch=(.88+.22*pull)*(1-flank);
   const xx=offset+one*((.63+pull*.54)*y-1.05*y*y-pinch+.14*flank+stretch+.68*ripple*gather)+lock*edge;
   const yy=(height+radialGain)*y-one*(.88*y*y+.84-.18*flank)+.19*stress*pull;
   const zz=(width+radialGain)*z+one*z*(.26*y+.22*press+.63*ripple*gather);
   const extra=width-2.22;
   const ty=(r+extra)*y,tz=(r+extra)*z*1.024;
   const x=xx+lock*((cs-1)*shift-sn*ty);
   // Tuck the lower contour gradually up into the perineum, preserving the contact rim.
   const soften=1.81*sm((-y+.04)/.92)*sm((-offset+.8)/3.2)*one;
   wrap.p.setXYZ(idx,x-.24*soften,one*yy+soften+lock*(sn*shift+cs*ty),one*zz+lock*tz);
   wrap.info.setXYZ(idx,tint,lock,drag)
  }
 }
 if(!shared)wrap.finish();
}

loft(sac,pouch,[[-4.18,.02,.02],[-4.01,1.56,1.55],[-3.24,2.93,2.72],[-2.03,3.76,3.32],[-.65,3.93,3.48],[.63,3.78,3.36],[2.32,3.17,3.02],[4.31,1.97,2.4],[5.1,.35,.4]],(y,r,s,a,u)=>{
 const k=sin(a),j=cos(a),folds=sin(6*a+1.6*y)*.018+.009*sin(4.7*y+.85*k);
 return [(r+folds)*j+.32*Math.exp(-k*k*21)*Math.max(0,-j)+.075*y,y+sm(u*6)*(.32*k-.22*k*k),k*(s+folds)]
});
function details(p,dx,dy,hx,hy,phase,wide,drive,stress,hard,shared){
 const press=sm((p-.61)/.39);
 const drag=-(.94+.23*wide+.17*drive+.12*hard)*Math.tanh(2.52*sin(phase-.285))-(.44+.23*drive)*press;
 const outlet=8.13+hx+drag,entry=43.13+hy+.16*drag;
 hipCenter.set(outlet,entry,0);
 const bx=21.48+dx,by=entry-(bx-outlet)*(.188-.038*sin(phase))+.23*sin(phase+.2);
 pubisCenter.set(bx,by,0);palmCenter.set(-4.3+hx,60.9+hy-(isIris?1.26:0),isIris?10.68:12.82);
 const angle=Math.atan2(by-entry,bx-outlet);
 const depth=baseLength+lengthDelta-Math.hypot(bx-outlet,by-entry);
 contactPose.set(depth,angle,drag,press);
 shaft.rotation.z=angle;
 place(shaft,outlet-depth*cos(angle),entry-depth*sin(angle),0);
 place(fold,outlet-hx,entry-hy,0);
 adapt(depth,angle,drag,press,wide,drive,stress,shared);
 place(sac,bx-1.15+.61*sin(phase-.52)+press*.93,by-3.03-.43*sin(phase+.34)-.74*press,0);
 sac.rotation.z=-.13+.14*cos(phase-.63);sac.scale.set(1-.24*press,1+.07*sin(phase),1+.12*press)
}

let rhythmControl;
const rhythmPhase=(()=>{
 // Even counts also close the half-frequency term in dx.
 const cycles=[2,4,10],accent=[0,.045,.29];
 let mode=1,offset=0,lastCycle=0,lastPhase=0;
 const base=(i,cycle)=>cycles[i]*cycle+.21*sin(cycle)+(i===2?.49*sin(2*cycle)+.16*sin(4*cycle):0);
 // Smoothly advance one half of each cycle. Changing the sign undoes the warp.
 const warp=(x,a)=>x+2*Math.atan2(a*(1-cos(x)),1-a*sin(x));
 rhythmControl={
  get mode(){return mode},reset(){lastPhase=lastCycle=offset=0},
  set(index){
   if(!Number.isInteger(index)||index<0||index>=cycles.length||index===mode)return;
   // Match the current pose, including which of the two alternating cycles is active.
   offset=(warp(lastPhase,-accent[index])-base(index,lastCycle))%(4*pi);
   mode=index;
   sound.changeTempo();
  }
 };
 return cycle=>{
  lastCycle=cycle;
  lastPhase=warp(base(mode,cycle)+offset,accent[mode]);
  return lastPhase;
 };
})();
let force=0;
const action={phase:0,breath:0,drive:0,load:0,mode:1};
function animate(t,gap=0){
 const cycle=t*2*pi/5.3,mode=rhythmControl.mode,hard=force;
 const phase=rhythmPhase(cycle),p=.5-.5*cos(phase),follow=.5-.5*cos(phase-.5-.22*hard);
 const airCycle=2*cycle+.16*sin(cycle+.72),breath=sin(airCycle-.43),inhale=.5+.5*breath;
 const long=clamp(.5+lengthDelta/(baseLength*.6)),thick=clamp((girthScale-.70)/.60),wide=2*thick-1;
 const press=sm((p-.46)/.54),pulse=.5-.5*cos(phase-.71-.29*hard);
 const compression=sm((pulse-.42)/.58),echo=sin(phase-1.08)*pulse;
 // Distinguish the continuous pressure from girth and the delayed response to depth.
 const drive=long*(.19+.81*sm(p)),stress=clamp(.11*thick+.29*thick*thick+.35*drive+.15*press+.10*hard*press);
 const guestLoad=trio.live?.055+.1*(tuning.guestGirthPct-70)/60+.075*pulse*(tuning.guestLenPct-70)/60:0;
 const load=clamp(guestLoad+.025+.29*thick+.21*long+(.12+.26*long+.14*thick)*(.29*pulse+.71*compression)+.12*hard*(.6+.4*pulse));
 const beat=.86+.14*cos(.5*phase+.3);
 const kick=hard*beat;
 const hx=-(2.36+1.76*kick+.64*drive)*follow-.44*kick*echo,hy=(.74+.61*kick)*sin(phase-.45)+.39*drive;
 let dx=3.96-15.44*p+.84*(1-p)*cos(.5*phase)+hx+2.36*follow-.74*kick*press;
 dx+=lengthDelta*(1-sm(p))/Math.hypot(1,.188-.038*sin(phase));
 const dy=(1.07+.65*kick)*sin(phase)-1.33-.56*kick*press;
 const bend=-3.9+5.88*p+1.6*breath-3.85*hard+1.87*hard*sin(phase-.48),breathe=.66*breath;
 const arch=.29*thick+.57*drive+.73*kick*compression;
 const lift=(.33+.36*long)*breath+.87*load+.52*kick*echo;
 const sway=-(.41+1.32*kick+.46*long)*pulse;
 const spread=(thick-.5)*1.84+.61*drive+.58*stress+.54*kick*compression;
 skinReaction.value.set(load,stress,drive);
 Object.assign(action,{phase,breath:airCycle,drive,load,mode});
 const inScene=story.stage==='film';
 const vars={deferNormals:inScene&&(tuning.hipPct>0||tuning.chestPct>0),dx,dy,hx,hy,breathe,bend,p,phase,lift,sway,spread,arch,hard,drive,gap,mode,time:t,cycle,impact:inScene?sm(story.age/.115):0};
 if(inScene)closedAmount.value=0;
 animateF(vars);animateM(gap?{...vars,dx:dx+gap,gap}:vars);
 if(inScene)compressBodies(vars);
 const tilt=sin(cycle+.43),dip=sin(phase-1.14);
 lady.rotation.order='YXZ';
 lady.rotation.set(.195+.061*dip-.33*load-.07*inhale-.059*kick*echo,-.73+.085*tilt+.21*load,.075+.051*breath-.144*load+.043*kick*dip);
 place(lady,-74.7+.23*hx+sway,61.1+breathe+.34*hy+lift+.72*load,0);
 lady.userData.update(load,pulse,inhale,dip,tilt);
 gent.rotation.order='YXZ';gent.rotation.set(.149+.063*sin(phase+.15)+.061*hard*echo,-.926+.092*breath,-.04+.033*breath);
 place(gent,11.8+dx+bend+gap,115.5+dy+breathe,0);gent.userData.update(t,phase);
 place(hands[0],.48+hx+.5*gap,60.36+hy-.078*gap,14.32);place(hands[1],-23+.52*hx+.91*gap,56.74+.58*hy+.19*gap,-10);
 if(isIris){hands[0].position.y-=1.26;hands[0].position.z-=2.14}
 place(hips,hx,hy,0);place(chest,.68*sway,.26*breathe+.52*lift-.14*arch,0);place(pelvis,dx+gap+.78*bend,dy+.76*breathe,0);
 posture.apply(vars,inScene);
 details(p,dx,dy,hx,hy-posture.drop,phase,wide,drive,stress,hard,trio.live);
 const third=trio.pose(vars);
 if(third)jointSurface(third,vars,contactPose.x,contactPose.y,contactPose.z);
 setLyingAccessories();
 posture.accessories();
 animateControls(inScene,phase,gap);
 if(isIris)fitIrisPose();
 if(isSalome)fitKsPose();
 if(gap){shaft.position.x+=gap;sac.position.x+=gap;pubisCenter.x+=gap}
}

function restingSurface(bent){
 const out=new Float32Array(wrap.p.array.length);
 for(let i=0,k=0;i<contour.length;i++){
  const t=i/(contour.length-1),a=t*(pi*.5+.11)-.11,r=cos(a),bulge=sin(a);
  for(const sample of ringSamples){
   const u=sample.y*r,v=sample.z*r;
   const width=bent?3.63:3.38;
   const z=v*width*(1-(bent?.32:.30)*u-.11*u*u);
   const inner=Math.exp(-((z/.41)**2));
   const polarity=bent?-1:1,low=u*polarity;
   const notch=sm((low-.4)/.55)*(.52*inner-.23*Math.exp(-((Math.abs(z)-1.15)**2)/.48));
   const y=(bent?6.24:5.86)*u+(bent?-.55:.14)-polarity*notch;
   const split=sm((.98-Math.abs(u))/.32);
   const h=bent?43.18+y:-7.18-y;
   const surface=bent?6.47-.059*Math.max(0,47.9-h)**2-8.37:9.14-.045*Math.max(0,-h-1)**2-7.34;
   const rim=bent?sm((u+.99)/.62):sm((.91-u)/.56);
   const slope=sm((low+.42)/1.01);
   const rise=(bent?2.24:1.58)*bulge*rim*(.45+.55*slope);
   const lobes=(bent?.57:.48)*(1-Math.exp(-z*z/.86))*sm((1-r)/.25)*sm((low+.43)/.74);
   const taper=bent?sm((u+.1)/.92):sm((.1-u)/.9);
   const seamless=(bent?1.89:1.23)*taper;
   const trough=(bent?.50:.41)*inner*split;
   const sink=sm((r-.71)/.29)*(bent?2.14:1.05);
   const tuck=(bent?.43:.68)*sm((-low-.055)/.54);
   out[k++]=surface+rise+lobes-trough-sink-tuck-seamless+.035*sin(.97*y+.14)*z;
   out[k++]=y;out[k++]=z
  }
 }
 return out
}
const restStand=restingSurface(false),restBend=restingSurface(true);
function attachFemale(u,k,q,gap){
 if(isIris||isSalome)hips.scale.set(lerp(womanAnchor.scale.z,1,k),lerp(womanAnchor.scale.y,1,k),lerp(womanAnchor.scale.x,1,k));
 hips.visible=womanAnchor.visible&&u.strip>.364;
 if(!hips.visible)return;
 const contact=sm(1-gap/5.65);
 closedAmount.value=1-contact;closedPose.value=k;
 fold.scale.setScalar(1);
 if(contact>=1)return;
 // Interpolate around the lower arc of the pelvis throughout the turn.
 if(k<1){
  const rig=guest.rig.hip,base=V(0,-7.18,7.34).applyMatrix4(rig.matrixWorld);
  const target=hips.position.clone().add(fold.position);
  base.lerp(target,k);base.y-=4.21*sin(k*pi);
  const facing=rig.getWorldQuaternion(new T.Quaternion());
  facing.multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),pi/2));
  facing.slerp(new T.Quaternion(),k);
  hips.quaternion.copy(facing).multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),-pi*(1-k)));
  hips.position.copy(base).sub(fold.position.clone().multiply(hips.scale).applyQuaternion(hips.quaternion));
 }
 const arr=wrap.p.array,fa=(1-k)*(1-contact),fb=k*(1-contact);
 for(let j=0;j<arr.length;j++)arr[j]=restStand[j]*fa+restBend[j]*fb+arr[j]*contact;
 if(isIris&&fb>0){
  for(let j=0;j<arr.length;j+=3){
   const depth=sm((-restBend[j+1]-2)/4.6)*fb;
   arr[j+1]+=depth*1.48;
   arr[j]-=.48*depth;
  }
 }
 wrap.finish()
}

// Centimetres in the attachment frame. Uses the same sRGB toon lighting as paint().
const strikeAt=.62,strikeDuration=strikeAt+.84;
const strikeCamera=new T.PerspectiveCamera(42,1,.6,1800);
function renderBedCamera(regular){
 if(extras.tap<0){renderer.render(scene,regular);return}
 // A temporary right-side view leaves the player's framing and zoom intact.
 const cam=strikeCamera,aspect=regular.aspect,walk=story.stage==='ready',extra=walk?12:0;
 const span=Math.max(156,(213+extra)/aspect);
 cam.aspect=aspect;cam.fov=360/pi*Math.atan(span/423);
 const drop=walk?0:posture.drop;
 cam.position.set(27+extra,79-drop,-208);cam.lookAt(-4+extra,62-drop,-8);
 cam.updateProjectionMatrix();renderer.render(scene,cam)
}
function makeLunaTap(){
 const male=bodySkins[0].geometry,female=bodySkins[1].geometry,hand=hands[1];
 const band=[],arm=[],patch=[],backPatch=[];
 const palmTrack=[V(7.5,51.8,-16.3),V(6,54.2,-17.35),V(3.9,57.8,-16.85)].map(center=>({center,surface:[]}));
 let hit=-1;
 function prepare(){
  const m=male.attributes.restPos.array,f=female.attributes.restPos.array;
  const w=male.attributes.anchors.array;
  for(let i=0;i<m.length;i+=3){
   if(m[i+2]>=0)continue;
   if(Math.hypot(m[i]-19,m[i+1]-96,m[i+2]+18)<10)band.push(i);
   const h=w[i],weight=w[i+2]*sm((52-h)/11);
   if(weight>0)arm.push({i,weight,top:sm((h-14)/12)})
  }
  // Track three patches along the outer cheek. The moving surface controls
  // both the wrist and the area that compresses under the palm.
  const v=V();
  for(let i=0;i<f.length;i+=3){
   v.fromArray(f,i);
   for(const {center,surface} of palmTrack){
    const r=center.distanceTo(v);
    if(r<2.9)surface.push([i,Math.exp(-r*r/2.5)])
   }
   if(v.y>50){
    const d=Math.hypot(v.x+20.1,v.z+7.6);
    if(d<3.7)backPatch.push([i,Math.exp(-d*d/4.5)])
   }
   const r=palmTrack[0].center.distanceTo(v);
   if(r<19&&f[i+2]<-5)patch.push({i,r,w:sm((19-r)/6)*sm((-f[i+2]-6)/7)*sm((f[i+1]-35)/10)})
  }
  hit=1
 }
 function contactAt(s){
  const pos=female.attributes.position.array,norm=female.attributes.normal.array;
  const point=V(),normal=V(),center=V();
  for(const [j,coef] of [[0,(1-s)**2],[1,2*s*(1-s)],[2,s*s]]){
   if(!coef)continue;
   const surf=palmTrack[j],p=V(),n=V(),v=V();let sum=0;
   for(const [i,w] of surf.surface){
    p.addScaledVector(v.fromArray(pos,i),w);n.addScaledVector(v.fromArray(norm,i),w);sum+=w
   }
   point.addScaledVector(p,coef/sum);normal.addScaledVector(n.normalize(),coef);
   center.addScaledVector(surf.center,coef)
  }
  normal.normalize();
  point.addScaledVector(normal,.13);
  return {point,normal,center}
 }
 function shoulder(){
  const p=male.attributes.position.array,r=male.attributes.restPos.array,s=V();
  for(const i of band){
   s.x+=p[i]-r[i];s.y+=p[i+1]-r[i+1];s.z+=p[i+2]-r[i+2]
  }
  return s.divideScalar(band.length).add(V(19,96,-18))
 }
 // Two-bone solve. Keeping the elbow outside the torso prevents the
 // forearm from switching sides as the wrist passes the pelvis.
 function elbowAt(a,b,pole){
  const axis=b.clone().sub(a),dist=Math.max(.001,axis.length());
  axis.divideScalar(dist);
  const x=dist>=58?dist*30/58:(116+dist*dist)/(2*dist);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  return a.clone().addScaledVector(axis,x).addScaledVector(pole,Math.sqrt(Math.max(0,900-x*x)))
 }
 function bendArm(a,b,c,amount){
  // Pose the same neutral vertices used by the walking rig, in centimetres.
  const neutral=male.attributes.upright.array,p=male.attributes.position.array;
  function matrix(start,end,y,length){
   const dir=end.clone().sub(start),ratio=dir.length()/length;
   const q=new T.Quaternion().setFromUnitVectors(V(0,-1,0),dir.normalize());
   q.multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),-pi/2));
   return new T.Matrix4().compose(start,q,V(1,ratio,1)).multiply(new T.Matrix4().makeTranslation(20,-y,0))
  }
  const upper=matrix(a,b,47,27),fore=matrix(b,c,20,25);
  const base=V(),u=V(),v=V();
  for(const {i,weight,top} of arm){
   base.fromArray(neutral,i);
   u.copy(base).applyMatrix4(fore);v.copy(base).applyMatrix4(upper);
   base.fromArray(p,i).lerp(u.lerp(v,top),weight*amount).toArray(p,i)
  }
  male.attributes.position.needsUpdate=true;updateLunaNormals(male)
 }
 function ripple(age,depth,normal,center,drag){
  const p=female.attributes.position.array,n=female.attributes.normal.array;
  const f=female.attributes.restPos.array;
  const fade=1-sm((age-.4)/.29);
  for(const {i,r,w} of patch){
   const delay=age-r/104;
   const wave=delay>0?sm(r/5)*1.13*sin(39*delay)*Math.exp(-8.4*delay)*fade:0;
   const rr=(f[i]-center.x)**2+(f[i+1]-center.y)**2+(f[i+2]-center.z)**2;
   const dent=-depth*Math.exp(-rr/36);
   const rise=drag*Math.exp(-rr/76);
   p[i]+=w*(dent*normal.x+wave*n[i]-.24*rise);
   p[i+1]+=w*(dent*normal.y+wave*n[i+1]+rise);
   p[i+2]+=w*(dent*normal.z+wave*n[i+2])
  }
  female.attributes.position.needsUpdate=true;updateLunaNormals(female)
 }
 // Slide the relaxed right palm over the back before and after the
 // swing. The same arm solver follows the actual surface in either pose.
 function brace(amount){
  if(!amount)return;
  if(hit<0)prepare();
  const pos=female.attributes.position.array,norm=female.attributes.normal.array;
  const point=V(),normal=V(),temp=V();let sum=0;
  for(const [i,w] of backPatch){
   point.addScaledVector(temp.fromArray(pos,i),w);
   normal.addScaledVector(temp.fromArray(norm,i),w);sum+=w
  }
  normal.normalize();point.divideScalar(sum);
  const x=V(1,0,0),z=V().crossVectors(x,normal).normalize();
  x.crossVectors(normal,z);
  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,normal,z));
  const wrist=point.addScaledVector(normal,2.4).addScaledVector(x,3.8);
  const shoulderPos=shoulder(),elbow=elbowAt(shoulderPos,wrist,V(-.3,-.15,-1));
  hand.position.lerp(wrist,amount);hand.quaternion.slerp(q,amount);
  bendArm(shoulderPos,elbow,wrist,amount)
 }
 function applyTap(t){
  if(!(t>0&&t<strikeDuration))return;
  if(hit<0)prepare();
  const age=t-strikeAt,a=shoulder();
  const slide=1-(1-clamp(age/.121))**1.65;
  const {point,normal,center}=contactAt(slide);
  const depth=1.79*sm(age/.029)*(1-sm((age-.029)/.087));
  const drag=age<=0?0:1.55*sin(31*age)*Math.exp(-8.2*age)*(1-sm((age-.31)/.3));
  // Local -X follows the fingers. Keep the knuckles on a horizontal
  // tangent even as the heel of the hand glides over the curved surface.
  const along=V(-normal.z,0,normal.x).normalize();
  const across=V().crossVectors(along,normal).normalize();
  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(along,normal,across));
  const target=point.clone().addScaledVector(normal,2.1-depth).addScaledVector(along,2.65);
  if(age>0)target.add(V(-.24*drag,drag,0));
  const pole=V(18,1,-17),e=elbowAt(a,target,pole);
  const d=target.clone().sub(e),length=d.length();d.normalize();
  const tangent=V(-d.y,d.x,0).normalize(),axis=V().crossVectors(d,tangent).normalize();
  const rest=hand.position.clone();
  const up=sm(t/.345),back=sm((age-.259)/.491);
  const u=clamp((t-.345)/.275),sweep=u*u*(1.68-.68*u);
  const theta=2.85*(1-sweep),hold=1-back;
  const cocked=V(10,-22,-17).normalize().multiplyScalar(30);
  const joint=e.clone().sub(a).lerp(cocked,1-sm(sweep)).setLength(30).add(a);
  if(u===1)joint.copy(e);
  const path=d.clone().applyAxisAngle(axis,theta).multiplyScalar(length).add(joint);
  const rot=new T.Quaternion().setFromAxisAngle(axis,theta).multiply(q);
  // The elbow and forearm follow separate arcs during the lift. The wrist
  // orientation passes through a lateral pose to prevent a 180° wrist flip.
  const forward=V(-1,0,0).applyQuaternion(rot);
  const correction=new T.Quaternion().setFromUnitVectors(forward,path.clone().sub(joint).normalize());
  rot.slerp(correction.multiply(rot.clone()),.77*(1-sm((t-.45)/.154)));
  if(t<.345){
   const initial=a.clone().add(V(-22,-20,-6));
   const armStart=rest.clone().sub(initial),armEnd=path.clone().sub(joint);
   const swing=sin(pi*up),via=V(-6,1,-29);
   const reach=armStart.length()*(1-up)+armEnd.length()*up;
   const lower=armStart.lerp(armEnd,up).addScaledVector(via,swing).setLength(reach);
   joint.lerp(initial,1-up).sub(a).add(V(0,5*swing,-6*swing)).setLength(30).add(a);
   path.copy(joint).add(lower);
   path.lerp(rest,1-sm(t/.08));
   const side=new T.Quaternion().setFromEuler(new T.Euler(-.14,-pi/2,.095,'YXZ'));
   if(up<.5)rot.copy(hand.quaternion).slerp(side,up*2);
   else rot.slerp(side,2-2*up);
  }else if(age<0){
   // The lowest point comes before contact. Approach the central patch
   // diagonally from below and outside, with the elbow trailing the hand.
   const transition=sm((age+.109)/.068);
   const bottom=sin(Math.min(1,-age/.062)*1.570796327);
   const low=target.clone().add(V(-age*322,-11.8*bottom,-9.6*bottom));
   path.lerp(low,transition);
   const reach=path.clone().sub(a),len=reach.length();
   if(len>57.3)path.copy(a).add(reach.setLength(57.3+1.05*Math.tanh((len-57.3)/1.05)));
   joint.lerp(elbowAt(a,path,V(18,1,-17)),transition);
   rot.slerp(q,sm((age+.137)/.098));
  }else{
   // The palm rolls up the actual surface before releasing. Carry the hand
   // well above the hip, then let the arm settle back on the lumbar region.
   const rise=sm((age-.049)/.213);
   const fly=sm((age-.085)/.17);
   const away=V(-9.8,center.y+19.2-(story.stage==='film'?posture.drop:0),-30);
   const forward=V(1,-.055,.18).normalize();
   const outward=V(.22,.31,-1).normalize();
   const span=V().crossVectors(forward,outward).normalize();
   const high=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
    V().crossVectors(outward,span),outward,span));
   path.copy(target).lerp(away,rise).lerp(rest,back);
   path.z-=2.6*sin(pi*fly)+6.8*sin(pi*back);
   path.x-=3.9*sin(pi*back);
   path.y+=.9*sin(pi*fly)+3.6*sin(pi*back);
   rot.slerp(high,fly);
   joint.copy(elbowAt(a,path,V(18-23*back,-.1-9*rise+3*back,-17)))
  }
  const blend=sm(t/.14)*(1-sm((age-.54)/.25));
  bendArm(a,joint,path,blend);
  hand.position.copy(path);if(t<.345)hand.quaternion.copy(rot);else hand.quaternion.slerp(rot,hold);
  if(age>0&&age<.7)ripple(age,depth,normal,center,drag);
 }
 applyTap.brace=brace;
 return applyTap;
}

// Called after the base head pose and face.update on every frame.
// Reuse the greeting eye meshes, including the catchlights and upper lashes.
function lunaExpression(age) {
  const {features,update}=lady.userData;
  const active=age>0 && age<.84;
  if(!active && story.stage!=='ready' && story.stage!=='film')return;
  const ramp=(a,b)=>sm((age-a)/(b-a));
  const pulse=(a,b,c,d)=>ramp(a,b)*(1-ramp(c,d));
  const wide=active ? pulse(.046,.135,.27,.46) : 0;
  for(const {eye,brow} of features){
    // makeWoman adds one group to each eye. Its other meshes include freckles.
    const open=eye.children.find(o=>o.isGroup);
    if(!open)continue;
    open.visible=wide>.18;
    open.scale.y=open.visible ? wide*(1+.23*pulse(.06,.14,.17,.29)) : 1;
    for(const o of eye.children){
      if(o!==open && o!==brow && (o.geometry!==sphere || o.scale.x>1.8))o.visible=!open.visible;
    }
  }
  if(!active)return;

  const catchBreath=pulse(0,.039,.043,.115);
  const surprise=pulse(.03,.134,.21,.38);
  const laugh=pulse(.293,.364,.375,.485);
  const grin=pulse(.14,.32,.5,.84);
  const lift=pulse(.012,.14,.186,.48);
  const nod=pulse(.24,.414,.43,.69);
  const turn=pulse(.035,.26,.34,.81);
  lady.rotation.x+=-.174*lift+.079*nod;
  lady.rotation.y+=.248*turn;
  lady.rotation.z+=.105*turn-.052*lift;
  lady.position.y+=1.04*lift-.31*nod;

  // Blend toward a particular jaw opening, even when the rhythm is at maximum.
  // Recover the base tilt from the two brow heights before posing the face again.
  const {phase,breath,load}=action;
  const beat=.5-.5*Math.cos(phase-.71-.29*force);
  const inhale=.5+.5*Math.sin(breath),dip=Math.sin(phase-1.14);
  const tilt=(features[1].brow.position.y-features[0].brow.position.y)/.24;
  const weight=pulse(0,.038,.49,.84);
  const target=.19-.17*catchBreath+.81*surprise+.26*laugh;
  const blend=(a,b)=>a+(b-a)*weight;
  update(blend(load,target),blend(beat,target),blend(inhale,.86),dip+.42*nod,tilt);
  const arch=pulse(.018,.111,.24,.55);
  for(const {eye,brow,i} of features){
    eye.position.y+=.19*arch+.16*grin;
    eye.rotation.z+=i*(.046*grin-.06*arch);
    brow.position.y+=(1.04+.15*i)*arch+.22*grin;
    brow.rotation.z+=i*(.183*surprise-.04*grin);
  }

  // The five strips are rebuilt by update(). Move their shared edges together.
  const mouth=lady.children[0].children.find(o=>o.isGroup && o.position.y<-5);
  if(!mouth)return;
  for(const part of mouth.children.slice(0,5)){
    const pos=part.geometry.attributes.position;
    const halfWidth=Math.abs(pos.getX(0));
    for(let j=0;j<pos.count;j++){
      const x=pos.getX(j),u=x/halfWidth;
      pos.setX(j,x*(1+.18*grin-.09*surprise));
      pos.setY(j,pos.getY(j)+(.48*grin+.12*surprise)*u*u+.072*grin*u);
    }
    pos.needsUpdate=true;
    part.geometry.computeVertexNormals();
  }
}

// Centimetres, in the posed meshes. The approach axis is X. Work on
// two facing patches only, leaving the central attachments on their rigs.
function flat(c){return new T.MeshBasicMaterial({color:c})}
function box(p,m,pos,dims){return place(mesh(p,new T.BoxGeometry(...dims),m),...pos)}
const original=scene.children.slice();
for(const part of original)part.visible=false;

const isIris=suite===1,isSalome=suite===2;
const ksProfile={name:'Salomé',age:31,height:164,mass:57};
const ksLabel=ksProfile.name+' · '+ksProfile.age+' let · '+ksProfile.height+' cm · '+ksProfile.mass+' kg';

const hotel=group(),room=group(hotel),doorway=group(hotel),walking=group();
const sky=group(),portal=group(doorway);
const floorY=-55;
const lerp=(a,b,t)=>a+(b-a)*t,interval=(x,a,b)=>sm((x-a)/(b-a)),radian=(a,b,r)=>a+Math.atan2(sin(b-a),cos(b-a))*r;
function textMat(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 return new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false})
}
function panel3(p,m,x,y,z,w,h){return place(mesh(p,new T.PlaneGeometry(w,h),m),x,y,z)}
const haze=textMat(128,128,(q,w,h)=>{
 const grad=q.createRadialGradient(64,64,1,64,64,64);
 grad.addColorStop(0,'#1b0c23da');grad.addColorStop(.51,'#170c2264');grad.addColorStop(1,'#13061900');
 q.fillStyle=grad;q.fillRect(0,0,w,h)
});
function pool(p,x,y,z,w,h,opacity=1){
 const m=haze.clone();m.opacity=opacity;
 let o=panel3(p,m,x,y,z,w,h);o.rotation.x=-pi/2;return o
}
const fixedShadows=group();
for(const [x,z,w,h,a] of [[0,0,254,144,.35],[-70,21,36,23,.85],[-70,-21,36,23,.85],[-18,23,55,26,.76],[-18,-23,55,26,.76],[51,12,105,24,.82],[51,-12,105,24,.82]])pool(fixedShadows,x,.58,z,w,h,a);
fixedShadows.visible=false;
const dome=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
 vertexShader:`varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 dir;
 void main(){
 vec3 d=normalize(dir);float h=d.y;
 vec3 c=mix(vec3(.94,.421,.36),vec3(.39,.19,.427),smoothstep(-.037,.19,h));
 c=mix(c,vec3(.097,.107,.283),smoothstep(.085,.46,h));
 c=mix(c,vec3(.035,.047,.155),smoothstep(.38,.95,h));
 float r=distance(d,normalize(vec3(-.212,.139,-1.)));
 c+=vec3(.29,.144,.083)*exp(-9.*r);
 c=mix(c,vec3(1.,.876,.69),1.-smoothstep(.051,.052,r));
 c+=.16*vec3(.73,.34,.21)*exp(-22.*abs(.063-h));
 gl_FragColor=vec4(c,1.);}`});
mesh(sky,new T.SphereGeometry(11400,64,36),dome);
let skySeed=48763;
const skyRandom=()=>((skySeed=Math.imul(skySeed,16807)>>>0)/4294967296);
const stars3=new T.BufferGeometry(),dots3=[];
for(let j=0;j<3900;j++){
 const a=tau*skyRandom(),r=.11+skyRandom()*1.28;
 dots3.push(8600*cos(a)*cos(r),8600*sin(r),8600*sin(a)*cos(r))
}
stars3.setAttribute('position',new T.Float32BufferAttribute(dots3,3));
sky.add(new T.Points(stars3,new T.PointsMaterial({color:'#fff6da',size:1.55,transparent:true,opacity:.66,sizeAttenuation:false})));
const city=textMat(4096,768,(q,w,h)=>{
 for(let j=0;j<3;j++){
  for(let x=0;x<w;){
   const b=38+skyRandom()*112,y=195+87*j+skyRandom()*216,g=skyRandom();
   q.fillStyle=['#744064','#462e55','#231d3b'][j];q.fillRect(x,y,b,h-y);
   if(g>.63){q.fillRect(x+b*.18,y-12,b*.64,14);q.fillRect(x+b*.34,y-36,2,34);q.fillStyle='#ff8278';q.fillRect(x+b*.34-1,y-38,4,4)}
   for(let a=x+5;a<x+b-6;a+=11)for(let l=y+10;l<h;l+=15){
    if(skyRandom()>.71){q.fillStyle=['#ee8960','#ffd485','#946c99','#ff985b'][Math.floor(skyRandom()*4)];q.globalAlpha=skyRandom()*.5+.35;q.fillRect(a,l,skyRandom()*3+3,6)}
   }
   q.globalAlpha=1;x+=b+skyRandom()*7
  }
 }
});
city.side=T.DoubleSide;city.alphaTest=.2;city.transparent=false;city.depthWrite=true;
for(let n=0;n<4;n++){
 const a=n*pi*.5,obj=panel3(sky,city,2250*sin(a),-176,-2250*cos(a),4730,886);obj.rotation.y=-a
}
scene.add(new T.HemisphereLight('#ffe3d7','#957395',1.65));
const sun=new T.DirectionalLight('#ffdaa6',2);place(sun,-350,700,460);scene.add(sun);
camera.far=14000;camera.updateProjectionMatrix();

const {blocks:roomBlocks,ochmi}=furnish({suite,room,doorway,portal,group,place,paint,mesh,oval,box,
 flat,sm,textMat,skyRandom,panel3,pool,strand,surface,sphere});

const walkCamera=new T.PerspectiveCamera(52,1,2.5,14000);

// Each actor has one continuous indexed skin. The same coordinates, painted details
// and occlusion are retained while its skeleton articulates or the mattress pose takes over.
function bindActor(f,mesh,encoded){
 const g=mesh.geometry,attr=g.attributes.position,n=attr.count;
 const bytes=new Uint8Array(encoded),q=new Int16Array(bytes.buffer);
 const neutral=new Float32Array(3*n),blend=new Float32Array(3*n),idx=new Uint16Array(3*n),seams=new Float32Array(3*n);
 for(let i=0;i<n;i++){
  const j=3*i;
  for(let k=0;k<3;k++){
   neutral[j+k]=q[6*i+k]/192;
   const b=bytes[12*i+6+k],w=bytes[12*i+9+k]/255;
   idx[j+k]=12*b;blend[j+k]=w;
   if(b>=3)seams[j+((b-3)%5<3?1:2)]+=w
  }
  seams[j]=neutral[j+1];
  if(f){
   const dx=Math.abs(neutral[j]),dy=neutral[j+1],dz=neutral[j+2];
   if(dx<8&&dy<0&&dy> -31&&dz<12){
    const touch=sm((dx-.18)/2.4)*sm((8-dx)/5.5)*sm((-dy-5)/8)*sm((dy+31)/12);
    neutral[j]-=.67*touch*Math.sign(neutral[j])
   }
   const shape=sm((-dz-5)/6)*sm((dy+13)/8)*sm((13-dy)/9);
   neutral[j+2]+=shape*(1.84*Math.exp(-dx*dx/2.8)-.67*Math.exp(-((dx-6.75)**2)/14))
  }
 }
 // Project the texture using the rest normals so the same freckles remain on each vertex during turns.
 const restSurface=new T.BufferGeometry();
 restSurface.setAttribute('position',g.attributes.restPos);restSurface.setIndex(g.index);restSurface.computeVertexNormals();
 g.setAttribute('skinNormal',restSurface.attributes.normal);
 g.setAttribute('upright',new T.BufferAttribute(neutral,3));
 if(f){
  g.userData.ksProfile=ksTorsoProfile(neutral,seams);
  g.userData.ksBed=ksTorsoProfile(g.attributes.restPos.array,seams,true);
 }
 g.setAttribute('anchors',new T.BufferAttribute(seams,3));
 attr.setUsage(T.DynamicDrawUsage);
 const mtx=new Float32Array(13*12),identity=new T.Quaternion(),Y=V(0,-1,0);
 const m=new T.Matrix4(),unit=V(1,1,1),tempQ=new T.Quaternion(),tempV=V(),tmpScale=V();
 function transform(id,base,pivot,quaternion,scale=unit){
  m.compose(base,quaternion,scale);const e=m.elements;
  for(let r=0;r<3;r++){
   const j=12*id+4*r;
   mtx[j]=e[r];mtx[j+1]=e[r+4];mtx[j+2]=e[r+8];
   mtx[j+3]=e[r+12]-e[r]*pivot.x-e[r+4]*pivot.y-e[r+8]*pivot.z
  }
 }
 function segment(id,pivot,from,to,len){
  const v=tempV.subVectors(to,from),mag=Math.max(.001,v.length());
  tempQ.setFromUnitVectors(Y,v.multiplyScalar(1/mag));
  transform(id,from,pivot,tempQ,tmpScale.set(1,mag/len,1));
 }
 function apply(rig,root,amount,strip){
  const {hip,torso,neck,limbs}=rig;
  mesh.visible=root.visible;
  if(!mesh.visible)return;
  const wear=mesh.material.uniforms.wear.value;
  wear.set(strip,amount);
  if(amount>.99999){return}
  transform(0,hip.position,V(),hip.quaternion);
  transform(1,torso.position,V(),torso.quaternion,torso.scale);
  const base=V(0,47,0).applyQuaternion(torso.quaternion).add(torso.position);
  const top=neck.clone().add(V(0,-2.5,0));
  const axis=top.clone().sub(base);
  tempQ.setFromUnitVectors(V(0,1,0),axis.clone().normalize());
  transform(2,base,V(0,47,0),tempQ,V(1,axis.length()/(f?16:18),1));
  for(const {s,h,k,a,footQ,sh,el,wrist} of limbs){
   const b=s<0?3:8,X=10*s,W=(f?16:20)*s;
   segment(b,V(X,0,0),h,k,43);segment(b+1,V(X,-43,0),k,a,41);
   transform(b+2,a,V(X,-84,0),footQ);
   segment(b+3,V(W,47,0),sh,el,27);segment(b+4,V(W,20,0),el,wrist,25);
  }
  const ksDelta=f&&isSalome?g.userData.ksProfile:null;
  const arr=attr.array,fx=root.position.x,fy=root.position.y,fz=root.position.z,cs=cos(root.rotation.y),sn=sin(root.rotation.y),w=1-amount;
  const hidden=f?1-sm((strip-.14)/.34):1-sm((strip-.08)/.19);
  const pants=1-sm((strip-.53)/.12);
  for(let i=0;i<neutral.length;i+=3){
   let x=neutral[i],y=neutral[i+1],z=neutral[i+2];
   const leg=seams[i+1],arm=seams[i+2];
   // Compression under fitted clothing, released as the garment moves.
   if(f){
    const c=(isSalome?0:hidden)*(1-arm)*sm((53-y)/8)*sm((y+26)/13);
    if(isSalome){
     x+=ksDelta[i];y+=ksDelta[i+1];z+=ksDelta[i+2];
     x*=1-.045*sm((y-4)/15)*sm((35-y)/12)*(1-arm);
    }
    x*=1-.09*c;z*=1-.22*c;
   }else{
    const c=(hidden*sm((55-y)/9)*sm((y-1)/7)+pants*sm((13-y)/8))*(1-arm);
    x*=1-.10*c;z*=1-.26*c;
   }
   let X=0,Y=0,Z=0;
   for(let j=i;j<i+3;j++){
    const a=blend[j];if(a<=0)break;
    const h=idx[j];
    X+=a*(mtx[h]*x+mtx[h+1]*y+mtx[h+2]*z+mtx[h+3]);
    Y+=a*(mtx[h+4]*x+mtx[h+5]*y+mtx[h+6]*z+mtx[h+7]);
    Z+=a*(mtx[h+8]*x+mtx[h+9]*y+mtx[h+10]*z+mtx[h+11]);
   }
   if(f&&isSalome){
    // Separate arm and torso weights in the armpit, after skinning.
    if(y>23&&y<51&&z>-4&&Math.abs(x)>9){
     const u=Math.abs(x),wing=sm((u-9)/4.5)*sm((20-u)/5)*sm((y-23)/9)*sm((51-y)/8)*sm((z+4)/6);
     X+=Math.sign(x)*wing*lerp(-1.32,.48,sm(arm/.46));
    }
    X*=root.scale.x;Y*=root.scale.y;Z*=root.scale.z;
   }
   if(f&&isIris){X*=root.scale.x;Y*=root.scale.y;Z*=root.scale.z}
   arr[i]=w*(fx+cs*X+sn*Z)+amount*arr[i];
   arr[i+1]=w*(fy+Y)+amount*arr[i+1];
   arr[i+2]=w*(fz-sn*X+cs*Z)+amount*arr[i+2];
  }
  if(ksDelta)posture.softenSide(arr,amount);
  attr.needsUpdate=true;g.computeVertexNormals()
 }
 return {apply,mesh}
}
const maleBinding=assets.rig1;
const skinF=bindActor(true,bodySkins[1],assets.guestRig1),skinM=bindActor(false,bodySkins[0],maleBinding);
const keepF=femaleHands.map(o=>[o.position.clone(),o.quaternion.clone()]);
const keepM=hands.map(o=>o.quaternion.clone());
const posMatrix=new T.Matrix4(),posV=V(),rotQ=new T.Quaternion(),scl=V();
function blendPart(o,m,amount){
 m.decompose(posV,rotQ,scl);
 o.position.lerp(posV,1-amount);o.quaternion.slerp(rotQ,1-amount);
}
function located(o,base,position,q,amount){
 posMatrix.compose(position,q,V(1,1,1));posMatrix.premultiply(base.matrixWorld);
 blendPart(o,posMatrix,amount)
}
const chestUpright=new T.Matrix4().set(0,0,1,0,-1,0,0,-8,0,-1,0,47,0,0,0,1);
const chestMale=new T.Matrix4().makeRotationY(pi/2).setPosition(0,-49,26.1);
// Blend around the actual attachment site so detail never swings away from the torso.
const nippleF=V(-50,27.7,0),nippleM=V(11.88,88.62,0);
function blendAtPivot(obj,pivot,toRig,k){
 const here=pivot.clone().multiply(obj.scale).applyQuaternion(obj.quaternion).add(obj.position);
 const there=pivot.clone().applyMatrix4(toRig);
 toRig.decompose(posV,rotQ,scl);
 obj.quaternion.slerp(rotQ,1-k);
 if(isIris&&obj===chest)obj.scale.lerp(scl,1-k);
 obj.position.copy(here.lerp(there,1-k)).sub(pivot.clone().multiply(obj.scale).applyQuaternion(obj.quaternion))
}
function rigParts(f,rig,root,o,k){
 root.updateMatrixWorld(true);
 const visible=root.visible,head=f?lady:gent;
 if(f){
  rig.gems.visible=visible&&!isIris&&!isSalome;
  if(visible && k<1)blendAtPivot(rig.gems,V(0,51,5),rig.torso.matrixWorld,k);
  for(const {jewel,bangle} of rig.limbs){
   jewel.visible=visible&&!isIris&&!isSalome;
   if(visible && k<1)blendPart(jewel,bangle.matrixWorld,k)
  }
 }
 head.visible=visible;
 const ornaments=f?chest:pelvis;
 if(!visible){
  ornaments.visible=false;
  for(const part of (f?femaleHands:hands))part.visible=false;
  return
 }
 ornaments.visible=o.strip>(f?.285:.211);
 if(k<1){
  blendPart(head,rig.head.matrixWorld,k);
  posMatrix.multiplyMatrices(rig.torso.matrixWorld,f?chestUpright:chestMale);
  blendAtPivot(ornaments,f?nippleF:nippleM,posMatrix,k);
 }
 for(const {s,palm} of rig.limbs){
  const part=f?femaleHands[s<0?0:1]:hands[s>0?0:1];
  part.visible=visible;
  if(k<1)blendPart(part,palm.matrixWorld,k)
 }
}
const jewelBase=chestUpright.clone().invert();
function setLyingAccessories(){
 const {gems,limbs}=guest.rig;
 jewelBase.decompose(gems.position,gems.quaternion,gems.scale);
 gems.position.add(chest.position);
 for(const {s,jewel} of limbs){
  jewel.position.set(-69.9,6.42,20.94*s);
  jewel.quaternion.setFromUnitVectors(V(0,0,1),V(-.664,-.747,.021*s).normalize())
 }
}
function attachMale(u,k){
 shaft.visible=sac.visible=manAnchor.visible&&u.strip>.585;
 if(!shaft.visible||k>=1)return;
 const pivot=hero.rig.hip,att=V(0,-7.3,9.3),reveal=sm((u.strip-.585)/.13);
 const pitch=1.39*(1-sm((u.strip-.685)/.25))-.15+.044*sin(story.t*1.35);
 const axis=new T.Quaternion().setFromEuler(new T.Euler(0,pi/2,pitch,'YXZ'));
 const length=(baseLength+lengthDelta)*reveal;
 const start=V(-length,0,0).applyQuaternion(axis).add(att);
 located(shaft,pivot,start,axis,k);
 shaft.scale.x=1-(1-reveal)*(1-k);
 located(sac,pivot,V(0,-10.65,8.75),new T.Quaternion().setFromAxisAngle(V(0,1,0),pi/2),k);
}
function resetJoints(){
 for(let i=0;i<2;i++){
  femaleHands[i].position.copy(keepF[i][0]);femaleHands[i].quaternion.copy(keepF[i][1]);
  hands[i].quaternion.copy(keepM[i])
 }
 hips.quaternion.identity();chest.quaternion.identity();pelvis.quaternion.identity();shaft.quaternion.identity();sac.quaternion.identity();shaft.scale.setScalar(1)
}

let view=preset(0),target=view.slice(),active=0;
function preset(i,withGuest=root.classList.contains('withGuest')){
 if(withGuest){
  if(i===0)return [.415,.155,.944,2,56,0];
  if(i===1)return [-.52,.245,.90,-4,52,0];
  if(i===2)return [.20,-.041,4.1,10.8,37.4,0];
  if(i===5)return [.615,.21,4.52,-55.65,13.8,0]
 }
 return [[-.06,.095,1,0,59,0],[-.57,.17,.94,-3,57,0],[.286,-.137,3.81,10.75,41.45,0],[-.38,.05,4.23,-76,62,0],[-.81,-.126,3.66,8,109.8,0]][i]}
const buttons=Array.from(root.querySelectorAll('nav button'));
function choose(i){
 if(i===5&&$('hostCamera').hidden)return;
 active=i;target=preset(i);portraitView.layout();dirty=true;buttons.forEach((el,j)=>{el.classList.toggle('on',j===i);el.setAttribute('aria-pressed',j===i?'true':'false')})}
buttons.forEach((e,i)=>e.onclick=()=>choose(i));
function resize(){
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
resize();listen(window,'resize',resize);
let lastTime=-1;
function render(t,yaw,tilt,zoom,center){

 if(lastTime!==t){animate(t);lastTime=t}
 const host=sm((-center[0]-36)/12)*sm((26-center[1])/9);
 const followChest=sm((-center[0]-58)/15)*sm((center[1]-17)/30);
 const closeHips=sm((zoom-1.55)/1.9)*sm((center[0]+30)/27)*(1-sm((center[1]-53)/16));
 if(isIris){
  center[0]+=followChest*7.1*(1-posture.lean);center[1]-=followChest*5.6*(1-posture.lean);
  center[1]-=followChest*posture.lean;
 }
 center[0]+=followChest*(lady.position.x+74.7)*posture.lean;
 center[1]-=followChest*posture.headDrop+closeHips*posture.drop;
 if(trio.live){
  yaw+=host*sm((posture.lean-.31)/.36)*1.93;
  tilt+=closeHips*posture.drop*.018;
  center[2]-=host*posture.lean*5.9;
  center[1]+=closeHips*posture.drop*.13;
  center[0]-=closeHips*posture.drop*.15;
 }
 center[2]+=followChest*lady.position.z;
 tilt+=followChest*(trio.live?.33:.17)*posture.lean;
 if(trio.live){tilt+=.10*posture.lean*(1-sm((zoom-1.1)/.8));yaw-=.18*posture.lean*(1-sm((zoom-1.1)/.8))}
 yaw+=followChest*.22*posture.lean;
 const focus=sm((center[1]-73)/24);
 center=[center[0]+focus*(gent.position.x-8),center[1]+focus*(gent.position.y-114),center[2]];
 const compact=(1-focus)*sm((1.5-camera.aspect)/.63)*sm((zoom-1.6)/1.8)*sm((center[0]+35)/25);
 center=[center[0]-3.4*compact,center[1],center[2]];
 if(!panel.hidden){
  if(matchMedia('(max-width:700px) and (orientation:portrait)').matches){
   const room=panel.getBoundingClientRect().top;
   root.style.setProperty('--liftView',(room-innerHeight)*.5+'px');
   zoom*=clamp(room/(canvas.clientHeight*.79),.62,1)
  }else if(innerWidth>=740)zoom*=clamp((innerWidth-panel.offsetWidth)/(innerWidth*.71),.76,1)
 }
 const r=Math.max(innerHeight<510?336:308,365/camera.aspect)*(1+.12*compact)/zoom;
 yaw-=.049*compact;
 tilt=Math.max(tilt,-Math.asin(Math.min(.9,(center[1]-16)/r)));
 camera.position.copy(V(...center)).add(V(r*sin(yaw)*cos(tilt),r*sin(tilt),r*cos(yaw)*cos(tilt)));
 camera.position.y=Math.min(233,camera.position.y);camera.lookAt(...center);
 const shift=panel.hidden||innerWidth<740?0:Math.min(innerWidth*.19,panel.offsetWidth*.52);
 if(shift)camera.setViewOffset(innerWidth,canvas.clientHeight,shift,0,innerWidth,canvas.clientHeight);
 else if(camera.view?.enabled)camera.clearViewOffset();
 renderBedCamera(camera);portraitView.paintPortrait()
}
let running=!matchMedia('(prefers-reduced-motion: reduce)').matches,time=0,speed=1;
function mark(){$('toggle').innerHTML='<svg viewBox="0 0 24 24">'+(running?'<path stroke-width="4" d="M8 5v14m8-14v14"/>':'<path d="M6 4l13 8L6 20z" fill="currentColor"/>')+'</svg>';$('toggle').setAttribute('aria-label',running?'Pozastavit':'Přehrát')}
function show(){
 render(time,...view.slice(0,3),view.slice(3));$('progress').value=time;$('progress').style.background='linear-gradient(90deg,#ffdfba '+time/5.3*100+'%,#ffded645 0%)';
}
let dirty=true;
function tick(dt){
 const shared=party?.tick();
 if(signal.aborted)return;
 if(shared){
  if(story.stage!=='film'){
   clearWalk();hotelTalk.stop();trio.set(true,false);trio.transition();
   switchStage('film');
   choose(shared.host?0:1);view=target.slice();
  }
  if(speed!==shared.rate){
   speed=shared.rate;sound.changeTempo();
   $('speed').textContent=String(speed).replace('.',',')+'×'
  }
  if(running===shared.pause){
   running=!shared.pause;
   if(running)sound.resume();else sound.reset();
   mark();dirty=true
  }
  if(rhythmControl.mode!==shared.mode){
   rhythmControl.set(shared.mode);rhythmControl.reset();
   styles.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===shared.mode)));
   lastTime=-1;dirty=true
  }
  if(!running && time!==shared.time)dirty=true;
  time=shared.time;
 }else if(party && story.stage==='film'){
  leaveFilm()
 }
 if(story.stage!=='film'){gameFrame(dt);return}
 hotelTalk.tick(dt,shared?.elapsed);stepTap(document.hidden?0:dt);story.age+=dt;$('passage').style.opacity=0;
 if(running&&!document.hidden){
  if(!shared)time=(time+dt*speed)%5.3;
  const goal=rhythmControl.mode===2?1:0;
  force+=(goal-force)*(1-Math.exp(-dt*12));
  if(Math.abs(force-goal)<.00001)force=goal;
 }
 view.forEach((q,i)=>{if(Math.abs(target[i]-q)>.0001){view[i]+=(target[i]-q)*(1-Math.exp(-dt*12));dirty=true}});
 if((running||dirty)&&!document.hidden){show();if(running)sound.sync();dirty=false}
}
listen(window,'resize',()=>dirty=true);
$('toggle').onclick=()=>{if(party)return party.control(running?'pause':'resume');running=!running;if(running)sound.resume();else sound.reset();mark()};
$('progress').oninput=e=>{if(party)return;running=false;sound.reset();time=+e.target.value;mark();show()};
$('speed').onclick=()=>{if(party)return party.control('speed');sound.changeTempo();speed=speed===1?.5:speed===.5?1.5:1;$('speed').textContent=String(speed).replace('.',',')+'×'};
$('reset').onclick=()=>choose(0);
if(!document.fullscreenEnabled)$('fs').style.display='none';
$('fs').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
const canvas=$('film'),pointers=new Map();
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);$('guide').style.opacity=0};
canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
const pinch=()=>{let [a,b]=Array.from(pointers.values());return Math.hypot(a[0]-b[0],a[1]-b[1])};
canvas.onpointermove=e=>{
 const p=pointers.get(e.pointerId);if(!p)return;
 const q=pointers.size===2?pinch():0; pointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(story.stage!=='film'&&q>0){story.zoom=scaleView(story.zoom*q/pinch());return}
 if(q>0){target[2]=clamp(target[2]*pinch()/q,.9,6.1);return}
 let x=(e.clientX-p[0])/innerWidth,y=(e.clientY-p[1])/innerHeight;
 if(story.stage!=='film'){gameDrag(x,y);return}
 if(e.shiftKey||e.buttons===2){target[3]=clamp(target[3]-x*245/target[2],-82,82);target[4]=clamp(target[4]+y*175/target[2],active===5?9:26,116)}
 else{target[0]=clamp(target[0]-x*3.4,-1.18,1.18);target[1]=clamp(target[1]+y*2.35,-.4,.86)}
};
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onwheel=e=>{e.preventDefault();if(story.stage!=='film'){story.zoom=scaleView(story.zoom*Math.exp(e.deltaY*.001));return}target[2]=clamp(target[2]*Math.exp(-.0017*e.deltaY),.9,6.1)};
onKey('keydown',e=>{if(story.stage!=='film')return;if(e.code==='Space'&&e.composedPath()[0].tagName!=='BUTTON'){e.preventDefault();$('toggle').click()}if(e.code==='KeyP')$('belt').click();if(['1','2','3','4','5','6'].includes(e.key))choose(+e.key-1)});
$('belt').onclick=()=>{if(party)return;beltOn.value=1-beltOn.value;$('belt').setAttribute('aria-pressed',String(!!beltOn.value));dirty=true};
const panel=$('custom'),opener=$('options'),styles=Array.from(root.querySelectorAll('#rhythms button'));
function togglePanel(open){
  panel.hidden=!open;dirty=true;opener.setAttribute('aria-expanded',String(open));
}
opener.onclick=()=>togglePanel(panel.hidden);
$('close').onclick=()=>{togglePanel(false);opener.focus()};
outsidePanel(panel,opener,()=>togglePanel(false));
const tuning={chestPct:0,hipPct:0,lenPct:100,girthPct:100,guestLenPct:100,guestGirthPct:100};
function updateSize(){
  for(const id of Object.keys(tuning)){
   const slider=$(id),value=Number(slider.value);
   tuning[id]=value;
   $(id+'Val').value=value+' %';
   slider.style.setProperty('--amount',100*(value-slider.min)/(slider.max-slider.min)+'%');
   slider.setAttribute('aria-valuetext',value+' %')
  }
  sizeControl.set(tuning.lenPct,tuning.girthPct);
  lastTime=-1;dirty=true;
}
for(const block of panel.querySelectorAll('.adjustment')){
 const ranges=block.querySelectorAll('input');
 for(const slider of ranges)slider.oninput=updateSize;
 block.querySelector('.rewind').onclick=()=>{
  for(const slider of ranges)slider.value=slider.defaultValue;
  updateSize()
 }
}
updateSize();
styles.forEach((item,i)=>item.onclick=()=>{
 if(party)return party.control('mode'+i);
 rhythmControl.set(i);
 styles.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
 lastTime=-1;dirty=true
});

// Portrait in the detail view. Use a separate camera layer for the face and shoulders.
const portraitView=(()=>{
 const btn=$('inset'),cam=new T.PerspectiveCamera(33,1,1,120);
 cam.layers.set(1);
 lady.traverse(part=>part.layers.enable(1));
 scene.children.forEach(part=>{if(part.material?.defines?.FEMALE===1&&part.material.defines.MODE===1)part.layers.enable(1)});
 const targetFace=new T.WebGLRenderTarget(low?208:384,low?208:384,{samples:low?0:2});
 const overlay=new T.Scene(),lens=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const overlayMat=new T.ShaderMaterial({
  depthTest:false,depthWrite:false,transparent:true,
  uniforms:{fade:{value:1},image:{value:targetFace.texture},bounds:{value:new T.Vector4()}},
  vertexShader:`varying vec2 v;uniform vec4 bounds;void main(){v=uv;gl_Position=vec4(bounds.xy+position.xy*bounds.zw,0.,1.);}`,
  fragmentShader:`varying vec2 v;uniform sampler2D image;uniform float fade;
  void main(){
   vec2 p=(v-.5)*2.;
   float r=length(p);
   float aa=fwidth(r);
   vec4 art=texture2D(image,.5+.537*p);
   vec3 bg=mix(vec3(.22,.112,.226),vec3(.69,.377,.405),v.y*.84+.16*v.x);
   vec3 face=mix(bg,art.rgb,art.a);
   float line=smoothstep(.90-aa,.90+aa,r);
   vec3 fg=mix(face,vec3(1.,.853,.733),line*.9);
   float alpha=1.-smoothstep(.916-aa,.916+aa,r);
   float shadow=.41*(1.-smoothstep(.87,1.,length(p+vec2(.0,.034))));
   gl_FragColor=vec4(mix(vec3(.109,.041,.096),fg,alpha),max(alpha,shadow)*fade);
  }`
 });
 const quad=mesh(overlay,new T.PlaneGeometry(2,2),overlayMat);quad.frustumCulled=false;
 let size=0,left=0,top=0,open=true;
 function layout(){
  const w=innerWidth,h=canvas.clientHeight,compact=w<570;
  size=Math.round(Math.min(w*(compact?.303:.236),h*.342,276));
  left=w*(compact?.022:.025);top=Math.max(h*(w/h<.9?.102:.088),(w<=570?108:53)-canvas.offsetTop);
  if(extras.tap>=0){
   size=Math.round(Math.min(w*(compact?.29:.194),h*.28,224));
   top=Math.max(h*.116,(w<=570?108:75)-canvas.offsetTop);
  }
  top=Math.min(top,h*.25);
  overlayMat.uniforms.bounds.value.set(2*(left+.5*size)/w-1,1-2*(top+.5*size)/h,size/w,size/h);
  btn.style.left=left+'px';btn.style.top=top+canvas.offsetTop+'px';btn.style.width=btn.style.height=size+'px';
  btn.hidden=extras.tap<0&&(active!==2||story.stage!=='film');
  btn.setAttribute('aria-pressed',String(open));btn.title=open?'Skrýt reakci':'Zobrazit reakci';
  btn.setAttribute('aria-label',btn.title);
 }
 btn.onclick=()=>{open=!open;layout();dirty=true};
 listen(window,'resize',layout);
 function paintPortrait(){
  if((active!==2&&extras.tap<0)||!open||(!panel.hidden&&innerWidth<=700&&innerHeight>=innerWidth))return;
  // Bring the inset in after the backswing has cleared its corner.
  const fade=extras.tap<0?1:sm((extras.tap-.492)/.085)*(1-sm((extras.tap-strikeAt-.72)/.115));
  if(fade<.005)return;
  overlayMat.uniforms.fade.value=fade;
  const pos=lady.position;
  const x=pos.x-2.95+5*posture.lean,y=pos.y-1.42+1.1*posture.lean,z=pos.z+4.8;
  cam.position.set(x-19.8+13*posture.lean,y+.75+(trio.live?14:7.8)*posture.lean,z+43.1+3.6*posture.lean);cam.lookAt(x,y,z);
  const old=renderer.autoClear;
  renderer.setRenderTarget(targetFace);renderer.render(scene,cam);
  renderer.setRenderTarget(null);renderer.autoClear=false;renderer.render(overlay,lens);renderer.autoClear=old;
 }
 return {paintPortrait,layout,dispose(){targetFace.dispose();release(overlay)}}
})();

const sound=(()=>{
 const Context=bus?.ctx;
 const button=$('sound'),level=$('volume');
 let enabled=false,ctx,master,hotelMix;
 function ui(){
  button.setAttribute('aria-pressed',String(enabled));button.title=enabled?'Ztlumit zvuk (M)':'Zapnout zvuk (M)';
  button.setAttribute('aria-label',button.title);
  level.style.setProperty('--amount',level.value+'%');
  level.setAttribute('aria-valuetext',level.value+' %');
  $('volumeVal').value=level.value+' %';
 }
 function gain(){return Math.pow(+level.value/100,1.42)}
 function on(){return enabled&&hotelMix&&!document.hidden&&(story.stage!=='film'||running)}
 function environment(){
  if(!on())return;
  hotelMix.environment(1)
 }
 function reset(){if(hotelMix)hotelMix.reset()}
 function fail(){
  enabled=false;reset();ui();
  button.title='Přehrávání zvuku není dostupné';button.setAttribute('aria-label',button.title)
 }
 function awaken(){
  if(!Context)return;
  if(!ctx){
   ctx=Context;
   master=ctx.createGain();master.gain.value=gain();
   const limiter=ctx.createDynamicsCompressor();
   limiter.threshold.value=-7;limiter.knee.value=5;limiter.ratio.value=5;
   limiter.attack.value=.002;limiter.release.value=.14;
   master.connect(limiter);limiter.connect(bus.output);
   hotelMix=makeHotelMix(ctx,master,assets,()=>hotelTalk);
  }
  if(ctx.state!=='running')ctx.resume().catch(fail);
  environment()
 }
 function toggle(next){
  if(!Context)return;
  enabled=next;
  if(enabled){
   if(+level.value===0)level.value='62';
   try{awaken()}catch{fail();return}
   master.gain.setTargetAtTime(gain(),ctx.currentTime,.018)
  }else {
   reset();
   if(master)master.gain.setTargetAtTime(0,ctx.currentTime,.006)
  }
  ui()
 }
 function resume(){if(enabled)try{awaken()}catch{fail()}}
 function play(k,v,r=1,p=0,d=0){if(on())hotelMix.play(k,v,r*(.973+Math.random()*.054),p,d)}
 function sync(){
  if(!on())return;
  environment();hotelMix.film(action,speed,active)
 }
 button.onclick=()=>toggle(!enabled);
 level.oninput=()=>toggle(+level.value>0);
 listen(document,'visibilitychange',()=>{if(document.hidden)reset();else{resume();dirty=true}});
 listen(window,'pagehide',reset);
 onKey('keydown',e=>{if(e.code==='KeyM'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
  opted=true;toggle(!enabled)
 }});
 ui();if(!Context){button.disabled=level.disabled=true;fail()}
 return {sync,reset,resume,toggle,play,environment,
  dialogue(){return on()?{ctx,master,busy:hotelMix.busy()}:null},
  clearScene(){if(hotelMix)hotelMix.clearScene()},
  gesture(){if(on())hotelMix.gesture()},
  changeTempo(){if(hotelMix)hotelMix.changeTempo()},
  mouth(){return on()?hotelMix.mouth():0}
 }
})();

const compressBodies=makeLunaContact(bodySkins,isIris);
const tailMount=group(),plume=makeLunaTail(tailMount,{group,rgb,clamp,sm,mesh}),applyTap=makeLunaTap();
tailMount.visible=false;
const extras={tail:false,angle:false,remember:null,tap:-1,queued:false,touched:false,clock:0};
const tapButton=$('tapHand'),tailButton=$('tailBtn'),angleButton=$('anglePicker');
function setTail(on){
 if(party)return;
 extras.tail=!!on;
 for(const btn of [tailButton,$('tailChoice')])btn.setAttribute('aria-pressed',String(extras.tail));
 tailMount.visible=extras.tail&&G.strip>.64&&womanAnchor.visible;
 lastTime=-1;dirty=true;
}
tailButton.onclick=$('tailChoice').onclick=()=>setTail(!extras.tail);
function tailPose(k,isFilm,phase=0){
 tailMount.visible=extras.tail&&G.strip>.64&&womanAnchor.visible;
 if(!tailMount.visible)return;
 const walk=guest.rig.hip,amount=sm((G.strip-.64)/.16);
 tailMount.scale.setScalar(amount);
 // Track the centreline of the actual deformed surface, including recoil.
 const arr=skinF.mesh.geometry.attributes.position.array;
 const anchor=tailMount.position.set(0,0,0);
 for(const [offset,w] of tailAnchors){
  anchor.x+=arr[offset]*w;anchor.y+=arr[offset+1]*w;anchor.z+=arr[offset+2]*w
 }
 const rootOrientation=walk.getWorldQuaternion(tailMount.quaternion);
 rootOrientation.multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),pi/2));
 rootOrientation.slerp(new T.Quaternion(),k);
 const motion=isFilm?.15+(.19+.66*force)*sm(story.age/.24):Math.max(.15,G.walk*.47);
 const t=isFilm?extras.clock+time:story.t;
 plume.pose(t,sm(.41*G.kneel+.59*G.bend),motion,phase);
}
const tailAnchors=(()=>{
 const attr=skinF.mesh.geometry.attributes.restPos.array,candidates=[];
 for(let i=0;i<attr.length;i+=3){
  const r=Math.hypot((attr[i]-6.96)*.6,attr[i+1]-50.3,attr[i+2]);
  if(r<2.1)candidates.push([i,Math.exp(-2*r*r)])
 }
 const sum=candidates.reduce((a,[,w])=>a+w,0);
 return candidates.map(([i,w])=>[i,w/sum])
})();
function resetTap(){
 const wasTapping=extras.tap>=0;extras.tap=-1;extras.touched=false;extras.queued=false;
 if(wasTapping)portraitView.layout();
 tapButton.classList.remove('busy');tapButton.style.removeProperty('--done');
 hands[1].quaternion.copy(keepM[1]);
}
function triggerTap(){
 if(party)return;
 if(!['ready','film'].includes(story.stage)||extras.tap>=0||!panel.hidden||document.hidden)return;
 if(story.stage==='film'&&!running)return;
 extras.tap=0;extras.touched=false;portraitView.layout();
 tapButton.classList.add('busy');tapButton.disabled=true;dirty=true;
 sound.resume()
}
tapButton.onclick=triggerTap;
function stepTap(dt){
 const play=story.stage!=='film'||running;
 if(extras.tap>=0&&play&&dt>0){
  extras.tap+=dt;
  if(!extras.touched&&extras.tap>=strikeAt){
   extras.tap=strikeAt;extras.touched=true;
   sound.gesture()
  }
  tapButton.style.setProperty('--done',Math.min(100,100*extras.tap/strikeDuration)+'%');
  if(extras.tap>=strikeDuration){
   const queue=extras.queued;resetTap();if(queue&&story.stage==='ready')switchStage('begin')
  }
  dirty=true;lastTime=-1
 }
 tapButton.disabled=extras.tap>=0||!play
}
function animateControls(isFilm,phase,gap){
 hands[1].quaternion.copy(keepM[1]);
 if(isFilm)applyTap.brace(sm(posture.lean*1.7));
 if(extras.tap>=0&&(isFilm||story.stage==='ready'))applyTap(extras.tap,gap);
 lunaExpression(extras.tap<0?null:extras.tap-strikeAt);
 if(isFilm)tailPose(1,true,phase);

 if(isFilm&&isIris){ochmi.update(story.t+story.age)}
}
function showExtras(){
 const s=story.stage,preview=s==='preview',angle=preview||s==='waitMan'||s==='approachReady';
 const canTap=s==='ready'||s==='film';
 $('extras').hidden=!angle&&!canTap;
 tapButton.hidden=!canTap;
 $('joinBtn').hidden=!canTap;
 angleButton.hidden=!angle;
 $('previewBack').hidden=!preview;
 angleButton.setAttribute('aria-pressed',String(extras.angle));
 const label=extras.angle?(preview?'Zepředu':'Celek'):'Zezadu';
 if(angleButton.lastElementChild.textContent!==label)angleButton.lastElementChild.textContent=label;
}
function resetLook(){
 story.turn=0;story.tilt=0;story.zoom=1;story.snap=true;
}
function previewPose(){
 const rear=extras.angle;
 Object.assign(G,{x:rear?-9:-40,y:rear?0:floorY,z:rear?0:164,heading:rear?-pi/2:0,
  wave:0,walk:0,strip:1,kneel:+rear,bend:+rear,gaze:0,stride:0});
 resetLook()
}
$('previewOpen').onclick=()=>{
 if(story.stage!=='choice')return;
 extras.remember={...G};
 switchStage('preview');previewPose();
 angleButton.focus({preventScroll:true})
};
function closePreview(){
 if(story.stage!=='preview')return;
 Object.assign(G,extras.remember);extras.remember=null;
 resetLook();switchStage('choice')
}
$('previewBack').onclick=closePreview;
angleButton.onclick=()=>{
 extras.angle=!extras.angle;
 if(story.stage==='preview')previewPose();else resetLook();
 showExtras()
}
function adjustedCamera(eye,at,tight,fov){
 const preview=story.stage==='preview',rear=extras.angle;
 if(story.stage==='costume'){
  const z=story.zoom;
  if(focusItem===3){
   const zoom=story.zoom,r=355*zoom,turn=story.turn,alt=clamp(story.tilt,-.19,.44);
   at.set(P.x,38+74*sm((1-zoom)/.68),P.z);
   eye.copy(at).add(V(sin(turn)*r*cos(alt),sin(alt)*r+3,cos(turn)*r*cos(alt)));
   eye.z=Math.min(508,eye.z);eye.x=clamp(eye.x,-401,401);
   return 36+8*tight;
  }
  if(isSalome){
   const zoom=story.zoom,r=307*zoom;
   at.set(G.x,25+72*sm((1-zoom)/.635)-.76*sm((.33-zoom)/.1),G.z);
   eye.copy(at).add(V(sin(story.turn)*r*cos(story.tilt),sin(story.tilt)*r+4,cos(story.turn)*r*cos(story.tilt)));
   eye.z=Math.min(508,eye.z);eye.x=clamp(eye.x,-401,401);
   return 36+8*tight;
  }
  if(focusItem!==0){
   const cat=focusItem===1;
   at.set(cat?70:-212,cat?69+15*sm((1-z)/.51):81,-(cat?247:239));
   const distance=(cat?141:376)*(1+tight*.25)*clamp(z,.57,1.22);
   const angle=clamp(story.turn-(cat?.128:0),-.54,.55),up=clamp(story.tilt+(cat?.192:0),-.18,.29);
   eye.copy(at).add(V(sin(angle)*distance*cos(up),distance*sin(up),cos(angle)*distance*cos(up)));
   return cat?42+tight*12:38+tight*15;
  }
  const r=304*z,turn=story.turn,alt=clamp(story.tilt,-.12,.52);
  at.set(G.x,20+60*sm((1-z)/.68),G.z);
  eye.copy(at).add(V(sin(turn)*r*cos(alt),sin(alt)*r+6,cos(turn)*r*cos(alt)));
  eye.z=Math.min(506,eye.z);eye.x=clamp(eye.x,-401,401);
  return 36+8*tight
 }
 if(!preview&&!rear)return fov;
 if(!preview&&!['waitMan','approachReady'].includes(story.stage))return fov;
 const zoom=story.zoom;
 const offset=(rear?pi/2:0)+story.turn;
 const alt=clamp(story.tilt+(rear?.055:0),-.22,.78);
 const r=(rear?108:135)*zoom;
 at.set(rear?0:-40,rear?45:isIris?26:37,rear?0:165);
 eye.copy(at).add(V(sin(offset)*r*cos(alt),r*sin(alt),cos(offset)*r*cos(alt)));
 eye.y=Math.max(rear?4:-44,eye.y);
 return 35+17*tight
}
function scaleView(n){
 return story.stage==='costume'?clamp(n,isSalome&&focusItem===0?.178:.23,1.2):story.stage==='preview'||extras.angle?clamp(n,.43,1.92):clamp(n,.65,1.39)
}
onKey('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||!panel.hidden)return;
 if(e.code==='KeyF'&&!tapButton.hidden){e.preventDefault();triggerTap()}
 if(e.code==='KeyT'&&(!$('extras').hidden||story.stage==='choice')){e.preventDefault();setTail(!extras.tail)}
});

// The rig stays in its native Y-up frame. Its local +Z faces the ceiling.
function makeLunaPartner(){
 const root=group(),frame=group(root);
 root.name='LunaPartner';root.visible=false;
 frame.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V(0,0,-1),V(-1,0,0),V(0,1,0)));
 const skin=paint('#c48362','#854342','#f5b686','#f5996a');
 const nails=paint('#b36b56','#813e3c','#e19677');
 const umber=paint('#8a4238','#592735','#c66a52');
 const geo=bodySkins[0].geometry.clone(),actor=mesh(frame,geo,enamel(skin,1));
 actor.frustumCulled=false;
 const binding=bindActor(false,actor,maleBinding);
 const hip=group(frame),torso=group(frame),neck=V(),limbs=[];
 const rig={hip,torso,neck,limbs};

 const head=portrait(true);frame.add(head);
 for(const s of [-1,1]){
  const palm=hand(false,s);frame.add(palm);
  for(const p of palm.children)p.material=p.material===him?skin:nails;
  const foot=group(frame);
  // Individual toes extend from the ball of the foot along local +Z.
  for(const [u,w,len] of [[-3.39,1.43,3.54],[-.96,1.08,3.65],[1.01,1.02,3.26],[2.78,.93,2.77],[4.32,.82,2.18]]){
   const z=18.16-.17*u-.068*u*u;
   oval(foot,skin,[s*u,-3.94,z],[w,w*1.14,len],[.097,-.03*s,0]);
   oval(foot,nails,[s*u,-4.14+w*.95,z+.56*len],[w*.67,.13,len*.265],[.29,-.03*s,0]);
  }
  const mark=group(torso);
  oval(mark,umber,[0,0,0],[1.32,1.27,.45]);
  oval(mark,nails,[0,0,.35],[.55,.52,.36]);
  mark.position.set(s*9.63,39.1,14.75);
  mark.rotation.set(.035,s*.28,0);
  palm.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V(-.31*s,.9507,0),V(0,0,1),V(.9507,.31*s,0)));
  palm.rotateZ(.019);
  limbs.push({s,palm,foot,mark,h:V(),k:V(),a:V(),sh:V(),el:V(),wrist:V(),footQ:new T.Quaternion()});
  pool(root,-38,.33,42*s,30,35,.67);
  pool(root,-16,.62,56*s,49,22,.72);
  pool(root,70,.59,53*s,29,25,.68);
 }
 pool(root,-52,.32,0,62,47,.79);
 pool(root,-8,.32,0,97,48,.67);
 const pos=geo.attributes.position,rest=geo.attributes.upright,anchors=geo.attributes.anchors;
 const base={position:V(),rotation:{y:0},visible:true};
 const down=V(0,-1,0);
 // Measure the front of the kneeling actor in horizontal slices. The
 // compression follows his live posture even when timing or size changes.
 const front=new Float32Array(43),buf=new Float32Array(43);
 function measure(){
  front.fill(80);
  const a=bodySkins[0].geometry.attributes.position.array;
  for(let i=0;i<a.length;i+=3){
   const h=Math.round(a[i+1]);
   if(h>=0&&h<43&&Math.abs(a[i+2])<16&&a[i]<front[h])front[h]=a[i];
  }
  for(let i=1;i<42;i++)buf[i]=(front[i-1]+2*front[i]+front[i+1])*.25;
  buf[0]=buf[1];buf[42]=buf[41];
 }
 function compress(X,Y,Z){
  const u=clamp(Y,1,40),h=Math.floor(u),d=Math.abs(Z);
  const limit=buf[h]+(buf[h+1]-buf[h])*(u-h)-.78
      +.029*(d-11)*(d-11)+19*sm((d-19.2)/10)+1.08*sm(1-d/3);
  const extra=X-limit;
  return X-.5*(extra+Math.sqrt(extra*extra+4));
 }
 function pose({x=12,y=14,phase=0,t=0,hard=0,drive=0}={}){
  const cycle=tau*t/5.3,effort=clamp((y-11)/16),air=sin(2*cycle+.4),beat=sin(phase-.61)*hard;
  const sx=-35+.22*(x-12),sy=9.35+.24*air+.23*beat,lean=posture.lean;
  hip.position.set(0,-x,y);hip.rotation.x=-.075-.044*effort;
  torso.position.copy(hip.position);
  torso.rotation.x=Math.atan2(sy-y,x-sx);
  torso.scale.set(.94,Math.hypot(sy-y,x-sx)/47,.944+.008*air);
  neck.set(posture.lean*5.2,57-.12*(x-12)-1.4*posture.lean,10.85+.12*air+.22*effort);
  head.position.copy(neck);
  head.rotation.set(.105+.076*effort+.033*beat,-.138+.08*sin(cycle-.23)+.93*posture.lean,.026*sin(cycle+.17),'YXZ');
  head.userData.update((t+.81)%5.3,phase);
  for(const l of limbs){
   const {s,palm,h,k,a,sh,el,wrist,footQ,foot}=l;
   h.set(s*10,-x,y);
   k.set(s*(43.5+.54*beat-.9*effort),-31.8-.31*(x-12),24.3+2.4*effort+.55*beat);
   a.set(s*54,-69,5.03);
   footQ.setFromUnitVectors(down,a.clone().sub(k).normalize());
   footQ.multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),s*.61));
   // The near arm clears the shoulder that comes to rest beside him.
   const near=s<0?lean:0;
   l.mark.position.x=s*9.63+lean*5;
   sh.set(s*18.8+lean*4.75,-sx-5.3*near,sy-1.6*near);
   el.set(s*45.4+near*4,40+s*1.1-near*14,5.4+.12*air);
   wrist.set(s*56.1,17.4+s*1.1-near*8,2.95);
   palm.position.copy(wrist);
   foot.position.copy(a);foot.quaternion.copy(footQ);
  }
  binding.apply(rig,base,0,1);
  // Stay inside the compressed midline when the other man leans in.
  const attachX=compress(x+4,y+11.45,.42);
  return V(attachX,y+10,0)
 }
 // bindActor requests normals once per pose. Apply corrections immediately
 // before that pass on this independent geometry only.
 const rise=new Float32Array(pos.count);
 for(let i=0;i<pos.count;i++){
  rise[i]=.62*sm((rest.getZ(i)-5)/5)*sm((8-Math.abs(rest.getX(i)))/5)*sm((10-Math.abs(rest.getY(i)+4))/6);
 }
 geo.computeVertexNormals=function(){
  // Mattress compression and clearance for the inner knees.
  const p=pos.array,weights=anchors.array;
  for(let i=0;i<p.length;i+=3){
   let z=p[i],X=-p[i+1],Y=p[i+2];
   const flank=sm((X+33)/13)*sm((-X+1)/12)*(1-weights[i+2]);
   z*=1-flank*(.14+.14*sm((Y-8)/12));
   z+=posture.lean*sm((-X-8)/28)*(1-weights[i+2])*4.75*(1-sm((-X-47)/10));
   Y+=rise[i/3];
   if(X>2&&Math.abs(z)<30){
    const shift=X-compress(X,Y,z);
    X-=shift*sm((X-2)/6)*sm((30-Math.abs(z))/6);
   }
   if(Y<1.6)Y=1.6/(1+.625*(1.6-Y));
   p[i]=z;p[i+1]=-X;p[i+2]=Y;
  }
  updateLunaNormals(geo);
 };
 return {root,pose,measure,attachment:(x,y)=>compress(x+4,y+11.45,.42)}
}

// The third actor is only instantiated for the three-adult scene.
function setupTrio(){
 let on=false,actor=null;
 const join=$('joinBtn'),pick=$('trioChoice'),lens=$('hostCamera');
 const seated=()=>['ready','begin','film'].includes(story.stage);
 const live=()=>on&&seated();
 function transition(){
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
   $('passage').animate([{opacity:1},{opacity:.94,offset:.12},{opacity:0}],{duration:420,easing:'ease-out'})
 }
 function set(next,fade=true){
  if(on===next)return;
  on=next;
  root.classList.toggle('withGuest',on);
  for(const b of [join,pick])b.setAttribute('aria-pressed',String(on));
  join.title=on?'Pokračovat ve dvou (G)':'Přizvat druhého muže (G)';
  join.setAttribute('aria-label',join.title);
  join.querySelector('span').textContent=on?'Zpět ve dvou':'Přizvat';
  lens.hidden=!on;
  if(actor)actor.root.visible=live();
  if(story.stage==='film'){
   if(!on&&active===5){choose(0);view=target.slice()}
   else if(active<3){
    const prior=preset(active,!on);
    if(target.every((x,j)=>Math.abs(x-prior[j])<.001)){
     target=preset(active);view=target.slice()
    }
   }
  }
  if(seated()&&fade)transition();
  if(seated())portraitView.layout();
  lastTime=-1;dirty=true
 }
 function toggle(){
  if(party||!['choice','ready','film'].includes(story.stage)||!panel.hidden)return;
  set(!on)
 }
 join.title='Přizvat druhého muže (G)';join.setAttribute('aria-label',join.title);
 join.onclick=pick.onclick=toggle;
 onKey('keydown',e=>{
  if(e.code==='KeyG'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.repeat)toggle()
 });
 function pose(vars){
  if(!live()){if(actor)actor.root.visible=false;return null}
  if(!actor)actor=makeThirdActor();
  actor.root.visible=true;
  const {phase,hard,time:t,drive,gap}=vars;
  // A small phase lead keeps the two centres of mass from moving as one.
  const beat=.5-.5*cos(phase+.91-.23*hard);
  const effort=beat*(1-hard)+sm(beat)*hard;
  const press=sm(1-gap/14.75);
  const length=baseLength*tuning.guestLenPct/100,girth=tuning.guestGirthPct/100;
  const x=lerp(11.25,hipCenter.x+1.15-3.18*effort+.27*sin(phase),press);
  actor.measure();
  // Solve the lowest pelvis height that still keeps the moving end in
  // contact. The ceiling follows the partner above rather than the bed.
  const cs=cos(contactPose.y),sn=sin(contactPose.y);
  const external=y=>{
   const dx=actor.attachment(x,y)-hipCenter.x,dy=y+10-hipCenter.y;
   return pairCurve(cs*dx+sn*dy,cs*dy-sn*dx+1.65*girth).length
  };
  const top=hipCenter.y-10-(7.65-1.42*hard)-.42*(girth-1);
  let min=11.65,max=top;
  if(external(min)>length-2.85){
   for(let i=0;i<8;i++){
    const mid=.5*(min+max);
    if(external(mid)>length-2.85)min=mid;else max=mid
   }
   min=max
  }
  // With the shortest setting both bounds would otherwise follow the
  // same drop. Reduce the return stroke without changing its high point.
  const short=sm((baseLength-length)/(.30*baseLength));
  min=lerp(min,top,.405*short*sm(posture.drop/9.4));
  const y=lerp(12.05,lerp(min,top,effort),press);
  const base=actor.pose({x,y,phase,t,hard,drive});
  return {actor,base,effort,length,girth}
 }
 return {set,get on(){return on},get live(){return live()},pose,transition,clear:()=>set(false,false)}
}

function makeThirdActor(){
 const partner=makeLunaPartner();
 const lower=group(partner.root);
 const material=enamel(paint('#b97055','#713444','#e4a97e'),3);
 const second=membrane(lower,material,axial.length-1);
 const bag=sac.clone();
 bag.children[0].material=enamel(paint('#a95d46','#71313a','#d89a6c'),5);
 partner.root.add(bag);
 const anchor=V();
 for(const mat of [material,bag.children[0].material])mat.uniforms.pubisCenter.value=anchor;
 return {...partner,lower,second,bag,anchor}
}

// Work in the XY frame of the upper actor. At the entrance the two
// moving profiles meet along Y=0, sharing a single continuous rim.
function jointSurface(pair,vars,d,angle,drag){
 const {actor,base,effort,length,girth}=pair;
 const {phase,gap,hard}=vars;
 const {lower,second,anchor,bag}=actor;
 const cs=cos(angle),sn=sin(angle),h1=1.65*girthScale,h2=1.65*girth;
 const out=hipCenter.x,entry=hipCenter.y;
 const x0=base.x-out,y0=base.y-entry;
 const rx=cs*x0+sn*y0,ry=cs*y0-sn*x0;
 const arc=pairCurve(rx,ry+h2);
 // At rest the lower tip clears the closed surface. When the main
 // character approaches, progressively extend along the same curve.
 const inserted=length-arc.length;
 const depth=lerp(Math.min(-2.2,inserted),inserted,sm(1-gap/12));
 lower.position.set(out-depth*cs,entry-depth*sn,0);
 lower.rotation.z=angle;
 anchor.copy(base);
 const delta=length-baseLength;
 const localX=s=>s-delta*clamp((s-stretchStart)/(stretchEnd-stretchStart+delta));
 const transfer=sm(1-gap/5.65);
 let k=0;
 for(let i=0;i<axial.length;i++){
  const u=restAxial[i],x=axial[i],s=x-d;
  const l=u+delta*clamp((u-stretchStart)/(stretchEnd-stretchStart));
  const distance=l-depth;
  const [a,b,tx,ty]=arc.sample(distance);
  const open=sm((distance-1.6)/4.3);
  const height=h1*(1-.28*sm((u-18)/6));
  const expand=.035*effort;
  for(let j=0;j<=count;j++,k++){
   const v=ringSamples[j],z=v.z;
   const top=stem.p.getY(k);
   const upperContact=(1-sm((s-1.65)/3.3))*transfer;
   // Flatten just the two facing patches, keeping the outer contours.
   const shifted=top+height;
   const upper=shifted+Math.max(0,-shifted)*upperContact;
   stem.p.setY(k,upper);
   const r=radial(l,v,depth,u,girth);
   const bump=(1-sm((u-16)/8))*(.013*sin(v.theta*5+u*.44)+.023*sin(2*v.theta-u*.86));
   const cross=(r+bump)*v.y;
   let y=-h2+b+tx*cross;
   y-=Math.max(0,y)*(1-open);
   second.p.setXYZ(k,depth+a-ty*cross,y,(r+bump)*z*(1.021+expand));
   second.info.setXYZ(k,profileLayer(u,v),distance-v.edge,drag-.34*sin(phase+.87));
  }
 }
 stem.finish();second.finish();
 // Resample the two outer half-arcs, with a short, soft bridge on each
 // side. This replaces the single-profile inner rim but keeps its folds.
 k=0;
 for(let i=0;i<contour.length;i++){
  const [offset,width,height,tint,lock]=contour[i];
  const pull=sm((offset+10)/8);
  for(let j=0;j<=count;j++,k++){
   const v=ringSamples[j];
   const tilt=clamp((Math.abs(v.y)-.35)/.65);
   const sy=Math.sign(v.y)*tilt,sz=Math.sign(v.z)*Math.sqrt(Math.max(0,1-sy*sy));
   const up=sm((v.y+.35)/.70),shift=offset+v.edge;
   const above=radial(d+shift,v,d,profileX(d+shift));
   const lowerX=Math.max(.02,depth+shift);
   const below=radial(lowerX,v,depth,localX(lowerX),girth);
   const r=lerp(below,above,up)+width-2.22;
   const yy=lerp(-h2,h1,up)+r*sy,zz=sz*r*(1.021+.03*effort*(1-up));
   const baseY=wrap.p.getY(k)+pull*v.y*(1.5+.25*hard+.15*effort+.58*(girth-1));
   const baseZ=wrap.p.getZ(k)+pull*v.z*.22;
   const x=wrap.p.getX(k);
   // Remove the previous linear alignment before aligning to both sections.
   wrap.p.setXYZ(k,lerp(x,cs*shift-sn*yy,lock),lerp(baseY,sn*shift+cs*yy,lock),lerp(baseZ,zz,lock));
  }
 }
 wrap.finish();
 sac.position.x+=1.3+1.6*vars.p;sac.position.y+=1.05+1.05*vars.p;
 sac.scale.y*=.86;sac.scale.z*=.91;
 bag.position.copy(base).add(V(3.1+.34*sin(phase-.61),-.8+.42*effort,0));
 bag.rotation.z=-1.52+.08*sin(phase-.48);
 bag.scale.set(.84,.9,.88);
}

// Arc-length lookup for a gently curved centreline with a moving end point.
function pairCurve(rx,ry){
 const n=48,bx=Math.max(.5,rx),by=Math.min(-2.2,ry);
 const r=Math.hypot(bx,by),angle=Math.atan2(by,bx);
 const start=angle*.56,end=angle*1.25;
 const p=.35*r*cos(start),q=.35*r*sin(start);
 const u=bx-.34*r*cos(end),v=by-.34*r*sin(end);
 const at=t=>{
  const w=1-t;
  const x=3*w*w*t*p+3*w*t*t*u+t*t*t*bx;
  const y=3*w*w*t*q+3*w*t*t*v+t*t*t*by;
  const dx=w*w*p+2*w*t*(u-p)+t*t*(bx-u);
  const dy=w*w*q+2*w*t*(v-q)+t*t*(by-v);
  const inv=1/Math.hypot(dx,dy);
  return [x,y,dx*inv,dy*inv]
 };
 const distances=new Float32Array(n+1);
 let last=at(0);
 for(let i=1;i<=n;i++){
  const p=at(i/n);
  distances[i]=distances[i-1]+Math.hypot(p[0]-last[0],p[1]-last[1]);
  last=p
 }
 const length=distances[n];
 let i=1;
 return {length,sample(s){
  // Blend the internal tangent into the outer curve over a short arc.
  if(s<0){
   const turn=1.85,phi=start*(1-clamp(-s/turn));
   const a=turn/start*(sin(phi)-sin(start))+Math.min(0,s+turn);
   const b=turn/start*(cos(start)-cos(phi));
   return [a,b,cos(phi),sin(phi)]
  }
  if(s>=length)return [bx+(s-length)*last[2],by+(s-length)*last[3],last[2],last[3]];
  while(i<n&&distances[i]<s)i++;
  const f=(s-distances[i-1])/(distances[i]-distances[i-1]);
  return at((i-1+f)/n)
 }}
}

// Sagittal bend and hip travel are independent. Work from the live skin
// on every frame, so seeking, pausing and camera changes cannot add drift.
const posture=(()=>{
 const fg=bodySkins[1].geometry,mg=bodySkins[0].geometry;
 const attrs=fg.attributes,rest=attrs.restPos.array,w=attrs.anchors.array;
 const mrest=mg.attributes.restPos.array,mw=mg.attributes.anchors.array;
 const shadow=pool(fixedShadows,-49,.41,0,85,58,.65);
 const cheek=pool(fixedShadows,-70,.4,0,39,38,.68);
 shadow.visible=cheek.visible=false;
 const arms=keepF.map(([wrist,orientation],i)=>{
  const s=i?1:-1;
  return {s,origin:V(-55.6,47,17.4*s),hinge:V(-53.05,24,20.65*s),wrist,orientation,
   hand:femaleHands[i],w:V(),e:V(),a:V(),elbow:V(),bangle:V()}
 });
 let lean=0,drop=0,headDrop=0,dx=0,dz=0,chestDrop=0;
 const minus=V(),plus=V(),pt=V(),mid=V();
 const neutral=attrs.upright.array;
 const woman=[],man=[];
 for(let i=0;i<rest.length;i+=3){
  const x=rest[i],y=rest[i+1],z=rest[i+2];
  const arm=w[i+2],side=z>0?1:-1;
  const trunk=sm((-x-11)/38),neck=sm((neutral[i+1]-42)/12);
  const thigh=sm((y-6)/32);
  const slope=Math.max(0,1-((x+30)/20)**2)*sm((y-29)/7);
  const joint=sm((w[i]-14)/12);
  woman.push({i,leg:w[i+1],arm,side,trunk,neck,thigh,slope,joint})
 }
 for(let i=0;i<mrest.length;i+=3){
  const y=mrest[i+1],arm=mw[i+2];
  man.push({i,shift:sm((y-6)/33),hand:arm*sm((36-mw[i])/38)*(mrest[i+2]<0?1:0),leg:mw[i+1]})
 }
 const neighbours=Array.from({length:rest.length/3},()=>[]);
 const indices=fg.index.array;
 for(let j=0;j<indices.length;j+=3){
  for(let k=0;k<3;k++){
   const a=indices[j+k],b=indices[j+(k+1)%3];
   neighbours[a].push(b*3)
  }
 }
 const collar=[],outerChest=[],buf=new Float32Array(rest.length);
 for(let j=0;j<neighbours.length;j++){
  const h=neutral[j*3+1];
  const u=Math.abs(neutral[j*3]),d=neutral[j*3+2];
  const falloff=sm((u-9.8)/3.2)*sm((21-u)/4)*sm((h-30)/5)*sm((49-h)/6)*sm((d+1)/7);
  if(falloff>0&&neighbours[j].length)
   outerChest.push({i:j*3,list:neighbours[j],w:.73*falloff});
  if(h>35&&h<60&&neighbours[j].length)
   collar.push({i:j*3,list:neighbours[j],w:.54*sm((h-35)/8)*sm((60-h)/6)})
 }
 function relaxCollar(p,zone=collar,strength=lean,passes=4){
  for(let pass=0;pass<passes;pass++){
   for(const {i,list,w} of zone){
    let x=0,y=0,z=0;
    for(const j of list){x+=p[j];y+=p[j+1];z+=p[j+2]}
    const a=1/list.length,f=strength*w;
    buf[i]=lerp(p[i],x*a,f);buf[i+1]=lerp(p[i+1],y*a,f);buf[i+2]=lerp(p[i+2],z*a,f)
   }
   for(const {i} of zone){p[i]=buf[i];p[i+1]=buf[i+1];p[i+2]=buf[i+2]}
  }
 }
 function segment(from,to,start,end){
  const v=to.clone().sub(from),u=end.clone().sub(start);
  const q=new T.Quaternion().setFromUnitVectors(v.clone().normalize(),u.clone().normalize());
  const scale=u.length()/v.length()-1;
  v.normalize();
  return (p,target)=>{
   target.copy(p).sub(from);
   target.addScaledVector(v,target.dot(v)*scale).applyQuaternion(q).add(start)
  }
 }
 // A single orientation for the collar and both clavicles. Use the
 // original unposed neck rings instead of shearing the kneeling mesh.
 const shoulder=V(),up=V(),sideways=V(),front=V();
 let roll=0;
 function setFrame(){
  shoulder.set(-55.6+dx,47-chestDrop,dz);
  up.copy(lady.position).sub(shoulder).normalize();
  sideways.set(0,-sin(roll),cos(roll));
  sideways.addScaledVector(up,-up.dot(sideways)).normalize();
  front.crossVectors(sideways,up).normalize()
 }
 function poseArm(l,trio){
  const {s,origin,hinge,wrist,orientation,hand,a,e,w,bangle}=l;
  a.copy(shoulder).addScaledVector(sideways,17.4*s);
  // The palms slide forwards and inwards on the mattress. Elbows travel
  // outwards as the shoulders descend, so neither forearm flips at mid-travel.
  const reachTo=trio?(s<0?V(-89,2.65,-9.6):V(-88,2.65,33.5)):V(-90.5,2.65,14*s);
  w.copy(wrist).lerp(reachTo,lean);
  const axis=w.clone().sub(a),length=axis.length();axis.normalize();
  const outward=V(.25,-.61,s).normalize();
  outward.addScaledVector(axis,-axis.dot(outward)).normalize();
  const reach=clamp((length*length+25**2-28**2)/(2*length),0,length);
  const bend=Math.sqrt(Math.max(0,25**2-reach**2));
  e.copy(a).addScaledVector(axis,reach).addScaledVector(outward,bend);
  e.lerp(hinge,1-sm(lean*2.7));
  if(trio){
   const reach=sm((lean-.15)/.85);
   e.lerp(s<0?V(-70.4,21.7,-16.3):V(-61,4.38,41.25),reach);
  }
  e.y=Math.max(e.y,5.08);
  l.upper=segment(origin,hinge,a,e);
  l.fore=segment(hinge,wrist,e,w);
  l.fore(V(-69.9,6.42,20.94*s),bangle);
  hand.position.copy(w);
  hand.quaternion.copy(orientation).slerp(new T.Quaternion().setFromAxisAngle(V(0,1,0),-.55*s),lean);
  const sh=fixedShadows.children[s<0?2:1];sh.position.x=w.x;sh.position.z=w.z;
 }
 function apply(vars,film){
  const {breathe,lift,phase,hy,sway}=vars;
  const weight=film?1:0,guest=trio.live;
  lean=tuning.chestPct*.01*weight;
  drop=tuning.hipPct*.094*weight;
  headDrop=0;
  shadow.visible=cheek.visible=lean>.01;
  chest.quaternion.identity();
  if(!lean){
   for(const [j,l] of arms.entries()){
    if(film){l.hand.position.copy(l.wrist);l.hand.quaternion.copy(l.orientation)}
    const sh=fixedShadows.children[j?1:2];sh.position.x=-70;sh.position.z=21*l.s
   }
  }
  if(!lean&&!drop)return;
  // The chest rests on the bed in the two-person pose, or against the
  // supporting torso in the three-person pose. The head turns onto one cheek.
  const floor=guest?5.4:1.55;
  roll=guest?.266*lean:0;
  chestDrop=((isSalome?33.45:27.7)-floor+.26*breathe+.52*lift)*lean;
  dx=lean*(guest?7.4:7.7)*(1-.043*drop);
  dz=guest?lean*19.8:0;
  const faceY=(guest?12.42:10.45)+.23*sin(phase-.5);
  headDrop=(lady.position.y-faceY)*lean;
  if(lean){
   lady.position.y-=headDrop;
   lady.position.x=lerp(lady.position.x,(guest?-66.9:-69.4)-.34*drop+.24*sway,lean);
   lady.position.z=guest?lean*23.4:0;
   setFrame();
   for(const l of arms)poseArm(l,guest);
   const turn=new T.Quaternion().setFromEuler(new T.Euler(.075+.028*sin(phase),-.21+.038*sin(phase-.4),1.47+.042*breathe,'YXZ'));
   lady.quaternion.slerp(turn,lean);
   shadow.position.set(-49+dx,.41,dz);shadow.material.opacity=.85*lean;
   cheek.position.set(lady.position.x,.41,lady.position.z);cheek.material.opacity=.81*lean;
  }
  chest.position.add(V(dx,-chestDrop,dz));
  hips.position.y-=drop;
  const fa=attrs.position.array;
  // Rotate the waist cross-sections as the centreline bends. Knees remain
  // planted and spread slightly when the hips settle towards the ankles.
  const pitch=Math.atan((chestDrop-drop)/32);
  const sn=sin(roll),cs=cos(roll),flex=sm(lean/.63);
  const pivot=V(-50,47,0),outside=V(-50+dx,47-chestDrop,dz);
  chest.rotation.x=roll;
  chest.position.copy(outside).sub(pivot.applyQuaternion(chest.quaternion));
  for(const {i,side,arm,leg,trunk,neck,thigh,slope,joint} of woman){
   const x=fa[i],y=fa[i+1],z=fa[i+2];
   const a=pitch*slope,v=y-47;
   let X=x+trunk*dx-sin(a)*v;
   let Y=y-lerp(thigh*drop,chestDrop,trunk)+(cos(a)-1)*v+trunk*((cs-1)*v-sn*z);
   let Z=z+trunk*(dz+sn*v+(cs-1)*z);
   if(neck>0&&lean){
    const t=neck*flex,h=neutral[i+1]-47,u=neutral[i],d=neutral[i+2];
    X=lerp(X,shoulder.x+h*up.x+u*sideways.x+d*front.x,t);
    Y=lerp(Y,shoulder.y+h*up.y+u*sideways.y+d*front.y,t);
    Z=lerp(Z,shoulder.z+h*up.z+u*sideways.z+d*front.z,t)
   }
   if(leg>0&&drop){
    const shift=leg*drop*(1-thigh);
    X-=shift*.45;Z+=shift*side*.48
   }
   if(guest&&lean&&X< -19){
    // Soft support across the far side of the chest as the nearer
    // shoulder settles by the mattress. Leave the neck and arms free.
    const inset=sm((-X-19)/16)*sm((X+66)/12)*sm((24-Z)/17);
    const contact=lean*inset*sm((36-Y)/16);
    const limit=20.8-1.6*sm((Z-4)/13);
    const e=limit-Y;
    Y+=contact*.5*(e+Math.sqrt(e*e+3.4))
   }
   if(arm>0&&lean){
    const l=arms[side<0?0:1];
    pt.set(x,y,z);l.upper(pt,plus);l.fore(pt,minus);
    mid.copy(minus).lerp(plus,joint);
    X=lerp(X,mid.x,arm);Y=lerp(Y,mid.y,arm);Z=lerp(Z,mid.z,arm)
   }
   if(lean&&x<-30&&Y<2)Y=2/(1+.53*(2-Y));
   fa[i]=X;fa[i+1]=Y;fa[i+2]=Z
  }
  if(lean)relaxCollar(fa);
  attrs.position.needsUpdate=true;updateLunaNormals(fg);
  // Keep the kneeling actor, both hands and the skin contact patches at
  // the same height. The wrist over the lower back follows the spine.
  const offset=.37*(chestDrop-drop)+lean*(guest?1:1.75),ma=mg.attributes.position.array;
  for(const {i,shift,hand,leg} of man){
   ma[i+1]-=drop*shift+offset*hand;
   ma[i]+=hand*dx*.67+leg*drop*(1-shift)*.65;
   ma[i+2]+=hand*dz*.68
  }
  mg.attributes.position.needsUpdate=true;
  if(!lean)updateLunaNormals(mg);
  hands[0].position.y-=drop;
  hands[1].position.add(V(.67*dx,-drop-offset,.68*dz));
  pelvis.position.y-=drop;gent.position.y-=drop;
 }
 function accessories(){
  if(!lean)return;
  const chain=guest.rig.gems;
  chain.position.sub(chest.position).applyQuaternion(chest.quaternion).add(chest.position);
  chain.quaternion.premultiply(chest.quaternion);
  for(const {s,jewel} of guest.rig.limbs){
   const l=arms[s<0?0:1];
   jewel.position.copy(l.bangle);
   jewel.quaternion.setFromUnitVectors(V(0,0,1),pt.subVectors(l.w,l.e).normalize())
  }
 }
 return {apply,accessories,softenSide:(p,k)=>relaxCollar(p,outerChest,1-k,8),get lean(){return lean},get drop(){return drop},get headDrop(){return headDrop}}
})();

const story={stage:'indoor',t:0,age:0,manual:true,auto:[],turn:0,tilt:0,zoom:1,open:0,closed:false,entry:false};
const P={x:8,z:394,y:floorY,heading:pi,stride:0,walk:0,strip:0,kneel:0,reach:0,ring:0};
const G={x:96,z:439,y:floorY,heading:0,stride:0,walk:0,strip:0,kneel:0,bend:0,wave:0,gaze:0};

const {makeMan,makeWoman}=dressActors({group,paint,embroidery,surface,mesh,strand,sm,oval,sphere,interval,lerp,
 flat,box,clamp,scene,gold,ink,him,isIris,isSalome,story,style:()=>ksStyle});
const manAnchor=group(walking),womanAnchor=group(walking);
const maleNeck=group(manAnchor),femaleNeck=group(womanAnchor);
maleNeck.userData=gent.userData;femaleNeck.userData=lady.userData;
const hero=makeMan(manAnchor,maleNeck),guest=makeWoman(womanAnchor,femaleNeck);
// The open-eye meshes were attached by makeWoman after the portrait layer was initialised.
lady.traverse(part=>part.layers.enable(1));
const floorShadows=[pool(walking,0,0,0,82,58,.81),pool(walking,0,0,0,74,54,.85)];
const handShadow=pool(walking,-67,.4,0,69,76,.56);
const clothes=[];
for(const [x,z,c] of [[-52,188,'#902343'],[104,197,'#e1dddf']]){
 const obj=place(group(walking),x,floorY+.8,z),m=paint(c,x<0?'#301127':'#96859a',x<0?'#e05a61':'#fffcf7');
 pool(obj,0,-.3,1,86,52,.65);
 for(let i=0;i<6;i++)oval(obj,m,[8*sin(i*2),1+i*.71,8*cos(i*2)],[22-i*1.6,2.4,8+i*.49],[.06,i*.78,.06]);
 clothes.push(obj)
}

const fitIrisPose=isIris&&(()=>{
 const geo=bodySkins[1].geometry,rest=geo.attributes.restPos.array;
 const body=geo.attributes.position,arr=body.array;
 const factors=new Float32Array(rest.length);
 for(let i=0;i<rest.length;i+=3){
  const front=sm((-rest[i]-14)/24),calf=sm((27-rest[i+1])/19)*sm((rest[i]+19)/16);
  factors[i]=1-.114*front-.105*calf;
  factors[i+1]=1-.092*front;
  factors[i+2]=1-.157*front-.094*calf;
 }
 const pivot=V(-50,27.7,0),point=V();
 function fit(v){
  v.set(-10+(v.x+10)*.886,v.y*.908,v.z*.843)
 }
 return ()=>{
  for(let i=0;i<rest.length;i+=3){
   arr[i]=-10+(arr[i]+10)*factors[i];arr[i+1]*=factors[i+1];arr[i+2]*=factors[i+2]
  }
  body.needsUpdate=true;updateLunaNormals(geo);
  fit(lady.position);
  for(const [j,obj] of femaleHands.entries()){
   fit(obj.position);
   const sh=fixedShadows.children[j?1:2];sh.position.x=obj.position.x;sh.position.z=obj.position.z
  }
  point.copy(pivot).applyQuaternion(chest.quaternion).add(chest.position);fit(point);
  chest.scale.set(.886,.908,.843);
  chest.position.copy(point).sub(posV.copy(pivot).multiply(chest.scale).applyQuaternion(chest.quaternion))
 }
})();
const guestHeight=149,restHeight=89.3+66.1+12.8;
const petite=guestHeight/restHeight;
const targetRoom=suite;
function selectSuite(i){

 const part=lady.children[0];
 part.scale.set(i===1?1.03:i===2?.935:1,1.02,1);
 if(i){
  const tone=i===1?paint('#2c1f3a','#130d23','#524467'):paint('#a45426','#691f26','#e79942');
  for(const o of part.children)if(o.material===hair)o.material=tone;
 }

 ksLook.value=isSalome?(ksStyle?2:1):0;
 for(const detail of chest.children)detail.visible=!isSalome;
 chest.scale.setScalar(1);hips.scale.setScalar(1);
 for(const [key,value] of ksOriginalTone)outer.uniforms[key].value=isSalome?bodySkins[1].material.uniforms[key].value:value;

 bodySkins[1].material.uniforms.softShape.value=isIris?1:0;
 const size=isSalome?ksProfile.height/(restHeight+2.16):isIris?petite:1;
 womanAnchor.scale.set(isSalome?size*.934:isIris?size*.885:1,size,isSalome?size*.911:isIris?size*.902:1);
 lady.scale.setScalar(size);for(const hand of femaleHands)hand.scale.setScalar(isIris?size*.929:isSalome?size*.96:1);
 for(const child of clothes[0].children)if(child.geometry===sphere)child.material=isIris?darkGown:oldGown;
 $('roomLabel').textContent='Maison Sélène · '+(isSalome?'09 · Salomé':isIris?'08 · Iris':'07 · Léa');
 root.classList.toggle('iris',isIris);
 root.classList.toggle('salome',isSalome);
 syncKsView();
}
const oldGown=clothes[0].children.find(o=>o.geometry===sphere).material;
const darkGown=paint('#23182e','#100a1c','#493854','#927694');
let ksStyle=0;
const ksBar=Array.from(root.querySelectorAll('#detailsBar button'));
const savedTabs=ksBar.map(o=>o.textContent);
function syncKsView(){

 ksBar.forEach((b,i)=>b.textContent=isSalome?['Salomé','Černá','Krajka','Luc'][i]:savedTabs[i]);
 $('detailsBar').setAttribute('aria-label',isSalome?ksLabel:'Prohlídka pokoje');
 $('lookIris').title=isSalome?ksLabel:'Kostým a pokoj';
}
function ksPreview(i){
 inspectItem(0);
 if(!i){story.zoom=innerWidth<580?.249:.195;story.turn=.021;story.tilt=-.024;return}
 ksStyle=i-1;ksLook.value=i;
 story.zoom=.907;story.turn=.083;
 ksBar.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
}

let viewing=null,focusItem=0;
function inspectItem(i){
 focusItem=i;manAnchor.userData.portrait=i===3;resetLook();
 if(isSalome)$('location').textContent=i===3?'09 · Luc':ksLabel;
 if(viewing){
  Object.assign(P,viewing.man);
  if(i===3){Object.assign(P,{x:-27,z:182,heading:.095,walk:0,ring:0,stride:0});story.zoom=.68}
 }
 ksBar.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
}
ksBar.forEach((b,j)=>b.onclick=()=>isSalome&&j<3?ksPreview(j):inspectItem(j));
function toggleOutfit(){
 if(story.stage==='costume'){
  Object.assign(G,viewing.guest);Object.assign(P,viewing.man);focusItem=0;manAnchor.userData.portrait=false;
  Object.assign(story,viewing.camera,{stage:'indoor',age:4,snap:true,entry:false});
  viewing=null;refreshHud();return
 }
 if(!(isIris||isSalome)||story.stage!=='indoor'||story.entry)return;
 viewing={guest:{...G},man:{...P},camera:{turn:story.turn,tilt:story.tilt,zoom:story.zoom}};
 switchStage('costume');inspectItem(0);
 Object.assign(G,{x:-40,z:182,heading:.08,walk:0,wave:0,strip:0,bend:0,gaze:0,stride:0});
 resetLook()
}
$('lookIris').onclick=toggleOutfit;

const hold=new Set(),stick={x:0,z:0};
const isFree=()=>story.stage==='indoor';
const sequence={woman:7.8,undress:5.25,approach:3.44,begin:1.55};
const goals={waitMan:'Svléknout se',approachReady:'Přistoupit k ní',ready:'Začít'};
const atBed=()=>Math.hypot(P.x+38,P.z-183)<210&&P.z>128;
const goHome=$('returnRoom'),audioButton=$('sound'),full=$('fs');
$('tools').prepend(audioButton);$('tools').append(full);
function clearWalk(){hold.clear();stick.x=stick.z=0;$('controller').firstElementChild.style.transform='';story.auto=[]}
const gamePlay=(name,volume,rate=1,pan=0,delay=0)=>sound.play(name,volume,rate,pan,delay);
function switchStage(name){

 if(story.stage!==name)resetTap();
 extras.angle=false;
 story.stage=name;story.age=0;story.auto=[];story.from={x:P.x,z:P.z,h:P.heading};story.gfrom={x:G.x,z:G.z,h:G.heading};
 if(!isFree())clearWalk();
 if(!isFree()||name==='indoor'){story.turn=0;story.tilt=0;story.zoom=1}
 story.yawOffset=0;
 $('choice').hidden=name!=='choice';
 if(name==='choice')$('backChoice').focus({preventScroll:true});
 if(name==='ready'&&trio.on)trio.transition();
 if(name==='film'){startFilm();hotelTalk.cue('film',targetRoom)}
 if(name==='woman')hotelTalk.stop();
 if(name==='woman'||name==='undress'){gamePlay('silk',.14,.91,-.13,.14)}

 if(name==='indoor'){story.closed=true;story.entry=true;gamePlay('close',.275,1,.26,.22)}
 refreshHud()
}
function startFilm(){
 extras.clock=story.t;
 resetJoints();for(const n of bodySkins)n.material.uniforms.wear.value.set(1,1);
 fold.visible=true;fold.scale.setScalar(1);floorShadows.forEach(o=>o.visible=true);
 walking.visible=false;fixedShadows.visible=true;
 for(const p of original)p.visible=true;
 root.classList.remove('walking');
 root.focus({preventScroll:true});
 $('toggle').after(audioButton);root.querySelector('footer').append(full);
 running=true;time=0;lastTime=-1;dirty=true;
 force=rhythmControl.mode===2?1:0;
 view=preset(0);choose(0);mark();resize();portraitView.layout();show();sound.clearScene();sound.resume()
}
function leaveFilm(){
 hotelTalk.stop();
 trio.clear();
 clearWalk();sound.clearScene();togglePanel(false);rhythmControl.reset();floorShadows.forEach(n=>n.visible=true);root.classList.add('walking');$('inset').hidden=true;
 $('tools').prepend(audioButton);$('tools').append(full);
 for(const p of original)p.visible=false;
 walking.visible=true;fixedShadows.visible=false;
 if(!party)Object.assign(P,{x:79,z:228,y:floorY,heading:-1.67,strip:0,kneel:0,reach:0,ring:0,walk:0});
 Object.assign(G,{x:-40,z:182,y:floorY,heading:.55,strip:0,kneel:0,bend:0,walk:0});
 Object.assign(story,{open:1,turn:0,tilt:0,closed:true,entry:false});running=true;resize();switchStage('indoor');story.age=3;story.entry=false;
 skinReaction.value.set(0,0,0);hips.visible=false;story.snap=true;
}
goHome.onclick=()=>party?party.stop():leaveFilm();

function refreshHud(){
 showExtras();
 const s=story.stage,free=isFree(),walk=free&&story.auto.length>0;
 const ready=s!=='indoor'||atBed();
 $('location').textContent=isSalome?(s==='costume'?(focusItem===3?'09 · Luc':ksLabel):'09 · Salomé'):isIris?'08 · Iris':'07 · Léa';
 const look=$('lookIris');look.hidden=!(isIris||isSalome)||!(s==='costume'||s==='indoor'&&!story.entry&&!walk);
 if(look.getAttribute('aria-pressed')!==String(s==='costume')){
  look.setAttribute('aria-pressed',String(s==='costume'));
  look.lastElementChild.textContent=s==='costume'?'Zpět do pokoje':isSalome?'Postava a oblečení':'Kostým a pokoj'
 }
 $('action').hidden=!(free||goals[s])||walk||s==='indoor'&&story.entry;
 $('action').classList.toggle('ready',ready);
 const text=s==='indoor'?(ready?'Vybrat polohu':'Dojít k posteli'):goals[s]||'';
 if($('goalText').textContent!==text)$('goalText').textContent=text;
 $('walkHint').hidden=!free;$('controller').hidden=!free;
 $('lookHint').hidden=!free&&!(s in goals);$('phaseHint').hidden=!walk;
 $('phaseHint').textContent=walk?'Zastavit':'';

 $('detailsBar').hidden=s!=='costume';
 if(s==='costume')$('lookHint').hidden=true;

}
function walkable(x,z){
 if(z>500||z< -263||Math.abs(x)>421)return false;
 if(z<552&&z>389&&x< -43&&x> -102&&story.open>.15)return false;

 if(roomBlocks.some(([x1,x2,z1,z2])=>x>x1-23&&x<x2+23&&z>z1-23&&z<z2+23))return false;
 if(story.stage==='indoor'&&Math.hypot(x-G.x,z-G.z)<56)return false;
 return true
}
// The assisted walk uses the same obstacles as the keyboard and joystick.
function pathTo(x,z){
 const dx=16,base={x:P.x,z:P.z,cost:0,i:0,j:0},list=[base],seen=new Set(['0:0']);
 let end=base;
 for(let a=0;a<17000&&list.length;a++){
  let k=0;for(let i=1;i<list.length;i++)if(list[i].score<list[k].score)k=i;
  const n=list.splice(k,1)[0],d=Math.hypot(n.x-x,n.z-z);
  if(d<Math.hypot(end.x-x,end.z-z))end=n;
  if(d<17)break;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const key=(n.i+i)+':'+(n.j+j);if(seen.has(key))continue;
   const xx=n.x+i*dx,zz=n.z+j*dx;
   if(!walkable(xx,zz))continue;
   seen.add(key);const cost=n.cost+dx*Math.hypot(i,j);
   list.push({i:n.i+i,j:n.j+j,x:xx,z:zz,cost,prev:n,score:cost+1.1*Math.hypot(x-xx,z-zz)})
  }
 }
 const path=[];
 for(let n=end;n.prev;n=n.prev)path.push(n);
 story.auto=path.reverse();story.turn=0;story.tilt=0;
}
function advance(){
 if(party)return;
 if(story.stage==='film')return;
 enableSound();
 if(story.auto.length){story.auto=[];return}
 const s=story.stage;

 if(s==='costume')toggleOutfit();

 else if(s==='indoor'&&!story.entry){if(atBed())switchStage('choice');else pathTo(69,234)}
 else if(s==='choice')switchStage('woman');
 else if(s==='waitMan')switchStage('undress');
 else if(s==='approachReady')switchStage('approach');
 else if(s==='ready'){if(extras.tap>=0)extras.queued=true;else switchStage('begin')}
 else if(s==='preview')closePreview()
}
$('action').onclick=$('confirm').onclick=$('phaseHint').onclick=advance;
function cancelChoice(){trio.clear();story.stage='indoor';extras.angle=false;story.age=4;story.entry=false;$('choice').hidden=true;refreshHud()}
$('backChoice').onclick=cancelChoice;
let opted=false;
function enableSound(){if(!opted){opted=true;sound.toggle(true)}else sound.resume()}
audioButton.addEventListener('click',()=>opted=true);
onKey('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 const key=e.code;
 if(party?.blocked)return;
 if(story.stage==='film')return;
 if(key==='KeyE'){e.preventDefault();if(!e.repeat)advance();return}
 if(!isFree())return;
 if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(key)){
  e.preventDefault();if(e.repeat)return;enableSound();hold.add(key);story.auto=[]
 }
});
onKey('keyup',e=>hold.delete(e.code));listen(window,'blur',clearWalk);
const pad=$('controller');
function moveStick(e){
 const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,z=e.clientY-r.top-r.height/2;
 const norm=Math.max(26,Math.hypot(x,z));stick.x=x/norm;stick.z=z/norm;
 pad.firstElementChild.style.transform='translate('+stick.x*29+'px,'+stick.z*29+'px)';
}
pad.onpointerdown=e=>{enableSound();story.auto=[];pad.setPointerCapture(e.pointerId);moveStick(e)};
pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))moveStick(e)};
pad.onlostpointercapture=()=>{stick.x=stick.z=0;pad.firstElementChild.style.transform=''};
canvas.addEventListener('dblclick',()=>{story.turn=story.tilt=0;story.zoom=1});
function gameDrag(x,y){
 story.turn-=x*4.2;story.tilt=clamp(story.tilt+y*1.88,-.25,.84)
}
function updateFree(dt){
 const key=(a,b)=>hold.has(a)||hold.has(b)?1:0;
 let h=stick.x+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),v=stick.z+key('KeyS','ArrowDown')-key('KeyW','ArrowUp');
 let dx=h*cos(story.turn)+v*sin(story.turn),dz=v*cos(story.turn)-h*sin(story.turn);
 const norm=Math.max(1,Math.hypot(h,v)),speed=(key('ShiftLeft','ShiftRight')?278:165)*dt;
 if(story.auto.length){
  let remain=speed;
  while(story.auto.length&&remain>0){
   const goal=story.auto[0],x=goal.x-P.x,z=goal.z-P.z,d=Math.hypot(x,z),k=Math.min(1,remain/(d||1));
   if(!walkable(P.x+x*k,P.z+z*k)){story.auto=[];break}
   P.x+=x*k;P.z+=z*k;remain-=d;if(k===1)story.auto.shift()
  }
 }else{
  dx*=speed/norm;dz*=speed/norm;
  if(walkable(P.x+dx,P.z))P.x+=dx;
  if(walkable(P.x,P.z+dz))P.z+=dz
 }

 if(story.stage==='indoor'){
  if(story.entry){
   const a=interval(story.age,0,2.58);
   G.x=96-136*a+60*sin(pi*a);G.z=439-257*a;
   G.heading=radian(-2.87,.52,interval(a,.83,1));
   if(a===1)story.entry=false
  }
  if(!story.entry){
   const a=Math.atan2(P.x-G.x,P.z-G.z);G.heading=radian(G.heading,a,1-Math.exp(-4*dt))
  }
  story.open=1-interval(story.age,.08,1.02)
 }
}

function act(){
 const u=story.age,s=story.stage,from=story.from,f=story.gfrom,E=(a,b)=>interval(u,a,b);
 if(s==='woman'){
  P.x=lerp(from.x,87,E(0,1.29));P.z=lerp(from.z,178,E(0,1.29));P.heading=radian(from.h,-1.47,E(0,1.22));
  G.x=lerp(f.x,-47,E(0,.89))+38*E(4.44,6.21);
  G.z=lerp(f.z,164,E(0,.9))-25*E(4.21,4.93)-48*E(4.96,5.63)-91*E(5.58,6.64);
  G.heading=radian(f.h,.45,E(0,1))-3.52*E(3.96,4.96)+1.5*E(5.52,6.56);
  G.strip=clamp((u-.68)/3.78);G.y=floorY+55*E(5.03,5.61);G.kneel=E(5.34,6.57);G.bend=E(6.18,7.64);
  if(u>=sequence.woman)switchStage('waitMan')
 }else if(s==='undress'){
  P.heading=-1.47+1.03*E(0,.71)-1.04*E(4.4,5.25);
  P.strip=clamp((u-.28)/4.77);
  if(u>=sequence.undress)switchStage('approachReady')
 }else if(s==='approach'){
  P.x=87-36*E(.21,2.51);P.z=178-39*E(.14,.66)-48*E(.77,1.42)-91*E(1.38,2.49);
  P.heading=-1.48-1.42*E(0,.53)+1.33*E(1.59,2.57);
  P.y=floorY+55*E(.82,1.4);P.kneel=E(1.14,2.47);P.reach=.97*E(2.21,3.42);
  if(u>=sequence.approach)switchStage('ready')
 }else if(s==='begin'){
  P.x=51-16*E(.04,1.49);P.reach=.97+.03*E(0,1.3);
  $('passage').style.opacity=0;
  if(u>=sequence.begin)switchStage('film')
 }
 if(sequence[s]){
  const cues={woman:[[1.23,'silk'],[2.62,'silk'],[3.68,'silk'],[5.72,'pad'],[7.06,'silk']],undress:[[1.26,'silk'],[2.15,'silk'],[3.73,'silk'],[4.3,'step']],approach:[[1.26,'pad'],[2.04,'silk']],begin:[[.2,'silk']]}[s]||[];
  for(const [tm,k] of cues)if(u>=tm&&u-story.dt<tm)gamePlay(k,k==='step'?.094:k==='silk'?.15:.19,k==='silk'?.95:.97)
 }
}
// The same contact geometry is used on both sides of the last interaction.
function bedPose(){
 const s=story.stage,approaching=s==='approach',seated=s==='ready'||s==='begin';
 const q=s==='begin'?interval(story.age,.08,1.42):0;
 const kF=interval(G.bend,.14,.97),kM=interval(P.reach,.02,.95);
 const gap=14.75*(1-q);
 fixedShadows.visible=kF>0;
 fixedShadows.children.forEach((v,i)=>{v.material.opacity=(i===0?.37:.81)*(i>=5?kM:kF)});
 floorShadows[0].visible=kM<.93;floorShadows[1].visible=kF<.93;

 if(kF>0||kM>0){
  resetJoints();
  force=rhythmControl.mode===2?1:0;
  animate(0,gap);
  if(!seated){
   palmCenter.set(150,160,0);pubisCenter.set(160,130,0);
   lady.rotation.y+=.078*sin(story.t*1.62);lady.rotation.x+=.04*cos(story.t*1.47);
   lady.userData.update(.1+.08*sin(story.t*2),.12,.42+.36*sin(story.t*2.35),.08,.04)
  }
 }else{
  hipCenter.set(-800,1000,0);pubisCenter.set(800,1000,0);palmCenter.set(-850,1000,0);
 }
 skinF.apply(guest.rig,womanAnchor,kF,G.strip);
 skinM.apply(hero.rig,manAnchor,kM,P.strip);
 rigParts(true,guest.rig,womanAnchor,G,kF);
 rigParts(false,hero.rig,manAnchor,P,kM);
 attachFemale(G,kF,q,gap);
 attachMale(P,kM);
 tailPose(kF,false);
 if(s==='preview'||!manAnchor.visible)floorShadows[0].visible=false;
 if(s==='costume'&&focusItem===3)floorShadows[1].visible=false;
 if(isIris){ochmi.update(story.t)}

}
const camAim=V(),camPos=V();
function follow(dt){
 const s=story.stage,age=story.age,ratio=innerWidth/innerHeight,tight=clamp((1.22-ratio)/.82);
 let fov=52+tight*12;
 let orbit=story.turn,alt=story.tilt;
 let eye=V(),at=V();
 if(isFree()){
  const off=-42*(1-tight*.66);
  let gap=250*story.zoom;
  // Limit the boom to the interior walls.
   if(cos(orbit)>.001)gap=Math.min(gap,Math.max(1,(502-P.z)/cos(orbit)));
   if(cos(orbit)<-.001)gap=Math.min(gap,(-277-P.z)/cos(orbit));
   if(sin(orbit)>.001)gap=Math.min(gap,(424-P.x)/sin(orbit));
   if(sin(orbit)<-.001)gap=Math.min(gap,(-424-P.x)/sin(orbit));

  gap=Math.max(2,gap);
  const side=off*interval(gap,72,200);
  const above=sin(alt)*gap;
  const horizontal=cos(alt)*gap;
  const lift=interval(gap,46,137);
  eye.set(P.x+sin(orbit)*horizontal+cos(orbit)*side,clamp(125+above,8,216),P.z+cos(orbit)*horizontal-sin(orbit)*side);
  eye.z=Math.min(eye.z,Math.max(502,P.z+2));eye.x=clamp(eye.x,-422,422);
  at.set(P.x+side*.35-sin(orbit)*191,lerp(92,38,lift)-sin(alt)*108,P.z-side*.35*sin(orbit)-cos(orbit)*191);
  if(s==='indoor'&&P.z<300&&Math.abs(orbit)<.2&&P.z>110){
   const b=interval(300-P.z,0,95)*(1-tight*.29);
   eye.y+=16*b;
   if(tight>.09&&story.stage==='indoor'){
    const a=interval(338-P.z,0,85)*tight;
    at.x=lerp(at.x,(G.x+P.x)*.5,a);eye.x=lerp(eye.x,(G.x+P.x)*.5,a);
    eye.z=lerp(eye.z,504,a);at.z=lerp(at.z,126,a);
    fov+=7*a
   }
  }
 }else{
  const side=interval(age,0,1.4);
  let cx=4,cy=43,cz=98,r=324,a=.09;
  if(s==='choice'){cx=18;cz=132;r=293}
  else if(s==='woman'){
   const k=interval(age,4.32,7.77);cx=lerp(-8,-4,k);cz=lerp(151,57,k);cy=lerp(43,38,k);r=lerp(277,332,k);a=lerp(-.05,.097,k)
  }else if(s==='waitMan'||s==='undress'){
   const k=s==='waitMan'?0:interval(age,0,1.48)*(1-interval(age,4,5.25));cx=5+k*58;cz=66+68*k;r=331-58*k;a=.14+.26*k
  }else if(s==='approachReady'||s==='approach'){
   const k=s==='approachReady'?0:interval(age,.14,3.02);cx=6-14*k;cz=66-66*k;cy=43+11*k;r=334-34*k;a=.13-.074*k
  }else if(s==='ready'||s==='begin'){
   const k=s==='ready'?0:interval(age,0,1.49);cx=-7+7*k;cy=54+5*k;cz=0;r=300+9*k;a=trio.on?.36+.055*k:.056-.116*k
  }
  if(s==='woman')cy+=38*interval(age,4.52,5.51)*(1-interval(age,5.74,6.74));
  if(s==='approach')cy+=40*interval(age,.34,1.35)*(1-interval(age,1.51,2.52));
  if(s==='undress')cy+=18*interval(age,.54,1.67)*(1-interval(age,1.95,2.98));
  fov=42+tight*21;
  at.set(cx,cy,cz);
  const orbitable=s in goals;
  if(orbitable){a+=orbit;r*=story.zoom}else alt=0;
  let lift=lerp(69,39,interval(117-cz,10,120))+sin(alt)*r;
  const adjust=1+.39*tight;
  eye.set(clamp(cx+sin(a)*r*adjust,-408,408),clamp(cy+lift,12,201),clamp(cz+cos(a)*r*adjust,-265,504));
  if(s==='begin'){const u=interval(age,0,1.55);fov=lerp(fov,33,u)}
 }

 fov=adjustedCamera(eye,at,tight,fov);
 const coef=story.snap?1:1-Math.exp(-dt*(isFree()?10:6.1));story.snap=false;
 if(s==='begin'){
  const k=interval(age,.42,1.52),r=Math.max(innerHeight<510?336:308,365/Math.max(.877,ratio));
  const [yaw,pitch,zoom,x,y,z]=preset(0),d=r/zoom;
  eye.lerp(V(x+d*sin(yaw)*cos(pitch),y+d*sin(pitch),z+d*cos(yaw)*cos(pitch)),k);
  at.lerp(V(x,y,z),k);
 }
 camPos.lerp(eye,coef);camAim.lerp(at,coef);
 walkCamera.position.copy(camPos);walkCamera.lookAt(camAim);walkCamera.aspect=ratio;
 walkCamera.fov=lerp(walkCamera.fov,fov,coef);walkCamera.updateProjectionMatrix();walkCamera.updateMatrixWorld();
 manAnchor.visible=s==='costume'?focusItem===3:s!=='preview'&&camPos.distanceTo(V(P.x,P.y+145,P.z))>(tight>.6&&isIris&&s==='indoor'?116:58);
}
// Alternate planted feet as weight moves from the floor to the mattress.
function placeStep(o,left,t,foot,clearance){
 if(t<0||t>1.38)return 0;
 const mix=interval(t,0,.19)*(1-interval(t,1.0,1.38));
 const lead=left<0,local=lead?t:t-.47;
 const lift=interval(local,.015,.305),shift=interval(local,.16,.58);
 const z=lerp(lead?143:151,lead?94:79,shift);
 const offset=clamp(o.z-z,-39,41);
 const y=floorY+55*lift-o.y+clearance+8.8*sin(pi*lift);
 foot.lerp(V(left*11,Math.max(clearance-14,y),offset),mix);
 return mix
}

function puppet(o,anchor,model,old,dt,index){
 const dx=o.x-old.x,dz=o.z-old.z,d=Math.hypot(dx,dz),walkingSpeed=d/Math.max(.001,dt);
 if(!index&&isFree()&&d>.01)o.heading=radian(o.heading,Math.atan2(dx,dz),1-Math.exp(-16*dt));
 const phase=o.stride;
 o.stride+=d*pi/65;
 o.walk=lerp(o.walk,clamp(walkingSpeed/115),1-Math.exp(-12*dt));
 if(Math.floor((o.stride+1.4)/pi)>Math.floor((phase+1.4)/pi)&&o.kneel<.26){
  const paved=o.z>546;
  gamePlay(paved?'paving':'step',(paved?.265:.195)*(index?.76:1),index?1.07:1,index?-.22:.08);
 }
 anchor.position.set(o.x,o.y,o.z);anchor.rotation.y=o.heading;
 floorShadows[index].position.set(o.x,o.y< -8?-53.6:.63,o.z);
 const clamber=index?story.stage==='woman':story.stage==='approach';
 const stepTime=story.age-(index?4.63:.42);
 const plant=clamber&&stepTime>0&&stepTime<1.38?(s,v,h)=>placeStep(o,s,stepTime,v,h):null;

 model.pose({...o,t:story.t,plant});
}
story.snap=true;
function gameFrame(dt){
 if(document.hidden)return;
 sound.environment();
 hotelTalk.tick(dt);stepTap(dt);story.t+=dt;story.age+=dt;story.dt=dt;
 const p0={x:P.x,z:P.z},g0={x:G.x,z:G.z};
 if(party?.blocked)clearWalk();
 if(isFree())updateFree(dt);else act();
 if(story.stage==='film')return;
 portal.rotation.y=1.64*story.open;
 G.gaze=story.stage==='costume'?0:.46*clamp(Math.atan2(P.x-G.x,P.z-G.z)-G.heading,-.91,.91)*(1-G.bend);
 puppet(P,manAnchor,hero,p0,dt,0);
 puppet(G,womanAnchor,guest,g0,dt,1);
 handShadow.visible=G.bend>.8;
 clothes[0].visible=G.strip>.91;clothes[1].visible=P.strip>.79;
 clothes[0].scale.setScalar(interval(G.strip,.91,1));clothes[1].scale.setScalar(interval(P.strip,.79,.96));
 follow(dt);

 room.visible=camPos.z<557||story.open>.01;
 if(party){manAnchor.visible=false;party.draw(dt)}
 womanAnchor.visible=room.visible&&!(story.stage==='costume'&&focusItem===3);bedPose();
 if(!womanAnchor.visible)floorShadows[1].visible=false;
 refreshHud();renderBedCamera(walkCamera);if(extras.tap>=0)portraitView.paintPortrait()
}
const trio=setupTrio();

 hotelTalk=makeHotelTalk({dialogue,assets,root,listen,
   playback:()=>({running,mode:rhythmControl.mode}),busForVoice:()=>sound.dialogue()});
 cleanup(()=>{
  hotelTalk.stop();sound.reset();portraitView.dispose();release(scene);
 });
 if(salon){
  party=salon({net,suite,root,walking,pose:P,camera:walkCamera,pool,cleanup,listen,signal,close});
  // Stagger people arriving through the same door. Never change their public position.
  const row=[net.uid,...net.remotes.keys()].sort().indexOf(net.uid)%4;
  P.x=8-65*row;
  $('progress').disabled=true;
  goHome.title='Ukončit pro oba a vrátit se do salonu';
  goHome.lastChild.textContent='Ukončit hru';
 }
 selectSuite(suite);
 animate(0);skinReaction.value.set(0,0,0);choose(0);mark();resize();
 story.snap=true;story.open=1;
 enableSound();switchStage('indoor');hotelTalk.cue('welcome',suite);
 return {
  tick,
  receive:party?.receive,
  dismissChoice:cancelChoice,
  escape(){
   if(party?.escape())return true;
   if(!panel.hidden){togglePanel(false);return true}
   if(story.stage==='choice'){cancelChoice();return true}
   if(story.stage==='preview'){closePreview();return true}
   if(story.stage==='costume'){toggleOutfit();return true}
   return false
  }
 }
}

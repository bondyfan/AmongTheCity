import { BASE,H,lifts,flights,worldAt } from './plan.js';
import { parked } from './garage-cars.js';
import { units } from './units.js';
import { parking,axis,halfWidth,end } from './garage-plan.js';

const y=-H, white=0xf4f3ea,grey=0x8a8882,charcoal=0x353942,green=0x138052;
const sectors={A:0xdf565b,B:0xe99540,C:0x349579,D:0x2865a2};
const section=(u,v)=>v>=92?'A':v>=55?'B':u>=126?'C':'D';
const liftsBelow=lifts.filter(l=>l.levels.includes(-1));
const cores=[
  ...liftsBelow.map(l=>[l.u-4,l.v-6,l.u+4,l.v+2]),
  ...flights.filter(f=>f.level===-1).map(f=>f.box),
  ...units.filter(t=>t.level===-1).map(t=>[t.u-1,t.v-1,t.u+t.w+1,t.v+t.d+1]),
];
const overlaps=(u,v,w,d)=>(([a,b,c,e])=>u+w/2>a-1&&u-w/2<c+1&&v+d/2>b-1&&v-d/2<e+1);
// Private areas 60, 62, 69–72 and 74 in the public directory. Shorten
// the north and west blocks for the shared lift lobbies and their crossings.
const service=[
  [138.2,140.1,174,146],[110,103,126.3,125],[157.6,77.7,164.5,80.7],
  [147.1,8.1,150.3,34.7],[96,28.7,101.8,34.8],[81,0,87.4,16.3],
  [37,39,52,55],[67,39,81,55],
].filter(([a,b,c,d])=>!cores.some(overlaps((a+c)/2,(b+d)/2,c-a,d-b)));
const keep=[...cores,...service];
const reserved=(u,v,w,d)=>keep.some(overlaps(u,v,w,d));

// Floor gloss follows the rows of ceiling fixtures. No shadow or reflection
// pass, and the same batched geometry is used on low graphics.
function finish(shader,power) {
  shader.uniforms.mallPower=power;
  shader.vertexShader='varying vec3 parkP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nparkP=position;');
  shader.fragmentShader='uniform sampler2D mallPower;\nvarying vec3 parkP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 p=vec2(parkP.x,-parkP.z);
    vec2 d=abs(mod(p,8.)-4.);
    float live=texture2D(mallPower,(floor(p/8.)+vec2(.5,196.5))/vec2(64.,224.)).r;
    float glow=exp(-dot(d,d)*.11)*live;
    float grain=fract(52.982*fract(dot(p,vec2(23.175,97.213))));
    vec2 seam=abs(mod(p+.012,4.)-.012);
    float joint=1.-smoothstep(.007,.03+fwidth(p.x)+fwidth(p.y),min(seam.x,seam.y));
    diffuseColor.rgb*=.64+.35*glow+.09*grain-.16*joint;
    diffuseColor.rgb+=vec3(.17,.18,.18)*exp(-d.x*d.x*.8-d.y*d.y*2.)*live;
  `);
}

function column(k,u,v,row){
  const id=section(u,v),color=sectors[id];
  k.box(u,v,y,.78,1.08,3.54,grey,'in',true);
  k.box(u,v,y+.31,.81,1.11,2.24,color);
  for(const [a,b,side] of [[1,0,'E'],[-1,0,'W'],[0,1,'N'],[0,-1,'S']]){
    k.sign(u+a*.412,v+b*.565,y+1.57,side,.74,1.05,id,color);
    if(a)k.sign(u+a*.412,v,y+.76,side,.71,.46,String(row),color);
  }
  k.box(u,v,y+2.72,1.42,1.6,.41,grey);
  k.box(u,v,y+.01,1.14,1.45,.04,0x64625d);
  if(row%3===0){
    k.box(u+.45,v,y+.51,.16,.42,.71,0xb9252a);
    k.box(u+.54,v,y+.84,.03,.24,.13,white);
  }
}

function terminal(k,l){
  const {u,v}=l,id=section(u,v),c=sectors[id];
  k.box(u,v-1,y+.009,7.1,7,.021,0xded8c9);
  for(const a of [-1,1]){
    const x=u+2.64*a;
    k.box(x,v-1.1,y,1.46,.84,3.36,c,'in',true);
    k.box(x,v-1.86,y,.77,.57,1.93,green,'in',true);
    k.box(x,v-2.16,y+.48,.67,.09,1.32,white);
    k.box(x,v-2.22,y+1.27,.36,.04,.23,0x165686,'light');
    for(const h of [.72,.93,1.14])k.box(x,v-2.22,y+h,.29,.04,.049,charcoal);
    k.sign(x,v-2.18,y+1.86,'S',.75,.15,'POKLADNA',charcoal);
    k.sign(x,v-1.54,y+2.61,'S',1,1.15,id,c);
    k.box(u+a*3.35,v-4.1,y,.16,.16,1.09,0xefb53a,'in',true);
  }
  k.box(u,v-4.6,y+2.42,6,.17,.6,c);
  k.sign(u,v-4.71,y+2.72,'S',5.9,.56,'↑   VSTUP DO CENTRA',c);
  k.sign(u,v-4.49,y+2.72,'N',5.9,.56,'P   PARKOVIŠTĚ   '+id,c);
  for(let j=0;j<5;j++)k.box(u,v-5-j*.68,y+.027,2.25,.36,.01,white);
}

function charge(k){
  for(let i=0;i<4;i++){
    const u=154.5+i*3;
    k.box(u,133.7,y+.017,2.97,6.6,.012,0x548959);
    k.box(u-1.46,133.7,y+.03,.1,6.6,.009,white);
    k.box(u,136.54,y+.04,2.18,.27,.15,0xeeb51a);
    // White electric plug road stencil.
    for(const a of [-1,1]){
      k.box(u+a*.24,132.76,y+.033,.09,.38,.01,white);
      k.box(u+a*.35,132.27,y+.033,.09,.57,.01,white);
    }
    for(const v of [132,132.55])k.box(u,v,y+.033,.77,.09,.01,white);
    k.box(u,131.83,y+.033,.09,.36,.01,white);
  }
  for(const u of [156,162]){
    k.box(u,134.5,y,.47,5.1,.19,0xf5c623,'in',true);
    for(const a of [-1,1]){
      k.box(u+a*.16,134.5,y+.2,.31,.4,1.39,0x163c87);
      k.box(u+a*.16,134.29,y+1.24,.26,.04,.22,charcoal);
      k.box(u+a*.16,134.28,y+.94,.26,.025,.04,0x71dcff,'light');
    }
    k.sign(u,134.28,y+1.52,'S',.55,.16,'PRE POINT',0x163c87);
  }
  k.box(159,137.92,y,13,.22,3.4,white,'in',true);
  for(const u of [155,158,161,164]){
    k.box(u,137.73,y,1.8,.22,2.4,0xa7abad);
    k.sign(u,137.6,y+1.5,'S',1.68,.22,'⚠   ROZVODNA',0xa7abad,charcoal);
  }
}

function paint(k,u,v,w,d,c=white){
  const a=u-w/2,b=u+w/2,l=v-d/2,r=v+d/2,h=y+.022;
  k.quad([a,l,h],[b,l,h],[b,r,h],[a,r,h],c,'light');
}
function rows(k){
  let count=0;
  function bay(u,v,north){
    const w=north?2.8:5.25,d=north?5.25:2.8;
    if(reserved(u,v,w,d))return;
    for(const a of [-1,1])paint(k,u+(north?a*w/2:0),v+(north?0:a*d/2),north?.1:w,north?d:.1);
    count++;
    const seed=(count*79+Math.floor(u+v))%271;
    if(seed%5||!north&&v>93&&u<141)return;
    for(const a of [-1.6,0,1.6]){
      const p=worldAt(u+(north?0:a),v+(north?a:0));
      if(k.solids.occupied(p.x,BASE-H+1.23,p.z,1))return;
    }
    parked(k,u,v,north,seed);
  }
  for(let j=0;j<19;j++){
    const v=58.6+j*2.8;
    if(j>=6&&j<=9)continue;
    for(const u of [113.6,123,139.8,145.4,160.3,170.8])bay(u,v,false);
  }
  for(let j=0;j<47;j++){
    const u=32.4+j*2.8;
    if(u>76&&u<86||u>125&&u<138)continue;
    for(const v of [3.6,17.1,22.7,36,41.6,51.4])bay(u,v,true);
  }
  for(let j=0;j<10;j++)bay(140.8+j*2.8,114.4,true);
  for(const [u,v,dir] of [[129,136,-1],[134,132,1],[129,95,-1],[133,62,1],[133,107,1],[129,52,-1]]){
    paint(k,u,v,.19,2.45);
    const top=[u,v+dir*2,y+.023];
    k.quad([u-.67,v+dir*.6,y+.023],[u+.67,v+dir*.6,y+.023],top,top,white,'light');
  }
  return count;
}

function ceiling(k){
  for(const [a,b,c,d] of parking){
    k.box((a+c)/2,(b+d)/2,y+3.51,c-a,d-b,.16,0x99978f,'in','slab');
    for(let v=Math.ceil((b-4)/8)*8+4;v<d;v+=8){
      const x=(a+c)*.5;
      k.box(x,v+2,y+2.98,c-a,.42,.54,0xb8b7b2);
      k.box(x,v,y+2.91,c-a,.18,.12,charcoal);
      k.box(x,v-.61,y+3.03,c-a,.09,.1,0x8f3930);
      for(let u=Math.ceil((a-4)/8)*8+4;u<c;u+=8){
        k.box(u,v,y+2.83,2.66,.35,.12,0xd6d6d3);
        k.box(u,v,y+2.795,2.48,.24,.04,0xfffdee,'garage');
        k.box(u,v-1.02,y+2.75,.17,.13,.12,(u+v)%24?0x43f38a:0xfe3232,'light');
      }
    }
    for(let u=a+5;u<c;u+=16){
      k.box(u,(b+d)/2,y+2.84,.85,d-b,.5,0x737d82);
      for(let v=b+2;v<d;v+=3)k.box(u,v,y+2.8,.96,.08,.54,charcoal);
    }
  }
}

export function fitGarage(k){
  const ink=0x233349,exit=0x15704e;
  if(k.materials){
    k.materials.resin=k.materials.in.clone();
    k.materials.resin.onBeforeCompile=shader=>finish(shader,k.lighting.power);
    for(const [a,b,c,d] of parking)k.quad([a,b,y+.008],[c,b,y+.008],[c,d,y+.008],[a,d,y+.008],0x99978f,'resin');
  }
  const wall=(u,v,w,d)=>k.box(u,v,y,w,d,3.54,0xd3cfc5,'in',true);
  const x=axis(end);
  for(const r of [[102,0,144,.3],[30,27.5,.3,55],[70,55,80,.3],[110,100.5,.3,91],
    [174,73,.3,146],[(110+x-halfWidth)/2,end,x-halfWidth-110,.35],[(174+x+halfWidth)/2,end,174-x-halfWidth,.35]])wall(...r);
  for(const [a,b,c,d] of service){
    wall((a+c)/2,(b+d)/2,c-a,d-b);
    k.box((a+c)/2,(b+d)/2,y+.91,c-a+.03,d-b+.03,.29,sectors[section(a,b)]);
    if(d-b<6)continue;
    for(const dir of [-1,1]){
      const u=dir<0?a:c,v=(b+d)/2;
      k.box(u,v,y,.1,1.56,2.25,grey);
      k.box(u+dir*.06,v,y+.91,.05,1.24,.09,charcoal);
      k.sign(u+dir*.06,v,y+1.62,dir>0?'E':'W',1.35,.24,'ZÁZEMÍ',charcoal);
    }
  }
  // Passengers can reach all lifts on foot. Only the reserved driveway
  // has a permanently closed barrier, with a pedestrian bypass at each end.
  for(const [v,d] of [[9,18],[41,28]])wall(81,v,.35,d);
  k.box(81,22.5,y+.88,.18,6,.15,0xd02729,'in',true);
  for(let v=19.5;v<26;v+=.7)k.box(81,v,y+.89,.2,.37,.13,white);
  for(const v of [19.42,25.58])k.box(81,v,y,.4,.4,1.2,grey,'in',true);
  function board(u,v,txt,side='N',bg=ink,w=5.9){
    const a=side==='N'?1:-1;
    k.box(u,v,y+2.28,w,.12,.51,bg);
    k.sign(u,v+a*.075,y+2.54,side,w-.14,.51,txt,bg);
    for(const dx of [-1,1])k.box(u+dx*w*.42,v,y+2.79,.035,.035,.72,charcoal);
  }
  k.sign(81.25,28.9,y+1.87,'E',3.65,.59,'JEN REZIDENTI',0xbd2528);
  for(let u=35;u<174;u+=9)k.sign(u,.18,y+1.54,'N',4,.94,u<81?'REZIDENTI':'P   PALÁC',u<81?charcoal:ink);
  for(const [i,v] of [5.9,19.9,38.8,54.3,65.6,74,85.2,93.6,102,110.4,129.8].entries()){
    const us=v<55?[36.6,45,53.4,61.8,70.2,87,95.4,103.8,112.2,120.6,140.2,148.6,157,165.4]:[111,125.5,137.2,142.6,157.6,168];
    for(const u of us)if(!reserved(u,v,1.5,2)&&!(v>129&&u>=153&&u<=165))column(k,u,v,11-i);
  }
  ceiling(k);
  charge(k);
  for(const l of liftsBelow)terminal(k,l);
  board(129,143,'←   MYČKA    ⚡     VÝTAH   →','N',ink,7.4);
  board(133.5,141,'↑   VÝJEZD','S',exit,4.7);
  for(const v of [46,80,113]){
    board(133.6,v,'↑   VÝJEZD','S',exit,4.7);
    board(128.7,v,'↓   P   PALÁC','N',ink,4.7);
  }
  for(const [u,v] of [[153,122],[155,76],[155,32],[99,32]])board(u,v,(u>130?'←':'→')+'   VÝJEZD','S',exit);
  for(const l of liftsBelow)board(l.u,l.v+2.3,'↕   VÝTAH   /   PASÁŽ','N',ink,5.5);
  return rows(k);
}

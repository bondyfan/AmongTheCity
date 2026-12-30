import { Skin, surfaceMap } from '../../water/marsh-animals/skin.js';
import { noise } from '../habitat.js';
import { snake, insect } from './field.js';

// One lit skin per animal. Millimetres, facing +X. Fur changes across the
// breast and belly, with a separate mask for the eyes, ears and muzzle.
const ink=0x211810, cream=0xf2e5ce, pink=0xb77369;
const coats={
  cat:[0xc77836,0x793d20,cream],
  squirrel:[0xb44d1d,0x753115,0xf5dfbe],
  mouse:[0x856249,0x593e32,0xcdbca7],
  rat:[0x695549,0x4c3b35,0xa49483],
  hedgehog:[0x81624c,0x493422,0xb99772],
  lizard:[0x779049,0x3e4c25,0xd3c573],
  newt:[0x60533d,0x2f2922,0xec9033],
};

function mammal(s,kind,coat) {
  const cat=kind==='cat',red=kind==='squirrel',hog=kind==='hedgehog';
  const [main,dark,light]=coat;
  s.map=(x,y,z)=>[(x+.31*y)/84,(y-.75*Math.abs(z))/72];
  const body=(i,c,u,j)=>c<-.56?light:cat && i%3===0 && c>.1?dark:[main,.87+.13*c+.06*(j%2)];
  if(cat) {
    s.hull([[-208,170,0,0],[-192,170,50,42],[-163,175,69,60],[-137,180,73,63],
      [-104,179,68,60],[-61,178,61,55],[-23,175,65,56],[14,173,68,60],[56,174,70,62],
      [86,182,71,62],[109,192,72,61],[134,205,66,56],[163,218,49,44],[179,229,0,0]],body,16);
  } else {
    s.hull([[-122,69,0,0],[-113,70,34,32],[-87,73,52,48],[-57,74,55,49],
      [-19,67,48,44],[21,64,43,38],[59,67,37,35],[88,73,0,0]],body);
  }
  if(hog) {
    // Broken pale bands on the spines wrap down the flanks.
    s.oval(-29,78,0,112,69,68,(i,c,u,j)=>[(i+j)%3?dark:main,.78+.4*c],18);
    for(let i=0;i<60;i++) {
      const t=i*2.4,x=2*i/60-1,r=Math.sqrt(1-x*x);
      const y=78+67*r*Math.abs(Math.cos(t)),z=66*r*Math.sin(t),a=-29+x*96;
      s.limb([a,y-9,z*.87],[a-12,y+7,z*1.11],6,i%4?main:light,4);
    }
  }
  const x=cat?182:90,y=cat?250:red?99:70,z=cat?46:30;
  const head=s.pivot([x-29,y-19,0]);
  s.joint=head;
  s.oval(x,y,0,cat?60:43,cat?58:36,z+11,(i,c)=>c<-.51?light:c>.8?dark:main,14);
  const nose=cat?246:red?136:151;
  s.hull([[x,y-15,0,0],[x+21,y-11,23,z*.81],[nose-7,y-14,12,15],[nose,y-12,0,0]],light);
  s.oval(nose-2,y-9,0,7,5,8,cat?pink:ink,7);
  for(const sign of [-1,1]) {
    const ear=sign*(z-5);
    if(cat || red) {
      const tip=y+(cat?92:72),a=x-15;
      s.hull([[y+17,0,0,0],[y+32,0,24,20],[tip-12,0,7,7],[tip,0,0,0]],
        (i,c)=>c<-.56?pink:i===2?dark:main,9,p=>{
          const h=p.x;
          p.set(a-p.y-(h-y)*.06,h,p.z+ear+sign*(h-y-31)*.17);
        });
    } else {
      const r=hog?11:21;
      s.oval(x-19,y+26,ear*1.17,r,r,8,dark,8);
      s.oval(x-17,y+27,ear*1.17+sign*4,r*.75,r*.8,5,pink,8);
    }
    const ex=x+(cat?46:30),ey=y+6,ez=sign*(z-1);
    s.oval(ex,ey,ez,cat?10:7,cat?11:7,cat?9:7,cat?0xd0c55e:ink,9);
    if(cat) s.oval(ex+6,ey,ez+sign*5,4,10,4,ink,8);
    s.oval(ex+(cat?9:5),ey+3,ez+sign*(cat?6:4),1.9,1.9,1.9,cream,6);
    if(cat) {
      s.oval(228,230,sign*15,20,16,19,light);
      for(let j=0;j<3;j++) s.limb([237,226+j*4,sign*23],[251,215+j*10,sign*83],.94,cream,4);
    }
  }
  const tail=s.pivot([cat?-171:-95,cat?190:83,0]);
  s.joint=tail;
  if(cat) s.hull([[-485,286,0,0],[-478,277,16,17],[-465,248,20,20],
    [-449,227,22,22],[-427,210,22,22],[-396,198,23,23],[-360,185,23,23],
    [-322,172,23,23],[-286,170,24,24],[-244,179,25,25],[-182,198,20,20],[-153,187,0,0]],
    i=>i<2?cream:i%2?dark:main);
  else if(red) {
    // Narrow root, broad plume, tip curved back over the shoulders.
    s.hull([[71,81,0,0],[83,98,19,21],[114,144,31,34],[152,168,44,44],
      [195,171,45,45],[230,158,43,41],[254,132,34,32],[268,102,22,22],[269,71,0,0]],
      (i,c,j,k)=>[c>.62?0xe28847:c<-.6?dark:main,.74+.5*noise(i,k)],16,
      p=>p.set(-p.y,p.x,p.z));
  }
  else if(!hog) s.hull([[-344,13,0,0,35],[-307,13,4,4,39],[-256,16,6,6,22],
    [-194,27,8,8,3],[-137,51,10,10],[-87,80,0,0]],pink,7);
  const legs=[];
  for(const side of [-1,1]) for(const dir of [-1,1]) {
    const u=dir*(cat?123:72),v=cat?163:58,w=side*(cat?40:26);
    const joint=s.pivot([u,v,w]);
    s.joint=joint;
    const knee=[u-dir*(cat?23:10),v*.57,w],heel=[u-dir*5,cat?24:11,w];
    s.limb([u,v+26,w],knee,cat?32:19,main);
    s.limb(knee,heel,cat?18:9,cat && dir>0?light:main);
    s.oval(u+7,cat?14:7,w,cat?27:16,cat?14:7,cat?18:9,light,8);
    legs.push({joint,dir,phase:side*dir});
  }
  return (bones,t,stride,energy,alert,jump=0)=>{
    bones[head].rotation.set(0,.27*Math.sin(2*t)*(1-energy),.09*alert-.17*(1+Math.sin(3*t))*(1-energy));
    bones[tail].rotation.set(0,.16*Math.sin(3*t),red?.13*Math.sin(stride)*energy:cat?-.14+.08*Math.sin(2*t):0);
    for(const {joint,dir,phase} of legs)
      bones[joint].rotation.z=phase*Math.sin(stride)*.58*energy*(1-jump)+dir*jump*1.03;
  };
}

function reptile(s,[main,dark,light]) {
  const tail=s.pivot([-42,17,0]);
  s.joint=x=>[0,tail,Math.min(1,Math.max(0,(-x-35)/36))];
  s.hull([[-182,4,0,0],[-141,6,3,4],[-98,9,7,7],[-75,12,8,9],[-52,15,12,13],
    [-29,16,14,15],[-9,16,14,17],[16,16,13,15],[37,16,11,12],[48,18,8,10],
    [58,19,13,16],[70,19,11,13],[83,18,6,8],[87,18,0,0]],
    (i,c,u,j)=>c<-.45?light:c<-.08 || (i*3+j)%5===0?dark:main);
  const legs=[];
  for(const sign of [-1,1]) {
    s.joint=0;
    s.oval(64,24,sign*13,4,4,4,ink,7);
    for(const dir of [-1,1]) {
      const hip=[dir*36,13,sign*9],elbow=[dir*24,9,sign*26],toe=[dir*39,3,sign*32];
      s.joint=s.pivot(hip);
      s.limb(hip,elbow,6,main); s.limb(elbow,toe,4,main);
      for(let i=-1;i<=1;i++) s.limb(toe,[dir*46,2,sign*36+4*i],1.3,light,4);
      legs.push({joint:s.joint,phase:sign*dir});
    }
  }
  return (bones,t,stride,energy)=>{
    bones[tail].rotation.y=.34*Math.sin(stride)*energy;
    for(const leg of legs) bones[leg.joint].rotation.y=leg.phase*.44*Math.cos(stride)*energy;
  };
}

export function model(kind) {
  const skin=new Skin();
  const pose=kind==='snake'?snake(skin):kind==='butterfly'||kind==='grasshopper'?insect(skin,kind):
    kind==='lizard'||kind==='newt'?reptile(skin,coats[kind]):mammal(skin,kind,coats[kind]);
  const mesh=skin.finish('Small wildlife: '+kind,.66,.91);
  if(skin.map) mesh.material.map=surfaceMap(64,(x,y)=>.63+.23*noise(x,y)+.14*noise(x>>2,y));
  mesh.castShadow=false;
  return {mesh,pose:pose.bind(null,mesh.skeleton.bones)};
}

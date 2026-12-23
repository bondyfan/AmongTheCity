import { DOOR, stage, stair } from './plan.js';
import { audience, dancers, face, social } from '../guests.js';

const {PI,sin,cos,hypot,atan2,abs}=Math;
const distance=(a,b)=>hypot(a.u-b.u,a.v-b.v);

// Friends turn inwards in twos and threes on both sides of the ropes.
function entrance(plan,add) {
  add('guard',DOOR-1.02,-1.46,-.43,-(plan.rise??.15)*1.46/2.4).avatar='bm01';
  const lines=[
    [[-2.08,-1.26],[-2.98,-.97],[-2.93,-1.92]],
    [[2.19,-1.15],[3.12,-1.44]],
    [[-2.07,-2.36],[-2.46,-3.22],[-3.14,-2.77]],
    [[2.11,-2.25],[3.09,-2.44],[2.65,-3.18]],
    [[-4,-1.42],[-3.92,-2.34]],
    [[4.13,-1.01],[3.94,-1.95],[4.71,-1.74]],
    [[-3.42,-3.83],[-2.48,-4.18]],
    [[3.91,-3.07],[3.41,-3.97],[4.36,-4.03]],
    [[2.03,-3.86],[2.46,-4.68]],
  ];
  for(const [index,group] of lines.entries()) {
    const centre={u:DOOR,v:0};
    for(const [x,z] of group){centre.u+=x/group.length;centre.v+=z/group.length;}
    for(const [n,[x,v]] of group.entries()) {
      const u=DOOR+x;
      const a=add('talk',u,v,face({u,v},centre),plan.streetY?.(u,v)??-.14);
      a.turn=n*2*PI/group.length;
      a.chat=centre.u+centre.v;
      a.drink=index%3!==1&&n===0;
    }
  }
}

function hosts(plan,add) {
  social(plan,add);
  if(plan.i===2)add('host',-11.65,8.59,PI);
  if(plan.i===4)for(let k=0;k<6;k++) {
    add('watch',1.14+k*1.42,22.54+.15*sin(k*2),.36*sin(k));
    add('watch',-.4+k*1.65,9.7+.13*cos(k),PI+.47*cos(k));
  }
}

// A stable, irregular distribution on each visit. Place couples first and
// fill around them, leaving both stairs, the service lanes and booth aisles
// open. The sides spill beyond the width of the stage towards the back.
function floor(plan,list,add,random) {
  const {i}=plan,[x,z]=stage[i],s=i===3?-1:1;
  add('dj',x,z+.27*s,s>0?0:PI,.595).avatar=i===1?'f15':'m04';
  const count=[0,77,100,82][i],pairs=[0,9,15,10][i];
  const start=list.length;
  const clear=pt=>{
    if(i>1 && distance(pt,stair)<stair.outer+.94)return false;
    for(const b of plan.blocks)
      if(abs(b.u-pt.u)<b.w/2+.63&&abs(b.v-pt.v)<b.d/2+.63)return false;
    for(const g of list) {
      const du=g.u-pt.u,dv=g.v-pt.v;
      if(du*du+dv*dv<(g.role==='dance'?.76*.76:1.12*1.12))return false;
    }
    return true;
  };
  const {dancer,couple}=dancers(list,add,random);
  for(let n=0;n<2400 && list.length<start+count;n++) {
    const paired=list.length<start+pairs*2;
    const depth=2.58+random()*(i===2?8.53:7.98);
    const width=(i===2?5.02:4.65)+Math.min(1.34,.23*(depth-2.58));
    const a={u:x+(random()*2-1)*width,v:z-depth*s};
    if(!clear(a))continue;
    if(paired) {
      const yaw=random()*2*PI,r=.96+.14*random();
      const b={u:a.u-r*sin(yaw),v:a.v-r*cos(yaw)};
      if(!clear(b)||abs(b.u-x)>width+.24||abs(b.v-z)>11.28)continue;
      couple(a,b,yaw);
    } else {
      const h=atan2((a.u-x)*.74,a.v-z);
      dancer(a,h+(random()-.5)*(depth>7?2.54:1.22));
    }
  }
}

export function guests(plan) {
  return audience(plan.i,(list,add,random)=>{
    if(!plan.i)entrance(plan,add);
    else {
      hosts(plan,add);
      if(stage[plan.i])floor(plan,list,add,random);
      for(const {u,v,sign:s,d} of plan.bars)if(d>7) {
        const a=add('talk',u-s*1.04,v+1.01,-s*PI/2);
        const b=add('talk',u-s*1.92,v+1.51,0);
        a.h=face(a,b)-.56*s;
        b.h=face(b,a);
        a.turn=PI;
        a.chat=b.chat=u+v;
        a.drink=true;
      }
    }
  },plan.i===0);
}

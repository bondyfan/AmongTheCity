import { DOOR, stage, stair } from './plan.js';
import { mix32 } from '../../characters/cast.js';

const {PI,sin,cos,hypot,atan2,abs}=Math;
const women=['fp02','f04','f11','f15','f01','bf03','f09','f05','f14','f03','f13'];
const men=['m12','m04','bm02','m01','m11','m08','m20','m07','m06','bm01'];
const distance=(a,b)=>hypot(a.u-b.u,a.v-b.v);
const face=(a,b)=>atan2(a.u-b.u,a.v-b.v);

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

function social(plan,add) {
  for(const {u,v,sign:s,d} of plan.bars) {
    const long=d>7;
    // Leave a service gap in front of the taps. The ends have room for a
    // conversation, with one guest leaning on the bar and one turned out.
    for(const k of long?[-1,1]:[1]) {
      add('staff',u+s*.94,v+(long?k*d*.24:0),s*PI/2);
    }
    for(const k of [-1,1]) {
      const z=v+k*(d/2-.62);
      const a=add('talk',u-s*.91,z,-s*PI/2+k*s*.37);
      a.order=true;
      if(d<5)continue;
      const b=add('talk',u-s*1.35,z-k*.85,0);
      b.h=face(b,a);
      a.h=face(a,b)-s*k*.72;
      b.drink=k>0;
      b.chat=a.chat=u+z;
      b.turn=PI;
      if(long) {
        const c=add('talk',u-s*.91,z-k*2.08,-s*PI/2-.15*k);
        c.order=true;
      }
    }
  }
  for(const {u,v,sign:s} of plan.seats) {
    for(const k of [-1,1]) {
      const a=add('sit',u-s*.18,v+k*.57,s*(PI/2-k*.37),-.31);
      a.chat=u+v;
      a.turn=-s*k*PI/2;
    }
  }
  for(const b of plan.blocks)if(b.kind==='cocktail') {
    const front=b.v<4;
    const a=add('talk',b.u-(front?0:1.04),b.v+(front?.99:0),0);
    const c=add('talk',b.u-(front?.97:.42),b.v+(front?.01:1),0);
    a.h=face(a,c)+.29;
    c.h=face(c,a)-.29;
    a.chat=c.chat=b.u+b.v;
    a.turn=PI;
    c.drink=true;
  }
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
  const dancer=(pt,h)=>{
    const a=add('dance',pt.u,pt.v,h);
    a.style=Math.floor(random()*7);
    a.rate=random()<.26?.5:random()<.16?1.5:1;
    return a;
  };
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
      const first=dancer(a,yaw),second=dancer(b,yaw+PI);
      first.pair=second.pair=(list.length-start)/2;
      first.lead=1;second.lead=-1;
      first.sync=second.sync=random()*2*PI;
      second.rate=first.rate;
      second.style=(first.style+1+Math.floor(random()*6))%7;
    } else {
      const h=atan2((a.u-x)*.74,a.v-z);
      dancer(a,h+(random()-.5)*(depth>7?2.54:1.22));
    }
  }
}

export function guests(plan) {
  const list=[];
  let seed=812+plan.i*391;
  const random=()=> (seed=mix32(seed))/4294967296;
  function add(role,u,v,h,y=0) {
    const a={role,u,v,h,y};
    list.push(a);
    return a;
  }
  if(!plan.i)entrance(plan,add);
  else {
    social(plan,add);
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
  for(const [index,a] of list.entries()) {
    a.seed=mix32(index+1,plan.i);
    a.phase=random()*PI*2;
    // Break up runs of similar silhouettes among the solo dancers.
    let bias=0;
    if(a.role==='dance'&&!a.lead)for(let k=0;k<index;k++) {
      const b=list[k];
      if(b.role==='dance' && distance(a,b)<2.06)bias+=b.avatar.includes('f')?-1:1;
    }
    const female=a.lead?a.lead>0:random()<.54+.19*bias;
    const bank=female?women:men;
    const pick=Math.floor(random()*bank.length);
    // Keep repeated outfits away from one another, including seated guests.
    if(!a.avatar) {
      let best=-1;
      for(let n=0;n<bank.length;n++) {
        const avatar=bank[(pick+n)%bank.length];
        if(!plan.i && avatar==='bm01')continue;
        let nearest=Infinity;
        for(let k=0;k<index;k++)if(list[k].avatar===avatar)
          nearest=Math.min(nearest,distance(a,list[k]));
        if(nearest>best){a.avatar=avatar;best=nearest;}
        if(best>4.5)break;
      }
    }
    a.height=a.role==='guard'?1.97:(a.avatar.includes('f')?1.66:1.74)+.18*random();
  }
  return list;
}

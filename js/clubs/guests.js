import { civilianOptions, entry, mix32 } from '../characters/cast.js';

const {PI,sin,cos,hypot,atan2,abs}=Math;
const women=['fp02','f04','f11','f15','f01','bf03','f09','f05','f14','f03','f13'];
const men=['m12','m04','bm02','m01','m11','m08','m20','m07','m06','bm01'];
const distance=(a,b)=>hypot(a.u-b.u,a.v-b.v);
export const face=(a,b)=>atan2(a.u-b.u,a.v-b.v);

// Placement is floor-specific. Conversation, clothing, stage response and
// timing are consistent across small venues and multi-floor clubs.
export function audience(seedKey,place,street=false) {
  const list=[];
  let seed=812+seedKey*391;
  const random=()=> (seed=mix32(seed))/4294967296;
  function add(role,u,v,h,y=0) {
    const a={role,u,v,h,y};
    list.push(a);
    return a;
  }
  place(list,add,random);
  for(const [index,a] of list.entries()) {
    a.seed=mix32(index+1,seedKey);
    a.phase=random()*PI*2;
    // Break up runs of similar silhouettes among the solo dancers.
    let bias=0;
    if(a.role==='dance'&&!a.lead)for(let k=0;k<index;k++) {
      const b=list[k];
      if(b.role==='dance' && distance(a,b)<2.06)bias+=b.archetype==='f30'?-1:1;
    }
    const female=a.lead?a.lead>0:random()<.54+.19*bias;
    const choices=civilianOptions(a.seed,female?'f':'m');
    const bank=entry(choices[0])?.hg?choices:(female?women:men);
    const pick=Math.floor(random()*bank.length);
    // Keep repeated outfits away from one another, including seated guests.
    if(!a.avatar) {
      let best=-1;
      for(let n=0;n<bank.length;n++) {
        const avatar=bank[(pick+n)%bank.length];
        if(street && avatar==='bm01')continue;
        let nearest=Infinity;
        for(let k=0;k<index;k++)if(list[k].avatar===avatar)
          nearest=Math.min(nearest,distance(a,list[k]));
        if(nearest>best){a.avatar=avatar;best=nearest;}
        if(best>4.5)break;
      }
    }
    const sex=entry(a.avatar)?.sex ?? (women.includes(a.avatar)?'f':'m');
    a.archetype=sex+'30';
    a.height=a.role==='guard'?1.97:(sex==='f'?1.66:1.74)+.18*random();
  }
  return list;
}

export function dancers(list,add,random) {
  const start=list.length;
  const dancer=(pt,h)=>{
    const a=add('dance',pt.u,pt.v,h);
    a.style=Math.floor(random()*7);
    a.rate=random()<.26?.5:random()<.16?1.5:1;
    return a;
  };
  function couple(a,b,yaw) {
    const first=dancer(a,yaw),second=dancer(b,yaw+PI);
    first.pair=second.pair=(list.length-start)/2;
    first.lead=1;second.lead=-1;
    first.sync=second.sync=random()*2*PI;
    second.rate=first.rate;
    second.style=(first.style+1+Math.floor(random()*6))%7;
  }
  return {dancer,couple};
}

export function social(plan,add) {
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
      const b=add('talk',u-s*(plan.compact?.86:1.35),z-k*.85,0);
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
}

// Keep the central line, service lane and tables free even when the hall
// is narrowed. The bounded sampler simply seats fewer people if crowded.
export function hallGuests(p,plan) {
  const {floor,seed,blocks}=plan;
  return audience(seed,(list,add,random)=>{
    social(plan,add);
    const table=blocks.find(b=>b.kind==='table');
    if(table) {
      const a=add('talk',table.u+.61,table.v-.42,1.81);
      const b=add('talk',table.u-.61,table.v-.37,-1.89);
      a.chat=b.chat=table.u;
      a.turn=PI;b.drink=true;
    } else {
      const a=add('talk',-2.95,12.3,-2.61),b=add('talk',-2.24,13.4,.74);
      a.chat=b.chat=2;b.turn=PI;a.drink=true;
    }
    const walk=add('walk',p.drop?2.54:-.43,p.drop?9.25:5.1,PI);
    walk.travel=4.1;
    add('dj',0,p.end-.55,0,p.drop?0:.72);
    const start=list.length;
    const {dancer,couple}=dancers(list,add,random);
    const count=Math.min(84,Math.round((floor.to-floor.from)*(floor.half-.54)*2*.91));
    const pairs=Math.floor(count*.17);
    function free(a) {
      const x=abs(a.u);
      if(x<.67||x>floor.half||a.v<floor.from||a.v>floor.to)return false;
      for(const b of blocks)
        if(abs(b.u-a.u)<b.w/2+.58&&abs(b.v-a.v)<b.d/2+.58)return false;
      for(const b of list)
        if(distance(a,b)<(b.role==='dance'?.77:1.04))return false;
      return true;
    }
    // Alternate banks for pairs and soloists so a busy bar cannot empty one side.
    for(let n=0;n<1600 && list.length<start+count;n++) {
      const side=n%2?1:-1;
      const a={u:side*(.67+random()*(floor.half-.67)),v:floor.from+(floor.to-floor.from)*random()};
      if(!free(a))continue;
      if(list.length<start+pairs*2&&n<260) {
        const h=2*PI*random(),r=.96+.13*random();
        const b={u:a.u-r*sin(h),v:a.v-r*cos(h)};
        if(free(b))couple(a,b,h);
      } else {
        const guest=dancer(a,atan2(a.u*.71,a.v-p.stage)+(random()-.5)*1.24);
        const solo=list.length-start-2*pairs-1;
        if(solo>=0&&solo<7) {
          guest.style=solo;
          guest.rate=[1,.5,1,1.5,1,.5,1][solo];
        }
      }
    }
  });
}

// On a narrow pavement the friends stand in pairs along the two edges
// of the sloping approach. Their feet follow the actual raised walkway.
export function queuePlan(p,plan,rise,apron) {
  const streetY=(u,v)=>p.drop+rise*v/apron;
  const guests=audience(plan.seed+41,(_,add)=>{
    for(const side of [-1,1]) {
      for(let j=0;j<(apron>4?2:1);j++) {
        const v=-1.05-j*2.15-(side>0?.14:0);
        const a=add('talk',side*1.04,v,side*.26,streetY(0,v));
        const b=add('talk',side*.99,v-.91,PI-side*.44,streetY(0,v-.91));
        a.turn=PI;a.chat=b.chat=v+side;
      }
    }
  },true);
  return {guests,entrance:{u:0,gap:.94,edge:1.12,depth:apron-.25},streetY};
}

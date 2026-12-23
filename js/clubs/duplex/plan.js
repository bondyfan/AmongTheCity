// Václavské nám. 831/21. +u points down the square towards Můstek, +v
// goes into the building. Dimensions fitted to the CZ footprint and the
// operator's axonometric plans at duplex.cz/map and /new-years-eve.
export const DOOR=-17.45, LIFTS=[DOOR-1,DOOR+1];
export const levels=[0,19.6,23.8,28,32];
export const names=['Václavské náměstí','5 · Urban Room','6 · Mainstream','7 · EDM','VIP · Galerie'];
export const stair={u:-3,v:18,inner:1.35,outer:3.3};
export const flight={u:-12,start:16,end:25,half:1.15};
export const bounds=[
  [DOOR-2.05,DOOR+2.05,0,6.1],[-19.5,19.5,5,39],
  [-19.5,19.5,1,39],[-19.5,14,7,26],[-9,14,7,26],
];
export const atrium=[[-5.5,10,10.5,14.55],[.45,10,14.55,21.8]];
export const inRect=({u,v},[l,r,a,b],pad=0)=>u>=l-pad&&u<=r+pad&&v>=a-pad&&v<=b+pad;
export const outdoor=(i,{u,v})=>i===2?(v<7||u>14):i===3&&u< -9;
export const stage=[null,[2,31],[4,28],[3,9],null];
export const headroom=[3.35,3.41,4,3.8,3.35];
const {hypot,atan2,PI,abs}=Math;

export function notch(f) {
  // Retain the other businesses, the internal courtyard and the back wing.
  // Reserve the upper storeys for the hand-finished club.
  if(f.n!=='Desirred'||f.o[2]?.[0]!==-95241.4||f.o[3]?.[0]!==-95248.4)return;
  f.h=17.45;
  f.lv=5;
  f.o.splice(3,0,[-95241.72,-5625.62],[-95234.74,-5632.51],
    [-95237.89,-5635.71],[-95244.87,-5628.82]);
}

export function level(y) {
  if(y<levels[1]-.65)return 0;
  for(let i=4;i>1;i--)if(y>=levels[i]-.55)return i;
  return 1;
}

// Circular staircase. A quarter turn is a flat landing common to the
// upward and downward runs. Choose the closest turn to the walker's feet.
export function polar({u,v}) {
  const x=u-stair.u,z=v-stair.v;
  const a=atan2(z,x);
  return {r:hypot(x,z),a,t:a<0?1+a/(1.5*PI):Math.max(0,(a-PI/2)/(1.5*PI))};
}
export function onFlight({u,v}) {
  return abs(u-flight.u)<flight.half && v>=flight.start && v<=flight.end;
}
export function onSteps(q,y) {
  return y>=levels[1]-.6 && (y<levels[3]-.6 && onFlight(q) ||
    y>=levels[2]-.6 && polar(q).r<stair.outer+.05);
}
export function support(q,y) {
  if(y<levels[1]-.65) return 0;
  if(y<levels[3]-.6 && onFlight(q))
    return levels[2]-(levels[2]-levels[1])*(q.v-flight.start)/(flight.end-flight.start);
  const {r,t}=polar(q);
  if(r<=stair.outer && y>=levels[2]-.6 && t>0) {
    const low=levels[2]+t*(levels[3]-levels[2]),high=levels[3]+t*(levels[4]-levels[3]);
    return y>(low+high)/2?high:low;
  }
  const i=level(y);
  if(i===4 && atrium.some(rect=>inRect(q,rect)))return levels[3];
  return levels[i];
}

// Both sides of the curved guard, including the ends above the top and
// below the bottom. The flat landing stays open to the room on every turn.
export function guard(q,y,pad) {
  if(y<levels[2]-.6)return false;
  const {r,a,t}=polar(q), {inner,outer,u,v}=stair;
  if(r>outer+pad)return false;
  const landing=a>=0 && a<=PI/2;
  const blocked=!landing || q.u-u<pad || q.v-v<pad;
  let R=Math.max(inner+pad,r);
  if(blocked && abs(r-outer)<pad)R=r>outer?outer+pad:outer-pad;
  if(r<outer && !landing && (t>.65&&y<levels[2]+1.3 || t<.35&&y>levels[4]-1.25)) {
    if(t>.65)q.v=v+pad;
    else q.u=u+pad;
    return true;
  }
  if(R===r)return false;
  q.u=u+Math.cos(a)*R;q.v=v+Math.sin(a)*R;
  return true;
}

export function planFor(i) {
  const H=headroom[i], blocks=[],bars=[],seats=[],lamps=[];
  const solid=(u,v,w,d,h=H,kind='wall')=>{
    const b={u,v,w,d,h,kind,y:0};
    blocks.push(b);return b;
  };
  const bar=(u,v,d,sign)=>bars.push({...solid(u,v,.88,d,1.12,'bar'),sign});
  const seat=(u,v,sign)=>seats.push({...solid(u-sign*.51,v,2.1,2.65,1.1,'seat'),u,sign});
  const rail=(u,v,w,d)=>solid(u,v,w,d,1.24,'rail');
  const glass=(u,v,w,d)=>solid(u,v,w,d,H,'glass');
  const plant=(u,v)=>solid(u,v,.63,.63,1.53,'plant');
  const [l,r,a,b]=bounds[i];
  if(!i) {
    for(const s of [-1,1]) {
      solid(DOOR+s*2,3.05,.14,6.1);
      solid(DOOR+s*1.72,.1,.6,.22);
    }
    solid(DOOR,6,4.1,.2);
    for(const s of [-1,1])for(const v of [-.9,-2.5,-4.1])solid(DOOR+s*1.52,v,.19,.19,1,'post');
  } else {
    const side=i===2?14:r, front=i===2?7:a;
    if(i===2) {
      rail(0,a,39,.12); rail(r,20,.12,38);
      rail(l,4,.12,6);rail(16.75,b,5.5,.12);
      glass(-2.7,7,25.4,.14);glass(13.25,7,1.5,.14);
      glass(14,11,.14,8);glass(14,28.5,.14,21);
      solid(DOOR,7.46,4.1,3.32,H,'lift');
      solid(-15.35,10.6,.38,7.2);
      solid(-11.56,8.48,6.53,2.4,1.18,'cloaks');
      solid(-12,30,6,5,H,'wc');
      solid(-2,35.7,11,6.6,H,'wc');
      bar(-8.2,24,10,-1);bar(11.9,12,5,1);bar(-17.4,19,6,-1);
      bar(17.5,34,6,1);
      for(const v of [20.4,23.3,26.2,29.1])seat(13.16,v,1);
      for(const u of [-12,-7,-2,3,8,16.9])solid(u,2.35,.8,.8,1.12,'cocktail');
      for(const v of [8,12,21,25,29])solid(18.22,v,.81,.81,1.12,'cocktail');
      for(const u of [-15,-9.6,-4.6,.55,5.4,13.8])plant(u,1.66);
      for(const u of [-14,-9,-4,1,6])plant(u,6.53);
      for(const v of [5,10,19,23,27,31])plant(19,v);
    } else if(i===1) {
      solid(DOOR,7.65,4.1,5.3,H,'shaft');
      glass(0,a,39,.2);
      bar(-16.9,30,9,-1);bar(17,19,10,1);
      for(const v of [8,11,14])seat(-18.65,v,-1);
      for(const u of [-4,3,10])for(const v of [9.5,13,16.5])seat(u,v,1);
      for(const u of [-7,11])for(const v of [11,21,31])solid(u,v,.54,.54,H,'pier');
    } else {
      glass(2.5,a,23,.18);
      if(i===3) {
        rail(-14.25,a,10.5,.14);rail(l,16.5,.14,19);
        glass(-9,12,.14,10);glass(-9,23,.14,6);
        bar(11.9,14,6,1);bar(-6.95,12.5,5,-1);bar(-17.3,11,5,-1);
        for(const v of [10.5,13.4,16.3,20.7,23.6])seat(-10,v,1);
        for(const v of [14.5,17.2,21.5,24])plant(-18.7,v);
        for(const u of [-1.25,7.25])solid(u,8.2,.92,2.4,H,'pier');
      } else {
        for(const [u,v,w,d] of [[2.25,10.5,15.5,.12],[-5.5,12.525,.12,4.05],
          [-2.525,14.55,5.95,.12],[.45,18.175,.12,7.25],[5.225,21.8,9.55,.12],
          [10,16.15,.12,11.3]])rail(u,v,w,d);
        bar(11.86,22.95,5,1);bar(-6.97,10,4,-1);
        for(const v of [21.5,24.3])seat(-8.24,v,-1);
      }
      for(const v of [18.8,21.7,24.6])if(i===3||v<20)seat(13.2,v,1);
    }
    solid(l,(front+b)/2,.18,b-front);
    solid((l+side)/2,b,side-l,.2);
    if(i!==2)glass(r,(a+b)/2,.2,b-a);
    if(stage[i]) {
      const [x,z]=stage[i];
      solid(x,z,7.5,3.7,1.69,'stage');
    }
    if(i<3) {
      for(const s of [-1,1])rail(flight.u+s*flight.half,20.5,.1,9.1);
      rail(flight.u,i===1?16:25,2.3,.12);
    }
  }
  return {H,blocks,bars,seats,lamps,i,
    sharedStage:i===1,entrance:i===0?{u:DOOR,gap:1.98}:null,
    well:i>=2?stair:null,openAir:a=>outdoor(i,a)};
}

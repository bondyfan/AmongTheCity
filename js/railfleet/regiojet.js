import { sides, rubber, steel, charcoal } from './geometry.js';
import { buffers } from './gear.js';

// 193 205-2 in its yellow lease livery. Distances along the cab are
// measured back from the coupling face, heights from the coach origin.
export const gold=0xffb414;
const sill=0x45464a, graphite=0x484c52, silver=0xc9d2d7, gasket=0x13181e;
const cabEnd=2.64, brow=3.065, chin=1.77, ledge=.625;
const rake=.405;
const setback=y=>.55+Math.max(0,y-chin)*rake;
const roofEdge=3.01;

// Each cross-section runs from the flat front around the corner to the
// door jamb. The silver border narrows as it wraps onto the yellow side.
function hood({b,far},s,d) {
  const x=m=>d*(s.front-m), half=s.width/2;
  // height, face depth, front half-width, shoulder radius, side seam
  const rows=[
    [.035,.76,1.235,.49,1.45],[ledge,.55,1.235,.46,1.45],
    [chin,.55,1.235,.46,1.21],[1.84,setback(1.84),1.235,.46,1.33],
    [brow,setback(brow),1.15,.59,2.14],[3.29,1.205,1.11,.63,2.35],
    [3.455,1.45,1.04,.67,2.50],[3.52,1.73,.98,.69,2.54],
  ];
  const section=([y,m,w,r,seam],t)=>{
    const wide=half-Math.max(0,y-brow)**2*1.92;
    const steps=far?2:8, arc=[];
    for(let i=0;i<=steps;i++){
      const angle=Math.PI*.5*i/steps;
      arc.push([x(m+r*(1-Math.cos(angle))),y,t*(w+(wide-w)*Math.sin(angle))]);
    }
    const edge=[x(seam),y,t*wide], end=[x(cabEnd),y,t*wide];
    return {arc,edge,end};
  };
  for (const t of sides) {
    for(let i=1;i<rows.length;i++){
      const a=section(rows[i-1],t), c=section(rows[i],t);
      const surround=i===1?sill:i===2?gold:silver;
      const paint=i===1?sill:i<=4?gold:silver;
      b.strip(surround,a.arc,c.arc);
      b.face(surround,a.arc.at(-1),a.edge,c.edge,c.arc.at(-1));
      b.face(paint,a.edge,a.end,c.end,c.edge);
      if(i===4) continue; // glazing
      const centre=row=>[x(row[1]),row[0],0];
      b.face(i>4?graphite:surround,centre(rows[i-1]),a.arc[0],c.arc[0],centre(rows[i]));
    }
    const cap=section(rows.at(-1),t);
    const centre=[x(cabEnd),3.52,0];
    b.face(graphite,centre,[x(1.73),3.52,0],cap.arc[0]);
    for(let i=1;i<cap.arc.length;i++) b.face(graphite,centre,cap.arc[i-1],cap.arc[i]);
    b.face(graphite,centre,cap.arc.at(-1),cap.end);
  }
  b.box(x(cabEnd-.055),1.68,0,.1,3.22,s.width-.14,0x26303a);
  if(!far) {
    b.box(x(1.32),1.76,0,1.17,.23,2.4,charcoal);
    for(const t of sides){
      b.box(x(1.975),2.46,t*1.283,1.295,1.21,.06,0x35424b);
      b.box(x(1.53),1.91,t*.56,.23,.19,.61,gasket,-d*.32);
      b.box(x(2.28),2.18,t*.53,.19,.84,.48,0x444c57,-d*.1);
      b.box(x(2.32),2.69,t*.53,.17,.22,.35,rubber);
    }
  }
}

function front({b,far,glass,lamps,high,labels},s,d) {
  const x=m=>d*(s.front-m);
  const at=(z,y,lift=0)=>[x(setback(y)-lift),y,z];
  const lens=(y,z,r,depth,color,batch=b)=>batch.disc(x(setback(y)-depth),y,z,r,r,color,'x',far?8:16);
  for(const t of sides) {
    const pt=(z,y,h)=>at(t*z,y,h);
    const panel=(ink,h,l,r,y,L,R,Y,batch=b)=>
      batch.face(ink,pt(l,y,h),pt(r,y,h),pt(R,Y,h),pt(L,Y,h));
    // Two recessed panes, rubber reveal, lower service hatches and wipers.
    panel(silver,0,0,1.235,1.84,0,1.226,1.956);
    panel(silver,0,1.19,1.226,1.956,1.11,1.15,brow);
    panel(gasket,0,0,.067,1.956,0,.067,brow);
    panel(gasket,0,1.12,1.19,1.956,1.043,1.11,brow);
    panel(gasket,.002,.066,1.19,1.956,.066,1.185,2.02);
    panel(gasket,.002,.066,1.12,3.006,.066,1.11,brow);
    panel(far?0x57727b:0x75918c,0,.065,1.121,2.016,.065,1.05,3.011,far?b:glass);
    panel(0x424950,.004,0,.019,1.958,0,.019,brow);
    panel(graphite,.013,.59,1.105,1.827,.59,1.115,1.884);
    b.rod(pt(.54,1.81,.062),pt(.14,2.48,.062),.033,gasket);
    if(!far){
      panel(0x283440,-.032,.065,1.06,2.89,.065,1.06,3.033);
      b.rod(pt(.46,1.81,.058),pt(.115,2.43,.058),.018,graphite);
      b.rod(pt(.17,2.06,.044),pt(.109,2.93,.044),.025,gasket);
      b.box(x(.491),1.803,t*.50,.104,.073,.189,rubber);
    }

    // Tapered ribs and the twin lights in a single bevelled metal bezel.
    for(let j=0;j<4;j++){
      const y=.714+j*.176, inner=.206+.032*j, outer=y+.022*j;
      b.face(gasket,pt(inner,y,.014),pt(.939,outer,.014),pt(.939,outer+.043,.014),pt(inner+.009,y+.041,.014));
      if(!far) b.face(0xffc239,pt(inner,y-.022,.003),pt(.939,outer-.022,.003),
        pt(.939,outer,.014),pt(inner,y,.014));
    }
    b.face(gasket,pt(.904,.709,.021),pt(1.23,.709,.021),pt(1.23,1.418,.021),pt(.91,1.363,.021));
    panel(0x969da0,.024,.944,1.203,.752,.944,1.203,1.366);
    for(const y of [.907,1.203]){
      lens(y,t*1.071,.248,.028,0x353c40);
      if(!far){
        lens(y,t*1.071,.209,.031,0x959c99);
        lens(y,t*1.071,.177,.034,0x27323a);
      }
    }
    if(lamps) lens(.907,t*1.071,.154,.039,0xffffff,lamps);
    if(far) continue;
    panel(gasket,.014,1.151,1.181,.63,1.151,1.181,chin);
    panel(gasket,.013,0,1.181,1.732,0,1.181,1.757);
    b.rod(pt(.177,.639,.018),pt(.306,1.282,.018),.012,0xc58218);
    b.rod(pt(.306,1.282,.018),pt(.906,1.35,.018),.012,0xc58218);
    b.box(x(.686),.119,t*1.18,.135,.081,.133,0xe29d26);
  }
  // The upper marker follows the rake. A box inset in the roof would
  // occlude the bottom of the lens from track level.
  b.face(rubber,at(-.31,brow,.027),at(.31,brow,.027),at(.29,3.36,.055),at(-.29,3.36,.055));
  lens(3.21,0,.235,.114,steel);
  lens(3.21,0,.183,.118,rubber);
  if(high) lens(3.21,0,.153,.124,0xffffff,high);
  labels.add('regio',x(.531),1.533,0,1.02,.198,0xffffff,d,'x');
  if(!far) labels.add('193 205-2',x(.53),1.609,-.853*d,.437,.103,charcoal,d,'x');
}

function flank({b,labels,far},s,t) {
  const r=s.front-cabEnd, W=s.width/2;
  const panel=(x,y,w,h,ink,lift=0)=>{
    const z=(W+lift)*t;
    b.face(ink,[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]);
  };
  panel(0,(ledge+roofEdge)/2,2*r,roofEdge-ledge,gold);
  panel(0,(ledge+.035)/2,2*r,ledge-.035,sill);
  const bevel=x=>[roofEdge,brow,3.29,3.455,3.52].map(y=>[x,y,t*(W-Math.max(0,y-brow)**2*1.92)]);
  b.strip(graphite,bevel(-r),bevel(r));
  panel(0,3.009,2*r,.053,rubber,.003);
  for(const f of sides){
    const door=f*(r-.48);
    panel(door,1.83,.796,2.195,rubber,.008);
    panel(door,1.83,.747,2.142,0xffbc21,.012);
    panel(door,2.43,.53,.822,gasket,.018);
    panel(door,2.43,.432,.709,0x30414a,.023);
    if(far) continue;
    panel(f*r,.035+(3.01-.035)/2,.023,3.01-.035,0x754f23,.006);
    panel(door,.413,.59,.395,rubber,.012);
    for(let i=0;i<4;i++) b.box(door,-.12+i*.219,t*(W-.024),.55,.041,.135,steel);
    b.box(door+f*.245,1.013,t*(W+.048),.17,.048,.065,steel);
    for(const side of sides){
      const x=door+side*.448;
      b.box(x,1.468,t*(W+.049),.026,1.64,.031,steel);
      for(const y of [.65,2.28]) b.box(x,y,t*(W+.025),.039,.044,.071,rubber);
      for(let j=0;j<3;j++) panel(door+side*.332,1.05+.773*j,.044,.134,charcoal,.031);
    }
    b.disc(door-f*.637,2.76,t*(W+.011),.136,.136,steel);
    b.disc(door-f*.637,2.76,t*(W+.014),.096,.096,rubber);
    labels.add(f===t?'2':'1',door+f*.572,.928,t*(W+.017),.112,.135,sill,t);
    // Rain gutter, roof joints and intake banks.
    for(let j=0;j<3;j++){
      const m=f*(1.9+j*1.72);
      b.strip(rubber,bevel(m-.014).map(([x,y,z])=>[x,y,z+t*.008]),
        bevel(m+.014).map(([x,y,z])=>[x,y,z+t*.008]));
    }
    for(let j=0;j<6;j++) {
      const v=.084+j*.041;
      b.box(f*4.838,roofEdge+v,t*(W-1.92*(v-.055)**2),1.35,.028,.04,0x202730);
    }
    for(let i=0;i<5;i++) panel(f*(2.88+i*.357),.354,.244,.04,0xadada6,.008);
    panel(door-f*.88,.354,.434,.172,rubber,.008);
    panel(door-f*.88,.354,.372,.113,steel,.012);
  }
  labels.add('regio',-t*2.35,2.04,t*(W+.012),5.31,1.112,0xffffff,t);
  if(far) return;
  labels.add('D-ELOC   91 80 6 193 205-2',0,.388,t*(W+.014),3.29,.145,0xe4e5e3,t);
  labels.add('EUROPEAN LOCOMOTIVE LEASING',t*4.04,1.026,t*(W+.014),2.26,.205,rubber,t);
}

export function regioVectron(k,s) {
  const {b,far}=k, r=s.front-cabEnd;
  for(const d of sides) {
    hood(k,s,d);
    front(d===1?k:{...k,lamps:null,high:null},s,d);
    buffers(b,d*s.front,d,far,null);
    b.box(d*(s.front-.735),-.151,0,.29,.357,2.165,0x515557);
    if(!far){
      b.box(d*(s.front-.578),-.293,0,.025,.071,2.12,steel);
      for(const t of sides){
        b.box(d*(s.front-.49),.145,t*.604,.074,.57,.084,rubber);
        b.box(d*(s.front-.5),-.11,t*.497,.088,.128,.239,rubber);
        b.disc(d*(s.front-.132),.456,t*.404,.082,.082,0xbd401f,'x');
      }
    }
    flank(k,s,d);
  }
  b.box(0,3.48,0,2*r,.08,2.265,graphite);
  b.box(0,.089,0,2*r,.132,s.width-.08,rubber);
}

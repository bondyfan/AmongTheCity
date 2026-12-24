import { STABLE as y, SHED } from './stamps.js';

const dark=0x39271d, pine=0x995d32, amber=0xc0884b, iron=0x353330, zinc=0x6a6560;
const boards=[0x985e38,0x885735,0xa06c41,0x774832,0x8b5231];

export function stableY(x,z) {
  if (x>=106.1 && x<=120.5 && z>=-.24 && z<=6.24 ||
      x>=112.9 && x<=120.5 && z>=-12.54 && z<0) return y;
  if (x>=109 && x<=114 && z>=-25 && z<=-21) return SHED;
  return null;
}

// Pan Estate 126, 117, 115. The L and lean-to follow the surface
// model. Internal partitions and fittings outside the photos are estimates.
export function stable(k) {
  k.zone('Stáje');
  const {box,rod,block,solid,rand}=k;
  function wall(x,z,w,d,bottom=0,top=2.76,inside=false) {
    const n=Math.ceil((top-bottom)/.19), h=(top-bottom)/n;
    solid(x,y+(top+bottom)/2,z,w,top-bottom,d);
    for(let i=0;i<n;i++) {
      const col=inside?[0xc88947,0xd19352,0xc2833e][i%3]:boards[(i*3+Math.floor(x))%5];
      box(x,y+bottom+h*(i+.5),z,w,h-.005,d,col,'wood');
    }
    box(x,y+(top+bottom)/2,z,w-.027,top-bottom,d-.027,dark);
  }
  function roof(x,z,w,d,alongX=false,base=y,high=2.78,rise=1.44) {
    const angle=alongX?Math.PI/2:0, run=w/2+.5;
    const at=(u,h,v)=>[x+(alongX?v:u),base+h,z+(alongX?-u:v)];
    const tilt=Math.atan2(rise,run), width=Math.hypot(run,rise);
    const panel=(u,h,v,a,b,c,col,r=0,kind)=>box(...at(u,h,v),a,b,c,col,kind,0,angle,r);
    for(const s of [-1,1]) {
      const r=-s*tilt;
      panel(s*run/2,high+rise*.5,0,width+.05,.14,d+1,0x773b31,r);
      panel(s*run,high-.065,0,.11,.21,d+1.02,0x532c21);
      rod(at(s*(run+.07),high-.15,-d/2-.5),at(s*(run+.07),high-.15,d/2+.5),.12,zinc);
      const n=Math.ceil(d/.52);
      for(let j=0;j<=n;j++)
        panel(s*run/2,high+rise*.5+.086,(j/n-.5)*(d+.85),width,.031,.038,0x4e2a24,r);
      for(const end of [-1,1])
        panel(s*run/2,high+rise*.5-.035,end*(d+.98)/2,width+.19,.23,.086,0x81502c,r,'wood');
    }
    for(const end of [-1,1]) for(let i=0;i<11;i++) {
      const h=rise/11;
      panel(0,high+(i+.5)*h,end*(d/2-.06),w*(1-i/11),h,.115,boards[i%5],0,'wood');
    }
    rod(at(0,high+rise+.05,-d/2-.57),at(0,high+rise+.05,d/2+.57),.168,0x562621);
  }
  box(116.7,y-.21,-6.27,7.6,.42,12.54,0x696052,'soil');
  box(113.3,y-.21,3,14.4,.42,6.48,0x7d7462);
  roof(116.7,-3.15,7.6,18.78);
  roof(109.65,3,6.48,7.1,true,y,2.77,1.26);
  box(116.7,y+2.724,-3.15,7.5,.11,18.72,0x67452c,'wood');
  box(109.62,y+2.724,3,7.04,.11,6.42,0xba7b42,'wood');
  wall(120.38,-3.15,.22,18.78);
  wall(116.7,-12.43,7.54,.21);
  wall(116.7,-.11,7.54,.22);
  wall(116.7,6.12,7.54,.22);

  // Three pairs of open stalls, half-height dividers and sliding doors.
  for(let i=0;i<3;i++) {
    const z=-10.3+i*4.06;
    if(i)wall(116.66,z-2.03,7.36,.135,0,2.61);
    wall(118.11,z,4.35,.116,0,1.17);
    box(115.95,y+1.33,z,.079,2.66,.08,iron);
    wall(113.06,z-1.42,.19,1.18);
    wall(113.06,z+1.42,.19,1.18);
    wall(113.06,z,.19,1.74,2.29);
    for(const end of [-1,1]) {
      box(112.92,y+1.15,z+end*.855,.14,2.3,.142,dark,'wood');
      box(112.82,y+1.08,z+end*1.41,.068,2.13,1.04,pine,'wood');
      for(const h of [.25,1.9]) box(112.77,y+h,z+end*1.41,.045,.093,1.04,iron);
      box(112.75,y+1.08,z+end*1.41,.052,.09,1.95,dark,'wood',end*1.02);
      const cz=z+end*.98;
      box(117.54,y+.026,cz,5.02,.089,1.84,0x957038,'soil');
      for(let n=0;n<68;n++) {
        const X=115.16+4.78*rand(), Z=cz+(rand()-.5)*1.62;
        box(X,y+.078+rand()*.028,Z,.17+rand()*.21,.014,.026,
          n%2?0xc6a250:0x735022,'soil',0,rand()*3);
      }
      block(119.95,y+.63,cz,.51,.28,1.11,0x544e41);
      box(119.93,y+.78,cz,.42,.045,.99,0x353129);
    }
    box(116.65,y+2.62,z,.23,.063,1.22,0xffe6aa,'lamp');
    box(112.73,y+2.37,z,.12,.099,3.98,iron);
    box(112.64,y+2.53,z,.24,.13,.39,iron);
    box(112.57,y+2.46,z,.18,.11,.26,0xffc674,'lamp');
  }
  // Timber annex. Open doorway facing the yard, side door to the spare room.
  wall(106.2,3,.2,6.38,0,2.72,true);
  wall(106.55,-.11,.88,.22,0,2.73,true);
  wall(110.72,-.11,4.46,.22,0,2.73,true);
  wall(107.74,-.11,1.5,.22,2.25,2.73,true);
  for(const x of [106.98,108.5]) box(x,y+1.14,-.11,.115,2.28,.32,dark,'wood');
  box(107.74,y+2.25,-.11,1.62,.12,.32,dark,'wood');
  box(107.74,y+2.49,-.32,.42,.18,.23,iron);
  box(107.74,y+2.41,-.4,.31,.095,.15,0xffce8a,'lamp');
  box(109.3,y+1.11,-.29,1.45,2.21,.085,0x774627,'wood');
  for(const h of [.24,1.94]) box(109.3,y+h,-.34,1.45,.099,.042,dark);
  rod([109.82,y+1,-.38],[110,y+1,-.38],.032,iron);
  wall(113.02,.57,.17,1.16,0,2.72,true);
  wall(113.02,4.34,.17,3.56,0,2.72,true);
  wall(113.02,1.85,.17,1.43,2.23,2.72,true);
  wall(109.61,6.12,6.84,.22,0,.94,true);
  wall(109.61,6.12,6.84,.22,2.26,2.72,true);
  wall(106.91,6.12,1.38,.22,.94,2.26,true);
  wall(112.08,6.12,1.86,.22,.94,2.26,true);
  for(const x of [108.49,110.26]) {
    solid(x,y+1.6,6.12,1.78,1.36,.2);
    for(const dx of [-.87,0,.87]) box(x+dx,y+1.6,6.12,.071,1.39,.22,dark);
    for(const h of [.94,1.37,1.86,2.26]) box(x,y+h,6.12,1.77,.058,.22,dark);
    box(x,y+.93,5.99,1.8,.07,.37,amber,'wood');
  }
  // Matching tile field, pine ceiling, pipes, washbasin and tack rail.
  for(let row=0;row<12;row++) for(let col=0;col<13;col++)
    box(106.55+col*.51,y+.003,.25+row*.5,.505,.016,.495,
      (row+col)%3===0?0xc0ad8e:0xd3c09d,'soil');
  for(let i=0;i<27;i++) box(106.39+i*.246,y+2.66,3,.239,.05,6.03,amber,'wood');
  for(const x of [108.2,111.1]) {
    box(x,y+2.59,3,.29,.12,1.53,iron);
    box(x,y+2.52,3,.23,.062,1.41,0xfff6d6,'lamp');
  }
  block(109.2,y+.46,5.62,4.34,.13,.55,amber,'wood');
  box(109.2,y+.76,5.89,4.34,.47,.074,pine,'wood');
  for(const x of [108,110.14]) {
    box(x,y+.78,4.74,1.83,.083,.93,0xd39b56,'wood');
    solid(x,y+.42,4.74,1.83,.84,.93);
    for(const s of [-1,1]) for(const t of [-1,1])
      box(x+s*.78,y+.38,4.74+t*.38,.09,.76,.09,pine,'wood');
    box(x,y+.21,5.67,1.53,.39,.39,pine,'wood');
  }
  block(106.55,y+.89,2.33,.57,.22,.86,0xe4ddca);
  box(106.55,y+1.01,2.33,.42,.02,.72,0x948f82);
  rod([106.35,y+1.24,2.33],[106.62,y+1.24,2.33],.048,zinc);
  rod([106.59,y+.19,2.33],[106.59,y+.87,2.33],.077,0xe2e1cd);
  for(const h of [.16,1.44,2.24]) rod([106.36,y+h,.29],[106.36,y+h,5.76],.049,zinc);
  box(106.39,y+1.77,3.05,.072,.77,.56,dark);
  box(106.44,y+1.77,3.05,.04,.7,.5,0xa9b8b8);
  box(106.41,y+1.89,1.39,.16,.28,.41,0x484441);
  for(const z of [.54,2.33,4.29]) rod([106.36,y+1.43,z],[106.36,y+2.26,z],.032,zinc);
  rod([106.36,y+1.43,2.33],[106.36,y+1.22,2.33],.042,zinc);
  for(const z of [3.68,4.35,5.02]) {
    rod([106.32,y+1.87,z],[106.84,y+1.87,z],.05,iron);
    for(const t of [-1,1]) rod([106.62,y+1.87,z+t*.085],[106.5,y+.81,z+t*.16],.033,dark);
    rod([106.5,y+.81,z-.16],[106.5,y+.81,z+.16],.043,dark);
    box(106.58,y+1.78,z,.49,.28,.43,0x603622,'wood');
    for(const sign of [-1,1]) {
      box(106.59,y+1.63,z+sign*.214,.34,.41,.075,0x382319,'wood',0,0,.1);
      rod([106.61,y+.93,z+sign*.16],[106.61,y+1.02,z+sign*.16],.051,0x907451);
    }
  }
  // Wood-burning stove and flue, then a bunk in the separate room.
  block(111.94,y+.51,.63,.77,1.02,.65,0x282625);
  box(111.94,y+.54,.97,.56,.45,.06,zinc);
  box(111.94,y+.54,1.01,.44,.33,.041,0x1b1715);
  rod([111.94,y+.93,.63],[111.94,y+4.24,.63],.19,iron);
  rod([111.94,y+4.24,.63],[111.94,y+4.33,.63],.32,zinc);
  block(114.53,y+1.03,5.59,1.79,2.06,.76,0x83512c,'wood');
  for(const x of [114.1,114.96]) {
    box(x,y+1.04,5.18,.81,1.96,.07,0xa16837,'wood');
    box(x,y+1.06,5.13,.14,.04,.055,iron);
  }
  block(118.72,y+.24,4.72,2.2,.48,1.32,pine,'wood');
  box(118.72,y+.55,4.72,2.15,.18,1.29,0xdcd3bd);
  box(119.42,y+.7,4.72,.45,.14,.87,0xe6e1d6);
  box(116.7,y+2.62,3,.28,.06,1.26,0xffe6b3,'lamp');

  // Porch over the west end and small freestanding hay shelter uphill.
  box(104.92,y+2.32,3,2.85,.13,4.53,0x784138,'wood',0,0,.158);
  for(const z of [.98,5.02]) block(103.7,y+.88,z,.17,2.5,.17,dark,'wood');
  roof(111.5,-23,5,4,false,SHED,2.41,.97);
  box(111.5,SHED-.16,-23,5,.32,4,0x656250,'soil');
  for(const x of [109.1,113.9]) block(x,SHED+1.21,-23,.2,2.42,4,pine,'wood');
  block(111.5,SHED+1.21,-24.91,4.9,2.42,.18,boards[2],'wood');
  for(let j=0;j<3;j++) for(let i=0;i<3-j;i++) {
    const x=110.03+i*1.17+j*.53;
    block(x,SHED+.34+j*.65,-24,1.15,.65,1.19,0xc39c52,'soil');
    for(const t of [-1,1])box(x+t*.27,SHED+.34+j*.65,-24,.023,.67,1.21,0x65512d);
  }
}

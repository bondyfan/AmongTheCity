// Podkladová data ČÚZK, RÚIAN 3851401 and Ortofoto ČR.
// Local metres at the lower courtyard doors, +x towards the pool, +z downhill.
export const X = 140127.123, Y = 367.25, Z = 97119.811, ANGLE = .39;
const c = Math.cos(ANGLE), s = Math.sin(ANGLE);
export const worldXZ = (x,z) => [X+c*x+s*z, Z-s*x+c*z];
// Reception is one storey above the courtyard, directly off the west terrace.
const [doorX,doorZ]=worldXZ(-5.45,-7.3);
export const hotelMark = { x:doorX, z:doorZ, kind:'club', label:'Moulin Rouge · Březůvky' };
export const local = (x,z,y=Y) => ({x:c*(x-X)-s*(z-Z), z:s*(x-X)+c*(z-Z), y:y-Y});
export const plot = (x,z) => x>X-65 && x<X+145 && z>Z-140 && z<Z+45;
export const stripX = z => -10.7 - .063*z;
export const stripY = z => -.08 + Math.max(0,-16-z)*.073;
// Keep the planted end and the path to the pond out of the game's stall row.
export const hotelLot = { t:'parking', _townLot:true, o:[[-3.34,-23],[3.34,-23],[3.34,-55],[-3.34,-55]]
  .map(([dx,z])=>worldXZ(stripX(z)+dx,z)) };

export function replacesHotel(b) {
  return b.u === 'hotel' && b.o?.some(([x,z]) => Math.abs(x-140118)<2 && Math.abs(z-97111)<2);
}
const path=[[26,-21],[55,-30],[62,-42],[100,-8]];
function byPath(p) {
  if(p.x<24 || p.x>102 || p.z> -6 || p.z< -44) return false;
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1], dx=path[i][0]-x, dz=path[i][1]-z;
    const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz)));
    if((p.x-x-dx*t)**2+(p.z-z-dz*t)**2<1.6) return true;
  }
  return false;
}
export function maintained(x,z) {
  if (!plot(x,z)) return false;
  const p=local(x,z);
  return p.x>-18.3 && p.x<59 && p.z>-17 && p.z<20 || onApron(p.x,p.z,.8) ||
    p.z < -13 && p.z > -60 && Math.abs(p.x-stripX(p.z)) < 4 ||
    p.x>-7 && p.x<27 && p.z>-110 && p.z< -16 ||
    p.x>=94 && p.x<133 && p.z>-28 && p.z<14 || byPath(p);
}
export function built(x,z) {
  if (!plot(x,z)) return false;
  const p=local(x,z);
  return p.x>-15 && p.x<58 && p.z>-14 && p.z<6 ||
    p.x>6 && p.x<58 && p.z>=6 && p.z<20;
}

// Independent of tile arrival order, shared by wheels, terrain, grass and the worker.
export const hotelGrade = [
  {pts:[[-20,-16],[57,-16],[57,19],[-20,19],[-24,9],[-24,2]].map(p=>worldXZ(...p)),
    closed:true, mode:'set', base:Y-.08, prof:[[-20,0,1],[1,0,1],[11,0,0]]},
  {pts:[-16,-60].map(z=>worldXZ(stripX(z)-3,z)),
    mode:'set', base:[Y-.08,Y+stripY(-60)], prof:[[-11,0,0],[-7,0,1],[7,0,1],[11,0,0]]},
];

export function inHall({x,z}) {
  return x>=-5.45 && x<=29.1 && z>=-11.2 && z<=0 ||
    x>=7.7 && x<=15.8 && z>=0 && z<=7.3 ||
    x>=16 && x<=28.4 && z>=0 && z<=10.85;
}
export function inWing({x,z}) {
  return x>=40.35 && x<=54.15 && z>=-11.5 && z<=18.3 ||
    x>=28.1 && x<=40.65 && z>=7.9 && z<=10.8;
}
export const stairY = x => Math.min(3.15,-.08+Math.ceil((x+14.7)/.3)*3.23/18);
export function porch({x,z}) {
  if (x>=-9.3 && x<=-5.2 && z>=-11.2 && z<=4.2) return 3.15;
  if (x>=-14.7 && x< -9.3 && z>=-8.6 && z<=-6) return stairY(x);
  return null;
}
// Set the throat of the drive against the diagonal road edge in the bend.
export const apron={x:-17.87,z:8.24,yaw:.572,width:4.34,length:7.7};
const ac=Math.cos(apron.yaw), as=Math.sin(apron.yaw);
function onApron(x,z,pad=0) {
  const u=x-apron.x, v=z-apron.z;
  return Math.abs(ac*u-as*v)<=apron.width/2+pad && Math.abs(as*u+ac*v)<=apron.length/2+pad;
}
export function drive({x,z}) {
  if (z>=-58 && z<=-15 && Math.abs(x-stripX(z))<=3.35) return stripY(z)+.104;
  if (x>=-17.5 && x<=7.7 && z>=4.2 && z<=12.6 || x>=-5.2 && x<=7.7 && z>=0 && z<=4.2 ||
      x>=-15 && x<=-5.5 && z>=-17 && z<=-11.2) return -.025;
  return onApron(x,z) ? -.036 : null;
}

// Resolve a capsule against the actual joined wall segments, including moving doors.
export function resolve(p,r,lo,hi,boxes) {
  let hit=false;
  for (const b of boxes) {
    if(b.broken)continue;
    if (lo>=b.y1 || hi<=b.y0 || p.x<=b.x0-r || p.x>=b.x1+r || p.z<=b.z0-r || p.z>=b.z1+r) continue;
    const dx=p.x-Math.max(b.x0,Math.min(p.x,b.x1)), dz=p.z-Math.max(b.z0,Math.min(p.z,b.z1));
    const d=Math.hypot(dx,dz);
    if (d>=r) continue;
    if (d>0) {
      p.x+=dx*(r/d-1); p.z+=dz*(r/d-1);
    } else {
      const a=p.x-b.x0, b1=b.x1-p.x, c=p.z-b.z0, e=b.z1-p.z, min=Math.min(a,b1,c,e);
      if (min===a) p.x=b.x0-r;
      else if (min===b1) p.x=b.x1+r;
      else if (min===c) p.z=b.z0-r;
      else p.z=b.z1+r;
    }
    hit=true;
  }
  return hit;
}

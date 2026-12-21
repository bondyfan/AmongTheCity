// Na Hrádku 98, Pardubice. Work from the west jamb of the Míru elevation.
// x goes east, z out onto the pavement. The two eastern bays are another unit
// (the clothes node is 14.01 m along the same wall). Never match by name alone.
export const EPEE_ID = 141558380;
export function isEpee(f) {
  return f.u === 'cafe' && f.n === 'epeé' && f.o?.length === 9 &&
    f.o[1][0] === 1261.7 && f.o[1][1] === -583.9 &&
    f.o[2][0] === 1244.3 && f.o[2][1] === -578.7;
}

const length = Math.hypot(17.4,5.2);
const c = 17.4/length, s = 5.2/length;
export const angle = Math.atan2(s,c);
export const width = length*5/7;
export const door = width/2;
export const bays = [[.59,door-1.54],[door-1,door+1],[door+1.54,width-.59]];
export function world(x,z) {
  return {x:1244.3+c*x+s*z, z:-578.7-s*x+c*z};
}

export function atCounter(x,z) {
  const u = c*(x-1244.3)-s*(z+578.7), d = s*(x-1244.3)+c*(z+578.7);
  return (u>1 && u<5.96 && d>-5.25 && d<-3.42) ||
    (u>7 && u<10.9 && d>-6.34 && d<-4.63);
}

export function cafeFloor(plan) {
  const {hu,hv} = plan.fr;
  const partition = (x,z,a,b) => ({
    u0:hu-x,v0:hv+z,u1:hu-a,v1:hv+b,hTop:plan.sH-.3,hBot:0,gaps:[],kind:'wall',
  });
  return {rooms:[],walls:[
    partition(width,0,width,-11.7),
    partition(.3,-11.7,5.4,-11.7),
    partition(7.5,-11.7,width,-11.7),
  ]};
}

// Keep real destructible piers, threshold and panes in the building's own
// spatial hash. The central pair of leaves is folded back at the jambs.
export function frontage(out,plan,push) {
  const y = plan.y0;
  function part(x1,x2,lo,hi,z,depth,color,glass=false) {
    const p = world((x1+x2)/2,z);
    const piece = push(out,p.x,y+(lo+hi)/2,p.z,(x2-x1)/2,(hi-lo)/2,depth/2,
      angle,color,glass?'glass':'ext',glass,1,1);
    piece.leaf='ext';
    if (glass) piece.plain=piece.epeePane=true;
    else piece.pin=true;
  }
  let start=0;
  for (const [a,b] of bays) {
    part(start,a,0,plan.sH,-.215,.43,0xe9ce95);
    part(a,b,2.67,plan.sH,-.215,.43,0x44332f);
    if (a !== door-1) {
      part(a,b,0,.43,-.21,.42,0x79695d);
      part(a,b,.43,2.67,-.255,.032,0x8e9b9e,true);
    } else {
      part(a,b,-.12,.15,.22,.46,0xb7ae9f);
      part(a,b,-.12,.30,-.20,.42,0xc3b9ab);
    }
    start=b;
  }
  part(start,width,0,plan.sH,-.215,.43,0xe9ce95);
}

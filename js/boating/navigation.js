import { polygonArea } from '../geo.js';
import { isPooled } from '../riverpools.js';

export const ocean = Symbol('ocean');
export const MIN_LAKE_AREA = 250000; // 25 ha, equivalent to a 500 m square
const shapes = new WeakMap();

// Each map feature belongs to its first vertex's tile. All 120 m cells
// reference that same object, even on the opposite shore of Lipno.
function shape(w) {
  if (shapes.has(w)) return shapes.get(w);
  const outer=Math.abs(polygonArea(w.o));
  let area=outer, perimeter=0;
  for (const hole of w.i??[]) area-=Math.abs(polygonArea(hole));
  for (let i=0,j=w.o.length-1;i<w.o.length;j=i++) {
    perimeter+=Math.hypot(w.o[i][0]-w.o[j][0],w.o[i][1]-w.o[j][1]);
  }
  // The compact map usually labels both rivers and ponds "water". A
  // tributary crossing a compact pond mustn't grant a river exemption.
  const river=isPooled(w) || (area>=10000 && perimeter*perimeter>45*outer &&
    ![w.t,w.water].some(t=>['pond','lake','reservoir'].includes(t)));
  const result={lake:area>=MIN_LAKE_AREA,river};
  shapes.set(w,result);
  return result;
}

export function supportsBoats(w,traffic=false) {
  if (w===ocean) return !traffic;
  if (!w?.o || w.pool || w.wetland || w.intermittent==='yes' ||
      [w.t,w.water,w.natural,w.waterway].some(t=>t &&
        !['water','lake','pond','reservoir','river','riverbank','canal','sea','ocean'].includes(t))) return false;
  const s=shape(w);
  return s.river || (!traffic && s.lake);
}

// The Florida depth mask contains inland ponds as well as the Atlantic.
// Flood only to open sea or the area threshold (625 cells at 20 m).
// Remember just the last patch, never a second copy of the whole chart.
const patches=new WeakMap();
function openCoast(sea,x,z) {
  const u=sea.uniforms, box=u.uBox.value;
  const {width:w,height:h,data}=u.uMap.value.image;
  const i=Math.floor((x-box.x)*w/box.z),j=Math.floor((z-box.y)*h/box.w);
  if(i<0 || i>=w || j<0 || j>=h) return true;
  const start=j*w+i, last=patches.get(data);
  if(last?.cells.has(start)) return last.large;
  if(!data[2*start]) return false;
  const cells=new Set([start]), cellArea=box.z*box.w/(w*h);
  let large=false;
  for(const k of cells) {
    if(cells.size*cellArea>=MIN_LAKE_AREA || k<w || k>=w*(h-1) || k%w===0 || k%w===w-1) {
      large=true;
      break;
    }
    for(const n of [k-w,k+w,k-1,k+1]) if(data[2*n]) cells.add(n);
  }
  patches.set(data,{cells,large});
  return large;
}

// Overlapping discs require an uninterrupted route from the hull to a
// turning area 80 m across. An inlet on a huge lake can still be tiny.
const rays=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
const stations=[[5,4],[12,8],[28,18],[55,36],[95,40],[140,40]];
function openLake(waters,w,x,z) {
  return rays.some(([dx,dz])=>{
    for (const [d,r] of stations)
      if (!waters.openDisc(w,x+d*dx,z+d*dz,r)) return false;
    // Sample away from the interpolated shoreline.
    return w!==ocean || openCoast(waters.sea,x+95*dx,z+95*dz);
  });
}

function openRiver(waters,w,x,z) {
  const f=waters.flow(w,x,z,true);
  if (!f.fx && !f.fz) return false;
  // Prague supplies an authored direction without a centre point.
  for (const offset of f.cx==null?[0,25,-25]:[0]) {
    const cx=f.cx??x+offset*f.fz, cz=f.cz??z-offset*f.fx;
    // A short inlet ending in the pond is not a continuous river axis.
    if (f.cx!=null && ![-96,96].every(d=>{
      const px=cx+d*f.fx,pz=cz+d*f.fz, end=waters.flow(w,px,pz,true);
      return end.cx!=null && Math.hypot(end.cx-px,end.cz-pz)<32;
    })) continue;
    // At 24 m intervals the 20 m discs still overlap by 32 m across.
    let clear=true;
    for (let d=-96;d<=96;d+=24) {
      if (!waters.openDisc(w,cx+d*f.fx,cz+d*f.fz,20)) { clear=false; break; }
    }
    if (!clear) continue;
    // A channel just across an island or a spit cannot serve this berth.
    const n=Math.ceil(Math.hypot(cx-x,cz-z)/4);
    for (let k=1;k<n;k++) {
      if (!waters.openDisc(w,x+(cx-x)*k/n,z+(cz-z)*k/n,3)) { clear=false; break; }
    }
    if (clear) return true;
  }
  return false;
}

// Only for placing unoccupied boats. Swimming, steering and remote
// helmsmen continue to use actual water and hull collisions everywhere.
export function roomToSail(waters,w,x,z,traffic=false) {
  if (!supportsBoats(w,traffic) || !waters.openDisc(w,x,z,2)) return false;
  if (w===ocean) return openLake(waters,w,x,z);
  const s=shape(w);
  return (s.river && openRiver(waters,w,x,z)) ||
    (!traffic && s.lake && openLake(waters,w,x,z));
}

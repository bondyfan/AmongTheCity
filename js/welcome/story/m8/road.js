import { d11At, REST } from '../../../d11.js';
import { routeCum, pointAt, trackRoute } from '../../../routeahead.js';
import { AUCTION } from './site.js';

export const start = { x: 154, z: -75.15, h: Math.PI, label: 'Sraz u hlavního nádraží' };
export const LOT = 47;
export const BERANKA = { x: -80088, z: -8629 };
export const GAP = 5.3; // First playable kilometre after the optional cut.
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function motorway(km, offset = 1.875) {
  const {x,z,dx,dz} = d11At(km,'W');
  return {x:x-dz*offset, z:z+dx*offset, h:Math.atan2(-dx,-dz)};
}

// Tile -17_-2, paved[9]. The doors face the service road behind the shop.
// Shuffle the tag assignment on replay. The lead driver's bay changes too.
export function bays(seed) {
  const tags = [74,41,LOT];
  return [-1,0,1].map((i,n) => ({
    x:-80124 + i*8, z:-8612 - i*2.7, h:2.51, number:tags[(n+seed)%tags.length],
  }));
}

export function keysAt({x,z,h}) {
  return {x:x+Math.sin(h)*3.95, z:z+Math.cos(h)*3.95};
}

// The one-way ramp for the shopping district is the LEFT fork (road 5596).
// The other one curves away onto the Prague ring. Tile -18_-2, Chlumecká,
// past the roundabout and into the driveway via service roads 419 and 1097.
const city = [
  [-82997.4,-7468.4],[-83042.7,-7472.1],[-83107,-7482.4],[-83135.3,-7488.1],
  [-83185.6,-7499.3],[-83255.1,-7517],[-83291.3,-7527],[-83356.5,-7547],
  [-83546.4,-7603.1],[-83614.3,-7622.1],[-83686.2,-7644.4],[-83716.4,-7654.4],
  [-83733.9,-7663.2],[-83744.8,-7670.1],[-83759.5,-7682.1],[-83768.5,-7691.7],
  [-83778,-7703.5],[-83798.2,-7728.5],[-83819.6,-7757.5],[-83844,-7794.8],
  [-83848.9,-7803.5],[-83850.4,-7809.4],[-83849.4,-7816.7],[-83847.1,-7823.1],
  [-83842.6,-7828.6],[-83832.3,-7835.4],[-83810.3,-7847.9],[-83747.1,-7883.1],
  [-83698,-7910.5],[-83679.1,-7919.1],[-83666.4,-7926.4],[-83630.8,-7950.5],
  [-83620.7,-7952.8],[-83615,-7952.8],[-83609.4,-7954.7],[-83605.1,-7958.1],
  [-83602.3,-7962.1],[-83600.5,-7968.4],[-83600.9,-7973.8],[-83602.7,-7978.3],
  [-83606.6,-7983],[-83609.4,-7986.5],[-83612.9,-7993.3],[-83618.5,-8024],
  [-83620.9,-8032.5],[-83656.8,-8161.8],[-83665.7,-8195.5],[-83672.9,-8227.6],
  [-83674.7,-8235.6],[-83682.5,-8234],[-83700,-8230.2],[-83708,-8228.6],
  [-83709.6,-8236.4],[AUCTION.x,AUCTION.z],
];

// Round a corner within its own lane, irrespective of how sparse the map
// vertices on either side are. Keep the start and the end at exact stops.
function curve(points) {
  const path = [points[0]];
  for (let i=1;i<points.length-1;i++) {
    const [x,z] = points[i];
    const approach = ([a,b]) => {
      const t = Math.min(.46, 9/Math.hypot(a-x,b-z));
      return [(a-x)*t,(b-z)*t];
    };
    const [ax,az] = approach(points[i-1]), [bx,bz] = approach(points[i+1]);
    for (let j=0;j<=4;j++) {
      const a = (1-j/4)**2, b = (j/4)**2;
      path.push([x+ax*a+bx*b,z+az*a+bz*b]);
    }
  }
  path.push(points.at(-1));
  return path;
}

export function drivePath(points) {
  const path = curve(points), cum = routeCum(path);
  const length = cum.at(-1);
  let index = 0;
  function at(s) {
    const out = {};
    index = pointAt(path,cum,Math.max(0,Math.min(length,s)),out,index);
    return out;
  }
  function heading(s) {
    const a=at(s-1.6), b=at(s+2);
    return Math.atan2(a.x-b.x,a.z-b.z);
  }
  const player = {};
  return {length, at, heading, locate: ({x,z})=>trackRoute(path,cum,x,z,player)};
}

export function escapeRoute({x,z}) {
  return drivePath([[x,z],[x-3,z-1],[x-9,-75.3],[121,-75.8],[111,-76.5],
    [110,-86],[110.6,-135],[114,-142],[115,-164],[115.2,-171.3],[140,-172],[168.5,-175.5],[214,-187.3]]);
}

export function shipment({x,z}) {
  const out = REST.find(s=>s.id==='beranka').W.mer;
  const merge = [[x,z],[x-6.5,z+9],[x-13,z+15],[x-24,-8622.6+(-80046.8-x+24)*.332],
    [-80194,-8573.7],[-80206.3,-8569.6],[-80226,-8549],[-80237.6,-8540.6],
    [out.x-1.6,out.z-4.6]];
  // Follow the shoulder first, then blend into the right lane. Move left
  // before the split. The calibrated line ends at D0.
  for (let i=309;i>=43;i-=3) {
    const km=i/100, lane=1.875 + 3.05*Math.max(0,(km-2.94)/.15)
      - 3.75*Math.min(1,Math.max(0,(.72-km)/.2));
    const p=motorway(km,lane);
    merge.push([p.x,p.z]);
  }
  return drivePath([...merge,[-82947.5,-7465.3],...city]);
}

// Elapsed screen seconds and metres above the launch mount. The coast,
// pitch programme and staging are choreographed for play, not telemetry.
export const MISSIONS = {
  slc40: {
    name: 'Falcon 9', pad: 'SLC-40', cabin: 'Crew Dragon',
    heavy: false, side: Infinity, core: 43, cutoff: 88, orbit: 94,
    altitude: 410000, speed: 7665, color: '#78eaff',
    path: [[0,0],[4,32],[8,220],[13,1140],[20,6250],[26,16100],[34,36200],
      [43,65200],[55,114000],[69,222000],[82,376000],[88,405000],[94,410000]],
  },
  lc39a: {
    name: 'Falcon Heavy', pad: 'LC-39A', cabin: 'Smyšlená pilotovaná varianta',
    heavy: true, side: 37, core: 53, cutoff: 100, orbit: 106,
    altitude: 740000, speed: 7487, color: '#ffbc77',
    path: [[0,0],[4,48],[8,320],[13,1650],[20,8100],[28,23200],[37,51000],
      [46,89000],[53,135000],[66,233000],[81,442000],[94,680000],[100,734000],[106,740000]],
  },
};
export const clamp = x => Math.max(0, Math.min(1, x));
export function smooth(a, b, x) {
  const t = clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
export function layer(h) {
  return h < 12000 ? 'Troposféra' : h < 50000 ? 'Stratosféra' :
    h < 85000 ? 'Mezosféra' : h < 700000 ? 'Termosféra' : 'Exosféra';
}

// Monotone cubic interpolation, with zero vertical speed at the ends.
function height(path, t) {
  if (t <= 0) return 0;
  const j = path.findIndex(p => p[0] > t);
  if (j === -1) return path.at(-1)[1];
  const slope = i => (path[i+1][1]-path[i][1]) / (path[i+1][0]-path[i][0]);
  const tangent = i => i === 0 || i === path.length-1 ? 0 : 2/(1/slope(i-1) + 1/slope(i));
  const [a,y] = path[j-1], [b,z] = path[j];
  const f = (t-a)/(b-a);
  return y + (z-y)*f*f*(3-2*f) + (b-a)*f*(1-f)*((1-f)*tangent(j-1)-f*tangent(j));
}

export function telemetry(m, t) {
  const h = height(m.path,t);
  const orbit = t >= m.orbit;
  const u = clamp((t-8)/(m.orbit-8));
  const downrange = (m.heavy ? 2060 : 1520) * u**3 + Math.max(0,t-m.orbit)*m.speed/1000;
  const pitch = Math.PI/2 * (0.62*smooth(8,m.core+18,t) + 0.38*smooth(m.core,m.orbit,t));
  const thrust = smooth(-1.6,0,t)*(1-smooth(m.core-1,m.core,t)) +
    smooth(m.core+1.6,m.core+2.6,t)*(1-smooth(m.cutoff-1,m.cutoff,t));
  const event = t < 0 ? 'Odpočet' : t < 5 ? 'Start' :
    t >= m.orbit ? 'Oběžná dráha' : t >= m.cutoff ? 'Oddělení kabiny' :
    t >= m.core && t < m.core+4 ? 'Oddělení 1. stupně' :
    t >= m.side && t < m.side+4 ? 'Oddělení bočních stupňů' :
    t >= 19 && t < 23 ? 'Maximální dynamický tlak' :
    h >= 100000 && h < 125000 ? 'Kármánova hranice' :
    t < m.core ? 'První stupeň' : 'Druhý stupeň';
  return { t,h,orbit,downrange,pitch,thrust,event,layer:layer(h) };
}

export function entryAt(pads, player) {
  if (!player.grounded) return;
  return pads.find(p => {
    if (Math.abs(player.y-p.groundY) >= 2.4) return false;
    const dx = player.pos.x-p.entry.x, dz = player.pos.z-p.entry.z;
    // The approach marker is four metres in front of the south tower wall.
    // Keep E available when a sprint ends right against the lift door.
    return Math.hypot(dx,dz) < 3.6 ||
      (Math.abs(dx) <= 1.35 && dz <= 0 && player.pos.z >= p.z+p.tower.width/2);
  });
}

// The residential garden by the sports court. Coordinates follow the same
// ground frame as the neighbouring play area, footpath and back gardens.
const groups = [
  // x, z, height, crown diameter
  [562.6, -217.9, 8.7, 6.7], [568.1, -216.5, 6.7, 5.3],
  [581.8, -219.5, 7.8, 6.2], [583.4, -213.6, 9.2, 6.3],
  [581.2, -202.7, 4.9, 4.1], [573.6, -194.2, 6.2, 4.4],
  [565.7, -191.4, 8.6, 6.7], [563.4, -206.7, 5.7, 4.8],
  [557.2, -209.4, 6.9, 5.5], [582.5, -188.7, 7.6, 5.3]
];
const beds = [
  [581.5, -216, 6, 1.07], [561.9, -216.6, 6, .18],
  [582.1, -200.9, 5, 1.48], [565.8, -192.3, 5, -.43],
  [558.3, -211.6, 4, .54]
];

// Keep seasonal foliage, proximity filtering, trunk collision, impostors and
// shadows on the standard tree path. The map can gain trees on a later import.
export function gardenPlanting(trees) {
  const prior = trees.length;
  for (const [i, [x, z, th, tc]] of groups.entries()) {
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 3.6)) continue;
    trees.push({x, z, th, tc, seed: 14521 + i, forest: false});
  }
  for (const [i, [x0, z0, count, angle]] of beds.entries()) {
    for (let j = 0; j < count; j++) {
      const along = (j - count * .5) * .81;
      const x = x0 + Math.cos(angle) * along;
      const z = z0 + Math.sin(angle) * along + .19 * Math.cos(j * 3);
      if (trees.some((t,k) => k < prior && Math.hypot(t.x - x, t.z - z) < 1.3)) continue;
      trees.push({x, z, seed: 53210 + i * 27 + j, h: .8 + .32 * Math.sin(i + j * 2), bush: true});
    }
  }
}

// A meandering strip of dry grass leading from the playground to the gap
// between the wings. Three ribbons soften the edges without a new material.
export function lawnWear() {
  const track = [];
  for (let i=0; i<=30; i++) {
    const t=i/30;
    track.push([557+19*t-1.6*Math.sin(t*6.28),-187.4-35.3*t, .68+.12*Math.sin(i*1.35)+.14*Math.sin(i*.62)]);
  }
  const bank=(k)=>track.map(([x,z,r])=>[x+k*r,z+.4*k*r]);
  return [[-1.28,-.77,0x88a25a],[-.77,.68,0xb0a16c],[.68,1.26,0x92a05a]].map(
    ([a,b,hex])=>({ring:[...bank(a),...bank(b).reverse()],hex})
  );
}

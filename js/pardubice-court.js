// The residential garden by the sports court. Coordinates follow the same
// ground frame as the neighbouring play area, footpath and back gardens.

// The gardens have fences and trees but no ground polygon in the tile.
// Cover the baked shadows right up to the stepped house fronts. The
// diagonal follows the outer edge of the walk, including its curved end.
const lawns = [
  [[552.3,-211.4],[558.7,-211.4],[558.7,-225.3],[576,-224.9],[575.9,-218.8],
   [573,-218.8],[572.9,-214.8],[591.95,-214.6],[592,-210.2],[590.65,-210.2],
   [590.65,-204.4],[591.8,-204.4],[591.7,-195.9],[590.6,-195.9],[590.6,-193.7],
   [591.6,-193.7],[591.4,-179.5],[593,-179.5],[593,-177.5],[591.9,-177.5],
   [591.8,-170.5],[594.4,-170.5],[594.4,-168.3],[596,-168.3],[596,-164.8],
   [593.4,-164.8],[593.25,-149.45],[590.85,-149.45],[590.75,-139],[592.7,-139],
   [592.7,-131.4],[582.6,-131.4],[582.6,-130.6],[579.7,-130.6],[579.7,-134.9],
   [575,-134.9],[575,-137.6],[557,-200.65],[555.7,-203.8],[554,-206.2],
   [551.65,-207.95],[548.8,-209],[545.5,-209.4],[552.3,-209.4]],
  // The paths either side of the court enclose planting beds. Leave
  // room along the fence for the benches, bins and the gate.
  [[537.4,-165.8],[542.6,-163.5],[542.6,-158.8],[537.4,-156.6]],
  [[560.5,-169.4],[562.4,-169.4],[565.8,-157.1],[560.3,-157.1]],
  [[564,-148.9],[568,-148.9],[569.2,-155.6],[569.4,-155.6],[574,-139.2],[564.2,-139.4]],
];

export function courtGround(data, green, lastId) {
  if (data.tx!==0 || data.tz!==-1 ||
      !green.some(f=>f.t==='pitch' && f.o[0][0]===546.2 && f.o[0][1]===-172.3)) return green;
  return green.concat(lawns.map((o,i)=>({t:'grass', o, _courtLawn:true, _id:lastId-i})));
}

// Open the closed fence on the path side. Retain the same feature and
// vertices in both the collision index and the streamed render chunks.
export function courtFences(data, barriers) {
  if (data.tx!==0 || data.tz!==-1) return barriers;
  return barriers.map(f=>{
    const p=f.p;
    if (f.k!=='fence' || p?.length!==5 || p[0][0]!==546.2 || p[0][1]!==-172.3 ||
        p[3][0]!==545.8 || p[3][1]!==-150.1 || p[4][0]!==p[0][0] || p[4][1]!==p[0][1]) return f;
    const gate=t=>[p[3][0]+t*(p[0][0]-p[3][0]),p[3][1]+t*(p[0][1]-p[3][1])];
    return {...f, panel:'wire', h:2.55, p:[gate(.54),...p.slice(0,4),gate(.46)]};
  });
}

export function courtPlanting(trees) {
  const planting = [
    [586,-139.7,8.1,5.9],[578.7,-146.5,6.6,5.1],[588.4,-152.6,4.7,3.8],
    [577.8,-163.1,7.8,5.8],[569.8,-174.4,6.2,4.4],[540,-161.8,6.7,4.2],
    [567.4,-143.6,5.8,4.3],[562.6,-161.2,4.8,3.6]
  ];
  for (const [i,[x,z,th,tc]] of planting.entries()) {
    if (!trees.some(t=>Math.hypot(t.x-x,t.z-z)<3.3))
      trees.push({x,z,th,tc,seed:18057+i,forest:false});
  }
}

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

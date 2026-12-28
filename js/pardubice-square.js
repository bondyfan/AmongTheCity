// Stone courses and the strips cut into them share this surveyed frame.
export const forecourt = { x:20.8, z:-91.5, tilt:.018, across:7.5, depth:6.95, lift:.196,
  first:-7, columns:12, rows:4 };

// Inverse of the tilted Frame in pardubice-forecourt. Only the granite
// rectangle is raised. The bus lanes and hall stairs keep their own floor.
const inv = 1 / Math.hypot(1, forecourt.tilt);
export function forecourtY(terrain, x, z) {
  const {tilt, across, depth, first, columns, rows, lift} = forecourt;
  const dx = x - forecourt.x, dz = z - forecourt.z;
  const v = (dx * tilt - dz) * inv;
  if (v < 0 || v > rows * depth) return null;
  const u = (-dx - dz * tilt) * inv;
  if (u < first * across || u > (first + columns) * across) return null;
  return terrain.heightAt(x,z) + lift;
}

// Each pair gives a mapped corner and the centre of its waiting shelter.
export const stops=[
  {corner:[54,-117.7],at:[58.05,-116.6]},
  {corner:[30,-118.1],at:[34.05,-117]},
  {corner:[-5.7,-119],at:[-1.6,-117.9]},
];

// Keep the feature order of both tiles and the existing street graph.
export function stationSquare(data, buildings, canopyId) {
  if (data.tz !== -1 || (data.tx !== 0 && data.tx !== -1)) return;
  for (const b of buildings) {
    const p = b.o;
    if (p?.length !== 4) continue;
    const [x,z] = p[0];
    if (b.t === 'commercial') {
      const i=stops.findIndex(({corner:[a,c]})=>Math.abs(a-x)<.15 && Math.abs(c-z)<.15);
      if(i<0) continue;
      // These covered stops were classified as commercial storefronts.
      b.t='roof';
      b.y=2.58;
      b.h=2.7;
      b.r='flat';
      b._pernerShelter=i;
    }
    if (b.t === 'transportation' && x === -19.2 && z === -138.2) {
      b.r = 'flat';
      b.h = 3.28;
      b.c = '#ae2633';
      // The island and its service room are mapped, but the cantilever isn't.
      // Give it an independent footprint in the same streaming and collision
      // index as other overhead covers. Leave the room usable underneath.
      if (!buildings.some(f=>f._id===canopyId)) buildings.push({
        _id:canopyId, t:'roof', y:4.12, h:4.42,
        o:[[-27.9,-144.69], [70.1,-142.83], [69.9,-133.31], [-28.1,-135.17]],
      });
    }
    if (b.t === 'container' && x>9 && x<24 && z<-98 && z>-108) {
      if (b.n === 'Relay' && x===20.3) {
        // This temporary unit was mapped across the playable door axis.
        b.o = p.map(([u,v])=>[u-5.8,v]);
      } else if (b.n !== 'pont to go') continue;
      b.h = 3.12;
      b.lv = 1;
      b.r = 'flat';
      b.c = b.n === 'Relay' ? '#9a2631' : '#203047';
    }
  }

  // The mapped pair of rows is pollarded. Keep the tree pipeline, including
  // winter, near and distant representations, and any actual survey sizes.
  for (const p of data.trees ?? []) {
    if (p[0]<2 || p[0]>55 || p[1]<-106.5 || p[1]>-99.6) continue;
    p[3] ||= 4.52 + .19*Math.sin(p[0]);
    p[4] ||= 3.48 + .16*Math.cos(p[1]);
  }
  for (const b of data.barriers ?? []) {
    if (b.k !== 'fence' || !b.p?.length) continue;
    const [x,z] = b.p[0];
    // Clip only the construction sections crossing the doorway and hall.
    if (x===7.5 && z===-91.6 && b.p.at(-1)[0]===25.5)
      b.p = [b.p[0], b.p[1], [15.85,-93.14]];
    if (x===34.8 && z===-86.6 && b.p.at(-1)[0]===-17.6)
      b.p = b.p.slice(0,2);
  }
}

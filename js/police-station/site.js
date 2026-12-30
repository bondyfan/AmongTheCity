// Na Spravedlnosti 2516. Centre of the 13.2 m canopy edge in cz/0_0.
// Local u runs right as seen from the crossing, v points out to the street.
export const front = { x:1291.9, z:307.7, nx:.4/Math.hypot(.4,13.2), nz:-13.2/Math.hypot(.4,13.2) };
export const stationId = 'oop-pardubice-1';
export const atFront = (u,v) => ({
  x:front.x + u*front.nz + v*front.nx,
  z:front.z - u*front.nx + v*front.nz,
});
export const steps = 6, rise = .15, run = .36, landing = 1.65;
export const apron = landing + steps*run;
export const pathWidth = v => v < 6 ? 6.05 : 4.65;
export const floorBase = terrain => terrain.heightAt(1292,301.7) + .32;
export const slope = v => -.012*Math.max(0,v-6);

// Three offices share the same entrance. Keep the patrol cars separated
// along the south kerb of Na Spravedlnosti and away from the crossing.
export function stationBay(x,z) {
  const spot= x===1300.4 && z===317 ? 1276 :
              x===1313.7 && z===317.2 ? 1311 :
              x===1291.8 && z===311.5 ? 1270 : null;
  return spot ? kerb(spot) : null;
}

function kerb(spot) {
  // Place the centre just outside the rendered 8 m strip, clear of the lane.
  return {x:spot,z:279.9+(spot-1226.9)*4.6/141.5+4.1,heading:Math.atan2(-141.5,-4.6)};
}

// Keep alternatives on the same side of the crossing and out of the junction.
export function stationBays(x,z) {
  const first=stationBay(x,z);
  if (!first) return null;
  const alternatives=first.x>1292 ? [1315,1308,1319,1325,1331] : [1278,1274,1268,1264,1254,1248];
  return [first,...alternatives.map(kerb)];
}

export function underStationCanopy(eye,player) {
  const dx=eye.x-front.x,dz=eye.z-front.z;
  if (Math.abs(dx)>9 || Math.abs(dz)>7) return;
  const depth=dx*front.nx+dz*front.nz;
  const side=Math.abs(dx*front.nz-dz*front.nx);
  const feet=(player.pos.x-front.x)*front.nx+(player.pos.z-front.z)*front.nz;
  if (feet<0 || feet>14 || depth<-.2) return;
  const fade=Math.max(0,Math.min(1,(8.6-side)/1.6,(6-depth)/1.6));
  eye.y-=fade*Math.max(0,eye.y-player.y-2.95);
}

// The same step edges and paving gradient as the mesh. Only enabled on the
// footprint's own tile, with the landmark present (including after eviction).
export function stationFloor(city, terrain, x, z) {
  const dx=x-front.x, dz=z-front.z;
  const u=Math.abs(dx*front.nz-dz*front.nx), v=dx*front.nx+dz*front.nz;
  if (v<0 || v>19.6 || u>pathWidth(v)) return null;
  if (!city.chunkIndex.get('10,2')?.buildings.some(b=>b._lm===stationId)) return null;
  const count = u<=5.7 ? Math.min(steps,Math.max(0,Math.floor((apron-v)/run))) : 0;
  return floorBase(terrain)+slope(v)+count*rise;
}

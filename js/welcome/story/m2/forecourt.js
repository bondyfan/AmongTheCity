import { start as cars } from './drive/site.js';

// The station on tile -3_-1 is a solid 44 m building. Follow the platform
// and the mapped footway around the west end. A position-based route works
// for all coach doors, walking back and reloading halfway down the path.
const platform = {x:-13007.2,z:-866.6,label:'Po nástupišti'};
const end = {x:-13034.1,z:-878.9,label:'Konec budovy'};
const corner = {x:-13042.7,z:-866.7,label:'Za roh'};
const side = {x:-13044.8,z:-862.3,label:'K východu'};
const exit = {x:-13047,z:-858.5,label:'Před nádraží'};

export function towardsCars(p) {
  const x = p.x + 13036, z = p.z + 870.1;
  const along = x * .909 + z * .416;
  const depth = z * .909 - x * .416;
  if (depth >= 13.5 || depth < -38 || along < -48 || along > 150) return cars;
  if (along > 29 && depth < 0) return platform;
  if (along > -.7 && depth < 0) return end;
  if (depth < 4) return corner;
  if (depth < 9) return side;
  return exit;
}

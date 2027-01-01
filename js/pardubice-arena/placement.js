// Metres in tile 0_-1. Local u follows the ticket frontage to the right
// when arriving from Sukova, v points OUT to the plaza. The origin is
// under the roof, not the centroid of the irregular OSM building.
export const ORIGIN = [957, -946];
export const ANGLE = .097;
const c = Math.cos(ANGLE), s = Math.sin(ANGLE);
export const EAST = [c, s], SOUTH = [-s, c];
export const arenaPoint = (u, v) => [957 + u*c - v*s, -946 + u*s + v*c];
export const arenaLocal = (x, z) => [(x-957)*c + (z+946)*s, (z+946)*c - (x-957)*s];
const edge = (a,b) => [arenaPoint(...a), arenaPoint(...b)];

// Building includes the attached low link at [992.70,-895.01]. The
// separate practice rink and its own southern apron are outside this model.
export const EDGES = {
  front: edge([-17,60.1],[16,60.1]),
  canopy: edge([-12,65.6],[31.5,65.6]),
  west: edge([-41.3,-34.5],[-41.3,24.7]),
  east: edge([42.15,-31.8],[42.15,36.5]),
  north: edge([1,-75.8],[30.2,-75.8]),
  link: edge([30.8,60],[46.9,60]),
};
// Estimated from orthophoto and street views. Plaza paving, sloping
// approaches and steps beyond v=60.1 belong to surroundings.
export const MAIN_U = 2.5;
export const FRONT_V = 60.1;
export const THRESHOLD_Y = 220.85; // nominal, groundFor(main) + 3.05
export const ENTRANCES = {
  main: arenaPoint(MAIN_U, FRONT_V),
  doors: [-.85,5.85].map(u => arenaPoint(u, FRONT_V)),
  shop: arenaPoint(-10, FRONT_V),
  tickets: arenaPoint(23,58.8),
  east: arenaPoint(43.2,2.3),
};
export const CANOPY_POSTS = [-11.5,-4.5,2.5,9.5,16.5,23.5,30.5];

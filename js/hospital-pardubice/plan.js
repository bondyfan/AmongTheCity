import { HOSPITAL_EXIT } from './site.js';

// Survey in metres, looking at the north facade. Positive u runs towards
// emergency, positive v out towards the pharmacy. Kept free of scene imports
// so the parking polygons and the worker's painted bays use the same axes.
const { door, outside } = HOSPITAL_EXIT;
const dx = outside.x - door.x, dz = outside.z - door.z;
const length = Math.hypot(dx, dz);
export const nx = dx / length, nz = dz / length;
export const point = (u, v) => [door.x + nz*u + nx*v, door.z - nx*u + nz*v];

// The original 5.9 m deep parking polygon spans the pedestrian crossing and
// falls short of a full ParkingLots row (2 x 3.2 m). Keep the mapped centre
// between both aisles, extend the edges 25 cm and split at the crossing.
export const rows = [{ start:-17.1, count:5 }, { start:2.05, count:7 }];
export const pitch = 2.75;
export const rowDepth = 15.1;
function parkingRing({ start, count }) {
  const end = start + 4 + pitch*(count-1) + .05;
  // The longest edge determines the orientation of a row in parkinglots.js.
  return [point(start,11.9), point(end,11.9), point(end-.02,18.32), point(start,18.32)];
}

const near = (p, x, z) => p && Math.abs(p[0]-x)<.35 && Math.abs(p[1]-z)<.35;
export function hospitalTile(data) {
  return data.tx===0 && data.tz===0 && data.buildings?.some(b =>
    b.t==='hospital' && b.o?.some(p=>near(p,2367,292)));
}

// Run after assigning IDs, before bucketing and joining ways. The extra row
// has a reserved high ID just below the station's. No source map mutations.
export function hospitalLots(paved, id) {
  const i = paved.findIndex(f=>f.t==='parking' && near(f.o?.[0],2340.8,277.8));
  if (i<0) return paved;
  const lots = paved.slice();
  const part = (row, _id) => ({...paved[i], o:parkingRing(row), _townLot:1, _id});
  lots[i] = part(rows[0], paved[i]._id);
  lots.push(part(rows[1], id));
  const side = lots.findIndex(f=>f.t==='parking' && near(f.o?.[0],2386.2,242.1));
  if (side>=0) lots[side] = {...lots[side], _townLot:1};
  return lots;
}

export function hospitalWays(roads) {
  // The entrance lane stops at the building_passage. Connect it to the
  // surveyed inner lane beneath the gatehouse, without an extra road ID.
  const entry = roads.find(r=>r.ow && near(r.p?.[0],2433.4,233.4) && near(r.p.at(-1),2424.3,236.2));
  const inner = roads.find(r=>r.d && near(r.p?.at(-1),2414.7,238));
  if (entry && inner) entry.p = [...entry.p, inner.p.at(-1).slice()];
  for (const r of roads) {
    if (r.t==='footway' && near(r.p?.[0],2362.7,269.8)) r.w=3.1;
    if (r.t==='service' && (near(r.p?.[0],2334.3,275.5) || near(r.p?.[0],2411.1,256.3)))
      r.pk=[3,3]; // neither the ambulance lane nor the gate is a kerb bay
  }
}

// The map's continuous perimeter is opened by metalOpenings on both
// surveyed lanes. Hide only the spare lowered boom just inside the exit.
export const raisedBoom=[2425.8,253.9, .45];

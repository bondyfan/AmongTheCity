// The old CZ tiles used 7.4 m for an unsurveyed house and 10.5 m for
// a civic building, even on a garden plot. Both are wall heights: the
// renderer adds the roof AGAIN. Correct the shared record before any
// street mesh, collision body or walkable floor plan is made.
import { polygonArea } from './geo.js';
import { district, VILLAGE, SUBURB } from './czech-districts.js';
import { praguePlace } from './praguezone.js';
import { lots as surveyedHouses } from './brozanska-ultra/houses/lots.js';

// Staré Hradiště. Two vertices of the shipped ring, original type,
// approximate eaves and rise. DMP minus DMR 5G checked against Ortofoto
// and RÚIAN (© ČÚZK, 2026). No live map requests in the game.
const lots = [
  [1453.5,-3794.8,1455.1,-3782,   'civic',3.65,.65], // beside the crossing
  [1388.6,-3712.3,1386.7,-3704.9, 'civic',3.35,1.4], // Ohrazenická
  [1437.8,-3848.7,1429.3,-3841.9, 'civic',3.3,0],    // sports ground
  [1440.1,-3799.3,1432,-3790.7,   'civic',3.6,0],    // tree cover, low estimate
  [1339.8,-3738,1343.1,-3750.9,   'house',4,0],
  [1369.4,-3763.7,1355.8,-3772.6, 'house',3.9,0],
  [1383,-3744.6,1389.2,-3764.2,   'kindergarten',4.4,0],
  [1384.2,-3622.2,1374.4,-3633.9, 'house',3,0],
  [1306,-3656.2,1296.2,-3648.6,   'house',3,0],
  [1387.3,-3695.1,1380.2,-3688.5, 'yes',3,1.5],
  [1401.3,-3597.9,1399.4,-3580.8, 'yes',3.1,1.6],
];

function oneStorey(f, wall, rise) {
  f.h = wall;
  f.lv = 1;
  if (rise) f.rh = rise;
  else f.r = 'flat';
}

export function fitBuilding(f) {
  if ((f.h !== 7.4 && f.h !== 10.5) || f.lv != null || f.y || f.measuredHeight ||
      f.r !== 'gabled' || f.mappedRoof || f.rh != null || f.rl != null || f.ro || f.rd != null ||
      f.i?.length || f.sealed || f._lm || f._sq || f.busShelter || !f.o?.length ||
      surveyedHouses.has(f._id)) return;
  const [x,z] = f.o[0];
  const village = x >= 1160 && x < 1520 && z > -3950 && z < -3450;
  if (village) {
    const [u,v] = f.o[f.o.length >> 1];
    for (const [a,b,c,d,type,wall,rise] of lots) {
      if (x === a && z === b && u === c && v === d && f.t === type &&
          f.h === (type === 'civic' ? 10.5 : 7.4)) {
        oneStorey(f, wall, rise);
        return;
      }
    }
  }
  if (f.n || f.u || f.h !== 7.4 || (f.t !== 'house' && f.t !== 'yes' && f.t !== 'detached')) return;
  // Preserve urban terraces and known shared walls. Very small footprints
  // have no district stamp, so only adjust those outside Prague.
  const zone = district(f);
  if (!village && (f._pw || praguePlace(f) || (zone && zone !== VILLAGE && zone !== SUBURB))) return;
  const area = Math.abs(polygonArea(f.o));
  if (area > (village ? 55 : zone ? 42 : 28) || area < 1) return;
  // Small outbuildings get a shallow pitch. Leave the footprint, use,
  // photographed roof colour and stable map ID intact.
  if (area < 27) oneStorey(f, 2.95, 0);
  else if (area < 40) oneStorey(f, 3.05, .55);
  else oneStorey(f, 3.25, .95);
}

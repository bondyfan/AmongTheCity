// Shared geometry for scenery and vehicles. Coordinates in world metres.
// Azimuth 0 looks north (-Z), east is -pi/2. Crew access runs along +X
// from the east face of the tower to the west hatch of the spacecraft.
// The lift runs vertically at entry.x/z (open bay on the south face).
import { project } from '../regions.js';

export const CAPE_FRAME = {
  origin: { lat: 28.60, lon: -80.61 },
  offset: { x: 0, z: -192000 },
};
export const APRON = { z:29, width:100, length:156, top:.11 };

function pad(id, lat, lon, groundY, cabin) {
  const { x, z } = project(lat, lon, CAPE_FRAME);
  const baseY = groundY + 5;
  return {
    id, x, z, heading: 0, groundY, baseY, seatY: baseY + cabin,
    tower: { x: x - 19, z, width: 10 },
    entry: { x: x - 19, z: z + 9, heading: 0 },
  };
}

// See scripts/cape for sources. Ground, table and cabin heights are game
// geometry. The Heavy crew module is a fictional playable configuration.
export const CAPE_PADS = [
  pad('slc40', 28.56200, -80.57720, 5, 65),
  pad('lc39a', 28.60830, -80.60413, 15, 65),
];

// Footprints read from OSM. Headings follow the long walls. z includes
// the false origin, like the coordinates returned by project().
export const VAB = {x:-4012, z:-190462, groundY:3, heading:.233};
export const HANGARS = [
  {x:570, z:-192452, groundY:3, heading:0, width:46, length:92},
  {x:3176, z:-187568, groundY:3, heading:-.161, width:39, length:99},
];
export const PAD_B = {x:-1061,z:-195011,groundY:14};
export const PAD_41 = {x:2650,z:-190198,groundY:5};

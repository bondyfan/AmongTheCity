// ---- Among The City: all tunables in one place ----
import { region } from './regions.js';

// The world origin is the railway=station node of Pardubice hlavní nádraží —
// which OSM parks amid the TRACKS. The 305 m functionalist hall spans
// x −145..160 at z −108..−50, and the forecourt with the bus terminal (every
// "Hlavní nádraží" stop) lies just past it at z −120..−157. Spawn there,
// facing the hall (heading π = facing +z in this frame).
export const SPAWN = { x: 25, z: -122, heading: Math.PI };
export const CITY_DATA_URL = 'data/pardubice.json';
// Where a game can begin, in menu order. The ORDER is a wire fact: a place's
// index times FLEET_STRIDE is the first claim key of its parked fleet
// (main.js placeFleet), so append only. `to` is the boot cover's
// "Přijíždíte …" phrase, `at` the menu's "… v Praze". Praha: the west half of the Old Town Square, 21 m
// clear of every wall and 47 m from the nearest drivable way (measured on
// tile -20_-2), facing east (-π/2) at the Týn church across the square.
export const START_PLACES = [
  { id: 'pardubice', name: 'Pardubice', to: 'do Pardubic', at: 'v Pardubicích', ...SPAWN },
  { id: 'praha', name: 'Praha', to: 'do Prahy', at: 'v Praze', x: -95668, z: -6192, heading: -Math.PI / 2 },
  { id: 'brno', name: 'Brno', to: 'do Brna', at: 'v Brně', x: 61062, z: 93091, heading: -2.356 },
  { id: 'ostrava', name: 'Ostrava', to: 'do Ostravy', at: 'v Ostravě', x: 181739, z: 21811, heading: -2.316 },
  { id: 'plzen', name: 'Plzeň', to: 'do Plzně', at: 'v Plzni', x: -170419, z: 31582, heading: -0.464 },
  { id: 'liberec', name: 'Liberec', to: 'do Liberce', at: 'v Liberci', x: -49993, z: -82156, heading: -2.554 },
  { id: 'olomouc', name: 'Olomouc', to: 'do Olomouce', at: 'v Olomouci', x: 107117, z: 48682, heading: -0.785 },
  { id: 'ceske-budejovice', name: 'České Budějovice', to: 'do Českých Budějovic', at: 'v Českých Budějovicích', x: -91839, z: 117568, heading: 0 },
  { id: 'hradec-kralove', name: 'Hradec Králové', to: 'do Hradce Králové', at: 'v Hradci Králové', x: 5491, z: -19742, heading: -0.785 },
  { id: 'usti-nad-labem', name: 'Ústí nad Labem', to: 'do Ústí nad Labem', at: 'v Ústí nad Labem', x: -123107, z: -69920, heading: -1.46 },
  { id: 'zlin', name: 'Zlín', to: 'do Zlína', at: 've Zlíně', x: 136882, z: 89536, heading: -1.429 },
  { id: 'jihlava', name: 'Jihlava', to: 'do Jihlavy', at: 'v Jihlavě', x: -11860, z: 70687, heading: 2.297 },
  { id: 'karlovy-vary', name: 'Karlovy Vary', to: 'do Karlových Varů', at: 'v Karlových Varech', x: -206786, z: -22141, heading: -2.498 },
  { id: 'chrudim', name: 'Chrudim', to: 'do Chrudimi', at: 'v Chrudimi', x: 2750, z: 8953, heading: -1.951 },
];
export const FLEET_STRIDE = 64;
// Where you wake up after the death card: the nearest of these. Pardubice is
// main.js's original forecourt (see HOSPITAL there). Praha is the Dušní side
// of Nemocnice Na Františku, the hospital of the Old Town: picked offline with
// the same test the Pardubice one passed, 11.7 m from the kerb of Dušní,
// 6.7 m from the nearest wall, 5.8 m from the nearest prop, in no building.
export const HOSPITALS = [
  { x: 2291, z: 295, name: 'Pardubická nemocnice' },
  { x: -95701, z: -6742, name: 'Nemocnice Na Františku' },
];

// streaming
export const CHUNK = 120;        // meters per streaming cell
export const VIEW_CHUNKS = 5;    // cells streamed around the focus (±600 m)
export const CHUNKS_PER_FRAME = 2; // build budget — no hitching on the move

// vertical layering (meters above the y=0 base plane) — generous steps, the
// AmongTheWoods ground taught us tight offsets z-fight at 200 m
export const LAYER_Y = {
  // `inferred` is the classifier's sealed ground (groundclass.js) and it sits
  // BELOW everything OSM said: below green, so a mapped park outranks a guess,
  // and far below the shallowest levelled road (+6 cm at full cut), so a
  // carriageway can never be buried under its own pavement again.
  // 0.03, not more: a levelled road may cut 0.14 into the hill, so its deck can
  // sit as low as terrain + 0.06 — the sealed ground has to stay clear below it.
  inferred: 0.03,
  green: 0.05, water: 0.08, paved: 0.10, rail: 0.14,
  // `marking` was 0.26: six centimetres of air under every line, which showed
  // as paint drawn across the bottom of a tyre standing on it. Paint is placed
  // on the ribbon's own chords now (meshes.js yAt), so 3.5 cm is all the
  // daylight the depth buffer needs: resolvable past 400 m at the 0.5 m near
  // plane. A pavement beside a kerbed carriageway rides KERB_H above `road`
  // (js/streets.js), which puts it over the paint, as it should be.
  footway: 0.16, road: 0.20, marking: 0.235,
};
// Real bridges don't hump: the deck runs FLAT barely above street level and
// what sells the bridge is the river sunk below it (Labe embankments), so
// water renders at WATER_Y with vertical bank skirts down from the ground.
export const BRIDGE_Y = 0.85;    // flat deck height
export const BRIDGE_RAMP = 6;    // short end blend, not a climb
export const WATER_Y = -2.0;     // rivers sit sunken between their banks
export const BANK_DEPTH = -2.4;  // bank skirts reach just under the water

// ČÚZK ortofoto ground (open data, CC BY 4.0 — "Podkladová data ČÚZK"):
// 480 m supertiles fetched by scripts/fetch-ortho.mjs into public/data/ortho
export const ORTHO = { tile: 480, px: 1024, dir: 'data/ortho', extent: 2400 };

// ---- the shared day clock (see js/worldclock.js) ----
// One in-game day in 24 real minutes. 1440 s divides the 86400 s real day
// exactly 60 times, and that is not a coincidence worth losing: it makes the
// in-game hour a pure function of the real wall clock, so two players who
// booted eleven minutes apart still see the same sun.
export const DAY_LENGTH = 24 * 60;
// The time of day at WORLD_EPOCH_MS — no longer "the hour you spawn at" but
// the phase offset of the whole world clock. Because DAY_LENGTH divides the
// real day evenly and the epoch is a UTC midnight, the world reads exactly
// 10:30 at every real UTC midnight and cycles 60× a day from there.
export const START_TOD = 10.5 / 24;
// Fixed origin of world time, hard-coded so every client computes the SAME
// worldT() from its own clock with nothing to negotiate. UTC so no machine's
// time zone or DST can shift it. Never edit this on a live build: moving it
// re-phases every traffic light and jumps the sky for everyone.
export const WORLD_EPOCH_MS = Date.UTC(2026, 0, 1);
export const CLOCK = {
  // Correction bigger than this (ms) is a broken clock, not drift: step it.
  // Smaller than this is slewed, which keeps worldT() monotonic.
  stepMs: 2000,
  // Slew speed, ms of correction per ms of real time. 0.2 fixes a 2 s error
  // in 10 s while the world clock still runs at 0.8–1.2× — invisible.
  slewRate: 0.2,
  // Our monotonic base vs Date.now() drifting apart by more than this means
  // the machine slept or the OS clock was stepped; re-anchor to the wall.
  reanchorMs: 30000,
};

// ---- palette (low-poly flat look, borrowed from the Woods art direction) ----
export const COLORS = {
  groundBase: 0x8f9484,      // suburb gray-green base plane
  // `bush` is ornamental planting — a clipped hedge, a shrubbery, the flower
  // bed in the middle of a roundabout. Deeper and less yellow than a mown
  // verge, because that is the difference you actually see from the road.
  green: { park: 0x6fa05a, wood: 0x4e7a44, grass: 0x7fa863, pitch: 0x6f9e75,
    cemetery: 0x7a9468, bush: 0x4f7340,
    // another region's own ground (Mahé, scripts/build-region.mjs islandKind):
    // coral sand, weathered grey granite, mangrove, dry hill scrub
    beach: 0xe6d8b0, rock: 0x8d8a82, mangrove: 0x3f6b3c, scrub: 0x6b8a4a },
  // …and what a pitch is FOR. Every one of the 1 996 of them was the same
  // green rectangle; the sport tag was in the tiles the whole time. Clay is
  // clay, a running track is red, a pool is water.
  sport: { tennis: 0xa8562f, basketball: 0x4a6f8f, volleyball: 0xb5813f,
    beachvolleyball: 0xd6c08a, athletics: 0x9c3f2e, handball: 0x5a7a95,
    soccer: 0x5f9457, football: 0x5f9457, hockey: 0x8f939a, multi: 0x6b7f8c },
  // airport concrete is paler and greyer than street asphalt — it is concrete,
  // not tarmac, and that contrast is most of what makes an airfield read as one
  // `platform` is the ground in front of a station — bus stands, the forecourt,
  // the strip along a track. Paving slabs, so a shade lighter than a car park.
  // `yard` is a works, a railway yard, a retail park — hard standing, and
  // dirtier than a swept plaza. `platform` is the ground in front of a station.
  paved: { parking: 0x8a8d90, plaza: 0x9d9a92, platform: 0xa19e96, yard: 0x7f7d77,
    apron: 0x93969a, helipad: 0x6e7176, runway: 0x55585d },
  // Ground read off the aerial photograph where OSM said nothing at all
  // (scripts/classify-ground.mjs). Its tone comes from what the photograph said
  // it was, not from a kind — there is no kind, that is the whole point.
  inferred: { paving: 0x9a978f, asphalt: 0x5c5f64, dirt: 0x7a6a55, concrete: 0x8e8b84 },
  water: 0x3f6f95,
  road: {
    // Asphalt by AGE, not by administrative class. One grey for everything was
    // the cure for the old patchwork (every junction of two classes showed a
    // seam under a square pad), and it left every street in the country the
    // same fresh tarmac. What the eye actually reads on a real network is how
    // long ago a surface was laid: a motorway is relaid dark every decade, a
    // main road is dark and patched, a side street has bleached to a pale
    // warm grey, a yard is paler still. A few percent apart, so a mouth reads
    // as a mouth and not as a seam: the junction pad takes its widest arm's
    // tone and meets the others at their mouth lines, which is exactly where
    // a real resurfacing job stops.
    motorway: 0x4c4f55, trunk: 0x4e5157, primary: 0x53565c, secondary: 0x56595e,
    tertiary: 0x5a5c60, unclassified: 0x626365, residential: 0x626364,
    living_street: 0x696865, service: 0x6b6a67,
    motorway_link: 0x4e5157, trunk_link: 0x4f5258, primary_link: 0x54575c,
    secondary_link: 0x575a5e, tertiary_link: 0x5a5c60, pedestrian: 0x8f8c84,
    footway: 0x9a968c, path: 0x8f8a7c, cycleway: 0x7d6f74, steps: 0xa09c92, track: 0x84796a,
    runway: 0x55585d, taxiway: 0x6e7176, taxilane: 0x74777c, airstrip: 0x6a6257,
  },
  marking: 0xd8d8d2,
  // Runway paint is brighter and cleaner than a street's worn lane dash: it is
  // repainted every season and it has to be legible from a kilometre up.
  runwayPaint: 0xe8e9e4,
  taxiPaint: 0xd8bf4a,               // taxiway centrelines are yellow, always
  railBed: 0x6d6a62, rail: 0x3c3e42, sleeper: 0x5a5248,
  treeTrunk: 0x6b4a2e, treeCrown: [0x5d8a4a, 0x6a9a52, 0x527e42, 0x74a25e],
};
// Another region's unmapped ground (js/regions.js). Between Mahé's trees and
// gardens the land is a deep tropical green on red-brown laterite, never the
// grey-green of a Czech suburb verge. One number, read by the chunk builder in
// both the worker and the main thread, which both know the region.
if (region().id === 'us-cape') {
  COLORS.groundBase = 0x929452;
  COLORS.marking = 0xf3f0e2;
  Object.assign(COLORS.road, {service:0x727370, track:0xbaab8e});
  COLORS.paved.yard = 0x99958b;
}
if (region().id === 'mahe') {
  COLORS.groundBase = 0x72804b;
  COLORS.marking = 0xe7e3cc;
  Object.assign(COLORS.road, { primary:0x62615e, secondary:0x626058, tertiary:0x65625b,
    residential:0x777368, unclassified:0x747065, service:0x827c6f });
}

// building wall palettes by type — Czech city: pastel plasters in the old
// town, gray panel housing, brick industry. Roofs derived darker.
export const BUILDING_PALETTES = {
  apartments: [0xd9cfc0, 0xcfc4b2, 0xc9c9c4, 0xd4c8ae, 0xbfb9ad],
  residential: [0xd9cfc0, 0xd3c5ae, 0xcabfae, 0xd8d0c2],
  house: [0xe0d6c4, 0xd8c9a8, 0xd2c3a2, 0xe3d9c9, 0xc9b998],
  panel: [0xb5b8ba, 0xadb2b6, 0xc0c3c5],            // paneláky
  commercial: [0xb8bcc2, 0xc4c8ce, 0xaeb4bc],
  retail: [0xc7bfae, 0xbdb6a8],
  industrial: [0x9aa0a6, 0xa8a29a, 0x9c9489],
  civic: [0xd8d2c2, 0xdcd6c8],
  church: [0xe4ded0], school: [0xdcd2be], hotel: [0xd6c9b4],
  office: [0xaeb8c4, 0xb6c0ca], train_station: [0xd2c4a6],
  garage: [0x9d9d98, 0xa8a49c], shed: [0x94897a],
  default: [0xcec6b6, 0xc6bcaa, 0xd2cabc],
};
export const ROOF_DARKEN = 0.62;   // roof = wall color × this
export const WALL_AO = 0.78;       // ground-edge vertex darkening

// ---- cars ----
export const CAR_COLORS = [0xb8433a, 0x3a63a8, 0xd8d5ce, 0x35383d, 0x8a9096,
  0x9a7b3c, 0x476b46, 0x7a4a66, 0xc4c9cf, 0x2f4f72];
export const CAR = {
  accel: 6.5, brake: 11, vmax: 38, vrev: 8,   // m/s
  // steerSpeedK is the lock falloff with speed, and it is the ONE number that
  // decides how tight a corner the driver is even allowed to ask for: at 0.045
  // full lock at 108 km/h was 6.1°, which is a 81 m radius — a motorway sweep,
  // not a turn. 0.026 opens it to 9.7° / 64 m. It only reads as a licence to
  // slide if the tyres cannot hold what it asks for, which is why it moved
  // together with MU_REF in vehicles.js and not on its own.
  steerMax: 0.62, steerSpeedK: 0.026,          // wheel angle & its speed falloff
  grip: 7.5, drag: 0.00082, roll: 0.55,   // resistance in m/s² = roll + drag × speed²
  len: 4.2, wid: 1.8,
};
export const TRAFFIC = {
  // v7 density pass: 45 cars read as a Sunday morning — 90 is a Tuesday. The
  // spawn/despawn ring grows +30 % with it so the deeper pool has streets to
  // materialize on without popping into view.
  maxCars: 90, spawnR: 520, despawnR: 676,
  laneOffsetK: 0.27, laneOffsetMax: 2.1,
  lookAhead: 22, stopGap: 2.5,
};

// Character scale. The model is anatomically right (1.77 m against a 4.9 m
// car), but on a third-person camera it read as oversized, so the player is
// rendered smaller by request. 1 = true human scale (1.77 m); 0.9 ≈ 1.6 m.
export const PLAYER_SCALE = 0.9;

// walk speeds
// jog was 4.2 m/s (15 km/h) and sprint 7.0 (25). The walk now sits between the
// two old speeds, because a city this size is tedious at a jog and the old
// sprint was the pace the game actually wanted; and the sprint is twice the old
// one, which is a comic-book run and is meant to be — it is the difference
// between crossing Pardubice and giving up. `runFrom` is where the animation
// starts turning from a walk into a run.
//
// THREE PACES (Frank, 18 Nov 2026). Without Shift he WALKS (`walk`). Shift is
// the run, at what used to be the pace without it (`jog`). A double tap of
// Shift, held, is the sprint (`sprint`): `sprintFor` seconds of breath, shown
// as a bar that runs down; spent, he is `tiredFor` seconds at `tired` even
// with Shift down, and the breath comes back over `recover` seconds.
export const WALK = {
  walk: 2.3, jog: 5.6, sprint: 12.0, tired: 4.2, runFrom: 6.5,
  sprintFor: 6, tiredFor: 6, recover: 11, tap: 0.34,
  accel: 14, turn: 12, radius: 0.38,
};

// ---- v5: interiors ----
// Every roof in the city has rooms under it. The numbers here are the ones a
// Czech building inspector would recognise (2.1 m door leaf, 175 mm riser,
// 2.3 m corridor), because a plan laid out from real dimensions needs no art
// direction to read as a building — it just IS one.
export const INTERIOR = {
  activateR: 40,        // m — rooms + occupants are built this close ON FOOT…
  deactivateR: 74,      // …and the people go home past here (wrecks never drop)
  drawR: 160,           // m — the box SHELL (real windows, roof, signage) exists
                        // this far out in EVERY mode; settings drive it 80–450
  maxActive: 8,         // undamaged FULL interiors alive at once
  maxDamaged: 10,       // wrecks kept; the oldest is restored past this
  buildPerSec: 8,       // activations per second — spreads the cost over frames
  shellPerScan: 6,      // shell builds per scan — a car at 130 km/h must not hitch

  tile: 1.9,            // floor-slab tile (m); coarsened for huge footprints
  panel: 1.55,          // wall-panel width
  slabT: 0.26,          // slab thickness
  wallT: 0.15,          // interior partition thickness
  linT: 0.14,           // inner lining of the outer wall
  extT: 0.36,           // the outer wall itself (only built once damaged)

  doorW: 1.0, doorH: 2.1,      // interior door leaf
  entryW: 2.0, entryH: 2.4,    // street entrance (cut into the facade too)
  corridorW: 2.35,
  stepRise: 0.175, stepGo: 0.29,  // 18 risers ≈ one 3.1 m storey
  coreW: 2.95,          // stair shaft: 1.45 m run + 1.45 m landing
  minStorey: 2.55, maxStorey: 5.6,
  pieceBudget: 5800,    // per building — tiles coarsen until the plan fits
  groundLift: 0.30,     // ground floor sits above config's whole LAYER_Y ladder
  stepUp: 0.55,         // how high the player walks up without jumping
  headroom: 1.72,       // collider height (a real person, not the scaled model)
};

// Interior palettes — floor / wall / ceiling / trim / accent per use class.
// Deliberately warmer and dirtier than the facades: a room lit only by the sky
// through one window needs its own value range or it reads as a cave.
export const INTERIOR_PALETTES = {
  flats:       { floor: 0x9a7549, wall: 0xe4dfd3, ceil: 0xf2eee6, trim: 0xbdb5a5, accent: 0x9c6a4e },
  house:       { floor: 0xa07c4c, wall: 0xe8e2d4, ceil: 0xf4f0e8, trim: 0xc3bba8, accent: 0x8f6b46 },
  mall:        { floor: 0xd6d2ca, wall: 0xeceae6, ceil: 0xf6f5f2, trim: 0xa8adb4, accent: 0xc8562f },
  supermarket: { floor: 0xc9c6bf, wall: 0xe6e6e2, ceil: 0xececeb, trim: 0x9aa0a6, accent: 0x2f6bb0 },
  shop:        { floor: 0xc0b9ac, wall: 0xe7e2d8, ceil: 0xf0ece4, trim: 0xa79f90, accent: 0xb0602f },
  office:      { floor: 0x8d9298, wall: 0xeaecef, ceil: 0xf4f6f8, trim: 0x9aa2ac, accent: 0x3b6ea8 },
  school:      { floor: 0xa8845a, wall: 0xe6e8dc, ceil: 0xf2f4ec, trim: 0xb2ad98, accent: 0x4f7c4a },
  hospital:    { floor: 0xcdd6d8, wall: 0xeef2f2, ceil: 0xf8fafa, trim: 0xa9b6b8, accent: 0x3f8f92 },
  hotel:       { floor: 0x8a5f46, wall: 0xe2d6c4, ceil: 0xf0e8da, trim: 0xb59a74, accent: 0x8a3a3a },
  industrial:  { floor: 0x7f8288, wall: 0xb8bcbe, ceil: 0xc4c8ca, trim: 0x8e9298, accent: 0xc08a24 },
  parking:     { floor: 0x86898d, wall: 0x9ea1a4, ceil: 0xaaadb0, trim: 0x74787c, accent: 0xd8d4c8 },
  church:      { floor: 0xa89a80, wall: 0xe6e0cf, ceil: 0xefe9da, trim: 0xc0b294, accent: 0x8a6a2c },
  garage:      { floor: 0x8b8d8f, wall: 0xc6c2b8, ceil: 0xd0ccc2, trim: 0x9c9890, accent: 0x7a6a52 },
  restaurant:  { floor: 0x8c5a3a, wall: 0xe8ddc8, ceil: 0xf2ead8, trim: 0xb08c5c, accent: 0xda291c },
  civic:       { floor: 0xa3937a, wall: 0xe6e1d4, ceil: 0xf2eee4, trim: 0xb8b0a0, accent: 0x6a7f9c },
};

// ---- v5: destruction ----
// Teardown's grammar: a wall is not a surface, it is a pile of panels that
// happen to be touching. These numbers decide how big a panel is, how hard a
// missile shoves it, and how much of the pile the frame budget can watch fall.
export const DESTRUCTION = {
  debrisMax: 900,       // flying chunks alive at once (one InstancedMesh)
  dustMax: 170,         // smoke/dust sprites
  gravity: 19,          // punchier than 9.81 — game debris must land, not float
  bounce: 0.24, friction: 0.6,
  debrisLife: 14,       // s before a chunk shrinks away
  collapseMax: 260,     // unsupported pieces turned into falling debris per hit
  crackDarken: 0.72,    // scorched-but-standing pieces multiply by this
};

// The helicopter's rocket pod. Deliberately fast and flat: an unguided rocket
// fired from a hover should hit roughly where the nose points, and the flight
// time across a street has to be short enough that aiming feels like aiming.
export const MISSILE = {
  v0: 55, accel: 150, vmax: 210,   // m/s — the motor burns the whole flight
  gravity: 3.2,                     // just enough droop to read as ballistic
  life: 6.5,
  blast: 9.5,
  cool: 0.42, mag: 8, reload: 3.4,
  shake: 1.0,                       // camera kick at the blast
};

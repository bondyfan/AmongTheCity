import { dressArcade } from './tenement-hall.js';
import { frontageAccess } from './front-access.js';
import { streamCafe } from './epee/index.js';
import { streamPickup } from './stores/alza/room.js';
import { scanTenants } from './stores/alza/tenant.js';
import { scanButchers } from './stores/butcher/street.js';
import { branchBuilding } from './stores/alza/branch.js';
import { isPardubice } from './stores/alza/pardubice.js';
import { EPEE_ID } from './epee/site.js';
// ---- interiorsim.js: which insides exist right now, and who is in them ----
// 9860 buildings cannot all have geometry. This module is the policy layer that
// decides which ones do, in TWO TIERS, and throws them away behind the player —
// keeping the ones a missile has touched forever (a wrecked building that heals
// itself when you look away is worse than no destruction at all):
//
//   STREET (no prefetch) keeps the city walls and adds one batch of doors
//   and balconies. Only a pedestrian approaching an entrance needs a model.
//
//   SHELL — within `drawR` (a settings knob, default 160 m), in EVERY mode:
//     just the outer wall with its real window openings, the roof and the brand
//     signage. A few hundred boxes, no rooms, no people. This is what stops a
//     Kaufland visibly changing the moment you walk (or fly) close enough — the
//     box representation is already there from down the street.
//   FULL — within `activateR` on foot: the rooms, stairs, furniture and the
//     occupants, added UNDER the shell by ensureInterior() so the upgrade moves
//     nothing a viewer outside could see.
//
// It also owns the three things that have to be shared across every model:
//   · the debris and dust pools (one InstancedMesh + 120 sprites for the whole
//     city, not per building),
//   · the routing of "am I standing on something / bumping into something" from
//     the walk controller into whichever model is under the player,
//   · the occupants — a few residents per activated building, because a lit
//     window means nothing if there is nobody behind it.
//
// The one piece of coupling worth naming: an ACTIVATED building stops being
// drawn by the chunk mesh — city.js hides it and re-meshes just that chunk's
// building batch, once per scan however many buildings changed — so its boxes
// can take over. The boxes wear the same window atlas the facade did, so the
// swap is a change of representation and not of appearance; and because they
// carry real window openings, you can see into the rooms from the street.

import { streetFront } from './street-front.js';
import { palacPart } from './palac/plan.js';
import { streamPalac } from './palac/world.js';
import { InteriorVisit } from './interior-visit.js';
import { PanelHouse } from './panel-house.js';
import { traceModels } from './interior-ray.js';
import { onMiru } from './miru.js';
import { chunkKey, distPointToSegment, pointInPolygon } from './geo.js';
import { groundFor } from './terrain.js';
import { CHUNK, INTERIOR, PLAYER_SCALE } from './config.js';
import { buildingPlan, hasInterior, streetPlan, planToWorld } from './interiors.js';
import { pickRoom, residentSpot } from './resident-spot.js';
import { routineStep } from './resident-route.js';
import { turnWalker, travel, stopTurning } from './pedestrian-locomotion.js';
import { prepareSeats } from './resident-life.js';
import { seatResident, poseResident, releaseSeat, abandonSeat } from './resident-pose.js';
import { tod } from './worldclock.js';
import { roomUse } from './room-detail/scope.js';
import { landmarkOf } from './landmarks.js';
import { returnBuilding, protectWindows } from './model-damage/return-sites.js';
import { BuildingModel, Debris, Dust } from './destructible.js';
import { buildingWallHex, facadeCells, roofGeometry } from './meshes.js';
import { installInteriorRepairs } from './interior-repairs.js';
import { rocketContact, igniteBreach } from './incidents/impact.js';
import { WindowDamage, nearOpening } from './window-damage.js';
import { stepActor } from './npc-impact.js';
import { pickOutfit, seededRnd } from './wardrobe.js';
import { makeCitizen } from './citizen.js';
import { archetypeAt } from './people.js';
import { sfxAt } from './audio.js';   // safe headless — no-op without an AudioContext

const I = INTERIOR;
// Start preparing the lobby a full second before a sprint reaches the door.
// A wider release radius avoids rebuilding it when pacing on the pavement.
const ENTER_R = 12, LEAVE_R = 23;
// The glass must have a lobby behind it before anyone gets out of a car.
// Ignore the far side of a slab. Keep the existing shell through a turn.
function seesEntry(doors, focus, keep = false) {
  if (!focus) return false;
  const radius = keep ? 48 : 36;
  return doors.some(e => {
    const x = focus.x - e.x, z = focus.z - e.z;
    return x * x + z * z <= radius * radius && x * e.nx + z * e.nz >= (keep ? -5 : -1);
  });
}
const MAX_OCCUPANTS = 90;       // citizens indoors across the whole city
const OCC_SPEED = 1.05, OCC_FLEE = 4.6;
const LEDGE_R = 1.5;            // how far a falling person reaches for an edge
const LEDGE_T = [3.5, 7];       // seconds they can hang before their grip goes
// Residents are only DRAWN and WALKED while the player is this close to their
// building (m from the footprint's bounding box). Measured on Václavské
// náměstí: 80 to 90 people indoors cost 2.1 ms of every frame to walk and pose,
// and their skinned bodies were drawn and shadowed behind walls, while 13 of
// them were inside the view and you can make out somebody through a window from
// the pavement in front of it, not from across the square. Past this they stand
// where they are, hidden, and carry on the moment you come back.
const OCC_SEE_R = 28;
const _w = { x: 0, z: 0 };
const TWO_PI = Math.PI * 2;
// A frame's share of furnishing ONE building's rooms, and of dressing the
// people who live in them: see _stepFullQ and _stepPopQ.
const FULL_SLICE_MS = 3, POP_SLICE_MS = 1.5;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// distance from a point to an axis-aligned box (0 when inside)
function bbDist(bb, x, z) {
  const dx = Math.max(bb.minX - x, 0, x - bb.maxX);
  const dz = Math.max(bb.minZ - z, 0, z - bb.maxZ);
  return Math.hypot(dx, dz);
}

export class Interiors {
  constructor(scene, city, world) {
    this.scene = scene;
    this.city = city;
    this.world = world;
    this.prefetch = true;
    this.exteriors = new Map();           // street details on the existing chunk mesh
    this.drawR = I.drawR;                 // settings: "Dohlednost budov" — main
                                          // assigns it straight from applySettings
    this.windows = new WindowDamage();
    this.models = new Map();              // building _id → BuildingModel
    this.hidden = new Set();              // _ids the chunk mesh must skip
    this.damageVersion = 0;
    this.debris = new Debris(scene, (x, z) => world.heightAt(x, z));
    this.dust = new Dust(scene);
    this.occupants = [];
    this.visit = new InteriorVisit(scene);
    installInteriorRepairs(this);
    this._scanT = 0;
    this._clock = 0;
    /** Where the LOCAL player is, refreshed every frame by update(). Anything
     *  that decides "can anybody see this" must measure from here — never from
     *  the blast, which in multiplayer may have gone off in another town. */
    this.focus = null;
    this._dseq = 0;                       // order buildings were first wrecked in
    this._fx = { debris: this.debris, dust: this.dust };
  }

  // Simulation time, independent of the map streamer. A fixed set of loaded
  // chunks still needs gravity, the delayed roof cut and the shared FX pools.
  advanceDamage(dt) {
    this.debris.update(dt);
    this.dust.update(dt);
    if (!this._collapsing?.size) return;
    for (const m of this._collapsing) {
      const version = m._ver;
      m.update(dt);
      if (m._ver !== version) this.damageVersion++;
      if (!m._fall && !(m.settle > 0 || m._fractureT > 0)) this._collapsing.delete(m);
    }
  }

  // ---- streaming ---------------------------------------------------------
  update(dt, focus, onFoot) {
    streamPalac(this, focus);
    this._clock += dt;
    // The listener used to be set from here, on the reasoning that this is the
    // one module handed the focus every frame. It was the wrong owner: turning
    // interiors OFF in the graphics settings also turned distance attenuation
    // off, and every horn, crash and scream in the city then played at full
    // volume wherever it happened. main.js sets it now, unconditionally.
    //
    // The focus is still the only honest answer to "is anyone looking at
    // this building", which weapons.js and _pruneWrecks both need.
    (this.focus ??= { x: 0, z: 0 }).x = focus.x;
    this.focus.z = focus.z;
    streamCafe(this,focus,dt);
    this.visit.pickup=null;
    const promenade = onMiru(focus.x, focus.z, 26);
    for (const m of this.models.values()) {
      if (m.plan?.alza) {
        streamPickup(m,focus,dt);
        if (m.pickup) this.visit.pickup=m.pickup;
      }
      if (m.house && m.plan?.block && this._scanT <= dt)
        m.house.street(seesEntry(m.plan.block.entrances, focus, m.house.lobby));
      if (!m.interiorBuilt || (!promenade && !m.roomsHidden)) continue;
      const limit = m.roomsHidden ? 20 : 26;
      m.showRooms(m.house?.lobby || !promenade || bbDist(m.bb, focus.x, focus.z) < limit);
    }
    this._occupantStep(dt);
    // The hitch budget, per FRAME rather than per scan: at most one shell
    // build and one building-batch re-mesh. A single shell can cost ~12 ms
    // of main thread and a re-mesh ~6, and the scan used to land six shells
    // plus every dirty chunk's re-mesh in ONE frame every quarter second —
    // most of the "posekává se to při rychlé jízdě" that wasn't the chunk
    // streamer's own atomic builds.
    const t0 = performance.now();
    // A ground or LOD rebuild may temporarily remove an entire city chunk.
    // Never draw its attachments in mid-air while its walls are missing.
    if (this.world.built) for (const front of this.exteriors.values()) {
      const mesh = front.batch.meshes.paint;
      if (mesh) mesh.visible = !!this.world.built.get(front.f._home);
    }
    const urgent=onFoot && this._doorTarget && !this.models.get(this._doorTarget._id)?.interiorBuilt &&
      bbDist(this._doorTarget._bb,focus.x,focus.z)<=ENTER_R;
    if (!urgent) this._stepShellQ();
    this._drainChunks(1);
    // ...and the rooms and the residents, which used to be built whole inside
    // the scan below (up to 258 ms of one frame, measured on a walk through
    // the centre). They take what a frame has left: nothing at all in a frame
    // that has just stood a shell up or re-meshed a chunk.
    // Rooms are a thing of being on foot: boarding a car stops the work at
    // once (whatever was half worked out is asked for again another day).
    if (!onFoot) {
      this._doorTarget=null;
      this._fullQ=null;
      this._fullPending?.clear();
      this._fullJob=null;
    }
    if (urgent) {
      const door=this._doorTarget;
      this._wantFull(door,true);
      // Pause distant work without restarting it, even if a missile hint
      // or a large store has already begun filling its instance buffers.
      const job=this._fullJob;
      if (job && job.f!==door) {
        job.m.pausedInterior=job.gen;
        this._fullJob=null;
        this._wantFull(job.f,false);
      }
      this._stepFullQ(performance.now()+FULL_SLICE_MS);
    }
    else if (this._approach?.size) this._stepApproach(t0 + 1.6);
    else if (onFoot && performance.now() - t0 < 1.5) this._stepFullQ(t0 + FULL_SLICE_MS);
    this._stepPopQ(performance.now() + POP_SLICE_MS);
    this._scanT -= dt;
    if (this._scanT > 0) return;
    this._scanT = 1 / Math.max(1, I.buildPerSec) * 2;

    // candidates: every mapped building whose bbox comes inside the shell
    // radius. The chunk index lists a feature in every cell its bbox touches,
    // so scanning ceil(shellR/CHUNK) cells each way cannot miss one. The shell
    // cap scales with the area the radius covers — a "Daleká" player buys more
    // draw calls, not more per-building cost — and is clamped so the low end
    // still dresses a street and the high end cannot eat the frame.
    const shellR = this._shellRadius();
    // The cap was the reason "Extrémní" felt no farther than "Střední": at 450 m
    // the radius holds ~300+ buildings and the old ceiling of 170 truncated the
    // ring around 250 m. The knob promises a distance, so the cap must scale to
    // what that distance actually contains — the render cost is the player's
    // own choice, made in the settings panel.
    const maxShell = clamp(Math.round((shellR / 40) ** 2 * 2.5), 24, 420);
    const cands = [], pickups=[], butchers=[];
    const seen = new Set();
    const cx = Math.floor(focus.x / CHUNK), cz = Math.floor(focus.z / CHUNK);
    const cr = Math.ceil(shellR / CHUNK);
    for (let dx = -cr; dx <= cr; dx++) for (let dz = -cr; dz <= cr; dz++) {
      const cell = this.city.chunkIndex.get((cx + dx) + ',' + (cz + dz));
      if (!cell) continue;
      for (const f of cell.buildings) {
        if (seen.has(f._id)) continue;
        seen.add(f._id);
        if (f._butchers) butchers.push(f);
        if (!hasInterior(f)) continue;
        if ((f._alza || f.n || f.b || f.brand) && branchBuilding(f)) pickups.push(f);
        // a hand-made landmark is one model at every distance: no shell, no rooms
        if (palacPart(f) || landmarkOf(f)) continue;
        const bb = f._bb ??= bboxOf(f.o);
        const d = bbDist(bb, focus.x, focus.z);
        if (d < shellR) cands.push([d, f]);
      }
    }
    scanTenants(this,focus,pickups);
    scanButchers(this,focus,butchers);
    cands.sort((a, b) => a[0] - b[0]);
    this.world.gardens?.scan(cands, this);

    const keep = new Set();
    const full = new Set();
    // A door under the player's nose always wins a slot, including secondary
    // entrances on a long block. Never prime the shared entrance cache with
    // empty road data on a cold spawn next to the wall.
    let nearest=Infinity;
    this._doorTarget=null;
    if (onFoot) for (const [d, f] of cands) {
      if (d > ENTER_R) break;
      const model = this.models.get(f._id);
      if (model && this._stale(model)) this._drop(f._id);
      const doors = this.exteriors.get(f._id)?.doors ?? this._doors(f);
      const inside=d===0 && pointInPolygon(focus.x,focus.z,f.o) &&
        !f.i?.some(h=>pointInPolygon(focus.x,focus.z,h));
      let dist=inside ? -1 : Math.min(...doors.map(e=>Math.hypot(e.x-focus.x,e.z-focus.z)));
      // The rear windows of a long building can be far from every door.
      // Bring the real panes and floor into reach even with prefetch off.
      const reach=model?.interiorBuilt ? 4 : 2;
      if (d<reach && dist>ENTER_R) for (const ring of [f.o,...(f.i??[])]) {
        for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
          const gap=distPointToSegment(focus.x,focus.z,ring[j][0],ring[j][1],ring[i][0],ring[i][1]);
          if (gap<reach) dist=Math.min(dist,gap);
        }
      }
      if (dist>ENTER_R) continue;
      keep.add(f._id); full.add(f._id);
      this._wantFull(f,dist<nearest);
      if (dist<nearest) { this._doorTarget=f; nearest=dist; }
    }
    if (!this.prefetch) {
      // The glass corner can be seen from across the parking lanes.
      const corner=pickups.find(isPardubice);
      if (corner && !full.has(corner._id) && bbDist(corner._bb,focus.x,focus.z)<28) {
        full.add(corner._id);
        this._wantFull(corner,false);
      }
      // The terrace starts five metres in front of this doorway. Show it
      // from across the promenade even with street-only streaming.
      if (onFoot) {
        const cafe = cands.find(([, f]) => f._id === EPEE_ID);
        if (cafe && !full.has(EPEE_ID) && cafe[0] < (this.models.has(EPEE_ID) ? 39 : 30)) {
          full.add(EPEE_ID);
          this._wantFull(cafe[1], true);
        }
      }
      this._streamStreet(cands, full, focus, onFoot, shellR);
      return;
    }
    // Nearest first through both tiers in one pass: the closest few (on foot)
    // get rooms and people, everything else out to shellR gets the shell.
    // Nothing is BUILT here any more. Shells are queued and stand up one a
    // frame in _stepShellQ; interiors are queued and furnished a few
    // milliseconds a frame in _stepFullQ, the door the player is standing at
    // first. The scan itself is what is left: under 1.5 ms (measured).
    for (const [d, f] of cands) {
      if (keep.size >= maxShell) break;
      if (keep.has(f._id)) continue;
      keep.add(f._id);
      let m = this.models.get(f._id);
      // ---- a model built on ground we did not have yet -----------------------
      // groundFor answers with a guess while the height map for that tile is in
      // flight, and a model is built ONCE. A building assembled in that window
      // is put together at the wrong height, hidden from the chunk mesh by the
      // very model that is buried, and stays that way for the rest of the
      // session — invisible, and still solid, because collide() works from the
      // footprint and never asks whether the building is hidden.
      //
      // _model() has always re-checked this, and the check was UNREACHABLE on
      // the normal path: the scan only calls _model when there is no model at
      // all. The one thing that did call it was activate(), which is why the
      // building appeared the moment you drove into it — a crash forced the
      // rebuild that the scan never asked for. So the check belongs here, where
      // every model passes every scan.
      //
      // It bites hardest on a building that straddles a tile boundary: the
      // readiness test asks about the FIRST ring point, and the station canopy
      // at Pardubice runs 196 m across the x = 0 seam, so one end can be known
      // ground while the other is still a guess.
      if (m && this._stale(m)) { this._drop(f._id); m = null; }
      if (m) m.lastTouch = this._clock;
      if (onFoot && d < I.activateR && full.size < I.maxActive) {
        full.add(f._id);
        if (!m || !m.interiorBuilt) this._wantFull(f, false);
        else if (!m.populated) this._populate(m);
      } else if (!m) {
        // no model yet: queue it for the per-frame builder. A queued
        // building KEEPS its slot (counts toward maxShell) so the ring's
        // cap holds; the shell stands up within a few frames of here. The
        // pending cap bounds the backlog — anything past it gives its slot
        // back and re-candidates next scan.
        const pend = this._shellPending ??= new Set();
        if (!pend.has(f._id)) {
          if (pend.size >= I.shellPerScan * 2) { keep.delete(f._id); continue; }
          pend.add(f._id);
          (this._shellQ ??= []).push(f);
        }
      }
    }
    // Occupants exist only in the full tier: boarding a car empties the rooms
    // behind you, and a building sliding out past deactivateR sends its people
    // home. The rooms themselves stay — tearing geometry out of a standing
    // building would be visible through its own windows. Wrecks keep their
    // people so a rocket fired from the helicopter still empties the building.
    for (const m of this.models.values()) {
      if (!m.populated || m.damaged || full.has(m.f._id)) continue;
      if (onFoot && bbDist(m.bb, focus.x, focus.z) < I.deactivateR) continue;
      for (let i = this.occupants.length - 1; i >= 0; i--)
        if (this.occupants[i].model === m) this._despawn(i);
      m.populated = false;
      m._pop = null;                    // ...and nobody still on the way in
    }
    // After turning prefetch back on, keep a street front until its shell
    // takes over. Discard out-of-range fronts even if they never got a shell.
    for (const [id, front] of this.exteriors)
      if (!keep.has(id) && bbDist(front.f._bb, focus.x, focus.z) > shellR) this._dropFront(id);
    // Shed anything undamaged that has drifted out of reach — the +40 m of
    // hysteresis keeps the boundary from flickering as the player oscillates.
    // Drops are CAPPED per scan like builds: stepping off a train after 3 km
    // used to drop forty models in one scan and re-mesh every chunk they
    // touched in a single frame. Farthest first, so the cap never starves.
    const doomed = [];
    for (const [id, m] of this.models) {
      if (m.damaged || keep.has(id)) continue;
      const d = bbDist(m.bb, focus.x, focus.z);
      if (d > shellR + 40) doomed.push([d, id]);
    }
    doomed.sort((a, b) => b[0] - a[0]);
    for (const [, id] of doomed.slice(0, I.shellPerScan * 2)) this._drop(id);
    // no flush here: the chunks these builds and drops dirtied re-mesh one
    // per frame in _drainChunks — a batch a frame or two out of date is
    // invisible, all of them in this frame was a hitch
  }

  // The saved "interiors" preference controls advance work only. Switching
  // quality must not evict a player from a flat or reset a moving lift.
  setPrefetch(value) {
    if (this.prefetch === value) return;
    this.prefetch = value;
    this._scanT = 0;
    this._shellQ = null;
    this._shellPending?.clear();
    this._fullQ = null;
    this._fullPending?.clear();
    this._demote = null;
  }

  _shellRadius() {
    return this.prefetch ? Math.max(this.drawR, I.activateR) : clamp(this.drawR, 80, 160);
  }

  _cell(f) {
    return this.city.chunkIndex.get(chunkKey(f.o[0][0], f.o[0][1]));
  }

  _doors(f) {
    const cell = this._cell(f);
    const p = f._plan ?? streetPlan(f, cell?.roads, cell?.buildings, 0);
    return p.block?.entrances ?? (p.entrance ? [p.entrance] : []);
  }

  _dropFront(id) {
    const front = this.exteriors.get(id);
    if (!front) return;
    front.batch.clear();
    this.exteriors.delete(id);
  }

  _streamStreet(cands, full, focus, onFoot, radius) {
    // Limit expensive replacements to the actual visit. Do not retain all
    // the rooms of a neighbourhood after switching down from a high preset.
    this._demote = [];
    for (const [id, m] of this.models) {
      if (m.damaged || full.has(id) || (m.house?.lobby && !this._stale(m))) continue;
      if (onFoot && bbDist(m.bb, focus.x, focus.z) <= LEAVE_R &&
          this._doors(m.f).some(e => Math.hypot(e.x - focus.x, e.z - focus.z) <= LEAVE_R)) continue;
      this._demote.push(m);
    }
    const terrain = this.world.terrain;
    for (const [id, front] of this.exteriors) {
      const f = front.f;
      if (bbDist(f._bb, focus.x, focus.z) > radius + 16 ||
          Math.abs(front.ground - groundFor(f, terrain)) > 0.05) this._dropFront(id);
    }
    // Candidates are nearest first. Refill from scratch on each scan to
    // discard stale requests after a teleport or a fast change of direction.
    this._shellQ = [];
    for (const [, f] of cands) {
      if (this.models.has(f._id) || full.has(f._id)) continue;
      const front = this.exteriors.get(f._id);
      if (!front || (front.panel && seesEntry(front.doors, focus))) this._shellQ.push(f);
    }
  }

  /**
   * Was this model built on ground that has since turned out to be somewhere
   * else? Cheap enough to ask about every model on every scan — one terrain
   * lookup — and the alternative is a building nobody can see.
   */
  _stale(m) {
    if (!m || m.damaged) return false;         // a wreck is where the wreck is
    const g = groundFor(m.f, this.world?.terrain);
    return Math.abs((m.plan?.ground ?? 0) - g) > 0.05;
  }

  /**
   * Throw away every standing model so the next scans rebuild them — used
   * when a setting changes the RECIPE (facade textures), which is baked into
   * a model at build time. Wrecks are the player's own doing and stay.
   */
  rebuildModels() {
    for (const id of this.exteriors.keys()) this._dropFront(id);
    for (const [id, m] of this.models) if (!m.damaged) this._drop(id);
    this._shellQ = this._demote = null;
    this._shellPending?.clear();
    this._dropFullQ();
    this._flushChunks();
  }

  /** Build (or fetch) the SHELL model of one building — the cheap tier. */
  _model(f, force = false) {
    let m = this.models.get(f._id);
    if (m) {
      m.lastTouch = this._clock;
      // A MODEL BUILT ON GROUND WE DID NOT HAVE YET. groundFor() answers 0 while
      // the height map for that tile is still in flight, and a model is built
      // ONCE — so a building that streamed in during that window was assembled
      // at absolute zero and stayed there, 367 m under Březůvky, hidden from the
      // chunk mesh by the very model that was buried. That is a race with tile
      // loading, which is why the building was there on one visit and gone on
      // the next. Ground is cheap to re-ask; when it disagrees, start again.
      if (this._stale(m)) { this._drop(f._id); m = null; }
      else return m;
    }
    // the plan wants the local roads (so the front door faces the street) and
    // the local buildings (so it is not cut into a shared party wall)
    const cell = this._cell(f);
    // the SAME ground the chunk mesh extruded this building from — see
    // terrain.groundFor. Two answers here is a building that sinks the moment
    // you walk close enough for its interior to replace the far model.
    // …and do not START one on ground nobody knows. The chunk mesh is drawing
    // this building perfectly well; it can keep doing that for another second.
    // activate() is the exception — a rocket must always open a building up —
    // and it passes force, taking whatever ground there is and relying on the
    // re-check above to correct it once the tile lands.
    const terrain = this.world?.terrain;
    if (!force && terrain?.ready && !terrain.ready(f.o[0][0], f.o[0][1])) return null;
    const plan = buildingPlan(f, cell?.roads, cell?.buildings,
      groundFor(f, terrain));
    // Hand the plan the facade's own wall colour. This is what stops a building
    // visibly changing identity the instant it is promoted from painted quads
    // to solid boxes: the boxes come out the colour the facade already was,
    // with the same window rhythm and the same ground-edge shading.
    plan.wallHex = buildingWallHex(f);
    frontageAccess(plan,cell,terrain);
    plan.cells = facadeCells(f);      // the atlas cells its facade is painted from
    plan.facades = this.world?.mats?.facades !== false;   // …and whether to use them
    const restaurant = plan.use === 'restaurant' && this.world?.stores?.restaurantSite?.(f, plan);
    const modelPlan = restaurant ? { ...plan, storeFittings: true } : plan;
    m = new BuildingModel(this.scene, f, modelPlan, this._fx, { shellOnly: true });
    if (restaurant) m.restaurantSite = restaurant;
    m.bb = f._bb ??= bboxOf(f.o);
    if (plan.block) m.house = new PanelHouse(m, this.visit.ledger, seesEntry(plan.block.entrances, this.focus));
    m.lastTouch = this._clock;
    m.populated = false;
    this.models.set(f._id, m);
    // The outer wall is built NOW, not when something hits it. Two things fall
    // out of that, and both were asked for: the windows become real openings
    // with real panes, so you can see into a building without shooting it; and
    // "before" and "after" are the same geometry, so a rocket changes what the
    // building IS, never what it looks like. The facade quads in the chunk mesh
    // step aside for as long as this model exists.
    m.addShell();
    if (plan.arcade && m.alive) m.arcade = dressArcade(m);
    this.windows.restore(m);
    // ---- only hide what you actually replaced -----------------------------
    // addShell sets `shelled` whether or not it produced anything, and
    // shellPieces emits its walls per STOREY — so a footprint that comes out
    // with none (a canopy, a `building=roof`, anything whose plan degenerates)
    // gets an empty shell, and hiding the building behind it deleted the
    // building. Invisible, and still solid: collide() works from the footprint
    // and never asks whether a building is hidden.
    //
    // That is the whole of "I cannot see it until I crash into it" — the crash
    // ran activate(), which built the interior, which finally put something
    // there to see. Hiding is now conditional on there being a replacement.
    if (!m.alive) {
      m.dispose();
      this.models.delete(f._id);
      return null;                    // the chunk mesh keeps drawing it, correctly
    }
    // …and the roof the chunk mesh would have built, since the shell is about to
    // stop that mesh drawing this building at all.
    m.addRoof(roofGeometry(f, plan.top, plan.wallHex));
    if (this.world?.modelDamage && returnBuilding(f))
      m.releaseGlazing = protectWindows(m,this.windows,this.world.modelDamage);
    this._dropFront(f._id);
    this.hidden.add(f._id);
    this._dirtyChunk(f);
    return m;
  }

  /** Build (or upgrade to) the FULL interior of one building. Ignores the
   *  enable flag — a missile hit must always produce an inside to look into.
   *  The upgrade only ADDS pieces under the standing shell, so from the street
   *  nothing appears to happen. */
  activate(f, gradual = false) {
    const m = this._model(f, true);
    if (!m) return null;
    m.pausedInterior=null;
    this._approach?.delete(m);
    m.ensureInterior();
    if (!m.populated) this._populate(m, !gradual);
    else if (m._pop && !gradual) { const job = m._pop; m._pop = null; while (job.left-- > 0) this._spawnOccupant(m); }
    return m;
  }

  // Only work on shells already streamed in. A poor prediction must never
  // promote a footprint, spawn residents or mark the building damaged.
  prepareRooms(f) {
    const m = this.models.get(f._id);
    if (!m || m.interiorBuilt || m.pausedInterior || this._fullJob?.m === m) return;
    const jobs = this._approach ??= new Map();
    if (jobs.size >= 4 || jobs.has(m)) return;
    jobs.set(m, m.ensureInteriorGen());
  }

  _stepApproach(end) {
    for (const [m, steps] of this._approach) {
      if (this.models.get(m.f._id) === m && !m.interiorBuilt) {
        while (performance.now() < end) {
          if (steps.next().done) { this._approach.delete(m); break; }
        }
        return;
      }
      this._approach.delete(m);
    }
  }

  // ---- full interiors, a few milliseconds a frame ---------------------------
  // The scan asks; this builds. One building at a time: its rooms are worked
  // out by BuildingModel.ensureInteriorGen in steps of a floor slab row, a
  // wall run or a room (0.8 ms in all for the median house, 120 for a
  // department store), FULL_SLICE_MS of them a frame, and added to the model
  // in one go when the last is in. The shell is already standing, so from the
  // street nothing changes while this runs; a player who walks in through the
  // door in the half second a big building takes finds the floor arrive under
  // him rather than the game stopping. A rocket never waits for any of this:
  // damage() immediately completes any rooms still missing at contact.
  _wantFull(f, first) {
    const m = this.models.get(f._id);
    if (m?.interiorBuilt) { if (!m.populated) this._populate(m); return; }
    if (this._fullJob?.f === f) return;
    const pend = this._fullPending ??= new Set();
    const q = this._fullQ ??= [];
    if (pend.has(f._id)) {
      // the door the player has reached jumps the queue
      if (first && q[0] !== f) {
        const index=q.findIndex(item=>item._id===f._id);
        if (index>=0) q.splice(index,1);
        q.unshift(f);
      }
      return;
    }
    pend.add(f._id);
    if (first) q.unshift(f); else q.push(f);
  }

  _dropFullQ() {
    this._doorTarget=null;
    this._fullQ = null; this._fullPending?.clear(); this._fullJob = null;
    this._popQ = null;
  }

  _stepFullQ(end) {
    for (;;) {
      let job = this._fullJob;
      if (!job) {
        const f = this._fullQ?.shift();
        if (!f) return;
        this._fullPending.delete(f._id);
        // walked away while it waited
        if (this.focus && bbDist(f._bb ??= bboxOf(f.o), this.focus.x, this.focus.z) > I.deactivateR) continue;
        const had = this.models.has(f._id);
        const m = this._model(f, true);
        if (!m) continue;                // nothing to stand up: the far mesh keeps it
        if (m.interiorBuilt) { if (!m.populated) this._populate(m); continue; }
        const gen=m.pausedInterior ?? this._approach?.get(m) ?? m.ensureInteriorGen();
        this._approach?.delete(m);
        m.pausedInterior=null;
        job = this._fullJob = { f, m, gen };
        if (!had) return;                // a shell was just built for it: that is this frame's work
      }
      // dropped (stale ground, a setting) or finished the fast way by a blast
      if (this.models.get(job.f._id) !== job.m || job.m.interiorBuilt) {
        this._fullJob = null;
        if (job.m.interiorBuilt && this.models.get(job.f._id) === job.m && !job.m.populated) this._populate(job.m);
        continue;
      }
      let it;
      do { it = job.gen.next(); } while (!it.done && performance.now() < end);
      if (!it.done) return;
      this._fullJob = null;
      if (!job.m.populated) this._populate(job.m);
      return;                            // the rooms went in this frame: enough
    }
  }

  _drop(id) {
    const m = this.models.get(id);
    if (!m) return;
    this._collapsing?.delete(m);
    if (m.damaged) {
      this.damageVersion++;
      this.world?.incidents?.repair(id);
    }
    this._approach?.delete(m);
    for (let i = this.occupants.length - 1; i >= 0; i--)
      if (this.occupants[i].model === m) this._despawn(i);
    if (m.house && this.visit?.house === m.house) this.visit.leave();
    if (this.visit?.casements?.model===m) this.visit.casements.clear();
    if (this.visit?.rooms?.model === m) this.visit.releaseRooms();
    if (m.epee) m.epee.dispose();
    m.pickup?.dispose();
    m.releaseGlazing?.();
    this.hidden.delete(id);
    this._dirtyChunk(m.f);
    m.dispose();
    this.models.delete(id);
  }

  // Chunk building batches are re-meshed at most once per scan, however many
  // buildings changed hands in between — walking down a terrace would otherwise
  // rebuild the same batch eight times in a second.
  _dirtyChunk(f) { (this._dirty ??= new Set()).add(f._home); }
  _flushChunks() {
    if (!this._dirty || !this._dirty.size) return;
    for (const key of this._dirty) this.world._rebuildBuildings?.(key);
    this._dirty.clear();
  }

  // Shells stand up ONE per frame, from the queue the scan filled — that is
  // still up to 60/s where churn at 130 km/h needs about 4. Pop past stale
  // entries (model already built, drifted out of range) until one actually
  // builds. _model may still answer null (ground not loaded); the pending
  // mark is cleared either way, so the next scan simply re-queues it.
  _stepShellQ() {
    // When quality changes, pair each model removal with the city's one
    // building remesh per frame. Otherwise whole blocks vanish for a moment.
    if (this._demote?.length && !this._dirty?.size) {
      const m = this._demote.pop(), f = m.f;
      if (!m.damaged && this.models.get(f._id) === m && (!m.house || m.house !== this.visit.house)) {
        this._drop(f._id);
        this._shellQ?.unshift(f);
      }
    }
    const q = this._shellQ;
    if (!q?.length) return;
    const shellR = this._shellRadius();
    while (q.length) {
      const f = q.shift();
      this._shellPending?.delete(f._id);
      if (this.models.has(f._id)) continue;
      if (this.focus && bbDist(f._bb ??= bboxOf(f.o), this.focus.x, this.focus.z) > shellR) continue;
      if (this.prefetch) this._model(f);
      else {
        const terrain = this.world.terrain;
        if (this.world.built && !this.world.built.get(f._home)) continue;
        if (terrain?.ready && !terrain.ready(f.o[0][0], f.o[0][1])) continue;
        let front = this.exteriors.get(f._id);
        if (!front) {
          front = streetFront(this.scene, f, this._cell(f), groundFor(f, terrain), terrain);
          this.exteriors.set(f._id, front);
        }
        if (front.panel && seesEntry(front.doors, this.focus)) this._model(f);
      }
      break;
    }
  }

  // …and the chunks those builds and drops dirtied re-mesh at the same
  // cadence. A blast flushes only its own affected chunks.
  _drainChunks(n) {
    if (!this._dirty?.size) return;
    for (const key of this._dirty) {
      if (n-- <= 0) break;
      this._dirty.delete(key);
      this.world._rebuildBuildings?.(key);
    }
  }

  // ---- damage -----------------------------------------------------------
  /**
   * damage(f, x, y, z, r, power) — a blast inside/against building `f`.
   * First hit promotes the building out of the chunk mesh so its own boxes can
   * be holed; every hit afterwards is just another blast on the same model.
   */
  damage(f, x, y, z, r, power = 1, time, changed, rocket, inside) {
    // Custom geometry and protected return sites handle blasts through ModelDamage.
    if (palacPart(f) || landmarkOf(f) || returnBuilding(f)) return 0;
    const cold = rocket?.hit && inside && !this.models.has(f._id);
    const m = this.activate(f, true);
    if (!m) return 0;
    this._approach?.delete(m);
    if (this._dirty?.delete(f._home)) {
      if (changed) changed.add(f._home);
      else this.world._rebuildBuildings?.(f._home);
    }
    if (m._pop) m._pop.alert = { x, z, r: r * 4.5 };
    if (m.dseq === undefined) m.dseq = ++this._dseq;   // the order it was wrecked in
    const contact = rocket?.hit && rocketContact(m, rocket.hit, cold);
    const lost = m.blast(x, y, z, r, power, time);
    if (lost > 0 && contact) igniteBreach(this.world, m, rocket, contact);
    (this._collapsing ??= new Set()).add(m);
    this.damageVersion++;
    const id = f._id;
    this.world?.repairs?.track('building',id,{x,z},()=>this.rebuild(id),time);
    this._panic(x, z, r * 4.5);
    this._pruneWrecks();
    return lost;
  }

  rebuild(id) {
    const m=this.models.get(id);
    if (!m?.damaged) return;
    const f=m.f, nearby=this.focus && bbDist(m.bb,this.focus.x,this.focus.z)<I.activateR;
    this._drop(id);
    if (nearby) this.activate(f);
    this._flushChunks();
  }

  // Wrecks have an additional memory cap. Past the cap the
  // ones that go back are the ones wrecked EARLIEST — and never one anybody
  // could be looking at.
  //
  // Both halves of that used to be wrong in a way only multiplayer exposes.
  // The order was `lastTouch`, which is set by the streaming scan and therefore
  // means "how recently was I near it" — purely local. The distance test
  // measured from the BLAST, so a peer's rocket in Chrudim would evaluate every
  // wreck against Chrudim and cheerfully restore the block of flats the local
  // player was standing in front of. Two clients thus healed different
  // buildings and the city drifted apart even when every hit was delivered.
  // Damage order is the same on every client that saw the same hits, and the
  // distance is measured from OUR player, where visibility actually lives.
  _pruneWrecks() {
    const wrecks = [];
    for (const [id, m] of this.models) if (m.damaged) wrecks.push([id, m]);
    let over = wrecks.length - I.maxDamaged;
    if (over <= 0) return;
    wrecks.sort((a, b) => (a[1].dseq ?? 0) - (b[1].dseq ?? 0));
    const f = this.focus;
    const guard = Math.max(this.drawR, I.activateR) + 60;   // out past the shell ring
    // Two per call: each restore re-meshes a chunk's whole building batch, and a
    // snapshot replay applying forty hits at once would otherwise do forty of
    // them in one frame. Going a wreck or two over the cap for a moment is
    // cheaper than that hitch.
    let done = 0;
    for (const [id, m] of wrecks) {
      if (over <= 0 || done >= 2) break;
      if (f && bbDist(m.bb, f.x, f.z) < guard) continue;  // in view — leave it wrecked
      this.hidden.delete(id);
      this.world.unhideBuilding?.(m.f);
      this._drop(id);
      over--; done++;
    }
  }

  // ---- queries for the walk controller ---------------------------------
  /** The activated model whose footprint contains (x,z), or null. */
  modelAt(x, z) {
    if (this.palac?.covered(x,z)) return this.palac;
    for (const m of this.models.values()) {
      if (bbDist(m.bb, x, z) > 0) continue;
      if (!pointInPolygon(x, z, m.plan.ring)) continue;
      const holes = m.plan.holes;
      if (holes && holes.some((h) => h.length >= 3 && pointInPolygon(x, z, h))) continue;
      return m;
    }
    return null;
  }

  /** Highest interior surface at or below maxY, or −Infinity. */
  supportY(x, z, maxY) {
    let best = -Infinity;
    for (const m of this.models.values()) {
      if (bbDist(m.bb, x, z) > (m.plan.arcade ? 4.4 : (m.frontDoor?.kit.landing?.end ?? 1))) continue;
      const y = m.supportY(x, z, maxY);
      if (y > best) best = y;
    }
    return best;
  }

  /** Is (x,y,z) inside interior geometry? (chase-camera clearance) */
  occupied(x, y, z, pad) {
    if (this.palac?.solid.occupied(x,y,z,pad)) return true;
    for (const m of this.models.values()) {
      if (bbDist(m.bb, x, z) > (pad ?? 0) + 1) continue;
      if (m.occupied(x, y, z, pad)) return true;
    }
    return false;
  }

  /** Push a {x,z} out of every interior box overlapping [yLo,yHi]. */
  pushOut(pos, radius, yLo, yHi) {
    let moved = this.palac?.solid.push(pos,radius,yLo,yHi) ?? false;
    for (const m of this.models.values()) {
      if (bbDist(m.bb, pos.x, pos.z) > radius + (m.epee ? 6 : 2)) continue;
      moved = m.pushOut(pos, radius, yLo, yHi) || moved;
    }
    return moved;
  }

  traceImpact(origin, direction, maxDistance) {
    const hit=traceModels(this.models.values(),origin,direction,maxDistance);
    const store=this.world?.stores?.traceImpact?.(origin,direction,hit?.distance??maxDistance);
    const indoor=this.palac?.trace(origin,direction,store?.distance??hit?.distance??maxDistance) ?? store ?? hit;
    return this.world?.modelDamage?.trace(origin,direction,indoor?.distance??maxDistance) ?? indoor;
  }

  // Distance to the actual opening rectangle, including its floor and edges.
  brokenWindowNear(x,y,z,radius) {
    if (!(radius>=0) || !Number.isFinite(x+y+z+radius)) return false;
    for (const m of this.models.values()) {
      if (bbDist(m.bb,x,z)>radius+1 || !(m.damaged || m.hasCracks)) continue;
      let found=false;
      m._cellsAround(x,z,radius+.05,ids=>{
        for (const i of ids) if (nearOpening(m.pieces[i],x,y,z,radius)) { found=true; break; }
      });
      if (found) return true;
    }
    for (const r of this.world?.stores?.list??[]) {
      if (r.hasCracks && r.pieces.some(b=>nearOpening(b,x,y,z,radius))) return true;
    }
    return false;
  }

  applyImpact(hit, {kind,damage,direction} = {}) {
    const m = hit?.model;
    if (!m || !(damage > 0) || !Number.isFinite(damage)
      || (kind !== 'bullet' && kind !== 'melee') || hit.box?.dead) return {handled:false,destroyed:false};
    if (m === this.palac && hit.box?.hitFixture) return hit.box.hitFixture(hit);
    if (m === this.world?.modelDamage) return kind==='bullet' ? m.hit(hit) : {handled:true,destroyed:false};
    if ((m.store ? this.world.stores.recs : this.models).get(m.f._id) !== m) return {handled:false,destroyed:false};
    if (hit.kind === 'solid') {
      if (kind==='bullet' && hit.box?.kind==='glass') return this.windows.hit(m,hit.box,hit.panePoint??hit.point,hit.section);
      return {handled:true,destroyed:false};
    }
    return m.house?.impact(hit,damage,direction) ?? {handled:false,destroyed:false};
  }

  /** Is this building's collision handled by pieces rather than a footprint? */
  isActive(f) {
    const m=this.models.get(f._id);
    // Keep the street collider until the matching floor and its props
    // are installed together, including at a scripted, open entrance.
    return !!(m?.interiorBuilt || m?.damaged || (this.palac?.ready && palacPart(f)));
  }

  /** HUD: "Bytový dům" / "Nákupní centrum: Palác Pardubice". */
  labelAt(x, z) {
    const m = this.modelAt(x, z);
    if (!m) return null;
    const p = m.plan;
    return p.name ? `${p.label}: ${p.name}` : p.label;
  }

  /** The nearest doorway to (x,z) among activated buildings, for the hint. */
  nearestEntrance(x, z, maxD) {
    let best = null, bd = maxD ?? 6;
    for (const m of this.models.values()) {
      if (!m.plan.entrance || bbDist(m.bb,x,z)>bd) continue;
      for (const e of m.plan.block?.entrances ?? [m.plan.entrance]) {
        const d = Math.hypot(e.x - x, e.z - z);
        if (d < bd) { bd = d; best = m; }
      }
    }
    return best;
  }

  // ---- occupants --------------------------------------------------------
  // A handful of residents per building, walking between the rooms of their
  // own floor. They are the same box people who walk the pavements, so the
  // scale, palette and stride all match for free.
  _populate(m, now) {
    if (m.house?.preview) m.house.street(m.house.lobby);
    // A building wrecked by a PEER can be kilometres away — damage() activates
    // it wherever it is, and the full activation would otherwise spend the
    // global occupant budget on residents nobody will ever see, starving the
    // street the local player is actually standing in. `populated` deliberately
    // stays false here, so walking up to that building later still fills it.
    const f = this.focus;
    if (f && bbDist(m.bb, f.x, f.z) > Math.max(this.drawR, I.activateR) + 40) return;
    m.roomIndex=0;
    m.populated = true;      // set even for the empty cases — never retried
    m._pop = null;
    // the story may ask for empty houses: { x, z, r } (js/heist.js, round the villa)
    const quiet = this.keepOut;
    m.quiet = !!quiet && bbDist(m.bb, quiet.x, quiet.z) < quiet.r;
    if (m.quiet || m.house) return;
    if (m.restaurantSite) {
      this.world.stores.furnishRestaurant(m);
      return;
    }
    const plan = m.plan;
    prepareSeats(m,tod()*24);
    let n = Math.min(m.residentSeats?.length ?? plan.occupants, MAX_OCCUPANTS - this.occupants.length);
    if (n <= 0 || plan.use === 'garage' || plan.use === 'parking') return;
    // A resident is a whole citizen: a skinned body, a wardrobe, a skeleton,
    // about 1.2 ms each, and a block of flats has twenty-six. All of them in
    // the frame the rooms arrived was 14 to 34 ms (measured). They move in one
    // or two a frame instead (_stepPopQ), except when the caller needs them
    // all this instant.
    if (now) { while (n-- > 0) this._spawnOccupant(m); return; }
    const jobs=this._popQ??=[];
    m._pop={m,left:n};
    if (this._doorTarget===m.f && m.residentSeats) jobs.unshift(m._pop);
    else jobs.push(m._pop);
  }

  /** The residents still to come, POP_SLICE_MS of them a frame (one at least). */
  _stepPopQ(end) {
    const q = this._popQ;
    while (q?.length) {
      const job = q[0], m = job.m;
      // gone home, dropped, or the city is full: this building's queue ends
      if (m._pop !== job || job.left <= 0 || this.models.get(m.f._id) !== m
        || this.occupants.length >= MAX_OCCUPANTS) {
        if (m._pop === job) m._pop = null;
        q.shift();
        continue;
      }
      job.left--;
      this._spawnOccupant(m);
      if (performance.now() >= end) return;
    }
  }

  _spawnOccupant(m) {
    const plan = m.plan;
    if (plan.use === 'house' && this.homeReserved?.(m)) return;
    const index=m.roomIndex++;
    let person=this.sharedResidents?.seed(m,index);
    const hp=person?this.sharedResidents.health(person.id):100;
    if (!hp) return;
    const seat=m.residentSeats?.[index];
    if (!person && (seat || roomUse(plan,0,m.f))) {
      const seed=(m.f._id^Math.imul(index+1,0x9e3779b1))>>>0;
      person={seed,random:seededRnd(seed)};
    }
    const random=person?.random??Math.random;
    const fi = seat?.fi ?? Math.floor(random()*plan.storeys);
    const room = seat?.room ?? pickRoom(plan, fi, random);
    if (!room) return;
    // Keep cane users on the standing routines and adult bathers in the tub.
    const pool = !seat ? 1 : seat.activity==='bath' ? .54 : seat.activity==='work' ? .72 : .92;
    const archetype=archetypeAt(random()*pool).key;
    const outfit = person && pickOutfit(archetype, random);
    const spot = seat ?? residentSpot(m, fi, room, random,this.occupants);
    if (!spot) return;
    const c=makeCitizen({seed:person?.seed,archetype,outfit,indoors:!!seat});
    c.group.scale.setScalar(PLAYER_SCALE);
    this.scene.add(c.group);
    const o = {
      model: m, cit:c, hp, roomId:person?.id, state:'walk', mesh: c.group, animate: c.walk, dispose: c.dispose, fi,
      x: spot.x, z: spot.z, y: plan.floors[fi].y,
      flat:spot.flat, routine:!!roomUse(plan,fi,m.f),
      vy: 0, heading: random() * TWO_PI, walkT: random() * 10,
      tx: spot.x, tz: spot.z, wait: random() * 3,
      flee: 0, speed: OCC_SPEED * (0.85 + random() * 0.4),
      hang: null,
    };
    c.group.position.set(o.x, o.y, o.z);
    if (seat) seatResident(o,seat);
    this.occupants.push(o);
    const alert = m._pop?.alert;
    if (alert) {
      // The first near draw of a whole block can upload a dozen 1792px
      // atlases at once. Evacuees start on the shared crowd atlas. They
      // still run, fall and collide on the same step as other residents.
      if (c.setLod && c.headAvatar === c.avatar) {
        c.setLod('far');
        o.crowdLod = true;
      }
      this._evacuate(o, alert.x, alert.z, alert.r);
    }
  }

  // A deed can change after the building has already streamed in. Only
  // retire idle residents of that exact unit, never casualties or witnesses.
  refreshHomes() {
    for (let i = this.occupants.length - 1; i >= 0; i--) {
      const o = this.occupants[i];
      if (!o.dead && !o.flee && !o.hang && !o.calling && !o.attention && o.state === 'walk' &&
          this.homeReserved?.(o.model, o.unit?.door)) this._despawn(i);
    }
  }

  _despawn(i) {
    const o = this.occupants[i];
    releaseSeat(o);
    // citizen.js's own dispose(), not remove-and-traverse. The old version
    // worked by accident and stopped being safe to rely on the day the model
    // changed: it walked the subtree calling geometry.dispose(), which was
    // harmless only because every geometry a citizen used was shared and had
    // its dispose() neutered. A citizen now owns ONE real buffer — the merged
    // body cluster — so the traverse happened to free the right thing and
    // no-op on the rest, which is exactly the kind of correctness nobody can
    // maintain. netcity.js:493 argues the same case for the network path.
    o.dispose ? o.dispose() : this.scene.remove(o.mesh);
    this.occupants.splice(i, 1);
  }

  // Panic: everyone within reach of a blast drops what they are doing and runs
  // for the stairs. They evacuate rather than die — this is a demolition
  // sandbox, not a body count.
  _panic(x, z, r) {
    // the crowd, then one or two individual voices out of it a beat later —
    // simultaneous screams read as one sample, staggered ones read as people
    sfxAt?.('crowd_panic', 0.8, x, z, 320, 2.5);
    for (let n = 1 + ((Math.random() * 2) | 0), i = 0; i < n; i++)
      setTimeout(() => sfxAt?.(Math.random() < 0.5 ? 'scream_female' : 'scream_male',
        0.75, x, z, 260, 0.25), Math.random() * 600);
    for (const o of this.occupants) this._evacuate(o, x, z, r);
    this.onPanic?.(x, z, r);
  }

  _evacuate(o, x, z, r) {
    if (o.dead || Math.hypot(o.x - x, o.z - z) > r) return;
    if (o.hang) { o.hang.t = Math.min(o.hang.t, 0.6); o.hang.climb = false; return; }
    o.flee = 9 + Math.random() * 5;
    o.speed = 1.25 + Math.random() * 0.6;      // everybody runs at their own pace
    // Ground floor makes for the street; anyone upstairs makes for the
    // staircase, because that is the only way down that exists. A third
    // scatter first so they do not all line up at the same door.
    const plan = o.model.plan, core = plan.core, e = plan.entrance;
    const scatter = Math.random() < 0.34;
    if (scatter) {
      const a = Math.atan2(o.z - z, o.x - x) + (Math.random() - 0.5);
      o.tx = o.x + Math.cos(a) * 14; o.tz = o.z + Math.sin(a) * 14;
    } else if (o.fi > 0 && core) {
      planToWorld(plan.fr, (core.land.u0 + core.land.u1) / 2,
        (core.land.v0 + core.land.v1) / 2, _w);
      o.tx = _w.x; o.tz = _w.z;
    } else if (e) {
      o.tx = e.x + e.nx * 5; o.tz = e.z + e.nz * 5;
    }
  }

  _occupantStep(dt) {
    // A QUARTER OF THE CROWD PER FRAME. The two questions an occupant asks the
    // building (is there floor ahead, am I in a wall) walk every piece of its
    // shell, and a shell is 190 to 1,400 pieces now that it has real roofs,
    // balconies and glazing: measured in the old town, 81 people indoors cost
    // 4.3 ms of every frame, three quarters of the whole simulation step, for
    // figures that stroll at a metre a second behind walls. So a calm occupant
    // in an intact building asks on every fourth frame (staggered by index) and
    // looks four steps ahead when it does; in between it only walks, 5 cm at
    // the most. Anyone fleeing, falling or hanging, and everyone in a building
    // that has been hit, still asks every frame: that is where a floor can go.
    const tick = this._occTick = ((this._occTick ?? 0) + 1) & 1023;
    const fo = this.focus;
    this._detailDelay = Math.max(0, (this._detailDelay ?? 0) - dt);
    for (let i = this.occupants.length - 1; i >= 0; i--) {
      const o = this.occupants[i];
      if (!this.models.has(o.model.f._id)) { this._despawn(i); continue; }
      if (o.crowdLod && fo && !this._detailDelay && Math.hypot(fo.x-o.x, fo.z-o.z) < 32) {
        o.cit.setLod(null);
        o.crowdLod = false;
        this._detailDelay = .09;
      }
      if (o.seat && (o.dead || o.flee || o.model.damaged || o.seat.b.dead)) abandonSeat(o);
      if (o.dead) {
        stepActor(o,dt);
        if (o.unit && (this.visit.house?.m !== o.model || o.fi !== this.visit.house.fi)) this._despawn(i);
        continue;
      }
      if ((!o.unit || this.visit.house?.m===o.model && this.visit.house.fi===o.fi &&
          this.visit.house.response?.d!==o.unit.door) &&
          this.sharedResidents?.follow(o,dt)) continue;
      if (o.unit && !o.model.damaged && !o.flee) {
        if (!this.visit.resident(o,dt)) this._despawn(i);
        continue;
      }
      // out of sight (OCC_SEE_R): hidden and still, unless something is
      // happening to them, which only a blast or a broken floor starts
      if (fo && !o.hang && o.flee <= 0 && o.vy === 0 && !o.model.damaged
        && bbDist(o.model.bb, fo.x, fo.z) > OCC_SEE_R) {
        if (o.mesh.visible) o.mesh.visible = false;
        continue;
      }
      if (!o.mesh.visible) { o.mesh.visible = true; o.chk = true; }
      const plan = o.model.plan;
      const careful = o.flee > 0 || o.vy !== 0 || !!o.model.damaged || o.chk !== false
        || ((i + tick) & 3) === 0;

      // ---- hanging off a broken floor ------------------------------------
      // The single best thing a blown-open building can show you: somebody who
      // was standing where the floor used to be, now holding the edge of it.
      // They dangle with their hands at the lip, kick, and either haul
      // themselves back up (the timer runs out over a surface) or lose it.
      if (o.hang) {
        stopTurning(o);
        o.hang.t -= dt;
        o.x += (o.hang.x - o.x) * Math.min(1, dt * 6);
        o.z += (o.hang.z - o.z) * Math.min(1, dt * 6);
        o.y += (o.hang.y - 1.55 - o.y) * Math.min(1, dt * 6);
        o.heading = o.hang.heading;
        o.walkT += dt * 5.5;                       // legs kicking in the air
        o.mesh.position.set(o.x, o.y, o.z);
        o.mesh.rotation.y = o.heading;
        o.animate(o.walkT, 0.9);
        if (o.hang.t <= 0) {
          if (o.hang.climb) {                      // made it — back on the deck
            o.y = o.hang.y; o.vy = 0; o.hang = null;
            o.flee = Math.max(o.flee, 5);
          } else {                                 // grip gone
            o.hang = null; o.vy = -1;
            // scream only when something DID this to them — a slip in an
            // intact building screaming every few seconds was the "chodci
            // pořád ječej" bug
            if (o.model.damaged)
              sfxAt?.(Math.random() < 0.5 ? 'scream_female' : 'scream_male', 0.9, o.x, o.z, 240, 1.2);
          }
        }
        continue;
      }

      if (o.flee > 0 && (o.flee -= dt) <= 0) { this._despawn(i); continue; }
      if (o.routine && !o.model.damaged && !o.flee && !o.vy) {
        const r=this.visit?.rooms;
        const nearby=r?.model===o.model && r.fi===o.fi &&
          (!fo || (fo.x-o.x)**2+(fo.z-o.z)**2<20**2);
        if (o.seat) {
          if (nearby || o.attention || o.focusK>.001) poseResident(o,dt);
        } else routineStep(o,dt,this.occupants,nearby);
        continue;
      }
      let dx = o.tx - o.x, dz = o.tz - o.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.55) {
        if (o.flee > 0) { this._despawn(i); continue; }   // reached the stairs
        // A stopped walk clock would leave one foot suspended mid-stride.
        o.pace = 0;
        if (o.steering) turnWalker(o, o.steering.target, dt);
        if (o.cit?.state?.kind === 'move') o.cit.standPose();
        if ((o.wait -= dt) <= 0) {
          const spot = residentSpot(o.model, o.fi, pickRoom(plan, o.fi));
          if (spot) {
            o.tx = spot.x; o.tz = spot.z;
            o.chk = true;                          // a new way to go: look before the first step
          }
          o.wait = 1.5 + Math.random() * 5;
        }
      } else {
        const speed = o.flee > 0 ? OCC_FLEE * o.speed : Math.min(o.speed, Math.sqrt(7 * (d - .55) + .01));
        const sp = travel(o, speed, dt, o.flee > 0);
        const nx2 = o.x + (dx / d) * sp, nz2 = o.z + (dz / d) * sp;
        // an intact building's lift shaft and stair well are HOLES — nobody
        // strolls into one. A step whose floor is >0.6 m down is refused and
        // the walker re-targets; panicked people are allowed to be careless.
        if (o.flee <= 0 && !o.model.damaged && careful) {
          // the next step, and where the three unasked ones after it will end
          const ahead = Math.min(d, o.speed * dt * 4);
          const ax = o.x + (dx / d) * ahead, az = o.z + (dz / d) * ahead;
          if (o.model.supportY(nx2, nz2, o.y + 0.4) < o.y - 0.6
            || o.model.supportY(ax, az, o.y + 0.4) < o.y - 0.6) {
            const spot = residentSpot(o.model, o.fi, pickRoom(plan, o.fi));
            o.tx = spot?.x ?? o.x; o.tz = spot?.z ?? o.z;
            continue;
          }
        }
        o.x = nx2; o.z = nz2;
        o.walkT += sp * 1.6;
        turnWalker(o, Math.atan2(-dx, -dz), dt, o.flee > 0);
        if (careful) {
          _w.x = o.x; _w.z = o.z;
          o.model.pushOut(_w, 0.3, o.y + 0.3, o.y + 1.7);
          o.x = _w.x; o.z = _w.z;
        }
      }
      if (!careful) {
        // walked, not asked: the pose and the stride, nothing else this frame
        o.mesh.position.set(o.x, o.y, o.z);
        o.mesh.rotation.y = o.heading;
        if (d >= .55 || !o.cit?.state) o.animate(o.walkT, 0.7, 0, o.pace);
        continue;
      }
      o.chk = false;

      // the floor can be blown out from under them
      const sup = o.model.supportY(o.x, o.z, o.y + 0.4);
      if (sup > -Infinity && o.y <= sup + 0.05 && o.vy <= 0) { o.y = sup; o.vy = 0; }
      else {
        if (o.vy === 0 && o.y > 2) {
          // the frame they lose the floor: grab for whatever is still there
          const ledge = this._findLedge(o);
          if (ledge) { o.hang = ledge; continue; }
          if (o.model.damaged)
            sfxAt?.(Math.random() < 0.5 ? 'scream_female' : 'scream_male', 0.85, o.x, o.z, 240, 1.2);
        }
        o.vy -= 16 * dt;
        o.y += o.vy * dt;
        const gy = Math.max(sup === -Infinity ? -9e9 : sup, this.world.heightAt(o.x, o.z));
        if (o.y <= gy) { o.y = gy; o.vy = 0; o.flee = Math.max(o.flee, 4); }
      }
      o.mesh.position.set(o.x, o.y, o.z);
      o.mesh.rotation.y = o.heading;
      // with the speed they really move at: from the capped 1.3 alone the gait
      // took somebody fleeing at five metres a second for a brisk walker and
      // spun the legs at three strides a second to keep up
      if (d >= .55 || !o.cit?.state) o.animate(o.walkT, o.flee > 0 ? 1.3 : 0.7, 0, o.pace);
    }
  }

  // Look for a surviving lip within arm's reach, at roughly the level the
  // person was standing on. Eight probes on a circle is plenty — a floor edge
  // is a straight line, so if any of them finds deck, so would the hands.
  _findLedge(o) {
    const y0 = o.y;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TWO_PI;
      const px = o.x + Math.cos(a) * LEDGE_R, pz = o.z + Math.sin(a) * LEDGE_R;
      const s = o.model.supportY(px, pz, y0 + 0.5);
      if (s > y0 - 0.6 && s <= y0 + 0.5) {
        return {
          x: px - Math.cos(a) * 0.42, z: pz - Math.sin(a) * 0.42, y: s,
          heading: Math.atan2(-Math.cos(a), -Math.sin(a)),   // facing the wall
          t: LEDGE_T[0] + Math.random() * (LEDGE_T[1] - LEDGE_T[0]),
          climb: Math.random() < 0.55,
        };
      }
    }
    return null;
  }

  dispose() {
    this.alzaTenant?.dispose?.();
    scanButchers(this,null,[]);
    this.world.gardens?.dispose();
    this.palac?.dispose();
    this.palac = null;
    for (const id of [...this.models.keys()]) this._drop(id);
    for (const id of this.exteriors.keys()) this._dropFront(id);
    this._shellQ = this._demote = null;
    this._dropFullQ();
    this.visit.dispose();
  }
}

// ---- small helpers -------------------------------------------------------
function bboxOf(ring) {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const [x, z] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

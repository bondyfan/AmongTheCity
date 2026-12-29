// Grass in two instanced draws. A shared cutout atlas carries most of
// the blades, with true free tips and denser coverage underfoot. Beyond
// both rings the same grass and meadow ground layers take over.
//
// WHERE IT GROWS is not asked per blade any more. grassmask.js rasterises each
// chunk once into a byte of grass height per square metre, so the inner loop
// here is an array lookup. That is what makes the density above affordable, and
// it is also what fixed the stutter: the old version asked every candidate
// about every road, car park, building and green polygon in its chunk —
// thousands of candidates, hundreds of tests each, inside one frame.
//
// AND NOTHING HAPPENS IN ONE FRAME any more. A rebuild fills a scratch buffer
// over as many frames as its budget needs and is swapped in whole, so the ring
// on screen is never the one being written.
//
// SCATTER is world-anchored and deterministic: a tuft's position, height, tint
// and lean all come from a hash of its grid cell, so every player sees the same
// grass in the same places and it does not crawl when the ring is rebuilt.

import * as THREE from '../libs/three.module.js';
import { grassAtlas, grassGeometry } from './grass-blades.js';
import { publishRoots } from './grass-bed.js';
import { CHUNK, LAYER_Y } from './config.js';
import { vergeHeights } from './vergegrass.js';
import { WEATHER, WIND } from './weather-material.js';
import { GRASS_SEASON } from './grass-colour.js';
import { GrassAccess } from './grass-access.js';
import { GrassMask, WOOD_GRASS } from './grassmask.js';
import { FIELD, PASTURE, meadowAt } from './meadow.js';
import { MeadowPlants } from './meadow-plants.js';
import { MeadowBed } from './meadow-bed.js';
import { meadowGL, meadowLightGL } from './meadow-shader.js';
import { maintained } from './brezuvky/site.js';
import { region } from './regions.js';
// the lowest ground grass grows on: anywhere in Czechia, above the beach on an island
const SHORE_Y = region().sea ? 0.8 : -Infinity;

// ---- and it GROWS IN, it does not arrive ---------------------------------
// The ring is one buffer swapped whole, so everything it gained since the last
// build appeared in a single frame — a band of grass switching on at the far
// edge every REBUILD_AT metres, which at 100 km/h is twice a second: "ta tráva
// se načítá jako po částech". Three things fix that together.
//
//   1. The blade's SIZE is a function of how far it is from the eye, evaluated
//      per frame in the vertex shader (`fade0` → `fade1`). Nothing is ever
//      switched on: a blade rises out of the ground as you approach it.
//   2. The ring is built WIDER than the fade reaches, so a blade only ever
//      enters the buffer while it is still scaled to nothing. `radius − fade1`
//      is that margin, and it has to cover how far the eye can drift from the
//      ring's centre before the next swap lands.
//   3. …which is why the centre LEADS the eye. A fill takes a few hundred ms,
//      and at speed the old code finished building a ring the player had
//      already driven a dozen metres past — half the margin was spent before
//      the ring was even on screen. The centre is now placed where the eye
//      will be, not where it was.
// …and NOTHING here may allocate per rebuild. The scratch buffers are sized
// from the layer's own geometry, which never changes, so they are built once
// and refilled forever. Allocating them per ring cost 9.4 MB a time, and at
// 100 km/h with the rebuild interval below that is ~30 MB/s of garbage — the
// major collections that followed are the one-to-two-second freezes with the
// engine note stuck on one tone.
const REBUILD_AT = 12;      // m of travel before the ring is rebuilt
const RESERVE_AT = 4;       // activate the outer margin before a single blade can become visible
const BUDGET_MS = 1.2;      // per frame, shared by the mask and the fill
const LEAD_T = 0.55;        // s of travel the ring centre is placed ahead
const LEAD_MAX = 12;        // …never more than this, or a jet flings it away

// `hMul` scales the height the MASK gives, which is the real height of the
// grass there. Two layers of the same grass, not two kinds of it.
// `radius` is how wide the ring is BUILT; `fade0`/`fade1` where the blades
// grow and vanish. The gap between fade1 and radius is the drift margin from
// the note above — a blade is only ever added to the buffer beyond fade1,
// where its scale is zero and nobody can see it arrive.
// A short blade is subpixel at the far edge. Put that vertex budget
// into the first metres instead. Keep a margin beyond each continuous fade.
const LAYERS = [
  { name:'turf', radius:40, spacing:.34, hMul:.96, fade0:16, fade1:29 },
  { name:'tuft', radius:151, spacing:1.58, hMul:1.04, fade0:88, fade1:132 },
];

function grassMaterial(fade0, fade1, mode=0) {
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    alphaTest: mode===1 ? (fade1>50 ? .16 : .27) : .32,
    side: THREE.DoubleSide,   // a blade is one-sided geometry seen from anywhere
  });
  mat.userData.grassFade = [fade0, fade1];
  mat.userData.meadow = mode;
  mat.customProgramCacheKey = ()=>'atc-grass-'+mode;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeather = WEATHER;
    shader.uniforms.uWindStrength = WIND;
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uFade = { value: new THREE.Vector2(fade0, fade1) };
    mat.userData.shader = shader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // Diffuse sky light also comes through the translucent leaf.
      reflectedLight.indirectDiffuse *= 1.48;
    `);
    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_vertex>',mode>1 ? '#include <uv_vertex>' : `
        #include <uv_vertex>
        float tall = step(.265,instanceMatrix[1].y);
        float cell = mod(floor(instanceColor.r*83.) + floor(uv.x)*3.,4.) + tall*4.;
        vMapUv = (vec2(mod(cell,4.),floor(cell/4.)) + fract(uv))/vec2(4.,2.);
      `)
      .replace('#include <common>', `#include <common>
        ${GRASS_SEASON}
        uniform vec4 uWeather;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uFade;
        attribute float up01;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb *= grassSeason(uWeather) * (1.-.16*uWeather.y);`)
      .replace('#include <begin_vertex>', mode ? `#include <begin_vertex>
        {
          ${meadowGL}
          ${mode===3 ? 'transformed*=1.-smoothstep(.12,.62,uWeather.z);' : ''}
        }` : `#include <begin_vertex>
        {
          // Two waves crossing at an angle, so the field ripples rather than
          // swaying as one — the give-away of instanced grass is every tuft
          // leaning the same way at the same moment. The offset is in LOCAL
          // space, so the instance scales it: a 5 cm blade of turf cannot sway
          // as far as a 60 cm tuft, which is the whole point of writing it here
          // rather than in world units.
          vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float k = up01 * up01 * uWindStrength;
          float a = sin(uTime * 1.7 + wp.x * 0.21 + wp.z * 0.13);
          float b = sin(uTime * 1.1 + wp.x * 0.07 - wp.z * 0.19);
          transformed.x += k * (a * 0.066 + b * 0.033);
          transformed.z += k * (b * 0.055 - a * 0.023);
          // …and the blade GROWS OUT OF THE GROUND with distance. The scale is
          // about the local origin, which is the root, so a far blade is not a
          // faded ghost lying on the grass — it is a shorter blade, exactly
          // what a blade looks like before it has grown. At zero the triangle
          // is degenerate and never reaches the rasteriser, which is what pays
          // for building the ring wider than it draws.
          float dist = distance(wp,cameraPosition);
          // A short, distant lawn needs narrower clumps. Stretching a
          // 13 cm tuft across two metres draws bars over the adjacent path.
          float coarse = step(50.,uFade.y);
          float detail = coarse*smoothstep(12.,38.,dist);
          float meadow = smoothstep(.16,.42,instanceMatrix[1].y);
          transformed.xz *= mix(1.,mix(.68+.24*detail,1.+.78*detail,meadow),coarse);
          transformed.y *= 1.+.20*detail;
          float fade = 1.0 - smoothstep(uFade.x, uFade.y, dist);
          transformed.y *= fade;
          transformed.xz *= smoothstep(0.,.28,fade);
        }`);
    if(mode) {
      shader.vertexShader='varying float vLeafTip;\n'+shader.vertexShader;
      shader.fragmentShader='varying float vLeafTip;\n'+shader.fragmentShader.replace(
        'reflectedLight.indirectDiffuse *= 1.48;', 'reflectedLight.indirectDiffuse *= 1.48;'+meadowLightGL);
    }
  };
  return mat;
}

/** Deterministic 0..1 from a grid cell — the same blade for every player. */
function rnd(i, j, salt) {
  let h = (i * 374761393 + j * 668265263 + salt * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const UP = new THREE.Vector3(0, 1, 0);

export class Grass {
  constructor(scene, world, city) {
    this.scene = scene;
    this.world = world;
    this.mask = new GrassMask(city, world?.ground, world?.terrain, world?.built,
      key => world?._farRibbons?.get(key));
    this.enabled = true;
    this.ultra = false;
    this.detail = false;
    this.photoBed = false;
    this._plant = {};
    this._time = 0;
    this.access = region().czech ? new GrassAccess() : null;
    // The rendered ground depends on the height tile as well as streets.
    world?.terrain?.onTileLoaded?.(t => this.invalidate(t));
    this.status = { enabled:true, ready:false, x:null, z:null, turf:0, tuft:0 };
    if (scene.userData) scene.userData.grass = this.status;
    this._vergeSampleAt = null;
    this._at = null;                // where the ring on screen was built
    this._edge = { distance: Infinity, second: Infinity, nx: 0, nz: 0, dynamic: false, floor: NaN, detail:false };
    this._epoch = 0;
    this._needRefill = false;       // a fill hit ground the mask did not have yet
    // one material per layer: they fade over different distances, and the
    // fade lives in the shader
    this.layers = LAYERS.map((L) => {
      // The worst case is the whole disc surviving the mask, and it is a
      // constant — so the scratch is allocated ONCE here and refilled for the
      // life of the session, and the InstancedMesh is sized to the same
      // number so it never has to be disposed and rebuilt either.
      const cap = Math.ceil((Math.PI * L.radius * L.radius) / (L.spacing * L.spacing)) + 64;
      const cells = (Math.ceil(2 * L.radius / L.spacing) + 3) ** 2;
      return {
        ...L,
        // World cells index the current and upcoming instance buffers.
        // Zero = unknown or kerb (resample), -1 = bare, positive = slot+1.
        previous: new Int32Array(cells), next: new Int32Array(cells),
        verge: L.name === 'turf' && region().czech
          ? new Float32Array(cells) : null,
        paving: L.name === 'turf' && region().czech ? new Uint8Array(cells) : null,
        geo: grassGeometry(L.name==='turf'),
        mat: grassMaterial(L.fade0, L.fade1),
        mesh: null,
        cap,
        mats: new Float32Array(cap * 16),
        cols: new Float32Array(cap * 3),
        pending: null,
      };
    });
    this._px = null; this._pz = null;   // last eye position, for the velocity
    this._vx = 0; this._vz = 0;         // …eased, so a hitch cannot fling the ring
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  setQuality(s,bare=false) {
    const ultra = region().czech && (s?.preset==='custom' ? s.customBase : s?.preset)==='ultra';
    const enabled = !bare && s?.grass!==false;
    const detail = ultra && s.groundDetail!==false;
    const photoBed=detail && !!region().ortho && s.ortho!==false;
    if (ultra!==this.ultra || detail!==this.detail || photoBed!==this.photoBed) {
      this.setEnabled(false);
      this.detail=detail;
      this.photoBed=photoBed;
      if (ultra!==this.ultra) {
        this.mask.ultra=this.ultra=ultra;
        this.mask.clear();
        for(const L of this.layers) {
          L.mat.dispose();
          L.mat=grassMaterial(L.fade0,L.fade1,ultra ? 1 : 0);
          L.geo.dispose();
          L.geo=grassGeometry(L.name==='turf',ultra);
        }
      }
    }
    this.setEnabled(enabled);
  }

  setEnabled(on) {
    if (this.enabled === !!on) return;
    this.status.ready = false;
    this.status.enabled = this.enabled = !!on;
    if (!on) {
      publishRoots(null);
      this.bed?.dispose();
      this.bed=null;
      this.plants?.dispose();
      this.plants=null;
      this._needRefill=false;
    }
    this._px = this._pz = null;
    this._vx = this._vz = 0;
    this._cycle = 0;
    this.mask.resetQueue();
    this.mask.yards?.seen.clear();
    this.status.turf = this.status.tuft = 0;
    for (const L of this.layers) if (!on) { this._drop(L); L.pending = null; }
    this._at = null;                // either way, the next update starts fresh
  }

  // Temporary ground detail can cover gaps in the map. Finish any pending
  // ring first, then refill it without invalidating the city's grass masks.
  setLocalPaving(contains) {
    if (this.localPaving === contains) return;
    this.localPaving = contains;
    this.status.ready = false;
    this._needRefill = true;
  }

  /**
   * A region tile landing changes what the ground under us is made of — but
   * only inside that tile. Passing the tile through means a wood arriving
   * 4 km away no longer blanks the lawn you are standing on.
   */
  invalidate(t) {
    this.mask.clearTile(t?.tx, t?.tz, this.world?.terrain?.tile);
    // A long feature can reach outside its owner's tile.
    if (t?.cells?.has) for (const key of this.mask.masks.keys()) {
      if (t.cells.has(key)) this.mask.masks.delete(key);
    }
    this.status.ready = false;
    this._epoch++;
    if (this.layers.some(L => L.pending)) this._needRefill = true;
    this._at = null;
  }

  _drop(L) {
    if (!L.mesh) return;
    this.scene.remove(L.mesh);
    L.mesh.dispose?.();
    L.mesh = null;   // …but NOT L.cap: it is the layer's fixed size, and the
  }                  // scratch buffers are cut to it for the whole session

  // Once high above the ground the texture has taken over. Stop submitting
  // both rings and skip mask work while the aircraft crosses empty cells.
  follow(eye, dt, settings, bare) {
    if(settings) this.setQuality(settings,bare);
    if (!this.enabled) return;
    this.predict = settings?.graphicsApi==='webgpu' && region().czech;
    const high = eye.y - this.world.terrain.heightAt(eye.x, eye.z) > 140;
    if (high !== this._high) {
      this._high = high;
      for (const L of this.layers) if (L.mesh) L.mesh.visible = !high;
    }
    if (high) {
      this.status.ready = false;
      this.plants?.update(eye.x,eye.z,this._time,false);
    }
    else this.update(eye.x, eye.z, dt);
  }

  /** Called every frame with the eye's ground position. */
  update(x, z, dt) {
    if (!this.enabled) return;
    // Where the eye is NOW — the fade is measured from here every frame, which
    // is the whole reason nothing pops any more.
    this._time+=dt;
    for (const L of this.layers) {
      const sh = L.mat.userData.shader;
      if (!sh) continue;
      sh.uniforms.uTime.value = this._time;
    }
    // Velocity, eased. A build hitch or a teleport must not throw the ring
    // centre across the map, so the step is clamped and the ease is slow
    // enough that only sustained travel moves it.
    if (this._px !== null && (x-this._px)**2 + (z-this._pz)**2 > 24**2) {
      // A teleport has no approach velocity. Drop unfinished work at the
      // previous location before it can postpone the new foreground.
      this.mask.resetQueue();
      for (const L of this.layers) L.pending = null;
      this._cycle = 0;
      this._at = null;
      this._vx = this._vz = 0;
      this._needRefill = false;
    } else if (dt > 0 && this._px !== null) {
      const k = Math.min(1, dt * 1.5);
      if (this.predict) this._travel=Math.hypot(x-this._px,z-this._pz)/dt;
      this._vx += ((x - this._px) / dt - this._vx) * k;
      this._vz += ((z - this._pz) / dt - this._vz) * k;
    }
    this._px = x; this._pz = z;

    if (this.access?.update(this.world,x,z) || this.mask.yards?.changed()) this._needRefill = true;
    const wet = this.world?.mappedWetlands?.revision;
    if (wet !== this._marshRevision) {
      this._marshRevision = wet;
      this._needRefill = true;
    }
    const revision = this.world?.gardens?.revision;
    if (revision !== this._gardenRevision) {
      this._gardenRevision = revision;
      this._needRefill = true;
    }
    if (this._needRefill && !this.mask.queue.length && !this.layers.some(L => L.pending)) {
      this._needRefill = false;
      this._at = null;
    }

    const far = !this._at
      || (x - this._at[0]) ** 2 + (z - this._at[1]) ** 2 >= REBUILD_AT * REBUILD_AT;
    // A long road can arrive after the 3x3 neighbourhood, even after the
    // player stops. Coalesce the streaming burst into a single turf refill.
    // Moving players take the same update through the normal distance gate.
    const last = this.world?._lastBuildAt;
    const newerRoad = last != null && this._vergeSampleAt != null && last > this._vergeSampleAt;
    const stale = newerRoad && performance.now() - last >= 300 && this._vx**2 + this._vz**2 < .25;
    if ((far || stale) && !this.layers.some(L => L.pending)) this._start(x, z, !far);
    const start = performance.now();
    this.mask.step(BUDGET_MS);
    // Complete turf as soon as its own input exists. Distant mask work
    // must not delay the first local ring or publish it with holes.
    this._fill(Math.max(.45, BUDGET_MS-(performance.now()-start)));
    for (const L of this.layers) if (L.mesh) this._visibleCount(L,x,z);
    this.plants?.update(x,z,this._time,true);
    this.status.ready = !!this._at && !this._needRefill && !newerRoad &&
      !this.mask.queue.length && this.layers.every(l => l.mesh && !l.pending);
    this.status.x = this._at?.[0] ?? null;
    this.status.z = this._at?.[1] ?? null;
  }

  _visibleCount(L,x,z) {
    const moved = (x - L.ex) ** 2 + (z - L.ez) ** 2;
    L.mesh.count = moved >= RESERVE_AT ** 2 ? L.full : L.inner;
    this.status[L.name] = L.mesh.count;
  }

  _start(ex, ez, turfOnly = false) {
    if(this.ultra && this.mask.masks.size>56) {
      // Retain a neighbourhood for turns and backtracking. Corridor links
      // outside it must not pin streamed road data over a long journey.
      for(const key of this.mask.masks.keys()) {
        const [i,j]=key.split(',').map(Number);
        if(Math.abs((i+.5)*CHUNK-ex)>3*CHUNK || Math.abs((j+.5)*CHUNK-ez)>3*CHUNK)
          this.mask.masks.delete(key);
      }
    }
    if(this.detail) {
      this.plants ??= new MeadowPlants(this.scene,this.layers[0],grassMaterial);
      this.plants.begin();
    }
    if (!turfOnly) this.mask.yards?.seen.clear();
    // Lead the eye: the fill below runs over the next few hundred ms, and a
    // ring centred on where the player WAS is a ring he has already driven a
    // dozen metres into by the time it lands. Standing still this is zero.
    const v = Math.hypot(this._vx, this._vz);
    for (const L of this.layers) {
      if (turfOnly && !L.verge) continue;
      // On a slow frame sequence a whole refill can take longer than
      // crossing the dense ring. Aim each ring at the middle of its
      // visible lifetime, using its measured latency in simulation time.
      let lead = Math.min(LEAD_MAX, v * LEAD_T);
      if (this.predict && !turfOnly && this._cycle && v>12) {
        const speed = Math.min(this._travel,v);
        const ahead = speed * ((L.latency ?? 0) + .5*this._cycle);
        lead = Math.max(lead,Math.min(110,ahead,(speed-12)*2.5));
      }
      const cx = ex + (v > 0.01 ? this._vx / v : 0) * lead;
      const cz = ez + (v > 0.01 ? this._vz / v : 0) * lead;
      if (this.photoBed && L.name==='tuft') {
        this.bed ??= new MeadowBed(L.next.length);
        this.bed.begin();
      }
      const step = L.spacing;
      L.next.fill(0);
      const reuse = L.mesh && this._at && !turfOnly && !this._needRefill
        && L.last?.epoch === this._epoch && L.last.loads === this.world?.terrain?._loads;
      L.pending = {
        source: reuse ? L.last : null,
        epoch: this._epoch, loads: this.world?.terrain?._loads,
        cx, cz, ex, ez, turfOnly, started:this._time,
        i0: Math.floor((cx - L.radius) / step), i1: Math.ceil((cx + L.radius) / step),
        j0: Math.floor((cz - L.radius) / step), j1: Math.ceil((cz + L.radius) / step),
        j: Math.floor((cz - L.radius) / step),
        n: 0, inner: 0, cap: L.cap,
        // the layer's own scratch, not a fresh pair — see the note at the top
        mats: L.mats, cols: L.cols,
      };
      // Request exactly the cells intersecting each disc, near first.
      const minX=Math.floor((cx-L.radius)/CHUNK), maxX=Math.floor((cx+L.radius)/CHUNK);
      const minZ=Math.floor((cz-L.radius)/CHUNK), maxZ=Math.floor((cz+L.radius)/CHUNK);
      for(let j=minZ;j<=maxZ;j++) for(let i=minX;i<=maxX;i++) {
        const x=(i+.5)*CHUNK, z=(j+.5)*CHUNK;
        const dx=Math.max(0,Math.abs(x-cx)-CHUNK*.5);
        const dz=Math.max(0,Math.abs(z-cz)-CHUNK*.5);
        if (dx*dx+dz*dz>L.radius**2) continue;
        if (this.mask.heightAt(x,z)<0) (L.pending.missing ??= []).push(i+','+j);
      }
    }
  }

  _fill(budgetMs) {
    const t0 = performance.now();
    for (const L of this.layers) {
      const P = L.pending;
      if (!P) continue;
      if (P.missing) {
        if (budgetMs === Infinity) this.mask.step(Infinity);
        if (P.missing.some(key=>!this.mask.masks.has(key))) {
          for (const key of P.missing) this.mask.request(key);
          return;
        }
        P.missing = null;
      }
      if (!P.sampled && L.verge && this.world?.built) {
        this._vergeSampleAt = this.world._lastBuildAt ?? -Infinity;
        vergeHeights(this.world.built, P, L.spacing, L.verge, rnd, L.paving);
        P.sampled = true;
        if (performance.now() - t0 >= budgetMs) return;
      }
      while (P.j <= P.j1) {
        this._row(L, P);
        P.j++;
        if (performance.now() - t0 >= budgetMs) return;
      }
      if (!P.missed) this._swap(L, P);
      L.pending = null;
      if (!P.turfOnly && this.predict) {
        L.latency = Math.min(1.6,this._time-P.started);
        if (L.name==='tuft') this._cycle=L.latency;
        // Braking during a refill can leave the car at the starting
        // point, below the rebuild threshold, with the ring far ahead.
        if (Math.hypot(P.ex-this._px,P.ez-this._pz)<REBUILD_AT &&
            Math.hypot(P.cx-this._px,P.cz-this._pz)>LEAD_MAX+REBUILD_AT)
          this._needRefill = true;
      }
      // Trigger from the original eye, independent of the predicted centre.
      // A late turf patch must not move the distance gate for the outer layer.
      if (!P.turfOnly) this._at = [P.ex, P.ez];
      if (P.missed) this._needRefill = true;   // …and come back once the mask has caught up
    }
  }

  _row(L, P) {
    const terrain = this.world?.terrain;
    if (!terrain) return;
    const step = L.spacing, j = P.j;
    const R2 = L.radius * L.radius;
    const old = P.source;
    const row = (j-P.j0)*(P.i1-P.i0+1);
    const copy = old && j >= old.j0 && j <= old.j1;
    const oldRow = copy ? (j-old.j0)*(old.i1-old.i0+1) : 0;
    this._edge.detail = L.name === 'turf';
    const plants=this._edge.detail ? this.plants : null;
    const bed=this._edge.detail ? null : this.bed;
    for (let i = P.i0; i <= P.i1; i++) {
      let x = (i + rnd(i, j, 1)) * step;
      let z = (j + rnd(i, j, 2)) * step;
      const d2 = (x - P.cx) ** 2 + (z - P.cz) ** 2;
      if (d2 > R2) continue;
      const cell = row+i-P.i0;
      if (P.sampled && L.paving[cell]) continue;
      const verge = P.sampled ? L.verge[cell] : NaN;
      const raised = Number.isFinite(verge);
      if (!raised && this.world?.mappedWetlands?.bare(x,z)) continue;
      // Movement usually leaves most of the same world cells on screen.
      // Copy their transforms directly from the published buffers. Never
      // cache a raised verge, which can change as a road finishes streaming.
      if (copy && !raised && i >= old.i0 && i <= old.i1) {
        const hit = L.previous[oldRow+i-old.i0];
        if (hit === -1) { L.next[cell] = -1; continue; }
        if (hit > 0) {
          if (P.n >= P.cap) return;
          const from = hit-1;
          const inner = (x-P.ex)**2 + (z-P.ez)**2 <= (L.fade1+RESERVE_AT+.01)**2;
          const slot = inner ? P.inner++ : P.cap-1-(P.n-P.inner);
          const src = from < L.inner ? from : from+L.full-L.cap;
          const matrices = L.mesh.instanceMatrix.array, colours = L.mesh.instanceColor.array;
          for (let k=0;k<16;k++) P.mats[slot*16+k] = matrices[src*16+k];
          for (let k=0;k<3;k++) P.cols[slot*3+k] = colours[src*3+k];
          if (plants) plants.add(plants.previous[oldRow+i-old.i0],cell,slot,d2);
          if (bed) {
            const tone=bed.previous[oldRow+i-old.i0];
            if(tone) bed.add(cell,x,z,tone);
          }
          L.next[cell] = slot+1;
          P.n++;
          continue;
        }
      }
      const edge = this._edge;
      let cm = this.mask.heightAt(x, z, raised, edge);
      // Reuse rejected near instances along the last 47 cm of hard edge.
      // Set the roots just OUTSIDE, then recheck crossings, water and paving.
      if (cm === 0 && !raised && L.name === 'turf' && edge.distance > -.47 && edge.distance <= 0) {
        const move = .055 + .08*rnd(i,j,20) - edge.distance;
        x += move*edge.nx;
        z += move*edge.nz;
        cm = this.mask.heightAt(x, z, false, edge);
      }
      if (cm < 0) { P.missed = true; continue; }        // mask not rasterised yet
      // Revisit ambiguous yards even on overlapping rings so that each
      // active material stays watched until its aerial image arrives.
      const cacheable = !raised && !edge.dynamic;
      if (cm === 0) { if (cacheable) L.next[cell] = -1; continue; }
      // Under trees the light reaches the floor in islands. Keep the same
      // clearings across ring refills and both blade densities.
      const wood = cm === WOOD_GRASS;
      let gap = 1;
      if (wood) {
        gap = .46 + .27*Math.sin(.94*x+.32*z) + .22*Math.sin(1.38*z-.34*x)
          + .15*Math.sin(2.26*x+1.79*z);
        if (rnd(i,j,17) > .06 + .78*gap*gap) continue;
      }
      if (this.access?.contains(x,z,edge) || this.localPaving?.(x, z) || (this.world.brezuvky && maintained(x,z)) || this.world.gardens?.contacts.floor(x,z,Infinity) > -Infinity) continue;
      if (P.n >= P.cap) return;
      // NO thinning towards the rim any more. It used to hide the hard edge of
      // the disc, but it was keyed to the ring's own centre — so the same
      // blade was kept by one build and dropped by the next, and blinked in
      // and out at mid-radius as the rings marched past. The shader's distance
      // fade does the job from the EYE, where it belongs, and it is continuous.

      // A regular lawn follows the surveyed height. The two meadow
      // densities share a continuous height and pigment field instead.
      const fringe = edge.distance < (this.ultra ? 1.7 : .36) && !(this.ultra && edge.track);
      if (this.ultra && fringe && edge.distance<.03) continue;
      const sward=this.ultra && (cm===PASTURE || cm===FIELD) && !raised && !edge.track;
      const plant=this._plant;
      const meadow = cm > 30;
      let h,patch;
      if (sward) {
        meadowAt(plant,x,z,cm,edge,plants && ((i+j)&1)===0,rnd(i,j,4),rnd(i,j,10));
        h=plant.height*L.hMul;
      } else {
        const a = Math.floor(x/7), b = Math.floor(z/7);
        const u = x/7-a, v = z/7-b;
        patch = (1-v)*((1-u)*rnd(a,b,8)+u*rnd(a+1,b,8))
          + v*((1-u)*rnd(a,b+1,8)+u*rnd(a+1,b+1,8));
        const growth = wood ? .36 + .70*gap + .59*rnd(i,j,4)
          : .84 + .46*rnd(i,j,4) + (meadow ? .69 : .30)*(.5-patch);
        h=(fringe ? Math.min(cm,18) : cm) / 100 * L.hMul * growth;
      }
      const y = raised ? verge - .008 : Number.isFinite(edge.floor) ? edge.floor - .006
        : terrain.heightAt(x, z) + LAYER_Y.green - .032;
      // (an island region, js/regions.js: nothing grows on the beach or the seabed)
      if (y < SHORE_Y) continue;
      const angle = fringe ? Math.atan2(edge.nx,edge.nz) : rnd(i,j,5) * Math.PI * 2;
      this._q.setFromAxisAngle(UP, angle);
      this._p.set(x, y, z);
      // Short mown grass has a narrow spread. A seven-centimetre blade
      // used to span the same horizontal distance as a full-grown reed.
      const width = L.name === 'turf' ? .55 : .86;
      // Tufts between ruts have to fit in the unrolled centre strip, even
      // in the coarse ring where ordinary meadow cards are nearly 1 m wide.
      let w = (edge.track ? .15 + h*.36 : Math.min(.97, width + h * .44)) * (.88 + .24 * rnd(i, j, 6));
      // On a steep bank, metre-wide crossed cards expose their axes.
      // Limit the rise across a clump to roughly one blade height.
      if (edge.gradeX || edge.gradeZ)
        w = Math.min(w, (.04 + .75*h) / Math.hypot(edge.gradeX,edge.gradeZ));
      const fit=L.name==='turf' ? 1.04 : .55;
      const clearance=this.ultra ? edge.distance*fit : .09+edge.distance*1.38;
      const span=fringe ? Math.min(w,Math.max(.003,edge.second*fit)) : w;
      this._s.set(span, h, fringe ? Math.min(w,Math.max(.003,clearance)) : w);
      this._m.compose(this._p, this._q, this._s);
      // A wide tuft on a steep bank needs the whole base seated. Keep the
      // stems upright while both horizontal axes follow the ground plane.
      if (edge.gradeX || edge.gradeZ) {
        const m = this._m.elements;
        m[1] = m[0]*edge.gradeX + m[2]*edge.gradeZ;
        m[9] = m[8]*edge.gradeX + m[10]*edge.gradeZ;
      }
      if (sward && !fringe) {
        this._m.elements[4]=plant.lean;
        this._m.elements[6]=-.47*plant.lean;
      }
      // Fill the invisible margin from the other end of the same arrays.
      // Close to the centre, skip those vertex transforms entirely.
      const inner = (x - P.ex) ** 2 + (z - P.ez) ** 2 <= (L.fade1 + RESERVE_AT + .01) ** 2;
      const slot = inner ? P.inner++ : P.cap - 1 - (P.n - P.inner);
      if (cacheable) L.next[cell] = slot+1;
      this._m.toArray(P.mats, slot * 16);
      if(sward) {
        P.cols[slot*3]=plant.r;
        P.cols[slot*3+1]=plant.g;
        P.cols[slot*3+2]=plant.b;
        if(plants) plants.add(plant.plant,cell,slot,d2);
        if(bed && !fringe) bed.add(cell,x,z,Math.min(255,Math.round(plant.r*115)));
        P.n++;
        continue;
      }

      // Tint. A lawn is not one green, and per-blade noise alone does not fix
      // that — it averages back to one green at any distance. So the dryness is
      // drawn from a SEVEN-METRE patch as well as from the blade, and it is the
      // patches that make a field look like a field.
      const dry = Math.max(0,Math.min(1,.27*rnd(i,j,9)+.98*patch-(meadow ? .06 : .26)));
      const dark = (.61 + .54*rnd(i,j,10))*(.85+.30*patch);
      this._c.setRGB(
        dark * (0.48 + 1.03 * dry),
        dark * (0.94 - 0.09 * dry),
        dark * (0.92 - 0.40 * dry),
      );
      if (wood) this._c.multiplyScalar(.81);
      if (edge.track) this._c.multiplyScalar(.76);
      P.cols[slot * 3] = this._c.r;
      P.cols[slot * 3 + 1] = this._c.g;
      P.cols[slot * 3 + 2] = this._c.b;
      P.n++;
    }
  }

  /** Publish a finished scratch buffer — the one visible change, all at once. */
  _swap(L, P) {
    // Built at the layer's FIXED cap, once. It used to be sized to whatever
    // the build that created it happened to produce, so the next slightly
    // fuller ring disposed the mesh and reallocated both GPU buffers — every
    // few seconds while driving, on top of the scratch churn.
    if (!L.mesh) {
      L.mat.map ??= grassAtlas(this.ultra);
      L.mesh = new THREE.InstancedMesh(L.geo, L.mat, L.cap);
      L.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(L.cap * 3), 3);
      L.mesh.frustumCulled = false;      // the ring is around the camera anyway
      L.mesh.castShadow = false;
      L.mesh.receiveShadow = true;
      // A late camera move can bring the reserve into view after follow().
      // Choose the draw count from the same world eye as the fade shader.
      L.mesh.onBeforeRender = (_renderer,_scene,camera) => {
        const eye=camera.matrixWorld.elements;
        this._visibleCount(L,eye[12],eye[14]);
      };
      this.scene.add(L.mesh);
    }
    const previous = L.previous;
    L.previous = L.next;
    L.next = previous;
    const {i0,i1,j0,j1,epoch,loads} = P;
    L.last = {i0,i1,j0,j1,epoch,loads};
    L.ex = P.ex; L.ez = P.ez; L.full = P.n; L.inner = P.inner;
    this._publish(L.mesh.instanceMatrix, P.mats, P);
    this._publish(L.mesh.instanceColor, P.cols, P);
    if(L.name==='turf') this.plants?.publish(P);
    else this.bed?.publish(P.cx,P.cz);
    if (region().ortho) publishRoots(L,P.cx,P.cz);
  }

  _publish(attr, source, P) {
    const split = P.inner * attr.itemSize;
    attr.array.set(source.subarray(0, split));
    if (P.n > P.inner) attr.array.set(source.subarray((P.cap - P.n + P.inner) * attr.itemSize), split);
    attr.clearUpdateRanges();
    if (P.n) {
      attr.addUpdateRange(0, P.n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

import { Landscape } from './landscape.js';
import { treeRange } from './settings-distance.js';
import { candidateRange, crownScale, MAX_CROWN_SCALE, MIN_CROWN_SCALE, shootInner, spraySpecies, TreeView } from './tree-lod.js';
import { crownSprays } from './webgpu/tree-sprays.js';
import { climate } from './climate.js';
import { setDirectCanopy } from './canopy-light.js';
// ---- trees.js: the trees near you, and the shade under all of them ----------
// A chunk draws each of its trees as a picture of its crown on a five-sided
// trunk (js/treeshapes.js, the far tier), which is the right amount of tree at
// 80 m and a cardboard cut-out at 10. This module renders those pictures once
// at start-up (js/treeimpostor.js) and owns the other tier: every frame it
// knows which trees stand within `radius` of the camera,
// and draws those as the full models of js/treemodels.js, one InstancedMesh per
// species build. The far instance of the same tree dissolves in the shader
// across the last few metres of the radius (js/treeshader.js), so there is
// never a frame with both or neither.
//
// It reads the trees straight out of the chunks' own InstancedMeshes: the crown
// matrix IS the crown and the low bits of its colour are the species (see the
// header of js/treeshapes.js). Nothing is added to a chunk and nothing travels
// through the worker for this, which is why the near tier costs the streamer
// nothing at all.
//
// THE BUDGET is a cap on instances, not just a radius. In a wood the radius
// that would hold `cap` trees is smaller than the one asked for, so the radius
// shrinks to fit: the swap band moves in and the frame cost stays put.
//
// It also keeps the SHADE MAP: a top-down picture of every crown within 190 m,
// which the post stack multiplies into whatever lies under a tree (the ground,
// a parked car, you). That is what stops a tree looking pasted onto a street.
// postfx.js had the reading side of this plumbed and switched off for want of a
// map; this is the map.

import * as THREE from 'three';
import { SP, groundOf, farCrownExtent, tagSpecies, tagVariant } from './treeshapes.js';
import { TREE_U, nearTreeMaterial, treeDepthMaterial } from './treeshader.js';
import { sprayMaterial } from './miru-trees.js';
import { onMiru } from './miru.js';
import { region } from './regions.js';
import { scans, renderDetail } from './miru-material.js';
import { avenueLinden, nearModel } from './treemodels.js';
import { ultraModel, ultraTrees } from './tree-ultra.js';
import { Coppice } from './tree-coppice.js';
import { growthBounds } from './webgpu/tree-ultra.js';
import { buildImpostors } from './treeimpostor.js';
import { worldPhase } from './worldclock.js';

const CHUNK_HALF = 60;      // half of config.CHUNK: a chunk group sits at its centre
const MOVE = 3;             // m the camera may travel before the near set is redrawn
const ACTIVE_MOVE = 1.4;    // tighter bound with a full pool or leafy shoots
const SPRAYS = 32;          // textured leaf clusters in the inner transition
const GL_SPRAY = 64, GPU_SPRAY = 128; // separate templates across F8 switches
const SHADE_SIZE = 384;     // m across the shade map
const SHADE_PX = 256;       // height field, transmission gets twice the resolution
const SHADE_REACH = 21;     // furthest lateral contribution of one crown
const SHADE_MOVE = 24;      // m of travel before the shade map is redrawn
const SHADE_CAP = 9000;     // crowns in the map
const BINS = 512;          // sub-metre transitions even at the largest radius

const _m = new THREE.Matrix4(), _c = new THREE.Color();
const standing = (a, i) => !!(a[i] || a[i+1] || a[i+2]);
// With a custom 28 m budget there is only room for one full transition.
// The near lobes still use the scanned leaf texture. An extra geometry
// layer would first appear about nine metres in front of the bonnet.
const scansReady = (gpu,radius) => !!((!gpu || radius>28) && renderDetail.value &&
  !climate.bare && scans.alpha.value && scans.leaves.value && region().czech);

/** What a quality tier buys: metres of full models, and how many of them. */
export function treeQuality(settings) {
  const radius = treeRange(settings);
  // Keep the old forest budgets through High. Above that, grow linearly
  // instead of submitting more than 3,000 full models on the largest setting.
  const cap = Math.round(radius <= 96 ? radius * radius * .068 : 627 + (radius - 96) * 6);
  return { radius, cap, impPx: radius < 35 ? 128 : 256 };
}

// Exclude the whole first bin that would overrun the pool. Selecting part
// of that bin would make a streamed chunk displace arbitrary nearby trees.
function withinBudget(bins, radius, limit) {
  for (let b = 0, count = 0; b < bins.length; b++) {
    count += bins[b];
    if (count > limit) return b * radius / bins.length;
  }
  return radius;
}

export class Trees {
  constructor(scene, world, renderer) {
    const id = region().id;
    if (id === 'cz' || id === 'mahe') this.landscape = new Landscape(scene, world, id);
    this.scene = scene; this.world = world; this.renderer = renderer;
    this.root = new THREE.Group();
    this.root.name = 'trees-near';
    scene.add(this.root);
    this.mat = nearTreeMaterial();
    this.uniforms = TREE_U;           // one set for every tree program: see treeshader.js
    this.depthNear = treeDepthMaterial('near');
    this.depthCrown = treeDepthMaterial('crown');
    this.depthTrunk = treeDepthMaterial('trunk');
    this.pools = new Map();           // species * 2 + variant → InstancedMesh
    this.lindens = [];                // replaceable tail of the avenue's near batches
    this.lindenDetail = false;
    this.info = new WeakMap();        // chunk group → { crown, trunk, fold } | null
    this.radius = 58; this.cap = 240;
    this.rNow = 0;                    // the radius the shader is using
    this.count = 0;                   // near models drawn after the last rebuild
    this._at = new THREE.Vector2(1e9, 1e9);
    this.view = new TreeView();
    this._age = 0; this._sig = -1;
    this._bins = new Uint16Array(BINS);
    this._sprayBins = new Uint16Array(BINS);
    this._near = [];
    this._shade = null;
    this._shadeAt = new THREE.Vector2(1e9, 1e9);
    this._shadeAge = 0; this._shadeSig = -1;
    this._shadeOut = { densTex: null, metaTex: null, cx: 0, cz: 0, baseY: 0, size: SHADE_SIZE, strength: 0 };
    this._shadeOn = false;
    this._needHeights = false;
    this._imp = null; this._impPx = 0;
    this._cam = null;
    // A/B switches for a console or a harness (__atc.trees.ab.near = false):
    //   impostor  far crowns wear their picture; false draws the lumpy ball
    //             every far crown was before (main pass only: the shadows keep
    //             the picture's shape)
    //   near      the full models round the camera; false leaves every tree on
    //             the far tier at any distance (what the near tier costs)
    //   wind      the sway and the flutter
    this.ab = { impostor: true, near: true, wind: true };
    // the atlas is painted by setQuality (main.js calls it right after this),
    // at the size the tier wants, or by the first update if nothing did
  }

  /** (Re)paint the far tier's atlas at `px` per cell. */
  _impostors(px, gpu) {
    if (px === this._impPx && !!this._gpuAtlas === gpu) return;
    this._impPx = px;
    if (gpu) {
      this._gpuAtlas = { cell:px, model:(sp,v) => this._model(sp,v) };
      this._imp?.dispose();
      this._imp = null;
      this.ab.impostor = true;
      return;
    }
    this._gpuAtlas = null;
    if (!this.renderer) return;
    try {
      const rt = buildImpostors(this.renderer, px, (sp,v) => this._model(sp,v));
      this._imp?.dispose();
      this._imp = rt;
      TREE_U.uTreeImpLod.value = Math.max(0, Math.log2(px) - 4);
    } catch (e) {
      // no atlas is no far crowns at all: fall back to the ball, which
      // needs none, rather than a city of bare trunks
      console.warn('trees: impostor atlas failed, far crowns fall back to balls', e);
      this.ab.impostor = false;
    }
  }

  setQuality(settings) {
    const ultra = ultraTrees(settings, region().id);
    const rebuild = this.bare !== climate.bare || this.ultra !== ultra;
    this.ultra = ultra;
    if (rebuild && this.coppice) {
      this.coppice.dispose();
      this.coppice = null;
    }
    if (rebuild) this.templates = ultra ? new Map() : null;
    this._shadeOn = !!this.renderer && settings?.trees !== false;
    if (rebuild || !this._shadeOn) this._shadeSig = null;
    if (!this._shadeOn) setDirectCanopy(null);
    this.bare = climate.bare;
    if (rebuild) this._impPx = 0;
    const q = treeQuality(settings);
    this._impostors(q.impPx, settings?.graphicsApi === 'webgpu');
    this.landscape?.quality(q.radius, settings?.trees !== false);
    if (this.landscape?.orchards) this.landscape.orchards.grass = settings?.grass !== false;
    if (!rebuild && q.radius === this.radius && q.cap === this.cap) return;
    this.radius = q.radius; this.cap = q.cap;
    for (const p of this.pools.values()) if (p) { this.root.remove(p); p.geometry.dispose(); p.dispose(); }
    this.pools.clear();
    this.lindens.length = 0;
    this._at.set(1e9, 1e9);
  }

  /** The tree batches of a chunk group, found once and remembered. */
  _treesOf(group) {
    let t = this.info.get(group);
    if (t !== undefined) return t;
    const mats = this.world.mats;
    let crown = null, trunk = null;
    for (const o of group.children) {
      if (!o.isInstancedMesh) continue;
      if (o.material === mats.crown) crown = o; else if (o.material === mats.trunk) trunk = o;
    }
    t = null;
    if (crown && crown.instanceColor) {
      // A chunk built in the worker arrives with its template quantised into
      // [-1, 1] and the scale that undoes it multiplied into every instance
      // matrix. Dividing the template's real extent by the one it has now gives
      // that factor back, and a chunk built on the main thread reads 1.
      const p = crown.geometry.getAttribute('position');
      let ext = 0;
      for (let i = 0; i < p.count; i++) ext = Math.max(ext, Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i)));
      t = { crown, trunk, fold: ext > 0 ? farCrownExtent() / ext : 1 };
      if (crown.userData.orchard) this.landscape?.orchards?.tint(crown, group.position);
      // the far tier must drop out of the shadow map where the near one stands
      crown.customDepthMaterial = this.depthCrown;
      if (trunk) trunk.customDepthMaterial = this.depthTrunk;
    }
    this.info.set(group, t);
    return t;
  }

  // Baking releases its temporary GL buffers. Reuse those CPU arrays
  // when the first tree of a species comes into range while driving.
  _model(sp, variant) {
    if (!this.templates) return nearModel(sp, variant);
    const key = sp * 2 + variant;
    if (!this.templates.has(key)) this.templates.set(key, ultraModel(sp, variant));
    return this.templates.get(key);
  }

  _pool(key) {
    let p = this.pools.get(key);
    if (p !== undefined) return p;
    const spray = key >= GL_SPRAY;
    const geo = key >= GPU_SPRAY ? crownSprays(this.pools.get(key-GPU_SPRAY).geometry, key) :
      spray ? avenueLinden(key & 1, (key - GL_SPRAY) >> 1) : this._model(key >> 1, key & 1);
    if (spray && !this.sprays) {
      this.sprays = sprayMaterial(nearTreeMaterial());
      this.sprayDepth = sprayMaterial(treeDepthMaterial('near'),true);
    }
    if (!geo) { this.pools.set(key, null); return null; }
    if (this.ultra) growthBounds(geo);
    // every pool can hold the whole budget: a spruce wood is all one species
    const size = spray ? SPRAYS : this.cap + 16;
    p = new THREE.InstancedMesh(geo, spray ? this.sprays : this.mat, size);
    p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
    p.count = 0;
    // instances are placed round the camera, never round the mesh's own origin
    p.frustumCulled = false;
    p.userData.treePool = true;
    p.castShadow = p.receiveShadow = true;
    p.customDepthMaterial = spray ? this.sprayDepth : this.depthNear;
    this.root.add(p);
    this.pools.set(key, p);
    return p;
  }

  /**
   * Once a frame. `camera` is the game camera; `nightK` 0 by day, 1 at night;
   * `lightDir` toward the one directional light (js/sky.js sky.lightDir: the
   * sun by day, the moon by night), which a far crown looks its shadow up
   * along. Returns nothing: the shader uniforms and the pools are the result.
   */
  update(camera, dt, nightK = 0, lightDir = null, gpu = false) {
    this._cam = camera;
    if (!this._impPx || !!this._gpuAtlas !== gpu) this._impostors(this._impPx || 256, gpu);
    TREE_U.uTreeWind.value.x = worldPhase(512);
    TREE_U.uTreeWind.value.y = this.ab.wind ? climate.wind : 0;
    TREE_U.uTreeAB.value.x = this.ab.impostor ? 1 : 0;
    TREE_U.uTreeDay.value = 1 - nightK;
    if (lightDir) TREE_U.uTreeSun.value.copy(lightDir).normalize();
    // Every chunk's far batch casts through the tree depth material, from the
    // frame it arrives: three's default one would draw the template as it
    // stands, a 2 x 2 card at the crown with a matchstick under it. The
    // groups are remembered, so after the first sight this is a lookup each.
    const ex = camera.position.x, ez = camera.position.z;
    if (gpu !== this.gpu) {
      this.gpu = gpu;
      this._shadeSig = null;
      this._at.set(1e9, 1e9);
    }
    const range = gpu ? candidateRange(this.radius) : this.radius;
    const margin = (gpu ? range * MAX_CROWN_SCALE : range) + 80;
    for (const group of this.world.built.values()) if (group && !this.info.has(group)) {
      // Include new crowns in the same frame the shared far shader hides them.
      if (this._treesOf(group) && Math.abs(group.position.x - ex) < margin &&
          Math.abs(group.position.z - ez) < margin) this._age = 1;
    }
    // from a helicopter no tree is near: skip the whole tier
    // (the bare terrain: this runs every frame and needs no kerbs or bridges)
    const height = camera.position.y - this.world.terrain.heightAt(ex, ez);
    const high = !this.ab.near || height > this.radius + 30;
    const cells = this.world.forest?.cells;
    if (this.ultra && cells) {
      this.coppice ??= new Coppice(this.scene, this.world, this.bare);
      this.coppice.update(cells, camera.position, this.radius, !high);
    }
    const relocated = Math.hypot(ex-this._at.x,ez-this._at.y)>this.radius*2;
    if (gpu) this.view.update(camera, dt, this.radius, relocated);
    const stride = this.rNow < range || this.sprayReach ? ACTIVE_MOVE : MOVE;
    this._age += dt; this._shadeAge += dt;
    if (this.treeCuts !== this.world.treeCuts) {
      // One removed instance and one buffer version increment can cancel
      // in the pool signature. Refresh even when the camera is stationary.
      this.treeCuts = this.world.treeCuts;
      this._sig = this._shadeSig = null;
      this._age = this._shadeAge = 1;
    }
    if (high) {
      this.lindens.length = 0;
      if (this.count) { for (const p of this.pools.values()) if (p) { p.count = 0; p.visible = false; } this.count = 0; }
      this.rNow = 0; this._at.set(1e9, 1e9);
    } else if (Math.hypot(ex - this._at.x, ez - this._at.y) > stride || this._age > 0.35 ||
               (gpu && this.leafy !== scansReady(gpu,this.radius))) {
      this._rebuild(ex, ez, stride);
    }
    // Leave room inside the pool for normal movement between rebuilds.
    // Contract immediately at the hard budget, recover gradually on exit.
    const u = TREE_U.uTreeNear.value;
    this._soft = relocated ? this.rNow : Math.min(this.rNow, (this._soft ?? this.rNow) + dt * 18);
    const lift = THREE.MathUtils.smoothstep(height, this.radius * .65, this.radius + 30);
    const edge = (gpu ? Math.min(this._soft, this.view.target) : this._soft) * (1 - lift);
    u.set(ex, ez, Math.max(0, edge - Math.max(10, edge * (gpu ? .26 : .3))), edge);
    const leaves = TREE_U.uTreeSpray.value;
    const reach = Math.min(this.sprayReach || 0, u.z);
    const end = relocated ? reach : Math.min(reach, leaves.y + dt * 16);
    leaves.set(gpu ? shootInner(end) : Math.max(0, end - 14), end);
    this.landscape?.update(camera, dt, !high && this.ab.impostor);
    this.landscape?.orchards?.update(this, camera, !high && this._shadeOn);
    if (this._shadeOn && (this._shadeSig === null || Math.hypot(ex - this._shadeAt.x, ez - this._shadeAt.y) > SHADE_MOVE || this._shadeAge > 0.6)) {
      this._drawShade(ex, ez);
    }
    // The diffuse sky matters most under cloud. Leave room for direct
    // sun shadows on clear days and for local lights after dark.
    const sky = .78 + .22 * Math.max(climate.cloud, climate.snow);
    this._shadeOut.strength = sky * (1 - .55 * nightK ** 3);
    if (this._shadeOn) setDirectCanopy(this._shadeOut);
  }

  _rebuild(ex, ez, stride = MOVE) {
    const range = this.gpu ? candidateRange(this.radius) : this.radius;
    const R = range + MOVE + 1, bins = this._bins, near = this._near;
    const extent = this.gpu ? MAX_CROWN_SCALE * R : R;
    // -- 1: which chunks are in reach, and has anything changed ---------------
    near.length = 0;
    let sig = 0;
    for (const group of this.world.built.values()) {
      if (!group) continue;
      const gx = group.position.x, gz = group.position.z;
      if (Math.abs(gx - ex) > CHUNK_HALF + extent + 8 || Math.abs(gz - ez) > CHUNK_HALF + extent + 8) continue;
      const t = this._treesOf(group);
      if (!t) continue;
      near.push(group);
      sig = ((sig * 31 + t.crown.id) * 31 + t.crown.count) | 0;
      sig = ((sig * 31 + t.crown.instanceMatrix.version) * 31 + t.crown.instanceColor.version) | 0;
    }
    // Rebuild once when streamed cutouts arrive, even while stationary.
    const leafy = this.leafy = scansReady(this.gpu,this.radius);
    sig = (sig*2+Number(leafy))|0;
    // nothing moved and no chunk changed: the pools are still right
    if (sig === this._sig && Math.hypot(ex - this._at.x, ez - this._at.y) <= stride) { this._age = 0; return; }
    this._sig = sig; this._age = 0; this._at.set(ex, ez);
    bins.fill(0);
    this._sprayBins.fill(0);
    for (const group of near) {
      const t = this.info.get(group), gx = group.position.x, gz = group.position.z;
      const a = t.crown.instanceMatrix.array, n = t.crown.count;
      const ca = t.crown.instanceColor.array, f = ca instanceof Float32Array ? 255 : 1;
      for (let i = 0; i < n; i++) {
        if (!standing(a, i*16)) continue;
        let d = Math.hypot(gx + a[i * 16 + 12] - ex, gz + a[i * 16 + 14] - ez);
        if (d >= extent) continue;
        if (this.gpu) d /= crownScale(a, i*16, t.fold);
        if (d >= R) continue;
        // a shrub never becomes a model, so it must not spend the budget either:
        // a planted roundabout would otherwise pull the radius in round itself
        const sp = tagSpecies(Math.round(ca[i * 3] * f), Math.round(ca[i * 3 + 2] * f));
        if (sp === SP.SHRUB) continue;
        const bin = Math.min(BINS - 1, Math.floor(d / R * BINS));
        bins[bin]++;
        if (leafy && spraySpecies(sp)) this._sprayBins[bin]++;
      }
    }
    // -- 2: the radius the budget can afford ---------------------------------
    const reach = withinBudget(bins, R, this.cap);
    this.rNow = Math.max(0, Math.min(range, reach - MOVE - 1));
    // -- 3: fill the pools ----------------------------------------------------
    for (const p of this.pools.values()) if (p) p.count = 0;
    // the pools hang from a point near the camera so their matrices stay small
    // numbers: at 100 km from the origin a float32 metre is 8 mm wide
    const ax = Math.round(ex / 16) * 16, az = Math.round(ez / 16) * 16;
    this.root.position.set(ax, 0, az);
    this.root.updateMatrixWorld(true);
    const sprayLimit = 55 + Math.max(0, this.radius - 96) * .25;
    // Whenever sprays are present the next refresh is at ACTIVE_MOVE.
    // Allow for the shortest crown radius and rounding in world space.
    const guard = this.gpu ? ACTIVE_MOVE / MIN_CROWN_SCALE + .1 : MOVE + 1;
    const sprayReach = leafy ? Math.min(sprayLimit + guard, withinBudget(this._sprayBins, R, SPRAYS)) : 0;
    this.sprayReach = Math.max(0, sprayReach - guard);
    let total = 0;
    this.lindens.length = 0;

    for (const group of near) {
      const t = this.info.get(group), gx = group.position.x, gy = group.position.y, gz = group.position.z;
      const a = t.crown.instanceMatrix.array, n = t.crown.count, k = 1 / t.fold;
      const col = t.crown.instanceColor, ca = col.array, bytes = !(ca instanceof Float32Array);
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        if (!standing(a, o)) continue;
        let distance = Math.hypot(gx + a[o + 12] - ex, gz + a[o + 14] - ez);
        if (distance >= extent) continue;
        if (this.gpu) distance /= crownScale(a, o, t.fold);
        if (distance >= reach) continue;
        const r8 = bytes ? ca[i * 3] : Math.round(ca[i * 3] * 255), g8 = bytes ? ca[i * 3 + 1] : Math.round(ca[i * 3 + 1] * 255),
          b8 = bytes ? ca[i * 3 + 2] : Math.round(ca[i * 3 + 2] * 255);
        const sp = tagSpecies(r8, b8);
        if (sp === SP.SHRUB) continue;
        const key = sp * 2 + tagVariant(g8);
        const avenue = sp === SP.LINDEN && onMiru(gx + a[o+12], gz + a[o+14], 14);
        const p = this._pool(key);
        if (!p || p.count >= p.instanceMatrix.count) continue;
        const e = _m.elements;
        for (let j = 0; j < 12; j++) e[j] = a[o + j] * k;
        e[3] = e[7] = e[11] = 0;
        e[12] = gx + a[o + 12] - ax; e[13] = gy + a[o + 13]; e[14] = gz + a[o + 14] - az; e[15] = 1;
        if (avenue && this.lindenDetail) {
          this.lindens.push({ pool: p, matrix: _m.clone(), color: new THREE.Color().setRGB(r8 / 255, g8 / 255, b8 / 255),
            source: t.crown, index: i, replaced: false });
          continue;
        }
        const at = p.count++;
        p.setMatrixAt(at, _m);
        p.setColorAt(at, _c.setRGB(r8 / 255, g8 / 255, b8 / 255));
        // WebGL crossfades whole models. WebGPU adds shoots to the same
        // scaffold, including frames between candidate refreshes.
        if (distance < sprayReach && spraySpecies(sp)) {
          const sprays = this._pool((this.gpu ? GPU_SPRAY : GL_SPRAY) + key);
          sprays.setMatrixAt(sprays.count, _m);
          sprays.setColorAt(sprays.count++, _c);
        }
        total++;
      }
    }
    for (const tree of this.lindens) tree.start = tree.pool.count;
    if (this.lindens.length) this.drawLindens();
    for (const p of this.pools.values()) {
      if (!p) continue;
      p.visible = p.count > 0;
      if (p.count) { p.instanceMatrix.needsUpdate = true; p.instanceColor.needsUpdate = true; }
    }
    this.count = total + this.lindens.length;
  }

  setLindenDetail(enabled) {
    if (this.lindenDetail === enabled) return;
    this.lindenDetail = enabled;
    this._sig = null;
    this._age = 1;
    if (!enabled) {
      for (const tree of this.lindens) tree.replaced = false;
      this.drawLindens();
      this.lindens.length = 0;
    }
  }

  // Repack only the short tail, including after an Ultra -> High switch.
  // The chunk matrices (collision, shade, streaming and far LOD) stay intact.
  drawLindens() {
    for (const tree of this.lindens) tree.pool.count = tree.start;
    for (const { pool, replaced, matrix, color, source, index } of this.lindens) {
      if (!replaced && source.parent?.visible && source.visible && index < source.count &&
          standing(source.instanceMatrix.array, index*16) && pool.count < pool.instanceMatrix.count) {
        pool.setMatrixAt(pool.count, matrix);
        pool.setColorAt(pool.count++, color);
      }
      pool.visible = pool.count > 0;
      pool.instanceMatrix.needsUpdate = pool.instanceColor.needsUpdate = true;
    }
  }

  // ---- the shade map --------------------------------------------------------
  _initShade() {
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const disc = new THREE.InstancedBufferAttribute(new Float32Array(SHADE_CAP * 4), 4);
    const shape = new THREE.InstancedBufferAttribute(new Float32Array(SHADE_CAP * 4), 4);
    disc.setUsage(THREE.DynamicDrawUsage); shape.setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aDisc', disc); quad.setAttribute('aShape', shape);
    quad.instanceCount = 0;
    const uMap = { value: new THREE.Vector3() };
    const vert = /* glsl */`
      attribute vec4 aDisc;   // x, z, crown radius, relative ground height
      attribute vec4 aShape;  // offset to trunk foot, tree height, foliage
      uniform vec3 uMap;      // centre x, z and 2 / size
      varying vec2 vC, vFoot;
      varying vec4 vH;
      void main() {
        float reach = min(2.6 + aShape.z * .64 + .95 * aDisc.z, ${SHADE_REACH}.);
        vC = position.xy;
        vec2 offset = position.xy * reach;
        vFoot = (offset - aShape.xy) / clamp(.72 + .19 * aDisc.z, .85, 1.85);
        float weight = smoothstep(1., 10., aShape.z) * aShape.w;
        vH = vec4(aDisc.w, aShape.z, weight, reach / max(.1, aDisc.z * 1.2));
        gl_Position = vec4(((aDisc.xy - uMap.xy) + offset) * uMap.z, 0., 1.);
      }`;
    // Multiplicative transmittance keeps independent crowns order invariant.
    // A tall tree blocks low-angle skylight well beyond its vertical footprint.
    const dens = new THREE.ShaderMaterial({ uniforms: { uMap }, vertexShader: vert,
      fragmentShader: /* glsl */`
        varying vec2 vC, vFoot;
        varying vec4 vH;
        void main() {
          float r = length(vC);
          if (r >= 1.) discard;
          float local = .55 * (1. - smoothstep(.2, 1., r * vH.w));
          float sky = .27 * vH.z * (1. - smoothstep(0., 1., r));
          float contact = .48 * smoothstep(1., 5., vH.y) * (1. - smoothstep(.08, 1., length(vFoot)));
          gl_FragColor = vec4(1. - vec3(local, sky, contact), 1.);
        }`,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor });
    // Filter heights with the same footprint. Divide after sampling so
    // empty texels and upslope trees cannot drag the floor to sea level.
    const meta = new THREE.ShaderMaterial({ uniforms: { uMap }, vertexShader: vert,
      fragmentShader: /* glsl */`
        varying vec2 vC;
        varying vec4 vH;
        void main() {
          float k = 1. - smoothstep(0., 1., length(vC));
          float weight = k * k * max(.08, vH.z);
          gl_FragColor = vec4(vH.xy, 1., 0.) * weight;
        }`,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const mesh = new THREE.Mesh(quad, dens);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    const opt = { depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
    const rtDens = new THREE.WebGLRenderTarget(SHADE_PX * 2, SHADE_PX * 2, { ...opt,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const rtMeta = new THREE.WebGLRenderTarget(SHADE_PX, SHADE_PX, { ...opt, type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this._shade = { quad, disc, shape, uMap, dens, meta, mesh, scene, rtDens, rtMeta,
      cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), clear: new THREE.Color() };
    this._shadeOut.densTex = rtDens.texture; this._shadeOut.metaTex = rtMeta.texture;
  }

  _drawShade(ex, ez) {
    if (!this._shade) this._initShade();
    // Re-centre by whole texels so tree shade stays put while driving.
    const step = SHADE_SIZE / SHADE_PX;
    ex = Math.round(ex / step) * step;
    ez = Math.round(ez / step) * step;
    const S = this._shade, half = SHADE_SIZE / 2, d = S.disc.array, shape = S.shape.array, near = this._near;
    const margin = half + SHADE_REACH;
    // which chunks reach into the map, and is it the same set as last time
    near.length = 0;
    let sig = 0;
    for (const group of this.world.built.values()) {
      if (!group) continue;
      if (Math.abs(group.position.x - ex) > CHUNK_HALF + margin || Math.abs(group.position.z - ez) > CHUNK_HALF + margin) continue;
      const t = this._treesOf(group);
      if (!t) continue;
      near.push(group);
      sig = (sig * 31 + t.crown.id + t.crown.count + t.crown.instanceMatrix.version) | 0;
    }
    this._shadeAge = 0;
    if (sig === this._shadeSig && Math.hypot(ex - this._shadeAt.x, ez - this._shadeAt.y) <= SHADE_MOVE) return;
    this._shadeSig = sig; this._shadeAt.set(ex, ez);
    const baseY = this._shadeOut.baseY = Math.round(this.world.terrain.heightAt(ex, ez));
    let n = 0;
    for (const group of near) {
      const t = this.info.get(group), gx = group.position.x, gy = group.position.y, gz = group.position.z;
      const a = t.crown.instanceMatrix.array, cnt = t.crown.count, k = 1 / t.fold;
      const ca = t.crown.instanceColor.array, bytes = !(ca instanceof Float32Array);
      for (let i = 0; i < cnt && n < SHADE_CAP; i++) {
        const o = i * 16, x = gx + a[o + 12], z = gz + a[o + 14];
        if (!standing(a, o)) continue;
        if (Math.abs(x - ex) > margin || Math.abs(z - ez) > margin) continue;
        const rx = Math.hypot(a[o], a[o + 1], a[o + 2]) * k, ry = Math.hypot(a[o + 4], a[o + 5], a[o + 6]) * k;
        const r8 = bytes ? ca[i * 3] : Math.round(ca[i * 3] * 255), b8 = bytes ? ca[i * 3 + 2] : Math.round(ca[i * 3 + 2] * 255);
        const species = tagSpecies(r8, b8), G = groundOf(species), j = n * 4;
        // Reverse the crown's transformed up axis to find the actual foot.
        d[j] = x; d[j + 1] = z; d[j + 2] = rx;
        d[j + 3] = gy + a[o + 13] - a[o + 5] * k * G - baseY;
        shape[j] = -a[o + 4] * k * G;
        shape[j + 1] = -a[o + 6] * k * G;
        shape[j + 2] = ry * (G + 1);
        const evergreen = species === SP.PINE || species === SP.SPRUCE || species === SP.PALM;
        shape[j + 3] = climate.bare && !evergreen ? .55 : 1;
        n++;
      }
    }
    S.quad.instanceCount = n;
    S.disc.needsUpdate = true; S.shape.needsUpdate = true;
    S.uMap.value.set(ex, ez, 2 / SHADE_SIZE);
    this._shadeOut.cx = ex; this._shadeOut.cz = ez;
    if (this.gpu) return;
    const r = this.renderer, was = r.getRenderTarget(), auto = r.autoClear, alpha = r.getClearAlpha();
    r.getClearColor(S.clear);
    try {
      r.autoClear = true;
      r.setClearColor(0xffffff, 1); S.mesh.material = S.dens;
      r.setRenderTarget(S.rtDens); r.render(S.scene, S.cam);
      if (this._needHeights) {
        r.setClearColor(0x000000, 0); S.mesh.material = S.meta;
        r.setRenderTarget(S.rtMeta); r.render(S.scene, S.cam);
      }
    } finally {
      r.setRenderTarget(was); r.setClearColor(S.clear, alpha); r.autoClear = auto;
    }
  }

  /**
   * What the trees cost in the frame `camera` sees (a debug read-out for the
   * console: __atc.trees.stats()). Renders the scene once to read three's own
   * render list, so the counts are exactly what the main pass draws after
   * culling. `shadow` counts the casting batches standing in the scene, an
   * upper bound on what the shadow pass draws (it culls to the light).
   */
  stats(camera = this._cam) {
    const r = this.renderer, mats = this.world.mats, out = {
      far: { calls: 0, tris: 0, trees: 0 }, near: { calls: 0, tris: 0, trees: this.count },
      shadow: { calls: 0, tris: 0 }, radius: +this.rNow.toFixed(1),
    };
    const tris = (o) => (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3 * o.count;
    const kind = (m) => (m === mats.crown || m === mats.trunk ? out.far : m === this.mat || m === this.sprays ? out.near : null);
    if (!camera) return out;
    r.render(this.scene, camera);
    const list = r.renderLists.get(this.scene, 0);
    for (const it of [...list.opaque, ...list.transmissive, ...list.transparent]) {
      const k = kind(it.material);
      if (!k || !it.object.isInstancedMesh) continue;
      k.calls++; k.tris += tris(it.object);
      if (k === out.far && it.material === mats.crown) k.trees += it.object.count;
    }
    this.scene.traverseVisible((o) => {
      if (!o.isInstancedMesh || !o.castShadow || !o.count || !kind(o.material)) return;
      out.shadow.calls++; out.shadow.tris += tris(o);
    });
    for (const k of [out.far, out.near, out.shadow]) k.tris = Math.round(k.tris);
    return out;
  }

  get crownAtlas() { return this._gpuAtlas; }

  // Both renderers use the same culled crown footprint and ground height.
  canopyPatch() {
    if (!this._shadeOn || !this._shade) return null;
    const { disc, shape, quad } = this._shade;
    return { ...this._shadeOut, disc, shape, count: quad.instanceCount, ultra: this.ultra };
  }

  // Only the post path needs the height map. Invalidate once when it starts.
  shade() {
    if (!this._shadeOn) return null;
    if (!this._needHeights) {
      this._needHeights = true;
      this._shadeSig = null;
      return null;
    }
    return this._shadeOut.densTex ? this._shadeOut : null;
  }
}

import { MOBILE } from '../mobile.js';
import { isDevMode } from '../devaccess.js';
// ---- peopleload.js: fetch the people bank ---------------------------------------
//
// public/assets/people/manifest.json lists the modelled people (one .glb each:
// the surface as `near_body`, `near_head`, `near_hair` and a coarser `far`;
// its texture is a file of its own, fetched only when the person stands near),
// the animation files and which clip plays which role. This file downloads them and hands
// each to js/characters/avatars.js. The first picker or game start opens the
// bank. Subsequent requests reuse that same catalogue.
//
// The HG supplement is independent of the original uniforms, named roles
// and saved looks. Only successfully decoded bodies enter the catalogue.

import * as THREE from 'three';
import { GLTFLoader } from '../../libs/GLTFLoader.js';
import { patchPeopleMaterial } from '../peoplemat.js';
import { garmentRows } from './fabric.js';
import { prepareAvatar, addClipSource, setRoles, setPeopleReady, peopleReady, setTextureFetcher } from './avatars.js';
import { setCatalog } from './cast.js';
import { readClipFile } from './rawclips.js';
import { hgManifest, loadHG } from './hg.js';

export const PEOPLE_BASE = 'assets/people/';
const PARALLEL = MOBILE ? 2 : 6;

let _loading = null;
let _retryHumans = null;
let _stats = { state: 'idle', avatars: 0, total: 0, clips: 0, ms: 0, failed: [] };
export const peopleStats = () => _stats;
export const peopleMode = () => isDevMode() ? new URLSearchParams(globalThis.location?.search).get('people') : null;

function load(loader, url) {
  return new Promise((res, rej) => loader.load(url, res, undefined, rej));
}

// What a person is drawn with: the game's people material over one texture.
// Hair and lashes are cards cut out by the texture's alpha.
function materialFor(map, key) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.86, metalness: 0, envMapIntensity: 0.35, alphaTest: 0.5 });
  if (key !== 'people-near-1') return patchPeopleMaterial(m, key);
  return patchPeopleMaterial(m, 'people-near-3', sh => {
    sh.vertexShader = 'attribute float feature; varying float vFeature;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFeature = feature;');
    sh.fragmentShader = 'varying float vFeature;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // The photographed folds in the clothing carry a subdued, broad
        // highlight. Keep weave below the Nyquist limit at walking distance.
        if (vFeature < .5) {
          float thread = dot(diffuseColor.rgb,vec3(.3,.6,.1));
          roughnessFactor = .88 - .17*smoothstep(.03,.46,thread);
          diffuseColor.rgb *= .93 + .14*smoothstep(.045,.36,thread);
        }
        // Hair cards pick up a softer, brighter highlight on the outer strands.
        if (vFeature > .5) {
          float hair = step(1.5, vFeature);
          roughnessFactor = mix(.66, .48 + .19 * diffuseColor.a, hair);
          vec3 tone = diffuseColor.rgb;
          float skin = smoothstep(.015, .18, tone.r - tone.b) * (1. - hair);
          diffuseColor.rgb *= mix(vec3(1.), vec3(1.06, .995, .96), skin);
        }`)
      .replace('#include <opaque_fragment>', `
        #if NUM_HEMI_LIGHTS > 0
          if (vFeature > .5) {
            float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
            vec3 tint = vFeature > 1.5 ? vec3(.064,.056,.046) : vec3(.041,.018,.012);
            outgoingLight += hemisphereLights[0].skyColor * tint * edge * edge;
            float facing = dot(normal,hemisphereLights[0].direction);
            if (vFeature>1.5) {
              float sheen = exp(-12.*pow(abs(facing-.44),2.));
              outgoingLight += hemisphereLights[0].skyColor * vec3(.034,.031,.028)*sheen*(.3+edge);
            } else {
              float warm = smoothstep(.015,.14,diffuseColor.r-diffuseColor.b);
              outgoingLight += diffuseColor.rgb * hemisphereLights[0].skyColor * vec3(.18,.06,.03)
                * warm * clamp(.5-facing,.0,1.);
            }
          }
        #endif
        #include <opaque_fragment>`);
  });
}

// 'near_head' -> 'head', 'near_hair' -> 'hair', every other near piece is body
const partName = (n) => (/^near_head/.test(n) ? 'head' : /^near_hair/.test(n) ? 'hair' : 'body');

function sharedTile(farTex, m, e) {
  if (!farTex || !e.tile || !m.far) return null;
  const tile = farTex.clone();
  // The WebGPU draw already stores each tile's UV transform independently.
  tile.sharedAtlas = farTex;
  tile.repeat.set(e.tile[2] / m.far.w, e.tile[3] / m.far.h);
  tile.offset.set(e.tile[0] / m.far.w, e.tile[1] / m.far.h);
  tile.updateMatrix();
  return tile;
}

async function loadAvatar(loader, base, m, e, farTex) {
  const g = await load(loader, base + e.file);
  const parts = [];
  let far = null;
  g.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    if (/^far/.test(o.name)) far = o; else parts.push({ name: partName(o.name), mesh: o });
  });
  if (!parts.length) throw new Error('no skinned mesh in ' + e.file);
  // every person starts on their tile of the shared far atlas (see avatars.js retainHi)
  const tile = sharedTile(farTex, m, e);
  const av = prepareAvatar({ id: e.id, sex: e.sex, kind: e.kind ?? 'adult', family: e.family ?? m.family ?? '', meta: e,
    scene: g.scene, parts, farMesh: far, material: materialFor(tile, 'people-near-1'), farMaterial: materialFor(tile, 'people-far-0'),
    faces: e.faces ?? m.faces ?? '+z' });
  // The retained rig points back to its scene. Once bound, these leaf
  // meshes only pin the GLB source buffers next to the playable copies.
  if (MOBILE) {
    for (const {mesh} of parts) if (!mesh.children.length) mesh.removeFromParent();
    if (far && !far.children.length) far.removeFromParent();
  }
  av.tile = tile;
  if (av.geometry.attributes.feature) av.material.userData.garment = garmentRows(av);
  // On phones keep the shared atlas for the crowd and creator thumbnails.
  av.hiUrl = MOBILE && tile ? null : e.atlas ?? null;
  return av;
}

async function run(base) {
  if (peopleMode() === 'dummy') {
    const { installDummies } = await import('./dummy.js');
    installDummies({ many: true });
    _stats.state = 'ready';
    return true;
  }
  const t0 = performance.now();
  _stats = { state: 'loading', avatars: 0, total: 0, clips: 0, ms: 0, failed: [] };
  _retryHumans = null;
  const supplement = hgManifest(base);
  let m;
  try {
    const r = await fetch(base + 'manifest.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    m = await r.json();
  } catch (err) {
    _stats.state = 'none';
    return false;
  }
  const loader = new GLTFLoader(), images = new THREE.TextureLoader();
  // glTF's texture coordinates count from the top, so nothing is flipped
  const texture = file => new Promise((res) => {
    images.load(base + file, (t) => {
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      res(t);
    }, undefined, () => res(null));
  });
  // Keep the shared tile on screen while the browser decodes the close
  // portrait. A loaded HTML image may still decode during the first draw.
  setTextureFetcher(async file=>{
    if (typeof createImageBitmap==='function' && !MOBILE) {
      try {
        const response=await fetch(base+file);
        if (!response.ok) return null;
        const image=await createImageBitmap(await response.blob(),{premultiplyAlpha:'none'});
        const t=new THREE.Texture(image);
        t.flipY=false;
        t.colorSpace=THREE.SRGBColorSpace;
        t.anisotropy=4;
        t.needsUpdate=true;
        t.addEventListener('dispose',()=>image.close());
        return t;
      } catch { /* Older browsers use the existing image loader below. */ }
    }
    return texture(file);
  });
  // Resolve both shared images before queueing dozens of higher-priority
  // mesh requests. A pending image is still usable even on a slow connection.
  async function humans(request) {
    const bank = await request;
    if (!bank?.avatars.length) return null;
    const tiles = await texture(bank.far.file) ?? await texture(bank.far.file);
    return tiles && { bank, tiles };
  }
  const [farTex, hg] = await Promise.all([m.far?.file ? texture(m.far.file) : null, humans(supplement)]);
  const jobs = [];
  for (const a of m.anims ?? []) {
    jobs.push(async () => {
      try {
        const g = await load(loader, base + a.file);
        // a file of one clip is named by the file, whatever the exporter called the action
        if (a.name && g.animations.length === 1) g.animations[0].name = a.name;
        addClipSource({ family: a.family ?? m.family ?? '', scene: g.scene, clips: g.animations, faces: a.faces ?? m.faces ?? '+z' });
        _stats.clips += g.animations.length;
      } catch (err) { console.warn('[people] clip file ' + a.file + ' skipped:', err?.message ?? err); }
    });
  }
  // every clip of the bank in one file (scripts/people/bake-clips.mjs), and
  // the fighting clips recorded on another skeleton (bake-fight.mjs), which
  // avatars.js retargets onto each body the first time one is played
  for (const cf of [m.clipFile, m.fightFile]) {
    if (!cf) continue;
    jobs.push(async () => {
      try {
        const r = await fetch(base + cf);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const file = readClipFile(await r.arrayBuffer());
        addClipSource({ family: file.family, scene: file.scene, clips: file.clips, faces: file.faces, moved: file.moved });
        _stats.clips += file.clips.size;
      } catch (err) { console.warn('[people] ' + cf + ' did not load:', err?.message ?? err); }
    });
  }
  const got = new Set();
  async function populate(hg, queue) {
    const entries = [...(m.avatars ?? []), ...(hg?.bank.avatars ?? [])];
    _stats.total = entries.length;
    for (const e of entries) {
      if (got.has(e)) continue;
      queue.push(async () => {
        try {
          if (e.hg) await loadHG(base, e, sharedTile(hg.tiles, hg.bank, e), MOBILE);
          else await loadAvatar(loader, base, m, e, farTex);
          got.add(e);
        } catch (err) {
          console.warn('[people] ' + e.id + ' skipped:', err?.message ?? err);
        }
        _stats.avatars = got.size;
      });
    }
    let next = 0;
    const worker = async () => { while (next < queue.length) await queue[next++](); };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
    _stats.failed = entries.filter(e => !got.has(e)).map(e => e.id);
    _stats.humansMissing = !hg || !hg.bank.avatars.some(e => got.has(e));
    if (got.size) setCatalog(entries.filter(e => got.has(e)), m.named ?? {});
  }
  await populate(hg, jobs);
  if (!got.size) { _stats.state = 'none'; return false; }
  // Retry just the missing collection without replacing existing rigs or clips.
  if (_stats.humansMissing) _retryHumans = async () => {
    const next = hg ?? await humans(hgManifest(base));
    if (next) await populate(next, []);
    if (!_stats.humansMissing) _retryHumans = null;
    return true;
  };
  setRoles(m.roles ?? {}, m.clips ?? {});
  setPeopleReady(true);
  _stats.state = 'ready'; _stats.ms = Math.round(performance.now() - t0);
  return true;
}

/** Start loading (once). Resolves true when there are people to draw. */
export function loadPeople(base = PEOPLE_BASE, retry = false) {
  if (peopleReady()) {
    if (!retry || !_retryHumans) return Promise.resolve(true);
    if (_stats.state !== 'loading') {
      _stats.state = 'loading';
      _loading = _retryHumans().finally(() => { _stats.state = 'ready'; });
    }
    return _loading;
  }
  if (retry && (_stats.state === 'none' || _stats.state === 'failed')) _loading = null;
  return _loading ?? (_loading = run(base).catch((err) => {
    console.warn('[people] the bank did not load, keeping the plain figures:', err);
    _stats.state = 'failed';
    return false;
  }));
}

/**
 * The bank, or false after `ms`: boot waits this long for it and no longer.
 * `tell(done, total)` is called while it waits, so a slow line shows a count
 * instead of a spinner that explains nothing. A bank that is not there at all
 * (no manifest) answers at once.
 */
export function whenPeople(ms = 20000, tell = null) {
  if (peopleReady()) return Promise.resolve(true);
  const p = loadPeople();
  let timer = 0;
  if (tell) timer = setInterval(() => { if (_stats.state === 'loading' && _stats.total) tell(_stats.avatars, _stats.total); }, 300);
  return Promise.race([p, new Promise((res) => setTimeout(() => res(peopleReady()), ms))]).finally(() => clearInterval(timer));
}

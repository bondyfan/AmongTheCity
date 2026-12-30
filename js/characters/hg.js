// HGB1 carries the rig and two meshes. A larger cast can instead start with
// HGL1 (rig and far mesh) and stream HGS1 for street distance. HGN1 keeps
// the original vertex order for the face, hair and dress weights.
import * as THREE from 'three';
import { describeRig } from './retarget.js';
import { registerBoundAvatar } from './avatars.js';
import { garmentRows } from './fabric.js';
import { hairRoots, coarseRoots } from './hg-roots.js';
import { hgFigure, applyHGFigure } from './hg-figure.js';
import { applyPortrait } from './hg-portrait.js';

const joints = [
  ['hips', -1], ['spine', 0], ['spine1', 1], ['chest', 2], ['neck', 3], ['head', 4], ['jaw', 5],
];
for (const side of ['L', 'R']) {
  const i = joints.length;
  joints.push(['clavicle' + side, 3], ['upperArm' + side, i], ['lowerArm' + side, i+1], ['hand' + side, i+2],
    ['thigh' + side, 0], ['shin' + side, i+4], ['foot' + side, i+5], ['toes' + side, i+6]);
  for (const finger of ['thumb','index','middle','ring','pinky']) {
    const root = joints.length;
    for (let j = 0; j < 3; j++) joints.push([finger + side + j, j ? root+j-1 : i+3]);
  }
}

function readRig(points) {
  const frame = new THREE.Group(), bones = [];
  for (const [name, parent] of joints) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.fromArray(points, bones.length * 3);
    if (parent >= 0) b.position.sub(new THREE.Vector3().fromArray(points, parent * 3));
    (bones[parent] ?? frame).add(b);
    bones.push(b);
  }
  frame.updateMatrixWorld(true);
  const rig = describeRig(bones, frame);
  if (rig.missing.length || !points.every(Number.isFinite) || !(rig.dims.thigh > .2 && rig.dims.shin > .2))
    throw Error('Invalid HG skeleton');
  return rig;
}

function reader(buffer, signature) {
  const view = new DataView(buffer);
  if (new TextDecoder().decode(new Uint8Array(buffer,0,4)) !== signature) throw Error('Unexpected HG version');
  let at = 4;
  function take(Type, n) {
    const start = at;
    at += n * Type.BYTES_PER_ELEMENT;
    if (at > buffer.byteLength) throw Error('Truncated HG mesh');
    return start % Type.BYTES_PER_ELEMENT ? new Type(buffer.slice(start, at)) : new Type(buffer, start, n);
  }
  function mesh(level, figure, portrait) {
    const n = view.getUint32(at, true), count = view.getUint32(at+4, true);
    at += 8;
    if (!n || n > 65535 || !count || count > 300000 || count % 3) throw Error('Invalid HG mesh size');
    const xyz = take(Int16Array, n*3), pos = new Float32Array(n*3);
    const uv = take(Uint16Array, n*2), normal = take(Int8Array, n*3);
    const shade = take(Uint8Array, n), colors = new Uint8Array(n*3);
    const feature = take(Int8Array, n);
    // The 2048 x 1024 atlas uses 256 x 256 cells for individual garments.
    const tops = new Float32Array(32);
    const cellAt = i => (uv[2*i] >> 13) + 8*(uv[2*i+1] >> 14);
    let height = 0;
    const ids = take(Uint8Array, n*4), weights = take(Uint8Array, n*4);
    const tri = take(Uint16Array, count);
    for (let i=0; i<tri.length; i++) if (tri[i] >= n) throw Error('Invalid HG triangle');
    for (let i=0; i<n; i++) {
      const b = i*4, p = i*3;
      if (Math.max(ids[b], ids[b+1], ids[b+2], ids[b+3]) >= joints.length ||
          weights[b] + weights[b+1] + weights[b+2] + weights[b+3] !== 255) throw Error('Invalid HG skin');
      pos[p] = xyz[p]/16000; pos[p+1] = xyz[p+1]/16000; pos[p+2] = xyz[p+2]/16000;
      colors[p] = colors[p+1] = colors[p+2] = shade[i];
      height = Math.max(height,pos[p+1]);
      if (feature[i] === 0) {
        const cell = cellAt(i);
        tops[cell] = Math.max(tops[cell],pos[p+1]);
      }
    }
    // Each HG clothing piece has its own atlas cell. Mark separate trousers,
    // skirts and footwear below the chest. A one-piece dress stays continuous.
    for (let i=0; i<n; i++) if (feature[i] === 0) {
      if (tops[cellAt(i)] < height*.70) feature[i] = -1;
    }
    const g = new THREE.BufferGeometry();
    g.userData.hgLevel = level;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
    g.setAttribute('feature', new THREE.BufferAttribute(feature, 1));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
    g.setIndex(new THREE.BufferAttribute(tri, 1));
    const roots = level===0 ? hairRoots(g) : coarseRoots(uv,feature,level);
    g.setAttribute('hgRoot', new THREE.BufferAttribute(roots,1));
    applyHGFigure(g,figure);
    if (portrait) applyPortrait(g,portrait);
    g.computeBoundingBox();
    return g;
  }
  return { mesh, rig: () => readRig(take(Float32Array, joints.length*3)) };
}

async function download(url, signature) {
  const res = await fetch(url, { signal: AbortSignal.timeout?.(15000) });
  if (!res.ok) throw Error('HTTP ' + res.status);
  const bytes = res.body.pipeThrough(new DecompressionStream('gzip'));
  return reader(await new Response(bytes).arrayBuffer(), signature);
}

// All copies, including those in a crowd, share one street mesh. Leave the
// base geometry untouched: foot sampling holds indices into it for life.
function streamStreet(av, url) {
  let closed = false, retryAfter = 0, lastUse = 0, timer;
  const linger = 20000;
  function expire() {
    const remaining = lastUse + linger - performance.now();
    if (remaining > 0) {
      timer = setTimeout(expire, Math.ceil(remaining));
      timer.unref?.();
    } else {
      av.streetGeometry?.dispose();
      av.streetGeometry = null;
    }
  }
  av.selectStreet = (distance2 = 0) => {
    if (closed || distance2 > 36*36) return av.geometry;
    lastUse = performance.now();
    if (!av.streetGeometry && !av.streetWait && lastUse >= retryAfter) {
      av.streetWait = download(url, 'HGS1').then(file => {
        if (closed) return;
        av.streetGeometry = file.mesh(1,av.hgFigure,av.hgPortrait);
        expire();
      }).catch(err => {
        retryAfter = performance.now() + 30000;
        console.warn('[people] ' + av.id + ' keeping far mesh:', err.message);
      }).finally(() => { av.streetWait = null; });
    }
    return av.streetGeometry ?? av.geometry;
  };
  av.disposeStreet = () => {
    closed = true;
    clearTimeout(timer);
    av.streetGeometry?.dispose();
    av.streetGeometry = null;
  };
}

function streamDetail(av, url) {
  let retryAfter = 0;
  av.selectDetail = (distance2, current) => {
    const street = av.selectStreet?.(distance2) ?? av.geometry;
    if (distance2 > (current && current === av.nearGeometry ? 12*12 : 9*9)) return street;
    if (!av.nearGeometry && !av.detailWait && performance.now() >= retryAfter) {
      av.detailWait = download(url, 'HGN1').then(file => {
        if (av.hiUsers > 0) av.nearGeometry = file.mesh(0,av.hgFigure,av.hgPortrait);
      }).catch(err => {
        retryAfter = performance.now() + 30000;
        console.warn('[people] ' + av.id + ' keeping street detail:', err.message);
      }).finally(() => { av.detailWait = null; });
    }
    return av.nearGeometry ?? street;
  };
  av.disposeDetail = () => {
    av.nearGeometry?.dispose();
    av.nearGeometry = null;
  };
}

export async function loadHG(base, e, tile, mobile) {
  if (!tile) throw Error('Missing HG atlas');
  const file = await download(base + e.file, e.street ? 'HGL1' : 'HGB1');
  const rig = file.rig(), figure = hgFigure(e,rig.worldP[1]);
  const portrait=e.kind==='adult' && e.sex==='f' && (e.ageYears==null || e.ageYears>=18)
    ? {head:rig.worldP[16],softness:e.age==='old' ? .66 : e.build==='full' ? .83 : 1} : null;
  const geometry = file.mesh(e.street ? 2 : 1,figure,portrait);
  const farGeometry = e.street ? geometry : file.mesh(2,figure,portrait);
  const material = new THREE.MeshStandardMaterial({ map: tile, vertexColors: true, roughness: .82,
    metalness: 0, side: THREE.DoubleSide, alphaTest: .4 });
  if (portrait?.eyeY) material.userData.portraitY=portrait.eyeY;
  const av = registerBoundAvatar({ id: e.id, sex: e.sex, kind: e.kind, family: 'hg', meta: e,
    rig, geometry, farGeometry, material, farMaterial: material.clone(), height: e.height });
  av.tile = tile;
  av.crowdUrl = base + 'hg/crowd-v1.bin';
  av.activewearUrl = base + 'hg/active/' + e.id + '.bin';
  av.hgFigure = figure;
  av.hgPortrait = portrait;
  material.userData.garment = garmentRows(av);
  // Undyed and dyed copies can share a draw. Both need a valid wardrobe
  // slot even when the first copy happens to have a custom shirt.
  av.farMaterial.userData.garment = material.userData.garment;
  if (e.street) streamStreet(av, base + e.street);
  if (!mobile) {
    av.hiUrl = e.atlas;
    streamDetail(av, base + e.detail);
  }
  return av;
}

// An optional bank must not displace a saved legacy ID or a uniform on error.
export async function hgManifest(base) {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const response = await fetch(base + 'hg/manifest.json', { cache: 'no-cache', signal: AbortSignal.timeout?.(30000) });
    if (!response.ok) return null;
    const m = await response.json();
    if (!Array.isArray(m?.avatars) || m.far?.file !== 'hg/tiles.webp' ||
        !Number.isInteger(m.far.w) || !Number.isInteger(m.far.h)) return null;
    const seen = new Set();
    m.avatars = m.avatars.filter(e => {
      if (e?.hg !== true || e.family !== 'hg' || !/^hg_[a-z]{1,9}$/.test(e.id) || seen.has(e.id) ||
          e.kind !== 'adult' || !['m','f'].includes(e.sex) || !Number.isFinite(e.height) ||
          e.height <= 1 || e.height >= 2.1 || ![0,1,2,3].includes(e.tone) ||
          !['young','adult','old'].includes(e.age) || !['slim','regular','broad','full'].includes(e.build) ||
          !['casual','smart','sport','work'].includes(e.style) ||
          e.file !== 'hg/'+e.id+'.bin' || e.atlas !== 'hg/'+e.id+'.webp' || e.detail !== 'hg/'+e.id+'.near.bin' ||
          (e.street != null && e.street !== 'hg/'+e.id+'.street.bin') ||
          !Array.isArray(e.tile) || e.tile.length !== 4 || !e.tile.every(Number.isInteger)) return false;
      const [x,y,w,h] = e.tile;
      if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > m.far.w || y + h > m.far.h) return false;
      seen.add(e.id);
      return true;
    });
    return m;
  } catch { return null; }
}

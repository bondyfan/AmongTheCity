import { BufferAttribute } from 'three';

const fibres = new WeakMap();

// Only the scalp projects the face atlas onto a second surface. Find its
// open perimeter in 3D so the seam behind the head doesn't create a stripe.
function roots(g,aux) {
  const { feature, uv, position:p } = g.attributes;
  const point = new Map(), ids = new Map(), edges = new Set();
  const tri = g.index.array;
  const add = (i,j) => {
    const a=ids.get(i), b=ids.get(j);
    const edge = Math.min(a,b)*65536+Math.max(a,b);
    if (!edges.delete(edge)) edges.add(edge);
  };
  for (let i=0; i<uv.count; i++) {
    if (feature.getX(i)!==2 || uv.getX(i)<=.5) continue;
    const key = p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    if (!point.has(key)) point.set(key,i);
    ids.set(i,point.get(key));
  }
  for (let i=0; i<tri.length; i+=3) {
    const a=tri[i], b=tri[i+1], c=tri[i+2];
    if (!ids.has(a) || !ids.has(b) || !ids.has(c)) continue;
    add(a,b); add(b,c); add(c,a);
  }
  const border = new Set();
  for (const e of edges) { border.add(e%65536); border.add(Math.floor(e/65536)); }
  for (const i of ids.keys()) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    let d=.012**2;
    for (const j of border) {
      d=Math.min(d,(x-p.getX(j))**2+(y-p.getY(j))**2+(z-p.getZ(j))**2);
    }
    aux[i*2+1]=-Math.sqrt(d)/.012;
  }
}

// The V4 game conversion gives all the tapered pairs a common pigment UV.
// Decorate only the preview's vertex stream. The world still owns the
// authoritative geometry and its exact vertex order for motion controls.
export function portraitGeometry(g) {
  if (g.userData.hgLevel !== 0 || !g.index) return g;
  if (fibres.has(g)) return fibres.get(g);
  const { feature, uv, position } = g.attributes;
  const aux = new Float32Array(uv.count*2);
  const guides = new Float32Array(uv.count*4);
  const locks = [];
  roots(g,aux);
  const ix = g.index.array;
  for (let i=0; i+5<ix.length;) {
    const start = ix[i];
    if (feature.getX(start)!==2 || Math.abs(uv.getX(start)-26500/65535)>.00001) {
      i+=3;
      continue;
    }
    const first = i;
    let at = start;
    // Each lock is a triangle strip exported as consecutive indexed quads.
    while (i+5<ix.length && ix[i]===at && ix[i+1]===at+1 && ix[i+2]===at+2
      && ix[i+3]===at+2 && ix[i+4]===at+1 && ix[i+5]===at+3) {
      i+=6;
      at+=2;
    }
    if (at===start) { i+=3; continue; }
    // Long strips are scalp hair. Keep eyebrows, lashes and stubble at
    // their authored density. Merge adjacent strips into one instanced draw.
    const hair = at-start >= 12;
    if (hair) {
      const last = locks.at(-1);
      if (last && last.start+last.count===first) last.count+=i-first;
      else locks.push({start:first,count:i-first});
    }
    for (let k=start; k<=at; k+=2) {
      aux[k*2]=-1;
      aux[k*2+2]=1;
      aux[k*2+1]=aux[k*2+3]=.001+(k-start)/(at-start);
      if (!hair) continue;
      for (let axis=0;axis<3;axis++) {
        const half = .5*(position.getComponent(k+1,axis)-position.getComponent(k,axis));
        guides[k*4+axis]=guides[k*4+4+axis]=half;
      }
      guides[k*4+3]=guides[k*4+7]=(start*0.61803398875)%1;
    }
  }
  const preview = {attributes:{...g.attributes,pbr:new BufferAttribute(aux,2)},index:g.index,guides,locks};
  fibres.set(g,preview);
  return preview;
}

// The right half of V4's secondary atlas packs tangent XY and cavity. The
// face UV height normally spans .402 of the body map. Three exports kept
// additional rows at the neck. They can still use the same surface maps.
const spans = { hg_maya:.473977, hg_rose:.473977, hg_jessica:.661159 };
export function faceMaps(device,signal,redraw) {
  const maps = new Map();
  const make = size => device.createTexture({size,format:'rgba8unorm',
    usage:GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT});
  const empty = make([1,1]);
  async function load(sex) {
    const r = await fetch('/assets/creator/face-'+sex+'.webp',{signal});
    if (!r.ok) return;
    const image = await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'});
    try {
      if (signal.aborted) return;
      const size = [image.width,image.height];
      const texture = make(size);
      device.queue.copyExternalImageToTexture({source:image},{texture},size);
      maps.set(sex,texture);
      redraw();
    } finally { image.close(); }
  }
  return av => {
    if (av && !maps.has(av.sex)) {
      maps.set(av.sex,null);
      load(av.sex).catch(()=>{}); // A missing surface map still leaves a lit face.
    }
    const texture = av && maps.get(av.sex);
    return {texture:texture || empty, scale:texture ? (av.meta?.faceSpan ?? spans[av.id] ?? .402)/.402 : 0};
  };
}

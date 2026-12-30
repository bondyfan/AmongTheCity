import { BufferAttribute } from '../../libs/three.module.js';
import { signalVertexData } from './signals.js';
import { packTile } from './tile-vertices.js';
import { MOBILE } from '../mobile.js';
import { writeMobileVertices } from './mobile-upload.js';
import { writeMobileRuts } from './mobile-ruts.js';

// Pack only when a source attribute changes. City chunks can have normalized
// byte colours and normals, interleaved data, and quantized positions.
export const vertexLayout = {
  arrayStride: 48, attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x4' }, // position, surface
    { shaderLocation: 1, offset: 16, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 20, format: 'unorm8x4' },
    { shaderLocation: 3, offset: 24, format: 'float32x2' },
    { shaderLocation: 4, offset: 32, format: 'float32x2' }, // paint / roughness
    { shaderLocation: 5, offset: 40, format: 'uint8x4' },
    { shaderLocation: 6, offset: 44, format: 'unorm8x4' },
  ],
};

function hairRoot(root,floats,signed,k,b) {
  if (root<0) {
    const lift = -root*.0001/127;
    floats[k]+=signed[b+16]*lift;
    floats[k+1]+=signed[b+17]*lift;
    floats[k+2]+=signed[b+18]*lift;
    // Both sides of the rear UV seam use the same pigment. The
    // shared 256 px tile bleeds into neighbouring cells at the seam.
    floats[k+6]=26500/65535;
    floats[k+7]=55900/65535;
  } else if (root>0) floats[k+3] = root===127 ? 5 : 3+(root-1)/125;
}

function hgBytes(a,count,size,type,normalized) {
  const standard=BufferAttribute.prototype;
  return a?.count===count && a.itemSize===size && a.normalized===normalized &&
    a.array?.constructor===type && a.getX===standard.getX &&
    (size===1 || (a.getY===standard.getY && a.getZ===standard.getZ && a.getW===standard.getW));
}

// A near HG character can arrive with over 60,000 vertices. Reuse the
// tile conversion for the shared channels. The four influence weights
// are already the exact unorm8 bytes consumed by the shader.
function packHG(a,floats,bytes,signed) {
  const {position,normal,color,uv,feature,hgRoot,skinIndex,skinWeight}=a;
  const count=position.count;
  if (Object.getPrototypeOf(a)!==Object.prototype || Object.getOwnPropertyNames(a).length!==8 ||
      normal?.count!==count || color?.count!==count || uv?.count!==count ||
      !hgBytes(feature,count,1,Int8Array,false) || !hgBytes(hgRoot,count,1,Int8Array,false) ||
      !hgBytes(skinIndex,count,4,Uint8Array,false) || !hgBytes(skinWeight,count,4,Uint8Array,true) ||
      !packTile({position,normal,color,uv},floats,bytes,signed)) return false;
  const f=feature.array, roots=hgRoot.array, j=skinIndex.array, w=skinWeight.array;
  for (let i=0,k=0,b=0,h=0; i<count; i++,k+=12,b+=48,h+=4) {
    floats[k+3]=f[i];
    if (roots[i]) hairRoot(roots[i],floats,signed,k,b);
    bytes[b+40]=j[h]; bytes[b+41]=j[h+1]; bytes[b+42]=j[h+2]; bytes[b+43]=j[h+3];
    bytes[b+44]=w[h]; bytes[b+45]=w[h+1]; bytes[b+46]=w[h+2]; bytes[b+47]=w[h+3];
  }
  return true;
}

export function packVertices(a, target, first=0, end=a.position.count, destination=first) {
  const { position:p, normal:n, color:c=a.tint, uv, surf, skinIndex:j, skinWeight:w, cfx, cpbr, duv, up01 } = a;
  const finish = surf ?? a.aSurvey ?? a.surface ?? a.finish ?? a.tex;
  const floats = target?.floats ?? new Float32Array(p.count * 12);
  const bytes = target?.bytes ?? new Uint8ClampedArray(floats.buffer);
  const signed = target?.signed ?? new Int8Array(floats.buffer);
  if ((!target || target.initial) && first===0 && end===p.count && end>=2048) {
    const pack=a.hgRoot ? packHG : packTile;
    if (pack(a,floats,bytes,signed)) return floats;
  }
  for (let i=first, k=destination*12, b=destination*48; i<end; i++, k+=12, b+=48) {
    floats[k] = p.getX(i);
    floats[k+1] = p.getY(i);
    floats[k+2] = p.getZ(i);
    floats[k+3] = finish ? finish.getX(i) : up01 ? up01.getX(i) : a.laid ? a.laid.getX(i) : -1;
    if (n) {
      signed[b+16] = Math.round(n.getX(i)*127);
      signed[b+17] = Math.round(n.getY(i)*127);
      signed[b+18] = Math.round(n.getZ(i)*127);
    } else signed[b+17] = 127;
    if (c) {
      bytes[b+20] = c.getX(i)*255;
      bytes[b+21] = c.getY(i)*255;
      bytes[b+22] = c.getZ(i)*255;
      bytes[b+23] = c.itemSize === 4 ? c.getW(i)*255 : 255;
    } else floats[k+5] = 0; // the shader ignores colour when the flag is off
    if (uv) {
      floats[k+6] = uv.getX(i);
      floats[k+7] = uv.getY(i);
    }
    const aux = a.sprayUV ?? a.uv1 ?? a.pbr ?? a.aWing;
    if (a.aWing) floats[k+3] = a.aWing.getZ(i);
    if (aux) {
      floats[k+8] = aux.getX(i);
      floats[k+9] = aux.getY(i);
    }
    // Rigid masonry has no bones. Keep the four signed profile distances
    // in millimetres, including negative offsets below a window sill.
    if (a.surface?.itemSize===4 && a.profile?.itemSize===4 && !j) {
      const s=a.surface, q=a.profile;
      floats[k+3]=s.getW(i);
      floats[k+6]=s.getX(i)+.37*s.getZ(i);
      floats[k+7]=s.getY(i)+.82*s.getZ(i);
      floats[k+8]=q.getX(i)*.001;
      floats[k+9]=q.getY(i)*.001;
      const z=q.getZ(i)+32768, h=q.getW(i)+32768;
      bytes[b+40]=z&255; bytes[b+41]=z>>8;
      bytes[b+42]=h&255; bytes[b+43]=h>>8;
    } else if (a.finish?.itemSize===3 && !uv && !j && !surf) {
      floats[k+3]=a.finish.getX(i);
      floats[k+8]=a.finish.getY(i);
      floats[k+9]=a.finish.getZ(i);
    }
    if (cfx && cpbr) {
      floats[k+8] = cfx.getX(i);
      floats[k+9] = cpbr.getX(i);
      signed[b+19] = Math.round(cfx.getZ(i)*28);
      // Car bodies are rigid. Reuse the two joint slots for their finish,
      // depth order, lamps and plate/badge mask without widening the vertex.
      bytes[b+40] = cpbr.getY(i)*255;
      bytes[b+41] = cpbr.getZ(i)*64;
      bytes[b+42] = cpbr.getW(i);
      bytes[b+43] = cfx.getY(i)*255;
      bytes[b+44] = cfx.getW(i)*255;
      if (duv) {
        floats[k+6] = duv.getX(i);
        floats[k+7] = 1-duv.getY(i);
        bytes[b+45] = duv.getZ(i)*255;
      }
    }
    // Unskinned crown lobes carry their own normal for edge coverage.
    if (a.aGeoN) {
      bytes[b+40]=(a.aGeoN.getX(i)+1)*127.5;
      bytes[b+41]=(a.aGeoN.getY(i)+1)*127.5;
      bytes[b+42]=(a.aGeoN.getZ(i)+1)*127.5;
      bytes[b+43]=1;
      // Scanned sprays use a scalar tint up to 1.32 at the lit tips.
      if (a.sprayUV && c) bytes[b+44]=Math.max(0,c.getX(i)-1)*510;
    }
    if (j && w) {
      if (a.feature) floats[k+3] = a.feature.getX(i);
      // Reuse the hair surface channel. The portrait has its own fibre data.
      if (a.hgRoot && !a.pbr) hairRoot(a.hgRoot.getX(i),floats,signed,k,b);
      bytes[b+40] = j.getX(i);
      bytes[b+41] = j.getY(i);
      bytes[b+42] = j.getZ(i);
      bytes[b+43] = j.getW(i);
      bytes[b+44] = w.getX(i)*255;
      bytes[b+45] = w.getY(i)*255;
      bytes[b+46] = w.getZ(i)*255;
      bytes[b+47] = w.getW(i)*255;
    }
  }
  if (a.sigLens) signalVertexData(a,floats,bytes);
  return floats;
}

const fields = ['position','normal','color','tint','uv','surf','aSurvey','surface','profile','finish','tex','skinIndex','skinWeight','cfx','cpbr','duv','up01','laid','sprayUV','uv1','pbr','aGeoN','aWing','feature',
  'sigLens','sigOn','sigGlow','hgRoot'];
const version = a => (a?.data ?? a)?.version;

// Four new tyre strips change 16 vertices out of 9600. The upload cursor
// belongs to this device, independent of WebGL's consumed update ranges.
function tyreVertices(device,entry,a,ring) {
  const capacity=a.position.count;
  if (!entry.stream) {
    const floats=new Float32Array(capacity*12);
    entry.stream={written:0,floats,bytes:new Uint8ClampedArray(floats.buffer),signed:new Int8Array(floats.buffer)};
  }
  const stream=entry.stream;
  const first=stream.written%capacity;
  const end=first+ring.written-stream.written;
  if (entry.vertices && stream.revision===ring.revision && end>first && end<=capacity) {
    packVertices(a,stream,first,end);
    device.queue.writeBuffer(entry.vertices,first*48,stream.floats,first*12,(end-first)*12);
  } else {
    const data=packVertices(a,stream,0,Math.min(capacity,ring.written));
    entry.vertices=upload(device,entry.vertices,data,GPUBufferUsage.VERTEX);
  }
  stream.written=ring.written;
  stream.revision=ring.revision;
}

function writeVertices(device,buffer,a,usage) {
  if (MOBILE) return writeMobileVertices(device,buffer,a,usage,vertexLayout.arrayStride,packVertices,upload);
  return upload(device,buffer,packVertices(a),usage);
}

// Fill a large new buffer in its zero-initialized mapping. Avoid allocating
// a second 48-byte-per-vertex array and feeding it through queue.writeBuffer.
// Subsequent updates keep COPY_DST and never wait for a map of a live buffer.
function uploadVertices(device,buffer,a) {
  const usage=GPUBufferUsage.VERTEX;
  if (buffer || a.position.count<2048) return writeVertices(device,buffer,a,usage);
  const size=a.position.count*vertexLayout.arrayStride;
  const created=device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST,mappedAtCreation:true});
  if (created.mapState!=='mapped') return writeVertices(device,created,a,usage);
  try {
    const floats=new Float32Array(created.getMappedRange());
    packVertices(a,{floats,initial:true});
    created.unmap();
    return created;
  } catch(error) {
    created.destroy();
    throw error;
  }
}

export function geometryBuffers(device, entry, geometry) {
  const a = geometry.attributes, index = geometry.index;
  let changed = !entry.vertices;
  entry.attributes ??= [];
  entry.versions ??= [];
  for (let i=0; i<fields.length; i++) {
    const attr = a[fields[i]];
    if (entry.attributes[i] === attr && entry.versions[i] === version(attr)) continue;
    changed = true;
    entry.attributes[i] = attr;
    entry.versions[i] = version(attr);
  }
  if (changed && geometry.userData?.tyreRing) {
    tyreVertices(device,entry,a,geometry.userData.tyreRing);
  } else if (changed && MOBILE && geometry.userData?.rutRing) {
    writeMobileRuts(device,entry,a,geometry.userData.rutRing,vertexLayout.arrayStride,packVertices);
  } else if (changed) {
    entry.vertices = uploadVertices(device,entry.vertices,a);
  }
  if (entry.crowd !== undefined && (changed || index !== entry.index || index?.version !== entry.indexVersion)) {
    entry.crowd?.indices.destroy();
    entry.crowd = undefined;
  }
  if (index && (index !== entry.index || index.version !== entry.indexVersion)) {
    const src = index.array;
    const words = src instanceof Uint32Array;
    const aligned = src instanceof Uint16Array && !(src.byteLength%4) && !(src.byteOffset%4);
    const data = words || aligned ? src : new Uint16Array((src.length + 1) & ~1);
    if (data!==src) data.set(src);
    entry.indices = upload(device, entry.indices, data, GPUBufferUsage.INDEX);
    entry.format = words ? 'uint32' : 'uint16';
  }
  entry.index = index;
  entry.indexVersion = index?.version;
  return entry;
}

export function upload(device, buffer, data, usage) {
  if (!buffer || buffer.size < data.byteLength) {
    buffer?.destroy();
    // Visible instance and skeleton counts change as the player moves.
    // Give those two tables room to grow without padding static meshes.
    let size = Math.max(4,data.byteLength);
    if (usage === GPUBufferUsage.STORAGE) {
      const limit = Math.min(device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize);
      if (size > limit) throw new RangeError('WebGPU scene exceeds device storage');
      size = Math.min(limit,2 ** Math.ceil(Math.log2(size)));
    }
    buffer = device.createBuffer({size, usage: usage | GPUBufferUsage.COPY_DST});
  }
  if (data.byteLength) device.queue.writeBuffer(buffer, 0, data);
  return buffer;
}

// A scene keeps many more chunks alive than the camera sees. Do not retain a
// GPU copy of every chunk ever visited, even when its source is still cached.
export class ResourceCache {
  constructor() {
    this.items = new Map();
    this.frame = 0;
  }
  get(source) {
    let entry = this.items.get(source);
    if (!entry) {
      entry = { free: () => {
        source.removeEventListener('dispose',entry.free);
        this.items.delete(source);
        entry.vertices?.destroy();
        entry.indices?.destroy();
        entry.crowd?.indices.destroy();
        entry.texture?.destroy();
      }};
      source.addEventListener('dispose',entry.free);
      this.items.set(source,entry);
    }
    entry.used = this.frame;
    return entry;
  }
  advance() {
    if (++this.frame % 60 === 0)
      for (const e of this.items.values()) if (this.frame - e.used > 120) e.free();
  }
  dispose() {
    for (const e of this.items.values()) e.free();
  }
}

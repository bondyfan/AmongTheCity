import { upload } from './geometry.js';

// HGC1 has one optional index list per HG far mesh. Match the topology,
// not the catalogue order, so an updated avatar can safely use its own LOD2.
export function crowdKey(indices, vertices) {
  let key = vertices;
  for (let i=0; i<indices.length; i++) key = Math.imul(key ^ indices[i], 16777619);
  return key >>> 0;
}

export function readCrowd(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x48474331) throw Error('Expected HGC1');
  const lists = new Map();
  for (let at=4; at<buffer.byteLength;) {
    const key = view.getUint32(at,true), count = view.getUint32(at+4,true);
    at += 8;
    if (lists.has(key) || !count || count > 300000 || count%3) throw Error('Invalid HGC1 list');
    lists.set(key, new Uint16Array(buffer,at,count));
    at += count*2;
  }
  return lists;
}

const banks = new Map();
async function load(url) {
  const res = await fetch(url,{signal:AbortSignal.timeout?.(15000)});
  if (!res.ok) throw Error('HTTP ' + res.status);
  const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
  return readCrowd(await new Response(stream).arrayBuffer());
}

// Instances are already camera-relative. The closest walker in the batch
// decides for all copies. A zoom lens keeps the finer mesh further out.
export function distantBatch(instances, stride, first, count, focal, wasFar) {
  const radius = Math.max(20,8*focal) * (wasFar ? .9 : 1);
  for (let i=0, k=first*stride+12; i<count; i++, k+=stride) {
    const x=instances[k], y=instances[k+1], z=instances[k+2];
    if (x*x+y*y+z*z < radius*radius) return false;
  }
  return true;
}

export function walkerLod(device, draw, mesh, camera, instances, stride, fittedIndex) {
  const url = mesh.hgWalkers, entry = draw.buffers;
  mesh.hgDistant = distantBatch(instances,stride,draw.first,draw.count,
    camera.projectionMatrix.elements[5],mesh.hgDistant);
  if (!mesh.hgDistant || !entry.index) return;
  if (!fittedIndex && !banks.has(url)) {
    banks.set(url,null);
    load(url).then(data=>banks.set(url,data),err=>console.warn('[people] keeping LOD2:',err.message));
    return;
  }
  const lists = banks.get(url);
  if (!lists && !fittedIndex) return;
  if (entry.crowd === undefined) {
    const n = fittedIndex?.count ?? mesh.geometry.attributes.position.count;
    const index = fittedIndex?.index ?? lists.get(crowdKey(entry.index.array,n));
    entry.crowd = null;
    if (!index || index.length>=draw.size || index.some(i=>i>=n)) return;
    // WebGPU writes whole words. Keep the unpadded triplet count for drawing.
    const data = (index.byteOffset%4 || index.byteLength%4)
      ? new Uint16Array((index.length+1)&~1) : index;
    if (index!==data) data.set(index);
    entry.crowd = { index, indices:upload(device,null,data,GPUBufferUsage.INDEX),
      vertices:entry.vertices, format:'uint16' };
  }
  if (entry.crowd) {
    draw.buffers = entry.crowd;
    draw.size = entry.crowd.index.length;
  }
}

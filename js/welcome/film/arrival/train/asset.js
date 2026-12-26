import * as THREE from 'three';
import { Labels } from '../../../../railfleet/lettering.js';

// Read the atlas rectangles from the fleet rather than duplicating its layout.
// The decal meshes are draped across the curved nose in Blender.
function lettering(kind, position) {
  const box = new THREE.Box3().setFromBufferAttribute(position);
  const label = new Labels();
  label.add(kind === 'symbol' ? 'symbol' : '681 003-0',0,0,0,1,1,0xffffff,1);
  const [u,v,U,,,V] = label.uv;
  const uv = new Float32Array(position.count*2);
  for (let i=0; i<position.count; i++) {
    uv[i*2] = u+(U-u)*(box.max.z-position.getZ(i))/(box.max.z-box.min.z);
    uv[i*2+1] = v+(V-v)*(position.getY(i)-box.min.y)/(box.max.y-box.min.y);
  }
  return new THREE.BufferAttribute(uv,2);
}

// The export is indexed by Blender loop normal and paint, not just position.
// The two vehicle channels use the same units as carmerge and the WebGPU
// vertex packer. Glass reflects the current town over the real cab interior.
function decode(bytes) {
  const view = new DataView(bytes);
  if (view.getUint32(0)!==0x50363831) throw Error('Expected P681');
  const size = view.getUint32(4,true);
  const {palette,batches} = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  const result = {};
  let offset = 8+size;
  for (const kind of ['body','glass','window','light','symbol','serial']) {
    const [n,count] = batches[kind];
    if (!(n>2 && n<=65535 && count>0 && count%3===0 && offset+10*n+2*count<=bytes.byteLength))
      throw Error('Invalid 681 batch');
    const position = new Float32Array(n*3), normal = new Int8Array(n*3);
    const color = new Float32Array(n*3);
    const vehicle = kind==='body' || kind==='glass' || kind==='window';
    const cpbr = vehicle && new Float32Array(n*4);
    for (let i=0; i<n; i++,offset+=10) {
      const [r,g,b,rough,metal] = palette[view.getUint8(offset+9)];
      const k = i*3;
      position[k] = view.getInt16(offset,true)/2000;
      position[k+1] = view.getInt16(offset+2,true)/8000;
      position[k+2] = view.getInt16(offset+4,true)/8000;
      for (let j=0; j<3; j++) normal[k+j] = view.getInt8(offset+6+j);
      color[k] = r;
      color[k+1] = g;
      color[k+2] = b;
      if (vehicle) {
        cpbr[4*i] = rough;
        cpbr[4*i+1] = metal;
        // Reduce the reflected canopy on the broad vertical panels so the
        // window band and waist retain the colours of the following cars.
        const side = Math.abs(normal[k+2])/127;
        cpbr[4*i+2] = kind==='glass' ? 2.4 : kind==='window' ? .61 : 1.15-.95*side**4;
      }
    }
    const indices = new Uint16Array(bytes,offset,count);
    if (indices.some(i=>i>=n)) throw Error('Invalid 681 index');
    offset += 2*count;
    const attributes = {
      position:new THREE.BufferAttribute(position,3),
      normal:new THREE.BufferAttribute(normal,3,true),
      color:new THREE.BufferAttribute(color,3),
    };
    if (vehicle) {
      attributes.cpbr = new THREE.BufferAttribute(cpbr,4);
      attributes.cfx = new THREE.BufferAttribute(new Uint8Array(n*4),4,true);
    }
    if (kind==='symbol' || kind==='serial') attributes.uv = lettering(kind,attributes.position);
    result[kind] = {attributes, index:new THREE.BufferAttribute(indices,1)};
  }
  if (offset!==bytes.byteLength) throw Error('Unexpected 681 payload');
  return result;
}

export async function readCar(response) {
  if (!response.ok) throw Error('HTTP '+response.status);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return decode(await new Response(stream).arrayBuffer());
}

// Start with the arrival chunk while the city is streaming. Only immutable CPU
// attributes survive between visits. No scene nodes or deferred scene edits.
let source;
export const preload = typeof window !== 'undefined'
  ? fetch(new URL('./681.bin',import.meta.url))
    .then(readCar).then(data=>{source=data;})
    .catch(error=>console.warn('Pendolino 681, using stock railfleet model',error))
  : null;

export function preparedCar() { return source; }

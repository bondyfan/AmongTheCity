import { BufferAttribute } from '../../libs/three.module.js';

// Only bypass Three's readers for their exact contiguous layouts. Custom
// getters, half floats and interleaved attributes retain the general path.
const standard=BufferAttribute.prototype;
function plain(a,size) {
  return a?.itemSize===size && a.getX===standard.getX &&
    (size<2 || a.getY===standard.getY) && (size<3 || a.getZ===standard.getZ);
}

function positionData(p) {
  return plain(p,3) && (p.normalized ? p.array.constructor===Int16Array : p.array.constructor===Float32Array);
}

export function tilePositions(p,index) {
  if(index && (!plain(index,1) || index.normalized)) return false;
  return positionData(p);
}

const decode=v=>Math.max(v/32767,-1);

function channel(a,size,type) {
  return plain(a,size) && (a.normalized ? a.array.constructor===type : a.array.constructor===Float32Array);
}

function copyUV(attr,out,offset) {
  const data=attr.array, scale=attr.normalized ? 65535 : 1;
  for(let i=0,k=offset;k<out.length;i+=2,k+=12) {
    out[k]=data[i]/scale;
    out[k+1]=data[i+1]/scale;
  }
}

// City chunks already carry signed byte normals and unsigned byte colours.
// Avoid normalizing and rounding each byte back to its original value.
export function packTile(a,floats,bytes,signed) {
  const {position,normal,color,uv,uv1,surf}=a;
  if(!positionData(position) || !channel(normal,3,Int8Array) || !channel(color,3,Uint8Array) ||
      (uv && !channel(uv,2,Uint16Array)) || (uv1 && !channel(uv1,2,Uint16Array)) ||
      (surf && (!plain(surf,1) || surf.normalized)) || Object.getPrototypeOf(a)!==Object.prototype) return false;
  for(const name of Object.getOwnPropertyNames(a)) {
    if(name!=='position' && name!=='normal' && name!=='color' &&
       name!=='uv' && name!=='uv1' && name!=='surf' && name!=='atcFurniture') return false;
  }
  const p=position.array,n=normal.array,c=color.array,s=surf?.array;
  const quantized=position.normalized, snorm=normal.normalized, unorm=color.normalized;
  for(let i=0,j=0,k=0,b=0;i<position.count;i++,j+=3,k+=12,b+=48) {
    floats[k]=quantized ? decode(p[j]) : p[j];
    floats[k+1]=quantized ? decode(p[j+1]) : p[j+1];
    floats[k+2]=quantized ? decode(p[j+2]) : p[j+2];
    floats[k+3]=s ? s[i] : -1;
    signed[b+16]=snorm ? Math.max(-127,n[j]) : Math.round(n[j]*127);
    signed[b+17]=snorm ? Math.max(-127,n[j+1]) : Math.round(n[j+1]*127);
    signed[b+18]=snorm ? Math.max(-127,n[j+2]) : Math.round(n[j+2]*127);
    bytes[b+20]=unorm ? c[j] : c[j]*255;
    bytes[b+21]=unorm ? c[j+1] : c[j+1]*255;
    bytes[b+22]=unorm ? c[j+2] : c[j+2]*255;
    bytes[b+23]=255;
  }
  if(uv) copyUV(uv,floats,6);
  if(uv1) copyUV(uv1,floats,8);
  return true;
}

// The signed short conversion in geomcodec is monotone. Decode only the
// six extrema per block, before applying the mesh's world transform.
export function tileBounds(box,p,index,start,end) {
  const data=p.array, ids=index?.array;
  let x0=Infinity, y0=Infinity, z0=Infinity, x1=-Infinity, y1=-Infinity, z1=-Infinity;
  for(let i=start;i<end;i++) {
    const j=(ids ? ids[i] : i)*3;
    const x=data[j], y=data[j+1], z=data[j+2];
    x0=Math.min(x0,x); y0=Math.min(y0,y); z0=Math.min(z0,z);
    x1=Math.max(x1,x); y1=Math.max(y1,y); z1=Math.max(z1,z);
  }
  if(p.normalized) {
    box.min.set(decode(x0),decode(y0),decode(z0));
    box.max.set(decode(x1),decode(y1),decode(z1));
  } else {
    box.min.set(x0,y0,z0);
    box.max.set(x1,y1,z1);
  }
}

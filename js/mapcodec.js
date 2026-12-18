// ATC1. Each layer is a list of independently decodable records sharing a
// per-file string and object-shape dictionary. Paths are decimetre deltas,
// starting at the tile origin. Region/world coordinates remain JS numbers.
export const MAGIC = 0x31435441;
export const TAG = Object.freeze({ nil:0, no:1, yes:2, int:3, tenth:4, real:5,
  string:6, ref:7, list:8, shape:9, row:10, path:11, point:12 });
const utf8 = new TextDecoder('utf-8', { fatal:true });
function bad() { throw new Error('Invalid ATC map data'); }

export function* mapRecords(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 13 || view.getUint32(0,true) !== MAGIC) bad();
  const x = view.getInt32(4,true), z = view.getInt32(8,true);
  let p = 12;
  const dict = [], shapes = [];
  function uint() {
    let v = 0;
    for (let shift=0; shift<=28; shift+=7) {
      const b = bytes[p++];
      if (b === undefined || (shift === 28 && b > 15)) bad();
      v |= (b & 127) << shift;
      if (!(b & 128)) return v >>> 0;
    }
    bad();
  }
  function signed() { const n=uint(); return (n >>> 1) ^ -(n & 1); }
  function count() {
    const n=uint();
    if (n>bytes.length-p || n>4000000) bad();
    return n;
  }
  function string() {
    const n=count();
    const s=utf8.decode(bytes.subarray(p,p+n));
    p+=n;
    return s;
  }
  function key() {
    const s=string();
    if (s==='__proto__' || s==='constructor' || s==='prototype') bad();
    return s;
  }
  function read(depth) {
    if (depth>32) bad();
    const t=bytes[p++];
    switch (t) {
      case TAG.nil: return null;
      case TAG.no: return false;
      case TAG.yes: return true;
      case TAG.int: return signed();
      case TAG.tenth: return signed()/10;
      case TAG.real: { const n=view.getFloat64(p,true); p+=8; if(!Number.isFinite(n)) bad(); return n; }
      case TAG.string: { const s=string(); dict.push(s); return s; }
      case TAG.ref: return dict[uint()] ?? bad();
      case TAG.point: return [(x+signed())/10, (z+signed())/10];
      case TAG.path: {
        const n=count(), points=new Array(n);
        let a=x,b=z;
        for (let i=0;i<n;i++) points[i]=[(a+=signed())/10,(b+=signed())/10];
        return points;
      }
      case TAG.list: {
        const n=count(), arr=new Array(n);
        for(let i=0;i<n;i++) arr[i]=read(depth+1);
        return arr;
      }
      case TAG.shape:
      case TAG.row: {
        let keys;
        if(t===TAG.shape) {
          const n=count();
          if(n>256) bad();
          keys=new Array(n);
          for(let i=0;i<n;i++) keys[i]=key();
          shapes.push(keys);
        } else keys=shapes[uint()] ?? bad();
        const obj={};
        for(let i=0;i<keys.length;i++) obj[keys[i]]=read(depth+1);
        return obj;
      }
      default: bad();
    }
  }
  const fields=count(), result={};
  if(fields>256) bad();
  for(let f=0; f<fields; f++) {
    const name=key(), kind=bytes[p++];
    if(kind===0) result[name]=read(0);
    else if(kind===1) {
      const n=count(), rows=result[name]=new Array(n);
      for(let i=0;i<n;i++) {
        rows[i]=read(0);
        if((i&511)===511) yield;
      }
    } else bad();
  }
  if(p!==bytes.length) bad();
  return result;
}

export function decodeMap(bytes) {
  const it=mapRecords(bytes);
  let r;
  do r=it.next(); while(!r.done);
  return r.value;
}

// Decode large layers between browser tasks. One budget for all requests so
// opening a four-tile junction cannot spend four frame budgets at once.
let spent=0;
const pause = () => globalThis.scheduler?.yield?.() ?? new Promise(r=>setTimeout(r,0));
export async function readMap(response, url) {
  if(!/\.atc(?:[?#]|$)/.test(url)) return response.json();
  const data = await unpackBytes(response);
  if(typeof document==='undefined') return decodeMap(data);
  const it=mapRecords(data);
  let start=performance.now();
  for (;;) {
    const row=it.next();
    if(row.done) return row.value;
    const now=performance.now();
    spent += now-start;
    if(spent>4) { spent=0; await pause(); start=performance.now(); }
    else start=now;
  }
}

export async function unpackBytes(response) {
  const stream=response.body ?? new Blob([await response.arrayBuffer()]).stream();
  const raw=stream.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(raw).arrayBuffer());
}

// Overview and settlement data are shared by map, navigation and HUD. Only
// these country-level resources belong in this cache, never streamed tiles.
const shared = new Map();
export function mapResource(url) {
  if (!shared.has(url)) {
    const pending = fetch(url).then(r => {
      if (!r.ok) throw Error('HTTP '+r.status);
      return readMap(r,url);
    }).catch(err => { shared.delete(url); throw err; });
    shared.set(url,pending);
  }
  return shared.get(url);
}

// Offline counterpart of js/mapcodec.js. No geometry simplification. Values
// outside the compact representations fall back to ordinary lists or f64.
import { MAGIC, TAG } from '../../js/mapcodec.js';

const small = n => Number.isInteger(n) && Math.abs(n)<=0x3fffffff;
const dm = n => typeof n==='number' && small(Math.round(n*10)) && Math.round(n*10)/10===n;
const pair = a => Array.isArray(a) && a.length===2 && dm(a[0]) && dm(a[1]);

export function encodeMap(obj, tile=4800) {
  const x=(obj.tx??0)*tile*10, z=(obj.tz??0)*tile*10;
  if(!small(x) || !small(z)) throw Error('Map origin outside coordinate range');
  let buf=Buffer.allocUnsafe(16384), p=12;
  buf.writeUInt32LE(MAGIC,0); buf.writeInt32LE(x,4); buf.writeInt32LE(z,8);
  const dict=new Map(), shapes=new Map();
  function grow(n) {
    if(p+n<=buf.length) return;
    const dest=Buffer.allocUnsafe(Math.max(p+n,buf.length*2));
    buf.copy(dest,0,0,p); buf=dest;
  }
  function byte(n) { if(p===buf.length) grow(1); buf[p++]=n; }
  function uint(n) {
    while(n>=128) { byte((n&127)|128); n>>>=7; }
    byte(n);
  }
  function signed(n) { uint(((n<<1)^(n>>31))>>>0); }
  function string(s) {
    const n=Buffer.byteLength(s);
    uint(n); grow(n); p+=buf.write(s,p,n);
  }
  function write(v) {
    if(v===null) return byte(TAG.nil);
    if(typeof v==='boolean') return byte(v?TAG.yes:TAG.no);
    if(typeof v==='number') {
      if(small(v)) { byte(TAG.int); return signed(v); }
      if(dm(v)) { byte(TAG.tenth); return signed(Math.round(v*10)); }
      if(!Number.isFinite(v)) throw Error('Non-finite map number');
      byte(TAG.real); grow(8); buf.writeDoubleLE(v,p); p+=8; return;
    }
    if(typeof v==='string') {
      const idx=dict.get(v);
      if(idx!==undefined) { byte(TAG.ref); return uint(idx); }
      byte(TAG.string); dict.set(v,dict.size); return string(v);
    }
    if(Array.isArray(v)) {
      if(pair(v)) {
        byte(TAG.point); signed(Math.round(v[0]*10)-x); signed(Math.round(v[1]*10)-z); return;
      }
      if(v.length && v.every(pair)) {
        byte(TAG.path); uint(v.length);
        let a=x,b=z;
        for(const pt of v) {
          const u=Math.round(pt[0]*10), w=Math.round(pt[1]*10);
          signed(u-a); signed(w-b); a=u; b=w;
        }
        return;
      }
      byte(TAG.list); uint(v.length);
      for(const row of v) write(row);
      return;
    }
    const keys=Object.keys(v), signature=JSON.stringify(keys);
    const idx=shapes.get(signature);
    if(idx===undefined) {
      byte(TAG.shape); shapes.set(signature,shapes.size); uint(keys.length);
      for(const k of keys) string(k);
    } else { byte(TAG.row); uint(idx); }
    for(const k of keys) write(v[k]);
  }
  const keys=Object.keys(obj);
  uint(keys.length);
  for(const name of keys) {
    string(name);
    const v=obj[name];
    if(Array.isArray(v)) {
      byte(1); uint(v.length);
      for(const row of v) write(row);
    } else { byte(0); write(v); }
  }
  return buf.subarray(0,p);
}

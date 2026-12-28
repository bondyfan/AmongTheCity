// The supplement belongs to the tile that owns the wall. A point on the
// other side of a tile boundary must never instantiate a second storefront.
export const tradeLabel = region => region==='cz'?'Řeznictví':region==='be-liege'?'Boucherie':'Butcher';
export function readButchers(url,region) {
  if(!['cz','be-liege','mahe'].includes(region)||!url.endsWith('/manifest.json'))return null;
  return fetch(url.replace(/manifest\.json$/,'butchers.json')).then(async r=>{
    if(!r.ok)return null;
    const pack=await r.json();
    return pack.region===region && pack.version===1 ? pack.tiles : null;
  }).catch(()=>null);
}

export function unitFrame(f,i,t,w) {
  const ring=f.o,a=ring[i],b=ring[(i+1)%ring.length];
  if(!a||!b||!(t>=0 && t<=1 && w>=1.62 && w<=4.2))return;
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(Math.min(t,1-t)*length<w/2+.09)return;
  let winding=0;
  for(let j=0;j<ring.length;j++) {
    const [x,z]=ring[j],[u,v]=ring[(j+1)%ring.length];
    winding+=x*v-u*z;
  }
  if(!winding)return;
  const s=Math.sign(winding)/length,nx=dz*s,nz=-dx*s;
  const x=a[0]+dx*t,z=a[1]+dz*t;
  const offset=(w-.97)/2;
  return {x,z,nx,nz,w,i,door:[x+nz*offset,z-nx*offset]};
}

export function restoreButchers(payload,region,record) {
  if(!record || payload.butcherVenues)return;
  for(const [j,x,z] of record.points||[]) {
    const v=payload.venues?.[j];
    if(v?.p?.[0]===x && v.p[1]===z && (v.t==='butcher'||v.t==='yes'))v._folded=true;
  }
  for(const [j,x,z,clearName] of record.houses||[]) {
    const f=payload.buildings[j];
    if(!f || f.o?.[0]?.[0]!==x || f.o[0][1]!==z || (f.u && f.u!=='butcher' && f.u!=='yes'))continue;
    delete f.u;
    if(clearName)delete f.n;
    f._tenantOnly=true;
  }
  const units=payload.butcherVenues=[];
  for(const [j,x,z,i,t,w,title] of record.units||[]) {
    const f=payload.buildings[j];
    if(!f || f.sealed || f.y>.5 || f.o?.[0]?.[0]!==x || f.o[0][1]!==z)continue;
    const e=unitFrame(f,i,t,w);
    if(!e)continue;
    const name=title||tradeLabel(region);
    (f._butchers??=[]).push({e,name,region});
    units.push({p:[e.door],n:name,t:'butcher'});
  }
}

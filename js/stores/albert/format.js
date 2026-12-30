// Worker and player must agree even if the worker has no venue list or _area.
// Match the imported Pardubice rings, never generate a new building from a POI.
// The address and format come from albert.cz/nase-prodejny. Elsewhere the
// importer usually calls both formats 'supermarket', so area is an estimate.
export function albertBranch(f, chain) {
  const ring=f.o, [x,z]=ring[0];
  const branch=x===439.9 && z===-2709.3 ? 'podebradska'
    : x===3480.7 && z===-1341.8 ? 'dubina'
    : x===-285.6 && z===-1364.6 ? 'polabiny' : '';
  let twice=0;
  for(let i=0;i<ring.length;i++) {
    const [u,v]=ring[i],[a,b]=ring[(i+1)%ring.length];
    twice+=u*b-v*a;
  }
  const hyper=branch ? branch==='podebradska' :
    f.u==='hypermarket' || /hypermarket/i.test(f.n) || Math.abs(twice)>=8000;
  const arch={...chain.arch};
  if(hyper) Object.assign(arch,{hF:7.7,hB:7.7,glassF:.38,bandH:1.55});
  if(branch==='podebradska')arch.glassF=.68;
  if(branch==='polabiny')Object.assign(arch,{glassF:.49,wall:0xd9d3c7});
  return {...chain,arch,branch,kind:hyper?'hyper':'market',
    hours:[7,branch==='polabiny'?20:hyper?22:21],
    shop:hyper?{...chain.shop,tills:10,self:8}:chain.shop};
}

export function albertSpots(site,bay) {
  const {side,uL,uR,door}=site;
  const broad=site.chain.branch==='podebradska';
  const half=Math.min(broad?7.3:4.7,-uL-.12,uR-.12);
  return {bay,side,canopy:{u0:-half,u1:half,d:broad?4.1:2.55},
    hours:{u:-side*(door.w/2+.59)},totem:{u:(broad?side:-side)*Math.min(11.9,uR-1.42),v:2.3}};
}

export function albertSolids(out,site) {
  const {dw,chain,spots:{canopy:c,totem:t,bay}}=site;
  const post=(u,v,x,z,top)=>out.push({
    ring:[dw(u-x,v-z),dw(u+x,v-z),dw(u+x,v+z),dw(u-x,v+z)],bot:0,top,holes:null
  });
  if(bay)post((bay.u0+bay.u1)/2,(bay.v0+bay.v1)/2,(bay.u1-bay.u0)/2,1,2.27);
  if(site.uR>8)post(t.u,t.v,.24,.14,chain.kind==='hyper'?7.4:5.4);
  if(chain.branch==='podebradska')for(const d of [-1,1]) {
    post(d*(c.u1-.46),c.d-.36,.15,.15,site.hF-.54);
  }
}

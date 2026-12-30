// Existing Czech map outlines, identified by the same corner hash as the
// runtime. A new outline falls back to the fitted layout. Never place a POI.
export const SPRAVEDLNOST = 1496303255;  // 0_0, Na Spravedlnosti 2778
export const POPKOVICE = 1285913156;     // -1_0, Pražská 199

export function billaFront(arch,key) {
  if(key===SPRAVEDLNOST)return {...arch,glassF:.19,glassS:0,streetWindows:10};
  if(key===POPKOVICE)return {...arch,glassF:.45,glassS:0};
  return arch;
}

export function billaApron(site,bay) {
  const {uL,uR,side,door}=site;
  const u0=Math.max(uL+.4,Math.min(-3,bay ? bay.u0-.2 : 0));
  const u1=Math.min(uR-.4,Math.max(3,bay ? bay.u1+.2 : 0));
  return {bay,side,canopy:{u0,u1,d:2.65},hours:{u:-side*(door.w/2+.39)}};
}

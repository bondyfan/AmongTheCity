import { signBrand } from '../signs.js';
import { chainById } from '../chains.js';

// Keep the mall and its other shops. Only label a mapped supermarket point,
// never infer a department, frontage or shop floor from the mall footprint.
export function* stampBilla(buildings,venue,inRing) {
  if(venue.t!=='supermarket' || !venue.p || !/^billa$/i.test(venue.n))return;
  let i=0;
  for(const f of buildings) {
    if(++i%1500===0)yield;
    if(f.u!=='mall' || !f.o || f.sealed || f.y>.5 || f.t==='roof')continue;
    if(inRing(f.o,...venue.p) && !f.i?.some(h=>inRing(h,...venue.p)))f._billa=venue.p.slice();
  }
}

export function billaTenant(out,plan,push) {
  const [x,z]=plan.billa,{fr}=plan, fy=plan.floors[0].y;
  const top=fy+plan.sH-.22,y=Math.min(fy+3.18,top-.46);
  if(y-.32<fy+2.42 || !plan._foot(x,z,1.42))return;
  const mark=signBrand(chainById('billa'));
  const p=push(out,x,y,z,1.28,.32,.067,fr.yaw,mark.sign,'sign',true,1,1);
  Object.assign(p,{signText:'BILLA',signBg:mark.sign,signFg:mark.trim,shopMark:mark});
  const h=(top-y-.32)/2;
  for(const d of [-.89,.89])
    push(out,x+d*fr.ux,top-h,z+d*fr.uz,.013,h,.013,fr.yaw,0x3e403f,'prop',true,1,1);
}

// The upper storey has a stucco clock surround on all four sides. The
// original eastern dial belongs to eastElevation. The north side lacks the
// oval below the dial (Bartoš, Staletá Praha 34, 2018, fig. 3).
import { K } from './landmarkskit.js';
import { towerClock } from './tower-dial.js';
import { lancetTrim } from './tower-stone.js';

const dark = 0x735a45, cornice = 0xcbb89a, lime = 0xdfcaab;

function surround(S,side) {
  const k=S.k, east=side===1;
  k.set(cornice,K.plaster);
  S.box(-2.622,2.622,-.018,.044,29.425,36.315,null,true,true);
  for (const sign of [-1,1]) {
    const x = sign*2.52;
    k.set(lime,K.stone);
    S.box(x-.083,x+.083,.021,.154,29.57,36.173);
  }
  for(const [w,y,h,d,col] of [[2.74,29.36,.174,.189,lime],[2.43,31.29,.097,.124,lime],
    [2.71,36.19,.125,.211,lime],[2.66,36.06,.124,.102,dark]]){
    k.set(col,K.plaster);
    S.box(-w,w,.018,d,y,y+h,null,true,true);
  }
  if (!east) towerClock(S.sub(0,.05),33.65,2.204);
  if (side!==2) {
    for(const [w,h,d,col] of [[1.14,.826,.105,0xb0977b],[1.04,.744,.166,lime],[.92,.639,.178,0x382e2c]]) {
      k.set(col,K.plaster);
      const points=Array.from({length:24},(_,j)=>{
        const a=j*Math.PI/12;
        return [w*Math.cos(a),30.412+h*Math.sin(a)];
      });
      S.slab(points,.041,d);
    }
    k.set(0x605049,K.metal);
    for(const x of [-.431,0,.431]) S.box(x-.021,x+.021,.178,.208,29.869,30.96);
  }
}

export function towerStone(T,hu,hv,upper) {
  const k=T.k;
  for(let side=0;side<4;side++) {
    const S=T.sub(0,0,0,side*Math.PI/2).sub(0,side%2?hu:hv);
    surround(S,side);
    if(side===1) continue;
    const offsets = side===2 ? [0] : [-1,1].map(s=>s*((side===0?hu:hv)-2.2)/2);
    for(const x of offsets) for(const {y,w,h} of upper){
      if(side===2 && y===upper[0].y) continue;
      lancetTrim(S,x,y,w/2,h);
    }
  }
  // Alternate wide and narrow quoins on the west corners. The east side
  // already has the matching returns around the tower.
  for (let i=0;i<40;i++) {
    const y=15.15+i*.66, w=i%2 ? .54 : .92;
    k.set(i%3 ? 0xb7a58d : 0xccbaa0,K.stone);
    for (const sign of [-1,1]) {
      const z=sign*hv;
      T.box(-hu-.07,-hu+w,z-(sign<0 ? .075 : w),z+(sign<0?w:.075),y,y+.604,null,true,true);
    }
  }
}

// The entrance house next to the orloj. Stone sills and transoms line up
// with the recessed wall grid instead of obscuring the window lights.
export function portalHouse(S,span,rows) {
  const k=S.k;
  const bay=span/3;
  for(const x of [-bay,0,bay]) {
    lancetTrim(S,x,0,1,3.6);
    for (const {y,h} of rows) {
      k.set(dark,K.stone);
      S.box(x-.775,x+.775,0,.096,y-.243,y-.133,null,false,true);
      k.set(cornice,K.stone);
      S.box(x-.854,x+.854,-.02,.261,y-.139,y+.03,null,true,true);
      for(const s of [-1,1]) S.box(x+s*.686-.066,x+s*.686+.066,-.02,.114,y,y+h);
      S.box(x-.765,x+.765,-.02,.166,y+h-.02,y+h+.13,null,true,true);
      S.box(x-.045,x+.045,-.212,.049,y,y+h);
      S.box(x-.625,x+.625,-.212,.06,y+h*.63,y+h*.63+.105);
    }
  }
  for(const [y,h,reach,col] of [[4.05,.17,.103,dark],[4.225,.133,.242,cornice],[15.133,.26,.137,dark]]){
    k.set(col,K.stone);
    S.box(-span/2-.6,span/2+.6,-.05,reach,y,y+h,null,true,true);
  }
}

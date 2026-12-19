import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { box, lamp, plaque, round } from './carre-kit.js';
import { POT_PORTAL } from './carre-site.js';

const stone=0xb3a99a, ashlar=0xcdbca3, blue=0x5c5959, slate=0x394251;

// Jointed limestone arch, with a projecting keystone.
function arch(F,r,spring,thick,v,n) {
  const at=(a,d)=>[Math.cos(a)*d,spring+Math.sin(a)*d];
  for(let i=0;i<n;i++) {
    const a=i*Math.PI/n+.003,b=(i+1)*Math.PI/n-.003;
    const key=i===(n-1)/2,d=r+thick+(key ? .107 : 0);
    F.k.set(key?0xe2d4b8:i%2?stone:0xc2b7ab,K.stone);
    F.slab([at(a,r),at(b,r),at(b,d),at(a,d)],v-.26,v+(key ? .072 : 0));
  }
}

// Rue du Pot d'Or 22, Les Petits Riens. The original emblem is on the
// keystone (fabrice-muller.be/liege/themes/enseignes/enseignes-rg.html).
export function potDor(wall,marks) {
  // Photo of the façade: petitsriens.be/nouveau-magasin-liege-carre/
  const F=wall.sub(POT_PORTAL,0);
  const k=F.k;
  k.floodFn=()=>.53;
  for(const [i,x] of [-4.94,-2.83,2.38].entries()) {
    box(F,x,1.55,.064,1.81,3.54,.18,0x964f37,K.brick);
    box(F,x,1.71,.177,1.43,2.55,.068,i===2?0xa38564:0x49332b,K.wood,.16);
    box(F,x,2.735,.234,1.21,.04,.063,0xffcb71,K.metal,.9);
    box(F,x,2.28,.234,1.21,.029,.035,0x251d19,K.metal);
    // Low rail of second-hand clothes, behind the stone reveals.
    for(let j=0;j<3;j++) {
      const T=F.sub(x+(j-1)*.39,.26,2.19);
      box(T,0,.045,0,.017,.106,.017,0x261d1b);
      const h=[1.06,1.32,.93][(i+j)%3];
      k.set([0x2d605d,0xf5c15f,0x983436,0xcc6c37,0xf5e4bd,0x492b41][(2*i+j)%6]).gl=.12;
      T.slab([[-.06,0],[-.18,-.07],[-.22,-.38],[-.13,-.41],[-.113,-.3],
        [-.15,-h],[.15,-h],[.115,-.3],[.13,-.41],[.22,-.38],[.18,-.07],[.055,0],
        [0,-.083]],-.02,.02);
    }
    for(const s of [-1,1]) box(F,x+s*.71,1.72,.22,.172,2.72,.23,stone,K.stone);
    box(F,x,.23,.17,1.7,.58,.31,blue,K.stone);
    box(F,x,.53,.2,1.75,.112,.4,stone,K.stone);
    box(F,x,3.1,.2,1.72,.24,.31,stone,K.stone);
    box(F,x,3.23,.222,.4,.19,.32,ashlar,K.stone);
  }
  plaque(F,marks,'bar/LES PETITS RIENS',-3.84,.23,3.64,4.14,.47);
  for(const s of [-1,1]) {
    box(F,s*1.235,1.27,.14,.33,3,.32,stone,K.stone);
    for(const y of [.22,2.52,2.69]) box(F,s*1.235,y,.2,.44,.155,.38,ashlar,K.stone);
  }
  arch(F,1.075,2.68,.35,.521,13);
  // A fanlight with radiating wooden muntins, recessed behind the arch.
  box(F,0,2.636,.187,2.16,.097,.192,0x453636);
  for(let i=0;i<8;i++) {
    const at=(a,r)=>[Math.cos(a)*r,2.68+Math.sin(a)*r];
    const a=i*Math.PI/8, b=(i+1)*Math.PI/8;
    k.set(0x483c36,K.glassDark).gl=.36;
    F.slab([[0,2.68],at(a,1.111),at(b,1.111)],.107,.162);
    k.set(0x49302a,K.wood);
    F.slab([at(a,.03),at(a,1.1),at(a+.037,1.1)],.164,.23);
  }
  k.set(0xd49d32,K.metal).gl=.24;
  F.slab([[-.16,4.14],[.16,4.14],[.1,4.09],[.185,3.98],[.14,3.83],[.07,3.78],
    [.15,3.71],[-.15,3.71],[-.07,3.78],[-.14,3.83],[-.185,3.98],[-.1,4.09]],.58,.67);
  for (const y of [3.74,4.1]) box(F,0,y,.682,.326,.032,.035,0xfad879,K.metal,.35);
  for (const s of [-1,1]) {
    k.set(0xb67520,K.metal).gl=.21;
    F.slab([[s*.125,4.09],[s*.269,4.07],[s*.211,3.925],[s*.17,3.91],
      [s*.216,4.033],[s*.13,4.04]],.59,.66);
  }
  plaque(F,marks,'street/RUE/DU POT D’OR',2.01,.188,3.61,1.19,.408);
  k.floodFn=null;
}

// Open court between the two mapped houses, Rue d'Amay 10 and 12.
// Wallonia's heritage inventory describes an 18th-century arched portal
// in the screen wall and a round stair turret inside the L-shaped house.
export function amay(k,ctx) {
  const x=2457.75,z=-145686.45;
  if(ctx.chunkOf(x,z)!==ctx.key) return;
  k.ground=ctx.terrain?.heightAt(x,z)??0;
  const F=new Frame(k,x,z,5.3,-2.7);
  k.floodFn=()=>.42;
  for (const s of [-1,1]) {
    box(F,2.145*s,2.1,-.23,1.76,5.1,.42,ashlar,K.stone);
    box(F,2.145*s,.2,-.18,1.76,.66,.55,blue,K.stone);
    box(F,1.36*s,1.27,.025,.32,2.97,.27,stone,K.stone);
    for(const y of [.18,2.47,2.62]) box(F,1.36*s,y,.13,.46,.146,.37,ashlar,K.stone);
    // Masonry over the curved opening. Its full 2.4 m width stays free.
    const h=i=>2.66+Math.sqrt(Math.max(0,1.44-(i*.15)**2));
    for(let i=0;i<8;i++) {
      k.set(ashlar,K.stone);
      F.slab([[s*i*.15,h(i)],[s*(i+1)*.15,h(i+1)],[s*(i+1)*.15,4.65],[s*i*.15,4.65]],-.44,-.045);
    }
    const a=2.22*s;
    box(F,a,2.045,.025,.67,1.1,.15,stone,K.stone);
    box(F,a,2.045,.117,.47,.86,.053,0x231e21);
    for(const t of [-.135,0,.135]) box(F,a+t,2.045,.171,.033,.85,.042,blue,K.metal);
    box(F,a,3.64,.35,.067,.067,.88,0x31272a);
    lamp(F,a,3.33,.75);
  }
  arch(F,1.2,2.66,.31,.23,15);
  box(F,0,4.56,-.1,6.1,.25,.68,stone,K.stone);
  box(F,0,4.79,-.12,6.24,.21,.89,slate,K.slate);
  plaque(F,ctx.marks,'street/RUE/D’AMAY',-2.27,.066,1.16,1.12,.4);
  // The cut corner at the back left of the mapped court is the stair turret.
  box(F,-.25,.047,-3.69,5.62,.121,6.99,0xa69985,K.stone);
  const T=F.sub(-2.04,-6.18);
  round(T,0,0,[[1.25,.04],[1.25,8.48]],0x954e37,14);
  for (const y of [3.8,6.46,8.44]) round(T,0,0,[[1.32,y],[1.32,y+.135]],stone,14);
  for(const y of [2.41,5.18,7.44]) {
    box(T,0,y,1.24,.61,1.34,.16,stone,K.stone);
    box(T,0,y,1.33,.42,1.09,.06,0x333237,K.metal,.2);
  }
  k.set(slate,K.slate);
  k.lathe(...T.xz(0,0),[[1.49,8.55],[1.12,9.12],[.08,11.59],[0,11.92]],14);
  k.floodFn=null;
}

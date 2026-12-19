import { Frame } from '../landmarksframe.js';
import { K, hash2 } from '../landmarkskit.js';
import { box, blade, lamp, plaque, pot, round } from './carre-kit.js';

// Only storefronts on the mapped pedestrian lanes. Names key off the Belgian
// extract. Historic venue names here need not reflect today's tenants.
const venues=new Map([
  ["L'escalier",['L’ESCALIER',0]],["L'aller Simple",['ALLER SIMPLE',1]],
  ["Mad Murphy's",['MURPHY’S',0]],['La Cour Saint-Jean',['LA COUR',2]],
  ['Le Zocco Chico',['ZOCCO',3]],['Le Spartacus',['SPARTACUS',4]],
  ["Les Sabots d'Hélène",['LES SABOTS',1]],['Frenz-tasty bar',['FRENZ',2]],
  ['Le Déluge',['DÉLUGE',2]],['Elmas',['ELMAS',4]],["L'Aquarelle",['AQUARELLE',3]],
  ['Géographic café',['GÉOGRAPHIC',4]],["L'Orange Givrée",['ORANGE',1]],
  ["L'Embuscade",['EMBUSCADE',0]],['Le saloon',['SALOON',3]],
  ["Piper's 2",['PIPER’S',1]],['Le Soleil',['SOLEIL',3]],
  ["Rock 'N Roses",['ROCK',4]],['Le Far West',['FAR WEST',3]],['Smile Café',['SMILE',2]],
  ['Café des Miracles',['MIRACLES',0]],["L'atelier bière",['ATELIER',3]],["Le Cuba'r",['CUBA’R',1]],
  ['A Coté',['A COTÉ',4]],['Le Jongleur des Saveurs',['JONGLEUR',0]],
  ['Chez Sylvano - Le Bergerue',['SYLVANO',1]],['Martine & Co',['MARTINE',2]],
  ['By Michèle',['MICHÈLE',3]],['Les cafés Meers',['MEERS',3]],
  ['Palais des Thés',['THÉS',0]],['La Parenthèse Liège',['PARENTHÈSE',1]],
  ['Benoit Nihant',['NIHANT',4]],['I Love Burger',['BURGER',1]],
  ['Scotch & Soda',['SCOTCH',2]],['Vincent Verlaine',['VERLAINE',3]],
]);
const lanes=new Map([
  ['La Cour Saint-Jean','RUE/SAINT-JEAN-EN-ÎLE'],
  ['Géographic café','RUE/DU POT D’OR'],
  ['Le Far West','RUE/DES CÉLESTINES'],
  ['Chez Sylvano - Le Bergerue','EN/BERGERUE'],
  ['Palais des Thés','RUE/SAINT-ADALBERT'],
]);
const lacquer=[0x205245,0x842f32,0x243b51,0x9e6137,0x4b2a34];

export function venueStyle(f) {
  if(!f.n || !(f._liege?.front>=0)) return null;
  const [x,z]=f.o[f._liege.front];
  if(x<2330||x>2538||z< -145852||z> -145650) return null;
  return venues.get(f.n);
}

export function storefront(F,f,marks,[title,tone]) {
  const k=F.k,i=f._liege.front;
  const [x,z]=f.o[(i+1)%f.o.length];
  const half=Math.hypot(x-F.ox,z-F.oz);
  if(half<1.82 || half>7) return;
  const seed=Math.floor(F.ox*10),c=lacquer[tone];
  const pub=f.u==='pub'||f.u==='bar';
  const sid=hash2(seed,0)>.5?1:-1;
  const street=lanes.get(f.n);
  const a=half-.22;
  const stone=seed%2?0xc2b7a3:0x9c988e;
  // Stone reveals, timber pilasters, bar windows and the lit transom.
  k.floodFn=()=>pub ? .49 : .28;
  for(const s of [-1,1]) {
    const u=s*a;
    box(F,u,1.12,.036,.34,3.55,.18,stone,K.stone);
    box(F,u,1.53,.143,.17,2.38,.092,c);
    for(const y of [.27,2.62]) box(F,u,y,.116,.37,.18,.28,stone,K.stone);
    if(half<2.04) continue;
    const w=half-1.33,m=s*(1.09+w/2);
    box(F,m,.04,.071,w,1.29,.17,c,K.slats);
    box(F,m,.72,.125,w+.065,.094,.27,0x513f33);
    if(pub) {
      // The publican's low shelf, panes divided with stained timber strips.
      box(F,m,2.33,.12,w,.088,.14,c);
      const n=Math.max(2,Math.floor(w/.63));
      for(let j=0;j<=n;j++) box(F,m+w*(j/n-.5),1.58,.118,.049,1.84,.077,c);
      box(F,m,2.48,.093,w,.176,.052,0xdf9b4c,K.wood,.34);
    }
  }
  blade(F,marks,sid*(a-.13),title,tone,4.19+.44*hash2(seed,3));
  if(street) plaque(F,marks,'street/'+street,-sid*(a-.77),.242,3.95,1.65,.54);
  if(pub) {
    box(F,-sid*a,2.9,.39,.066,.054,.79,0x231e21,K.metal);
    lamp(F,-sid*a,2.61,.724);
    if(half>=2.2) {
      const t=sid*(a-.48);
      box(F,t,1.568,.231,.747,.99,.081,0x755337);
      plaque(F,marks,'menu/BIÈRES',t,.305,1.568,.68,.921);
    }
  }
  // Rue d'Amay pinches down to less than a metre at the corner by Piper's.
  if(half>2.95 && hash2(seed,5)>.32 && f.n!=="Piper's 2") {
    const u=-sid*(a-.25);
    pot(F,u,.46,k.rel(...F.xz(u,.46)),.71,seed,6);
  }
  k.floodFn=null;
}

const alleys=new Set(['En Bergerue','Rue Saint-Jean-en-Île',"Rue du Pot d'Or",
  'Rue des Célestines',"Rue d'Amay"]);

// Match the street-facing wall of an unnamed house. Do not decorate the
// party walls, courtyards or the adjoining streets across the block.
export function laneWall(f,roads) {
  const i=f._liege?.front;
  if(!(i>=0) || f.n || f.u || f._liege.shop) return 0;
  const [x,z]=f.o[i], [a,b]=f.o[(i+1)%f.o.length];
  const length=Math.hypot(a-x,b-z);
  if(length<4 || length>12) return 0;
  for(const r of roads ?? []) {
    if(r.t!=='pedestrian' || !alleys.has(r.n)) continue;
    for(let j=1;j<r.p.length;j++) {
      const [m,n]=r.p[j-1], [c,d]=r.p[j];
      const dx=c-m,dz=d-n,L=Math.hypot(dx,dz);
      if(!L || Math.abs((x-a)*dx+(z-b)*dz)<.935*L*length) continue;
      const u=(x+a)/2-m, v=(z+b)/2-n;
      const s=(u*dx+v*dz)/L;
      if(s>=0 && s<L && Math.abs(u*dz-v*dx)<4.7*L) return length;
    }
  }
  return 0;
}

export function house(F,width) {
  const a=width/2-.155, seed=Math.round(F.oz*10);
  const stone=seed%2?0xa4a09a:0xc2b7a3, iron=0x343135;
  const h=3.03+.25*hash2(seed,1);
  box(F,0,h,.073,width-.05,.205,.216,stone,K.stone);
  box(F,0,h+.138,.115,width,.075,.285,iron,K.metal);
  for(const s of [-1,1]) {
    box(F,s*a,h/2-.1,.042,.255,h+.14,.147,stone,K.stone);
    box(F,s*a,.148,.096,.306,.54,.236,0x645f5c,K.stone);
    box(F,s*a,h-.172,.091,.31,.16,.245,stone,K.stone);
  }
  if(hash2(seed,7)>.49) {
    const u=(a-.085)*(seed%2?1:-1);
    box(F,u,3.015,.341,.074,.073,.74,iron,K.metal);
    lamp(F,u,2.728,.68);
  }
}

// Anchors sampled between opposite edges in the game map, in street order.
// The centre of each span owns it, including across chunk boundaries.
const spans=[
  [2362.55,-145673.92,2367.77,-145667.22],[2375.89,-145684.47,2381.09,-145677.78],
  [2389.11,-145695.16,2394.44,-145688.31],[2403.92,-145703.81,2407.44,-145699.28],
  [2416.09,-145715.85,2420.79,-145709.81],[2430.94,-145724.44,2434.26,-145720.19],
  [2444.4,-145734.84,2447.48,-145730.87],[2457.85,-145745.24,2460.9,-145741.31],
  [2474.82,-145761.79,2478.88,-145757.01],[2488.27,-145772.22,2492.39,-145767.38],
  [2515.23,-145793.32,2519.03,-145788.13],
  [2380.22,-145805.63,2377.65,-145803.51],[2391.32,-145792.76,2388.11,-145790.1],
  [2401.67,-145779.07,2398.22,-145776.58],[2411.54,-145765.23,2407.38,-145762.23],
  [2421.21,-145751.24,2417.63,-145748.66],[2430.57,-145736.86,2427.12,-145734.75],
  [2470.96,-145672.5,2466.93,-145669.97],[2479.89,-145658.03,2476.29,-145655.78],
  [2340.58,-145777.59,2337.29,-145775.08],[2350.89,-145764.07,2347.28,-145761.31],
  [2361.22,-145750.57,2357.2,-145747.5],[2371.33,-145736.9,2367.31,-145733.83],
  [2382.13,-145723.76,2377.38,-145720.13],[2392.96,-145710.64,2388.04,-145706.88],
  [2442.93,-145850.3,2438.68,-145846.41],[2454.27,-145837.63,2450.18,-145833.88],
  [2465.58,-145824.93,2461.63,-145821.32],[2477.19,-145812.52,2472.96,-145808.64],
  [2488.63,-145799.94,2484.47,-145796.13],[2500,-145787.3,2495.96,-145783.6],
];
export function lights(k,ctx) {
  for (const [x,z,a,b] of spans) {
    const cx=(x+a)/2,cz=(z+b)/2;
    if(ctx.chunkOf(cx,cz)!==ctx.key) continue;
    k.ground=ctx.terrain?.heightAt(cx,cz)??0;
    const F=new Frame(k,cx,cz,z-b,a-x);
    const length=Math.hypot(a-x,b-z);
    const y=i=>4.64+.57*((i-5)/5)**2;
    const p=(i,t)=>F.P((i/10-.5)*length,0,y(i)+t);
    k.set(0x1e1a18);
    for(let i=0;i<10;i++) for(const side of [-1,1]) {
      k.quad(p(i,0),p(i,.028),p(i+1,.028),p(i+1,0),side*F.nx,0,side*F.nz);
    }
    lamp(F,0,y(5)-.28,0);
    for(const i of [1,2,3,4,6,7,8,9]) {
      const t=y(i);
      round(F,(i/10-.5)*length,0,[[0,t-.126],[.048,t-.08],[.021,t]],0xffcf73,5,.95);
    }
  }
}

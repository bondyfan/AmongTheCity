// Rue Puits-en-Sock. Applied to the street wall only. It stays in the chunk
// when the generic building is swapped for a walkable shell at close range.
import { K, ringArea } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { rnd } from '../typologycells.js';
import { fittings, plate } from './atelier.js';

const iron=0x323539, zinc=0x686563, cream=0xede2c9;
const stone=[0xa39d91,0x8e8d88,0xb9b3a5,0xd4cbb8];
function canopy(F,w,y,col,striped) {
  const k=F.k,n=striped ? 11 : 1;
  for(let i=0;i<n;i++) {
    const a=-w+2*i*w/n,b=a+2*w/n;
    k.set(i%2 ? cream : col);
    const p=F.P(a,.16,y),q=F.P(b,.16,y),s=F.P(a,1.08,y-.27),t=F.P(b,1.08,y-.27);
    k.quad(p,q,t,s,0,1,0);
    k.quad(p,q,t,s,0,-1,0);
    F.face('f',a,b,0,1.08,y-.42,y-.27);
  }
  k.set(iron);
  for(const u of [-w,w])k.tri(F.P(u,.16,y),F.P(u,1.08,y-.27),F.P(u,.16,y-.27),Math.sign(u)*F.ux,0,Math.sign(u)*F.uz);
}

function blade(F,marks,w,h,brand,pharmacy) {
  const B=fittings(F);
  const x=w-.36;
  B(x-.036,x+.036,.025,1.26,h+.38,h+.45,iron);
  if(pharmacy) {
    for(const [a,b] of [[.64,.94],[.32,1.26]]) {
      const dh=a===.64?.46:.15;
      B(x-.09,x+.09,a,b,h-dh,h+dh,0x39c569,K.metal,false,.26);
    }
    return;
  }
  B(x-.09,x+.09,.23,1.26,h-.35,h+.37,iron);
  for(const side of [-1,1]) {
    const G=F.sub(x,.745,h,side*Math.PI/2);
    plate(G,marks,brand.label,0,.108,0,.98,.52,brand.sign,brand.trim);
  }
}

// Low displays in the side panes only. Even the narrowest storefront
// keeps its two-metre centre clear when the walkable shell replaces it.
function display(F,marks,w,seed,brand) {
  const side=rnd(seed,363)<.5 ? -1 : 1;
  const centre=side*(w+ .78)*.5, width=Math.min(1.75,w-1.39);
  const food=/CAFÉ|FRITERIE|BRASSERIE|TAVERNE|SALON DE THÉ|TRAITEUR|SNACK/.test(brand.label);
  const bread=/PAIN|PÂTISS|BOULANG|FOURNIL/.test(brand.label);
  const retail=/MODE|CHAUSSURES|TÉLÉPHONIE|ART & CADRES|COIFFURE|OPTICIEN/.test(brand.label);
  if(food || bread || retail){
    const label=bread?'pain':food?'cafe':'vitrine';
    const size=Math.min(.76,width);
    plate(F,marks,'@lg/'+label,centre,.14,1.44,size,size*1.35,iron);
    return;
  }
  const k=F.k,B=fittings(F);
  const green=/FLEUR/.test(brand.label);
  const color=green?[0x3c6038,0x628357,0xd38787,0xaaa56d]:[0xad5335,0xdba14c,0x6a8c94,0x9b3733];
  const a=centre-width*.5,b=centre+width*.5;
  for(let i=0;i<2;i++){
    const y=.53+.43*i;
    B(a,b,.017,.155,y-.054,y,cream,K.wood);
    for(let j=0;j<5;j++){
      const u=a+width*(j+.5)/5,half=width*.077;
      k.set(color[(i+j+seed)&3],K.wood);
      F.face('f',u-half,u+half,.02,.128,y,y+.13+rnd(seed,370+i*5+j)*.23);
    }
  }
}

// The carved stone spandrels at no. 29 sit below three windows and above
// three shallow arches. Keep the existing doorway open underneath.
function cartouches(F,w,h) {
  const k=F.k,B=fittings(F);
  for(const i of [-1,0,1]) {
    const u=i*w*2/3,a=w/3-.055;
    B(u-a,u+a,.01,.17,h+.05,h+.62,0xa9a594,K.stone);
    k.set(0xd0c8b3,K.stone);
    for(const s of [-1,1]) for(let j=1;j<=4;j++){
      const v=u+s*j*a*.18;
      F.slab([[u,h+.13],[v,h+.31+j*.053],[v+s*.08,h+.26+j*.046]],.17,.23);
    }
    B(u-.086,u+.086,.04,.22,h-.34,h+.05,stone[0],K.stone);
    k.set(stone[1],K.stone);
    F.slab([[u-a,h-.41],[u,h-.17],[u+a,h-.41],[u+a,h-.02],[u-a,h-.02]],.01,.19);
  }
}

export const PUITS_DETAIL={
  build(k,f,l,ctx) {
    const i=f._liege.front;
    if(i<0||f._pw?.[i])return;
    const [x,z]=f.o[i],[a,b]=f.o[(i+1)%f.o.length],w=Math.hypot(a-x,b-z)/2;
    if(w<1.38 || w>10)return;
    const s=Math.sign(ringArea(f.o));
    const F=new Frame(k,(a+x)/2,(b+z)/2,s*(b-z),s*(x-a)),B=fittings(F);
    const {brand,marks,sp}=ctx;
    const seed=f._id,h=sp.sH,y=sp.storeys*h;
    const col=stone[Math.floor(rnd(seed,337)*stone.length)];
    const clean=f._liege.cleaner;
    const historic=Math.hypot(F.ox-3394.85,F.oz+145634.8)<.5;
    const tall=clean||historic||rnd(seed,334)<.35;
    // Joint between adjoining houses, gutter, ledge and overhanging cornice.
    B(-w+.035,-w+.119,.035,.15,-.12,y+.03,zinc);
    B(-w,w,.02,.22,y-.13,y+.015,col,K.stone);
    B(-w,w,.08,.28,y-.022,y+.101,iron);
    if(tall) {
      for(const u of [-w+.15,w-.15])B(u-.103,u+.103,.01,.14,h,y-.12,col,K.stone);
      for(let j=1;j<sp.storeys;j++){
        const sill=j*h+h*.20;
        B(-w,w,.015,.15,sill-.13,sill,col,K.stone);
        if(historic||clean)B(-w,w,.01,.13,j*h+.8*h,j*h+.8*h+.16,col,K.stone);
      }
    }
    if(historic) cartouches(F,w,h);
    if(!brand || w<1.64 || sp.storeys<2)return;
    const tint=brand.sign;
    // Two jambs, the transom and the shop window's low tiled plinth. The
    // middle two metres are clear for the generated entrance on either LOD.
    for(const side of [-1,1]){
      const u=side*(w-.2);
      B(u-.115,u+.115,.02,.21,-.19,h-.46,tint,K.wood);
      if(w>2.05) B(side<0?-w+.22:1.04,side<0?-1.04:w-.22,.02,.17,-.17,.39,tint,K.wood);
    }
    B(-w+.08,w-.08,0,.33,h+.1,h+.19,iron);
    if(clean){
      B(-w+.18,w-.18,.16,.41,h-.87,h+.22,tint);
      plate(F,marks,'@lg/blanchisserie',0,.438,h-.322,2*w-.43,1.05,0xb1332b);
      return;
    }
    if(w>2.18 && rnd(seed,364)<.79) display(F,marks,w,seed,brand);
    const pharmacy=f.u==='pharmacy'||f.n==='Multipharma';
    if(pharmacy || rnd(seed,336)<.32) blade(F,marks,w,h+.7,brand,pharmacy);
    if(h>3 && rnd(seed,341)<.26) canopy(F,Math.min(w-.2,4.2),h-.51,tint,rnd(seed,342)<.49);
  },
};

// Hanging iron stars and curved light ropes above the carriageway, as seen
// from no. 29 towards Roture. One continuous span belongs to its centre cell.
function span(F) {
  const k=F.k;
  function stroke(u,v,x,y,width,glow) {
    const d=width/Math.hypot(u-x,v-y),du=(v-y)*d,dv=(x-u)*d;
    k.set(glow?0xb7a170:0x403f3c,K.metal); k.gl=glow;
    const a=F.P(u-du,0,v-dv),b=F.P(x-du,0,y-dv),c=F.P(x+du,0,y+dv),e=F.P(u+du,0,v+dv);
    k.quad(a,b,c,e,F.nx,0,F.nz);
    k.quad(a,b,c,e,-F.nx,0,-F.nz);
  }
  stroke(-8,7.44,8,7.44,.016,0);
  stroke(-3,6.14,3,6.14,.017,0);
  for(const s of [-1,1]) {
    stroke(s*3,6.14,s*3,7.44,.017,0);
    for(let i=0;i<3;i++){
      const point=j=>{
        const angle=j*Math.PI/5,r=j%2?.13:.29;
        return [s*(2.68-.71*i)+r*Math.sin(angle),6.49+r*Math.cos(angle)];
      };
      for(let j=0;j<10;j++)stroke(...point(j),...point(j+1),.019,.8);
    }
    for(const a of [-.35,.35]) {
      const curve=i=>[s*(a+i*.17),6.18+4.47*(i/12)*(1-i/12)];
      for(let j=0;j<12;j++)stroke(...curve(j),...curve(j+1),.016,.61);
    }
  }
}

export const GARLANDS={
  id:'puits-guirlandes',region:'liege',box:[3336,-145696,3640,-145390],
  build(k,ctx) {
    for(const [x,z,dx,dz] of [[3353,-145675,25,32],[3391,-145633,23,24],[3439,-145582,55,57],
      [3493,-145527,1,1],[3548,-145470,45,48],[3599,-145423,51,43]]) {
      if(ctx.chunkOf(x,z)!==ctx.key)continue;
      k.ground=ctx.terrain?.heightAt(x,z)??65;
      span(new Frame(k,x,z,dx,dz));
    }
  }
};

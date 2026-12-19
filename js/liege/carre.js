import { Frame } from '../landmarksframe.js';
import { ringArea } from '../landmarkskit.js';
import { groundFor } from '../terrain.js';
import { venueStyle, storefront, laneWall, house, lights } from './carre-rues.js';
import { amay, potDor } from './carre-patrimoine.js';
import { tamEdge, isPotDor } from './carre-site.js';
import { tamTam } from './carre-tam.js';

// Keep the original buildings, doors, interiors, shared walls and roof. The
// frontage stays with the footprint's owning chunk even at the near-shell swap.
export function frontage(k,f,i) {
  const [x,z]=f.o[i], [a,b]=f.o[(i+1)%f.o.length];
  const s=Math.sign(ringArea(f.o));
  return new Frame(k,(x+a)/2,(z+b)/2,s*(b-z),s*(x-a));
}

function streets(k,ctx) {
  for (const f of ctx.buildings ?? []) {
    if (f._home!==ctx.key || !f.o?.length) continue;
    const edge=tamEdge(f), style=venueStyle(f);
    const gold=isPotDor(f);
    const width=laneWall(f,ctx.roads);
    if(edge<0 && !style && !gold && !width) continue;
    k.ground=groundFor(f,ctx.terrain);
    if(edge>=0) tamTam(frontage(k,f,edge),ctx.marks);
    else if(gold) potDor(frontage(k,f,1),ctx.marks);
    else if(width) house(frontage(k,f,f._liege.front),width);
    else storefront(frontage(k,f,f._liege.front),f,ctx.marks,style);
  }
  amay(k,ctx);
  lights(k,ctx);
}

export const CARRE = [
  {id:'le-carre',region:'liege',box:[2325,-145865,2540,-145630],build:streets},
];

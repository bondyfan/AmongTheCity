import { rink } from './rink.js';
import { parking } from './parking.js';
import { surface } from './surface.js';
import { plaza } from './plaza.js';
import { yard } from './yard.js';

export { clear, replace, approachSolids } from './plan.js';
export const neighbours = [...rink, parking];
export const forecourt = {
  id:'pardubice-arena-grounds',box:[901,-1003,1149,-817],reach:44,
  build(k,ctx) {
    const s=surface(k,ctx);
    if(ctx.cx<=8 && ctx.cz>=-9) plaza(s);
    if(ctx.cx>=8) yard(s,ctx.marks);
  },
};

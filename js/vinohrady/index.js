import { churchSolids } from './plan.js';
import { ludmila } from './basilica.js';
import { national, playhouse, theatreSolids, townHall } from './civic.js';
import { park } from './park.js';

const region='praha';
export const VINOHRADY = [
  {id:'vinohrady-ludmila',region,at:[-94499.81,-4867.58],r:3,area:1621,tol:.1,
    kind:'church',name:'svatá Ludmila',top:22.9,build:ludmila,solids:churchSolids},
  {id:'vinohrady-severni-vez',region,at:[-94523.94,-4870.48],r:1.55,area:36.43,tol:.14,hide:true},
  {id:'vinohrady-jizni-vez',region,at:[-94520.07,-4853.79],r:1.55,area:35.68,tol:.14,hide:true},
  {id:'vinohrady-divadlo',region,at:[-94503.72,-4963.49],r:3,area:2234,tol:.1,
    name:'Divadlo na Vinohradech',top:19,build:playhouse,solids:theatreSolids},
  {id:'vinohrady-narodni-dum',region,at:[-94419.41,-4884.73],r:3,area:2238,tol:.1,
    name:'Národní dům na Vinohradech',top:18.7,build:national},
  {id:'vinohrady-radnice',region,at:[-94672.55,-4830.46],r:3,area:1946,tol:.1,
    name:'Úřad městské části Praha 2',top:23.48,build:townHall},
];
export const MIRU_PARK = {id:'vinohrady-sady',region,box:[-94617,-4899,-94522,-4813],build:park};
export {cleared, replaced} from './plan.js';

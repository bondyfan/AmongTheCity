// Brno, náměstí Svobody. Standalone work belongs to the home cell of
// the house, the centre of each monument or the individual paving strip.
import { facades, north } from './fronts.js';
import { church, churchSolids } from './jakub.js';
import { monuments, squareSolids, replaced } from './square.js';
import { paving } from './paving.js';

const region='brno-centrum';
export const CENTRE = [
  { id:'brno-svoboda-sever',region,at:[61064,92987.7],area:1414,r:1.6,tol:.06,
    top:21.65,reach:92,wordmarks:true,build:north,solids:squareSolids },
  { id:'brno-jakub',region,at:[61066.84,92888.66],area:1710,r:3,tol:.1,
    top:20.8,reach:10,build:church,solids:churchSolids },
];
export const SQUARE = [
  {id:'brno-svoboda-domy',region,box:[60960,92960,61160,93196],build:facades},
  {id:'brno-svoboda-sochy',region,box:[61004,93036,61081,93091],build:monuments},
  {id:'brno-svoboda-zula',region,box:[60980,93007,61116,93180],build:paving},
];
export {replaced};

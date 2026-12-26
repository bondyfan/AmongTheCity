import { point,rectangle } from './plan.js';
import { buildHall,hallSolids } from './hall.js';
import { buildFanta,fantaSolids } from './fanta.js';
import { buildShed,shedSolids } from './shed.js';
import { distantFanta,distantHall,distantShed } from './distant.js';

const select=(key,x,z,area,kind='train_station')=>({
  id:'praha-hln-'+key,region:'praha',at:[x,z],area,r:1.55,tol:.08,kind
});
const hide=(...args)=>({...select(...args),hide:true,lifted:true});
export const stationModels=[
  {...select('fanta',-94631.55,-5723.34,5128.08),top:24.2,reach:10,build:buildFanta,solids:fantaSolids,shellModel:{build:distantFanta}},
  {...select('hala',-94696.63,-5755.19,12867.48),top:8.3,reach:18,build:buildHall,solids:hallSolids,shellModel:{build:distantHall},
    paving:[{layer:'ground',ring:rectangle(-65,78,88,112)}]},
  {...select('klenby',-94593.24,-5713.71,8303.47),lifted:true,top:18,reach:86,build:buildShed,solids:shedSolids,shellModel:{build:distantShed}},
  hide('druha-lod',-94561.95,-5697.65,7732.2),
  hide('prvni',-94614.41,-5721.58,1963.52,'roof'),
  hide('pod-magistralou',-94648.75,-5733.24,2319.09,'transportation'),
  hide('schody-s',-94728.56,-5808.94,29.12,'staircase'),
  hide('schody-j',-94758.84,-5743.85,25.49,'staircase'),
  hide('vetrani-a',-94718.44,-5754.86,19.12,'service'),
  hide('vetrani-b',-94710.5,-5772.02,19.16,'service'),
  hide('vetrani-c',-94687.73,-5740.67,22.34,'yes'),
  hide('vetrani-d',-94680.2,-5757.1,27.92,'service')
];
export const forecourtClear=[[...point(-65,100),...point(77,100),13.5]];

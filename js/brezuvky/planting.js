import { TREE_TAXA } from '../tiledata.js';
import { X,Z,worldXZ } from './site.js';

// Use the same species, shadow map, LODs and trunk collision as the surrounding hill.
const taxa=Object.fromEntries(TREE_TAXA.flatMap((t,i)=>t?[[t.id,i]]:[]));
const beds=[];
function tree(x,z,th,tc,genus='thuja') {
  const [wx,wz]=worldXZ(x,z);
  beds.push({x:wx,z:wz,th,tc,tx:taxa[genus],seed:81438+beds.length*311,park:true,bush:!genus,h:th});
}
for(const [x,z,height,span,t] of [
  [-4,-15.8,11,5.6,'pinus'],[-2,-21,8.4,3.8,'picea'],[-4.8,-28,9,3.5,'picea'],
  [-4.3,-38,10.6,4.7,'betula'],[-3.4,-45,12,5,'acer'],[1,-58,11,5,'pinus'],
  [15.32,11.7,3.8,1.8],[16.4,11.82,2.1,1.4],[29.56,13.4,5.4,2.3,'picea'],
  [32,16.3,12.41,6,'pinus'],[37,14,9,5,'betula'],[39,17.1,13,5.7,'picea'],
  [31,-9.6,6,2.3],[37.7,-5,7.83,3.8,'prunus'],[38,-9.5,9,3.6,'picea'],
  [55.9,14.4,11,4.5,'picea'],[57.1,8,12,5,'acer'],[56,3,7,3],[57,-6,9,3.6],
  [52,-15.6,10,5,'pinus'],[46,-16.2,8,4,'picea'],[39,-15.4,9,4,'pinus'],
  [-12.66,1.86,5.8,2.8],[-12.41,-3.48,4.37,2.19],[-10.6,-10,5.45,2.5],
  [-11,18.12,8.7,4.1,'picea'],[-14.6,16,7,3.74,'betula'],[3.6,17.61,8.27,3.8,'picea'],
]) tree(x,z,height,span,t);
for(const [x,z,dx,dz,n,height] of [
  [-13.48,-10.65,.25,.72,3,2],[-11.87,-10.36,.71,0,4,2.4],
  [-13.38,-4.95,.11,1.22,7,2.14],[-10.53,-4.76,0,1.29,7,2.59],
  [-11,13.38,1.01,0,18,1.25],[7.95,12.92,1.04,-.21,6,1.15],
  [6.8,19.5,.87,.014,28,.79],[8.49,14.4,-.14,.91,5,.87],
  [37.52,-2.49,.69,.23,3,.65],[9,-14.13,.91,0,13,.83],
  [-5.62,-26,.08,-1.23,17,.78]
]) for(let i=0;i<n;i++)tree(x+dx*i,z+dz*i,height*(1+.18*Math.sin(i*37+x)),0,null);

export function hotelTrees(trees,x0,z0,x1,z1) {
  if (x0>X+80 || x1<X-50 || z0>Z+30 || z1<Z-75) return;
  for(const t of beds) if(t.x>=x0 && t.x<x1 && t.z>=z0 && t.z<z1) trees.push({...t});
}

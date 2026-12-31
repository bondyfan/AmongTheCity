import { TREE_TAXA } from '../tiledata.js';
import { SITE, GATE, atSite, clearForCircuit } from './course.js';

// Windbreaks and small groves, leaving wide openings onto the surrounding
// farmland. Hand the planting list to the city's tree renderer and colliders.
let beds;
function plant() {
  const trees=[];
  const species=['betula','acer','pinus','prunus'].map(id=>TREE_TAXA.findIndex(t=>t?.id===id));
  let seed=1821;
  const rnd=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  for(const [x,z,n,sx,sz] of [
    [-231,-156,15,66,21],[59,-175,13,35,27],[255,-172,10,39,23],
    [-259,-33,17,94,19],[15,135,15,44,31],[320,109,8,18,26],
    [468,-30,10,9,80],[215,302,12,76,15],[-238,266,10,50,21],
    [-296,-306,11,45,17],[53,-309,19,88,17],[-458,-28,9,12,55],
  ]) for(let i=0;i<n;i++) {
    const a=SITE.x+x+(rnd()*2-1)*sx,b=SITE.z+z+(rnd()*2-1)*sz;
    if(Math.abs(a-SITE.x-GATE)<25 && b<SITE.z-225 || clearForCircuit(a,b,9) ||
      trees.some(t=>(t.x-a)**2+(t.z-b)**2<45))continue;
    const th=6+10*rnd(),tc=th*(.32+.25*rnd());
    trees.push({x:a,z:b,th,tc,h:th,tx:species[Math.floor(rnd()*species.length)],seed,park:true});
  }
  return trees;
}

export function circuitTrees(trees,x0,z0,x1,z1) {
  if(!atSite((x0+x1)/2,(z0+z1)/2,100))return;
  for(const t of beds??=plant()) if(t.x>=x0 && t.x<x1 && t.z>=z0 && t.z<z1)trees.push({...t});
}

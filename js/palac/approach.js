import { hall } from './gallery.js';
import { levelName } from './plan.js';
import { Solids } from './physics.js';
import { fashionSheet } from './fashion/printing.js';
import { sheet } from './retail/atlas.js';

const levels=[0,1,2,-1];

// The shell stays live until all four floors can be published together.
// Copy the buckets, not their contents. Gates, repairs and damage must
// continue to refer to the same objects while the car approaches.
function extend(cells) {
  const copy=new Map();
  for(const [key,row] of cells)copy.set(key,row.slice());
  return copy;
}

function build(k,level) {
  hall(k,level);
  const group=k.flush(levelName(level),level);
  group.visible=false;
  return {level,group};
}

export class Approach {
  floors=[];
  uploads=[];
  constructor(k) {
    const cells=extend(k.solids.cells);
    k.solids=new Solids();
    k.solids.cells=cells;
    const lights=k.lighting.fixtures;
    lights.stagedCells=extend(lights.cells);
  }

  advance(k,d) {
    // At most one job per update. Keep the two 2048 px prints separate
    // from construction and from the first draw of the shopping arcade.
    const n=this.floors.length;
    this.busy=false;
    if(n<levels.length && d<275-5*n){
      const floor=build(k,levels[n]);
      this.floors.push(floor);
      if(floor.level>=0)for(const mesh of floor.group.children){
        const g=mesh.geometry;
        if(!mesh.isInstancedMesh && g?.attributes.position.count>=4096)this.uploads.push(g);
      }
    }else if(d<255 && !k.materials.retail){
      sheet(k);
      this.uploads.push(k.materials.retail.map);
    }else if(d<251 && !k.materials.fashionPrint){
      fashionSheet(k);
      this.uploads.push(k.materials.fashionPrint.map);
    }else return;
    this.busy=true;
  }
}

export function openFloors(k,solid,approach) {
  const floors=approach?.floors??[];
  // A direct arrival or a very fast approach always finishes immediately.
  for(let i=floors.length;i<levels.length;i++)floors.push(build(k,levels[i]));
  if(approach){
    solid.cells=k.solids.cells;
    k.solids=solid;
    const lights=k.lighting.fixtures;
    lights.cells=lights.stagedCells;
    lights.stagedCells=null;
  }
  return floors;
}

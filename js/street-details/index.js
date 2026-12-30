import { roll } from './kit.js';
import { litter } from './litter.js';
import { attached } from './objects.js';
import { chalkSun } from './pavement.js';
import { fillBin } from '../street-bin-contents.js';

// The ground checks below reject roughly half of the litter candidates.
const chances={recycling:.56,bin:.17,bench:.115,bikerack:.24,picnic:.19,
  cabinet:.205,memorial:.145,cross:.095,shelter:.235};

// Select only after the parent has survived the game's landmark and
// placement checks. Do not retain references beyond this chunk build.
export function collect(queue,f,x,y,z,h,rnd,model,seat=.45,half=1) {
  const chance=chances[f.k];
  if(!chance || (f.k==='cabinet' && !model)) return;
  const score=roll(f.k,x,z);
  if(score>=chance) return;
  queue.push({f,x,y,z,h,rnd,score,seat,half,bin:f.k==='bin'?model:null,
    row:f.k==='recycling'?model:null,cabinet:f.k==='cabinet'?model:null});
}

export function finish(queue,ctx,key) {
  const placed=[];
  // A station wins over a nearby bin. Dense ranks of seats or cabinets
  // don't get a run of identical details, even across a tile rebuild.
  queue.sort((a,b)=>Number(!!b.row)-Number(!!a.row)||a.score-b.score||a.x-b.x||a.z-b.z);
  for(const site of queue) {
    const {x,z,f}=site;
    if(placed.some(p=>(p.x-x)**2+(p.z-z)**2<9)) continue;
    const kind=f.k==='bin'||f.k==='recycling' ? litter(site,ctx) : attached(site,ctx);
    // Even when the pavement vetoes the loose item, the contents use one
    // site in the same spacing and chunk budget as the other details.
    if(site.bin) fillBin(site,ctx);
    if(kind || site.bin) placed.push(site);
    if(placed.length===9) break;
  }
  chalkSun(ctx,key);
}

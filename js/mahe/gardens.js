// Understorey and settlement planting, generated per streamed cell.
// The same street envelope is used for polygon forests and canopy samples.
import { roadClear } from './edges.js';
import { pointInPolygon } from '../geo.js';
import { wallDistance } from '../tree-clearance.js';
import { drum } from '../propkit.js';

export function islandTree(t, ground, roads, pads, paved) {
  const {x,z} = t;
  if (ground && ground.heightAt(x,z) < (t.coastal ? .32 : .73)) return false;
  if (Math.hypot(x-257.2,z+99651.4)<14 || pads(x,z)) return false;
  if (!roadClear(roads,x,z,t.bush ? 1.7 : 2.45)) return false;
  return !paved.some(f=>f.o && pointInPolygon(x,z,f.o));
}

// Ribbed banana blades or a splayed rosette of strap leaves. Each half
// has its own sun angle and the rippled tips fall under their own weight.
function rosette(sink,x,y,z,h,seed,broad) {
  const rise = broad ? .55 : .13, n = broad ? 7 : 10;
  if (broad) drum(sink,x,z,y-.24,y+h*rise,h*.055,h*.032,5,.23,.26,.061);
  for (let i=0; i<n; i++) {
    const a=seed*6.28+i*2.4, dx=Math.sin(a), dz=Math.cos(a);
    const k=i/n, span=h*(.25+.41*k), up=h*(.67-.32*k);
    const w=h*(broad ? .103 : .036), c=.6+.35*Math.sin(91*a);
    const root=[x,y+h*rise-.08,z];
    const spine=[x+dx*span*.54,y+h*rise+up*.82,z+dz*span*.54];
    const tip=[x+dx*span,y+h*rise+up*(1-1.21*k),z+dz*span];
    for (const side of [-1,1]) {
      const rim=[spine[0]+dz*w*side,spine[1]-w*.47,spine[2]-dx*w*side];
      const light=c*(side>0 ? .8 : 1);
      const col=[light*(broad?.12:.165),light*(broad?.38:.31),light*.044];
      sink.triFacing(...root,...spine,...rim,0,1,0,...col);
      sink.triFacing(...rim,...spine,...tip,0,1,0,...col);
      sink.triFacing(...root,...spine,...rim,0,-1,0,...col);
      sink.triFacing(...rim,...spine,...tip,0,-1,0,...col);
    }
  }
}

export function islandPlants(sink,trees,ground,roads,houses,cell,rand,pads) {
  if (!ground || !trees.length || !cell.roads.length) return;
  const mark = sink.mark();
  for (let i=0, n=0; i<trees.length && n<78; i++) {
    const t=trees[i], seed=t.seed || i+1, v=rand(seed,61);
    if (t.bush || v>.83) continue;
    const a=rand(seed,62)*6.283, x=t.x+2*Math.cos(a), z=t.z+2*Math.sin(a);
    if (roadClear(roads,x,z,17) || !roadClear(roads,x,z,2.1) ||
        pads(x,z) || wallDistance(houses,x,z,3)<3) continue;
    if (cell.paved.some(f=>f.o && pointInPolygon(x,z,f.o))) continue;
    const y=ground.heightAt(x,z);
    if (y<.85 || Math.abs(y-ground.heightAt(t.x,t.z))>1.8) continue;
    const broad=y>2 && y<460 && v<.28;
    rosette(sink,x,y-.085,z,(broad ? 2.3 : 1.35)*(.67+rand(seed,63)),v,broad);
    n++;
  }
  sink.fixFrom(mark);
}

// Coconut groves grow behind the tide line. The height raster misses many
// individual crowns on narrow beaches, especially beside coastal roads.
export function shoreGrove(out,x0,z0,size,terrain,cell,seedOf,rand) {
  if (!terrain || cell.roads.some(r=>r.t==='runway' || r.t==='taxiway') ||
      cell.paved.some(f=>f.t==='apron')) return;
  const mid = size / 2;
  if (terrain.heightAt(x0+mid,z0+mid)>50) return;
  const n = Math.round(size/7.5), step=size/n;
  for (let i=0;i<n;i++) for(let j=0;j<n;j++) {
    const seed=seedOf(0x9c27,x0+i,z0+j);
    if (rand(seed,4)>.55) continue;
    const x=x0+(i+.24+.52*rand(seed,2))*step, z=z0+(j+.24+.52*rand(seed,3))*step;
    const y=terrain.heightAt(x,z);
    if (y<.38 || y>4.65) continue;
    if (terrain.heightAt(x+25,z)>.06 && terrain.heightAt(x-25,z)>.06 &&
        terrain.heightAt(x,z+25)>.06 && terrain.heightAt(x,z-25)>.06) continue;
    if (out.some(t=>(t.x-x)**2+(t.z-z)**2<18)) continue;
    out.push({x,z,seed,forest:true,wild:true,coastal:true,h:Math.round(7+rand(seed,13)*10)});
  }
}

// Plant the small unpaved front gardens that are below the canopy grid's
// resolution. Exclude the airport, industrial lots and the monument itself.
export function gardenTrees(out,x0,z0,size,terrain,cell,seedOf,rand) {
  if (!terrain || !cell.buildings.length || !cell.roads.length ||
      cell.roads.some(r=>r.t==='runway'||r.t==='taxiway') ||
      cell.paved.some(f=>f.t==='apron')) return;
  const homes=cell.buildings.filter(f=>f.o && !['industrial','warehouse','hangar'].includes(f.t));
  if(!homes.length) return;
  for(let i=0;i<10;i++) for(let j=0;j<10;j++) {
    const seed=seedOf(0x71dd,x0+i,z0+j);
    if(rand(seed,1)>.69) continue;
    const x=x0+(i+.16+.68*rand(seed,2))*size/10, z=z0+(j+.16+.68*rand(seed,3))*size/10;
    if (out.some(t=>(t.x-x)**2+(t.z-z)**2<32)) continue;
    const y=terrain.heightAt(x,z);
    if(y<1.6 || y>180 || wallDistance(homes,x,z,19)>=19 ||
      roadClear(cell.roads,x,z,15) || !roadClear(cell.roads,x,z,3.8)) continue;
    if(cell.water.some(f=>f.o && pointInPolygon(x,z,f.o))) continue;
    const palm = y<55 && rand(seed,5)<.63;
    out.push({x,z,seed,wild:true,coastal:palm,h:Math.round(6+rand(seed,6)*5)+(palm ? 0 : .25)});
  }
}

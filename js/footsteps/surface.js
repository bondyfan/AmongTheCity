import { CHUNK } from '../config.js';
import { pointInPolygon } from '../geo.js';
import { SURF } from '../surfaces.js';
import { GroundContact, smooth } from '../ground-contact.js';
import { snowCover } from '../snow-contact.js';
import { basin, filmDepth, hasPuddles } from '../puddles.js';
import { drawdown, poolDepth } from '../rain-pools.js';
import { weatherField } from '../weather-material.js';
import { trackedLayer } from '../forest-track.js';
import { isConifer, SP, tagSpecies } from '../treeshapes.js';
import { brookAt } from '../water/brook.js';

function contains(area,x,z) {
  const b = area._sbb;
  if (b && (x<b[0] || x>b[2] || z<b[1] || z>b[3])) return false;
  return area.o && pointInPolygon(x,z,area.o) && !area.i?.some(h => pointInPolygon(x,z,h));
}

// Read the species tag in the streamed crown batch, independent of near
// tree LOD. Weight the patch under the boot more than the surrounding stand.
function evergreen(world,x,z) {
  let total=0, needles=0;
  for (let i=Math.floor((x-6)/CHUNK); i<=Math.floor((x+6)/CHUNK); i++)
    for (let j=Math.floor((z-6)/CHUNK); j<=Math.floor((z+6)/CHUNK); j++) {
      const group=world.built?.get(i+','+j);
      if (!group) continue;
      const tree=group.children.find(m=>m.isInstancedMesh && m.material===world.mats.crown && m.instanceColor);
      if (!tree) continue;
      const a=tree.instanceMatrix.array, col=tree.instanceColor.array;
      const factor=col instanceof Float32Array ? 255 : 1;
      const u=x-group.position.x, v=z-group.position.z;
      for (let k=0; k<tree.count; k++) {
        const d2=(a[16*k+12]-u)**2+(a[16*k+14]-v)**2;
        if (d2>=36) continue;
        const sp=tagSpecies(Math.round(col[k*3]*factor),Math.round(col[k*3+2]*factor));
        if (sp===SP.SHRUB) continue;
        const w=(36-d2)/(2+d2);
        total+=w;
        if (isConifer(sp)) needles+=w;
      }
    }
  return total>0 && needles>total*.62;
}

// The two broad moss layers in woodlandFloor / forestBed. Use their
// float lattice and 4.8 km wrap, without a GPU readback per footfall.
const f=Math.fround, fract=v=>v-Math.floor(v);
function hash(x,z) {
  const a=fract(f((x&4095)*f(.1031))), b=fract(f((z&4095)*f(.1031)));
  const t=f(f(a*f(b+f(33.33)))+f(b*f(a+f(33.33)))+f(a*f(a+f(33.33))));
  return fract(f(f(f(a+t)+f(b+t))*f(a+t)));
}

function noise(x,z) {
  const i=Math.floor(x), j=Math.floor(z);
  const u=smooth(0,1,x-i), v=smooth(0,1,z-j);
  return (1-v)*((1-u)*hash(i,j)+u*hash(i+1,j))+v*((1-u)*hash(i,j+1)+u*hash(i+1,j+1));
}

function woodland(world,x,z,climate) {
  const cover=weatherField(x/24,z/24);
  const canopy=world.canopy?.heightAt(x,z);
  if (climate.wet>.62 && cover>.57) return 'mud';
  if (cover < .26-.1*climate.autumn || canopy===0 && cover<.4) return 'earth';
  const u=x-4800*Math.floor(x/4800), v=z-4800*Math.floor(z/4800);
  // Average the texture's fine leaf flecks over a shoe contact patch.
  const moss=.45*noise(u*.53+18,v*.53+18)+.31*noise(u*1.17,v*1.17)+.24*.31;
  if (moss>.58+.065*climate.autumn || evergreen(world,x,z)) return 'needles';
  return 'leaves';
}

function land(world,cell,key,p,climate) {
  const {x,z,id}=p;
  const soil=climate.wet>.56 ? 'mud' : 'earth';
  if (id===SURF.gravel || id===SURF.ballast) return 'gravel';
  if (id>=SURF.asphalt || id==null) return 'hard';
  if (id===SURF.dirt || id===SURF.farm) {
    // Grassy centre between the wheel ruts of a surveyed grass track.
    if (trackedLayer(p.v) && Math.floor((-p.v-.02)*25)===1 && Math.abs(p.u)<.33) return 'grass';
    return soil;
  }
  const mask=world.forest?.cells.get(key)?.wood;
  const i=Math.floor(x)-Math.floor(x/CHUNK)*CHUNK, j=Math.floor(z)-Math.floor(z/CHUNK)*CHUNK;
  const litter=mask?.[j*CHUNK+i];
  if (litter) return woodland(world,x,z,climate);
  if (id===SURF.meadow || id===SURF.grass) return 'grass';
  if (id===SURF.forest) return mask ? soil : woodland(world,x,z,climate);

  // Photographic ground has no material attribute. Use the actual parcel
  // here, including its holes. Trees nearby do not turn a meadow into wood.
  for (const f of cell?.paved ?? []) if (contains(f,x,z)) {
    if (f.s==='grass') return 'grass';
    if (f.s==='gravel' || !f.s && f.t==='yard') return 'gravel';
    return f.s==='dirt' ? soil : 'hard';
  }
  for (const f of cell?.green ?? []) if (contains(f,x,z)) {
    if (f.t==='wood' || f.t==='forest') return mask ? soil : woodland(world,x,z,climate);
    if (f.t==='farmland' || f.t==='farmyard') return soil;
    return 'grass';
  }
  return world.ground?.classAt(x,z) ? 'hard' : 'grass';
}

export class ShoeSurface {
  patch=new GroundContact();
  point={};

  at(world,player,hit,climate,room,elapsed) {
    const {x,z}=hit, y=player.y;
    if (room || world.brezuvky?.inside(x,z,y) || world.clubs?.inside(x,z,y)) return 'hard';
    const marsh=world.mappedWetlands?.at(x,z);
    if (marsh && Math.abs(y-marsh.y)<.16) {
      if (marsh.depth>.025) return 'water';
      if (marsh.mud && climate.snow<.35) return 'mud';
    }
    const p=this.point;
    this.patch.prepare(world,x,z,elapsed);
    if (!this.patch.read(p,world,player,x,z)) return 'hard';
    const key=Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK);
    const cell=world.city?.chunkIndex.get(key);
    const stream=brookAt(cell,x,z,world.terrain);
    if (stream && Math.abs(y-stream.y)<.38 && y<=stream.water+.14 && stream.depth>.025) return 'water';
    if (Math.abs(p.y-y)>.48) return 'hard'; // roofs, stairs and raised decks
    const snow=snowCover(climate.snow,x,z,p);
    if (snow>.35) return 'snow';
    if (hasPuddles(climate) && (poolDepth(world,x,z,p.y,drawdown(climate))>.012 ||
        filmDepth(basin(x,z,climate.wet),p,climate.wet,snow)>.17)) return 'water';
    if (stream && stream.k<.65 && Math.abs(y-stream.y)<.22 && p.id!==SURF.asphalt)
      return stream.gravel>.43 ? 'gravel' : 'mud';
    return land(world,cell,key,p,climate);
  }
}

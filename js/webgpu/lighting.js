import { woodlandUniforms } from '../forest-litter.js';
import { cabinLights } from '../cabin-light.js';
import { relativeProjection } from './scene.js';
import { townUniforms } from '../street-light.js';
import { headMat, tailMat, brakeMat, lampsOn } from '../carpaint.js';
import { NIGHT } from '../facadeatlas.js';
import { packCityLights } from './distant-lights.js';
import { packAir } from './atmosphere.js';
import { ForestLight } from './forest-light.js';
import { scans } from '../miru-material.js';
import { TREE_U } from '../treeshader.js';

const MAX_LIGHTS = 24;
const GRID=400, SIDE=16, CELL=14;
const CAB = GRID + SIDE*SIDE;
export const windOffset = CAB + 80;
const giOffset = windOffset + 4;
const airOffset = giOffset + 8;
export const roofOffset = airOffset + 4;
export const frameSize = roofOffset + 32;

// Each 14 m cell carries one bit per relevant light. All 24 bits are exact
// in a float. The shader can skip empty blocks and keep the list in uniforms.
function mark(data,k,x,z,r) {
  const cell=p=>Math.floor(p/CELL)+SIDE/2;
  const x1=Math.min(SIDE-1,cell(x+r)), z1=Math.min(SIDE-1,cell(z+r));
  for(let j=Math.max(0,cell(z-r));j<=z1;j++)
    for(let i=Math.max(0,cell(x-r));i<=x1;i++) data[GRID+j*SIDE+i]+=1<<k;
}

// Select the nearest street lamps and headlight cones from the same pools
// the game fills for WebGL. The matrices are in world metres.
export function nearby(data, pools, eye, tails=[]) {
  data.fill(0,GRID,CAB);
  if (!pools || !(pools._on > .002)) return 0;
  const lights = [];
  if (pools.pools.visible) {
    for (let i=0; i<pools.count; i++) {
      const pos = pools.heads;
      const x=pos.getX(i)-eye.x, y=pos.getY(i)-eye.y, z=pos.getZ(i)-eye.z;
      const d = x*x+y*y+z*z;
      if (d<115*115) lights.push({d,i,x,y,z});
    }
  }
  if (pools.beams.visible) {
    const m = pools.beams.instanceMatrix.array;
    for (let i=0; i<pools.beams.count; i++) {
      const j = i*16;
      const x=m[j+12]+m[j+8]-eye.x, y=m[j+13]+m[j+9]+.85-eye.y, z=m[j+14]+m[j+10]-eye.z;
      const d = x*x+y*y+z*z;
      if (d<85*85) lights.push({d,i,x,y,z,beam:true});
    }
  }
  for (const tail of tails) {
    const {x,y,z}=tail;
    lights.push({d:x*x+y*y+z*z,x,y,z,tail});
  }
  lights.sort((a,b)=>a.d-b.d);
  const count = Math.min(MAX_LIGHTS,lights.length);
  for (let k=0; k<count; k++) {
    const {x,y,z,i,beam} = lights[k];
    const start = 80+k*12;
    const gain = pools._on;
    const rear=lights[k].tail;
    if (rear) {
      const power=gain*(.16+.42*rear.brake);
      data.set([x,y,z,13,power,power*.009,power*.003,2,rear.dx,0,rear.dz,-1],start);
      mark(data,k,x,z,3.7);
    } else if (beam) {
      const m = pools.beams.instanceMatrix.array, j = 16*i+8;
      const s = -1/Math.hypot(m[j],m[j+1],m[j+2]);
      const span=Math.hypot(m[j-8],m[j-6]);
      data.set([x,y,z,1600, 1.03*gain,1.05*gain,1.12*gain,0,m[j]*s,m[j+1]*s,m[j+2]*s,span],start);
      mark(data,k,x,z,40);
    } else {
      const c = pools.pools.instanceColor, lamp=i<pools.glows.count;
      const height=pools.heads.getY(i)-pools.pools.instanceMatrix.array[i*16+13];
      const power = (lamp ? Math.min(115,Math.max(28,height*height*1.95)) : 18)*gain;
      data.set([x,y,z,576,c.getX(i)*power,c.getY(i)*power,c.getZ(i)*power,+lamp,0,0,0,0],start);
      mark(data,k,x,z,24);
    }
  }
  return count;
}

function color(data, at, c, k, w) {
  data[at]=c.r*k; data[at+1]=c.g*k; data[at+2]=c.b*k; data[at+3]=w;
}

export function packCabin(data,eye,lights=cabinLights) {
  relativeProjection(lights.uCabinLocal.value,eye,data,CAB);
  lights.uCabinBounds.value.toArray(data,CAB+16);
  lights.uCabScreen.value.toArray(data,CAB+20);
  lights.uCabSide.value.toArray(data,CAB+24);
  lights.uCabSill.value.toArray(data,CAB+28);
  for (let i=0;i<2;i++) {
    lights.uCabLights.value[i].toArray(data,CAB+32+i*4);
    color(data,CAB+40+i*4,lights.uCabTint.value[i],1,0);
  }
}

export function fillFrame(data,draws,{ scene, camera, sky, settings, climate, lightPools, canopy, world },canvas) {
  const eye = camera.position, { sun, hemi, lightDir } = sky;
  relativeProjection(draws.projection,eye,data,0);
  relativeProjection(draws.lightProjection,eye,data,16);
  lightDir.toArray(data,32);
  data[35] = draws.shadows ? 1 : 0;
  const forest=draws.forestLight ??= new ForestLight();
  color(data,36,sun.color,sun.intensity,forest.update(settings,sky,climate,canopy,draws,eye,performance.now()*.001));
  color(data,40,hemi.color,hemi.intensity,sky.nightK);
  color(data,44,hemi.groundColor,hemi.intensity,nearby(data,lightPools,eye,draws.tails));
  const dome = sky.dome.material.uniforms;
  packAir(data,airOffset,sky,climate,dome.uHorizon.value);
  color(data,48,dome.uHorizon.value,1,scene.fog?.near ?? 1000);
  color(data,52,dome.uZenith.value,1,scene.fog?.far ?? 2000);
  eye.toArray(data,56);
  data[59] = camera.projectionMatrix.elements[0]**2;
  data[60] = climate.snow;
  data[61] = climate.wet;
  data[62] = canvas.width;
  data[63] = canvas.height;
  data[368] = eye.x-draws.origin.x;
  data[369] = eye.y-draws.origin.y;
  data[370] = eye.z-draws.origin.z;
  townUniforms.uTownOrigin.value.toArray(data,372);
  townUniforms.uFoot.value.toArray(data,376);
  // Wrap world UVs before conversion to float32, including at the far
  // side of the country. Tile periods in surfaces.js divide 4800 metres.
  data[380] = (eye.x % 4800 + 4800) % 4800;
  data[381] = (eye.z % 4800 + 4800) % 4800;
  data[382] = performance.now()*.001;
  data[383] = climate.rain ?? 0;
  NIGHT.value.toArray(data,384);
  data[386] = dome.uStorm.value;
  data[387] = dome.uDay.value;
  data[388] = dome.uTime.value;
  data[389] = dome.uCloudAmt.value;
  data[390] = dome.uMiruSky.value;
  data[391] = dome.uStars.value;
  sky.sunDir.toArray(data,392);
  data[395] = dome.uAfter.value;
  const drops=sky.drops;
  const weather=drops?.material.uniforms;
  data[396]=weather?.uVelocity.value.x ?? 0;
  data[397]=weather?.uVelocity.value.y ?? 0;
  data[398]=drops?.visible ? drops.geometry.drawRange.count : 0;
  data[399]=weather?.uRain.value ?? 0;
  packCabin(data,eye);
  TREE_U.uTreeWind.value.toArray(data,windOffset);
  // The tree debug switch must not freeze the grass.
  if (!data[windOffset+1]) data.fill(0,windOffset+2,windOffset+4);
  data[windOffset+1] = climate.wind ?? 1;
  draws.grid.pack(data,giOffset);
  if (canopy?.count) {
    data.set([canopy.cx-eye.x,canopy.cz-eye.z,1/canopy.size,canopy.strength],CAB+48);
  } else data.fill(0,CAB+48,CAB+52);
  // The colour and mask arrive separately. Never tint the whole crown
  // with the white fallback while waiting for the second texture.
  if (scans.alpha.value && scans.leaves.value) draws.leavesAt ??= data[382];
  else draws.leavesAt = null;
  const ready = draws.leavesAt == null ? 0 : Math.min(1,(data[382]-draws.leavesAt)*2);
  data.set([(canopy?.baseY ?? 0)-eye.y,climate.spring ?? 0,climate.autumn ?? 0,ready],CAB+52);
  data.set([headMat.emissiveIntensity,tailMat.emissiveIntensity,brakeMat.color.r,lampsOn()],CAB+60);
  const wood=woodlandUniforms.uWoodCentre.value;
  // Zero disables the map. A negative reach selects the metre-grid Ultra bed.
  const reach=world?.forest?.ultraRange;
  const woodScale=wood.z && reach ? -reach : wood.z;
  data.set([wood.x-eye.x,wood.y-eye.z,woodScale,canopy?.ultra ? 1 : 0],CAB+56);
  packCityLights(data,CAB+64,draws.cityLights);
}

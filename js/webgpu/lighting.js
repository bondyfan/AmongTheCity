import { packRoom, roomSize } from './room-light.js';
import { packRoots } from './grass-roots.js';
import { woodlandUniforms } from '../forest-litter.js';
import { cabinLights } from '../cabin-light.js';
import { relativeProjection } from './scene.js';
import { personFloats } from './person-shadow.js';
import { contactFloats, packCropCar } from './crops/contact.js';
import { townUniforms } from '../street-light.js';
import { headMat, tailMat, brakeMat, lampsOn } from '../carpaint.js';
import { NIGHT } from '../facadeatlas.js';
import { packCityLights } from './distant-lights.js';
import { beaconReach, citySize, packDistrict } from './city-light.js';
import { packDepth } from './view-depth.js';
import { packAir } from './atmosphere.js';
import { outdoorDaylight } from './outdoor-daylight.js';
import { ForestLight } from './forest-light.js';
import { scans } from '../miru-material.js';
import { TREE_U } from '../treeshader.js';

const MAX_LIGHTS = 24;
const MAX_BEACONS = 6;
const GRID=400, SIDE=16, CELL=14;
const CAB = GRID + SIDE*SIDE;
export const windOffset = CAB + 80;
const rootOffset = windOffset + 4;
const roomOffset = rootOffset + 8;
const aerialOffset = roomOffset + roomSize;
const giOffset = aerialOffset + 16;
export const surfaceOffset = giOffset + 8;
const cityOffset = surfaceOffset + 4;
const personOffset = cityOffset + citySize;
const contactOffset = personOffset + personFloats;
const airOffset = contactOffset + contactFloats;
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

// Rank the moving lights by the fraction of their useful reach. A beam
// can reach the player from farther away than the rear light of a car.
// Static lights use spare slots only for lighting airborne precipitation.
function priority(light) {
  if (light.tail?.beacon) return -1;
  if (light.fire) return -.5;
  if (light.beam) return light.d/(85*85);
  if (light.tail) return (light.tail.carDistance2 ?? light.d)/(24*24);
  return 1+light.d/(115*115);
}

function attenuation(rank,limit) {
  const t=Math.min(1,Math.max(0,(limit-rank)/(Math.max(.00001,limit)*.68)));
  return t*t*(3-2*t);
}

export function nearby(data, pools, eye, tails=[], fires, darkness=pools?._on ?? 0) {
  data.fill(0,GRID,CAB);
  data[surfaceOffset]=0;
  const night=pools?._on>.002;
  if (!night && !pools?.manualEnd && !fires?.length && !tails.length) return 0;
  const lights = [];
  // Flames also light daytime traffic. Use the existing grid and its 24
  // slots, with at most two nearby fires regardless of the number of vents.
  if (fires?.length) {
    for (const fire of fires) {
      const x=fire.x-eye.x, y=fire.y-eye.y, z=fire.z-eye.z;
      const d=x*x+y*y+z*z;
      if (d<72*72 && fire.power>0) lights.push({d,x,y,z,fire});
    }
    if (lights.length>2) {
      lights.sort((a,b)=>a.d-b.d);
      lights.length=2;
    }
  }
  if (night && pools.pools.visible) {
    for (let i=0; i<pools.count; i++) {
      const pos = pools.heads;
      const x=pos.getX(i)-eye.x, y=pos.getY(i)-eye.y, z=pos.getZ(i)-eye.z;
      const d = x*x+y*y+z*z;
      if (d<115*115) lights.push({d,i,x,y,z});
    }
  }
  if ((night || pools?.manualEnd) && pools.beams.visible) {
    const m = pools.beams.instanceMatrix.array;
    for (let i=0; i<pools.beams.count; i++) {
      const j = i*16;
      const x=m[j+12]+m[j+8]-eye.x, y=m[j+13]+m[j+9]+.85-eye.y, z=m[j+14]+m[j+10]-eye.z;
      const d = x*x+y*y+z*z;
      if (d<85*85) lights.push({d,i,x,y,z,beam:true});
    }
  }
  for (const tail of tails) {
    if (!night && !tail.beacon && !tail.fire) continue;
    const {x,y,z}=tail;
    lights.push({d:x*x+y*y+z*z,x,y,z,tail,fire:tail.fire,beam:tail.trainBeam});
  }
  // A flashing light cannot fall back to the static lamp grid. Reserve
  // its slot even when the patrol is parked beside a dense row of shops.
  for (const l of lights) l.rank=priority(l);
  lights.sort((a,b)=>a.rank-b.rank || a.d-b.d);
  // Keep the nearest banks and leave room for beams, fires and brake lights.
  if (lights[MAX_BEACONS]?.tail?.beacon) {
    let end=MAX_BEACONS+1;
    while (lights[end]?.tail?.beacon) end++;
    lights.splice(MAX_BEACONS,end-MAX_BEACONS);
  }
  const count = Math.min(MAX_LIGHTS,lights.length);
  // Fade down *before* a hard range limit or eviction in dense traffic.
  // The next candidate is continuous even when two cars exchange rank.
  const limit=Math.min(1,lights[count]?.rank ?? 1);
  for (let k=0; k<count; k++) {
    const {x,y,z,i,beam,fire} = lights[k];
    const start = 80+k*12;
    if (fire) {
      const {range,power,amber,nx,nz,offset}=fire;
      const p=power*attenuation(lights[k].d,72*72);
      data.set([x,y,z,range*range,p,p*.38*amber,p*.045*amber,4,nx,offset,nz,0],start);
      mark(data,k,x,z,range);
      continue;
    }
    const rear=lights[k].tail;
    if (rear?.beacon) {
      const {r,g,b}=rear.beacon;
      // Day mode drives the LEDs harder. The exposure rises almost 3x
      // after sunset, so the spill remains more prominent at night.
      const gain=(rear.power ?? 1)*(11.5-6.4*darkness)*attenuation(lights[k].d,beaconReach**2);
      data.set([x,y,z,225,r*gain,g*gain,b*gain,3,rear.ux ?? 0,rear.uy ?? 1,rear.uz ?? 0,0],start);
      mark(data,k,x,z,15);
      continue;
    }
    const level=beam && i>=pools.manualFrom && i<pools.manualEnd ? 1 : pools._on;
    const gain=level*(beam || rear ? attenuation(lights[k].rank,limit) : attenuation(lights[k].d,115*115));
    if (rear?.trainBeam) {
      data.set([x,y,z,1600,1.52*gain,1.43*gain,1.24*gain,0,rear.dx,rear.dy,rear.dz,8.2],start);
      mark(data,k,x,z,40);
    } else if (rear) {
      const power=gain*((rear.lit===false ? 0 : .16)+.42*rear.brake);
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
  // The full grid lights falling drops. Surfaces already receive static
  // lamps from LampGrid. Apply the original shader test once per packed
  // light, including its float32 conversion, instead of once per pixel.
  let mask=0;
  for (let k=0; k<count; k++) {
    const start=80+k*12;
    if (data[start+11]!==0 || data[start+7]>=2.5) mask|=1<<k;
  }
  data[surfaceOffset]=mask;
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

export function fillFrame(data,draws,{ scene, camera, renderer, sky, settings, climate, lightPools, canopy, world, player },canvas) {
  const eye = camera.position, { sun, hemi, lightDir } = sky;
  relativeProjection(draws.projection,eye,data,0);
  relativeProjection(draws.lightProjection,eye,data,16);
  lightDir.toArray(data,32);
  data[35] = draws.shadows ? 1 : 0;
  data.set(draws.peopleCells,personOffset);
  if (!draws.peopleCasters.length) data[personOffset] = 0;
  const forest=draws.forestLight ??= new ForestLight();
  color(data,36,sun.color,sun.intensity,forest.update(settings,sky,climate,canopy,draws,eye,performance.now()*.001));
  color(data,40,hemi.color,hemi.intensity,sky.nightK);
  const {fireLights,vehicleFireLights}=scene.userData??{};
  const fires=fireLights && vehicleFireLights ? fireLights.concat(vehicleFireLights) : (fireLights??vehicleFireLights);
  color(data,44,hemi.groundColor,hemi.intensity,nearby(data,lightPools,eye,draws.tails,fires,sky.nightK));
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
  packCropCar(data,contactOffset,eye,player?.inCar);
  packRoots(data,rootOffset,eye);
  const visit=scene.userData?.interiorVisit ?? world?.interiors?.visit;
  packRoom(data,roomOffset,eye,renderer?.toneMappingExposure ?? sky.exposure ?? 1,sky.exposure ?? 1,
    visit?.house,visit,world?.stores?.here);
  // iris.w and the post pass share one weight, including the film's borrowed flat.
  draws.outdoorDaylight=outdoorDaylight(sky,climate,data[roomOffset+9],data[roomOffset+15],forest.strength);
  data[roomOffset+11]=draws.outdoorDaylight;
  TREE_U.uTreeWind.value.toArray(data,windOffset);
  // The tree debug switch must not freeze the grass.
  if (!data[windOffset+1]) data.fill(0,windOffset+2,windOffset+4);
  data[windOffset+1] = climate.wind ?? 1;
  packDepth(data,aerialOffset,camera);
  data[aerialOffset+2]=Math.max(0,eye.y-(sky._shadowGround ?? eye.y));
  data[aerialOffset+3]=draws.ocean ?? 0;
  data.fill(0,aerialOffset+4,giOffset);
  const band=world?.terrain?.islandBand?.value;
  if (band) {
    band.toArray(data,aerialOffset+4);
    const edge=world.terrain.islandEdge.value;
    data.set([edge[0]-eye.x,edge[1]-eye.z,edge[2],edge[3]],aerialOffset+8);
  }
  const field=draws.airfield?.material.userData.airfield;
  if (field) data.set([field.ring.value.z,field.ring.value.w,2060,field.air.value],aerialOffset+12);
  draws.grid.pack(data,giOffset);
  packDistrict(data,cityOffset,draws,eye,lightPools,sky,climate);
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
  // The spare fourth component of wall carries the slow drying soil field.
  data[CAB+79] = climate.soilWet ?? Math.max(climate.rain ?? 0,climate.wet ?? 0);
}

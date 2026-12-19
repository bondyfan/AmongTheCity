import * as THREE from 'three';
import {dataUrl,mapUrl} from '../regions.js';
import {mapResource} from '../mapcodec.js';
import {CAPE_PADS, VAB, HANGARS, PAD_B, PAD_41} from './site.js';
import {Kit} from './kit.js';
import {Structures} from './structures.js';
import {launchSite} from './pads.js';
import {assembly,hangar,auxiliary,stackedTower} from './buildings.js';
import {installTransport} from './transport.js';

const sites=[];
let updateTransport;
const flood=new THREE.PointLight(0xffedc4,0,120,1.8);
export function initCape({scene,world}) {
  scene.add(flood);
  updateTransport=installTransport(scene,world.terrain);
  const solids=world.cape=new Structures();
  function add(name,p,model) {
    const {x,z,groundY,heading=0}=p;
    const group=new THREE.Group();
    group.position.set(x,groundY,z);
    group.rotation.y=heading;
    group.name='cape-'+name;
    const k=new Kit(group,solids.site(x,z,groundY,230,heading));
    model(k,p);
    k.finish();
    for (const mesh of group.children) (mesh.material.defines ??= {}).ATC_NO_EDGE='';
    scene.add(group);
    sites.push({group,light:k.lit});
  }
  for(const p of CAPE_PADS) add(p.id,p,launchSite);
  HANGARS.forEach((p,i)=>add('hangar-'+i,p,hangar));
  add('vab',VAB,assembly);
  add('39b',PAD_B,k=>auxiliary(k,true));
  add('41',PAD_41,k=>auxiliary(k,false));
  add('tower',{x:867,z:-192914,groundY:3},stackedTower);
  // A low backing layer fills the streamed horizon over flat marshes.
  // The actual ocean above it has the same georeferenced depth mask.
  const map=new THREE.TextureLoader().load(dataUrl('coast.jpg'));
  map.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshLambertMaterial({map});
  material.defines={ATC_NO_EDGE:''};
  world.terrain.farCover={x0:-14400,z0:-206400,span:28800,material};
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(28800,28800),material);
  ground.name='cape-coast';
  ground.rotation.x=-Math.PI/2;
  ground.position.set(0,-.55,-192000);
  scene.add(ground);
  mapResource(mapUrl('overview')).then(({water})=>{world.city.chartWater=water;})
    .catch(e=>console.warn('[cape] map shoreline',e));
}

export function updateCape(pos,night) {
  updateTransport(pos);
  // One shared light for both aprons. Keep the shader light count stable.
  flood.intensity=0;
  for(const pad of CAPE_PADS) {
    if(Math.abs(pos.x-pad.x)>480 || Math.abs(pos.z-pad.z)>480) continue;
    flood.position.set(pad.x-12,pad.groundY+24,pad.z+32);
    flood.intensity=1450*night;
  }
  for(const {group,light} of sites) {
    const p=group.position, d=(pos.x-p.x)**2+(pos.z-p.z)**2;
    group.visible=d<3600**2;
    if(group.visible) light.color.setScalar(.92+night*2.2);
  }
}

import { VITEZ_MODELS } from './vitez.js';
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { paveRing } from '../landmarks-passage.js';
import { FRAGNEE_FAR } from './fragnee.js';
import { buildStation, stationSolids, stationAxis } from './guillemins.js';
import { buildPalace, palaceSolids, palaceAxis } from './palais.js';

export const LIEGE_MODELS = [
  ...VITEZ_MODELS,
  // OSM maps both piers as service buildings. Their masonry belongs BELOW
  // the carriageway and is modelled by the bridge, including its cutwaters.
  { id:'fragnee-west',region:'liege',at:[3112.2,-143423.6],area:140,kind:'service',hide:true },
  { id:'fragnee-east',region:'liege',at:[3172.2,-143443.2],area:130,kind:'service',hide:true },
  { id:'guillemins',region:'liege',at:[2217.8,-143819.9],area:25665,kind:'train_station',
    top:40,paving:forecourt(),grounds:drawPaving,build:k=>buildStation(k),solids:stationSolids },
  { id:'palais',region:'liege',at:[2787.7,-146243.5],area:7918,kind:'government',
    top:16,paving:square(),grounds:drawPaving,build:k=>buildPalace(k),solids:()=>palaceSolids(false) },
  { id:'palais-provincial',region:'liege',at:[2695.5,-146242.7],area:2279,kind:'government',
    top:16,build:k=>buildPalace(k,true),solids:()=>palaceSolids(true) },
];

export const LIEGE_FAR = [
  FRAGNEE_FAR,
  { id:'guillemins',ground:64,frame:stationAxis,box:[2110,-143953,2370,-143698],build:k=>buildStation(k,true) },
  { id:'palais',ground:65,frame:palaceAxis,box:[2670,-146285,2848,-146198],build:k=>{
    buildPalace(k,false,true);
    buildPalace(k,true,true);
  } },
];

// Leave the four OSM basins and the two lawns open in the paving.
function drawPaving(k, feature, model) {
  k.floodFn = null;
  for (const {ring, shade, material, lift, pitch, frame} of model.paving) {
    k.set(shade, material);
    paveRing(k, ring, lift, pitch, frame);
  }
}

function layout(axis) {
  const frame = new Frame(null,...axis);
  const shapes = [];
  function slab(a,b,c,d,shade=0xc9c5bb, lift=.078, material=K.flagstone) {
    shapes.push({ring:frame.ring(a,b,c,d), layer:'ground', shade, material, lift, pitch:4, frame});
  }
  return {shapes,slab};
}

function forecourt() {
  const {shapes,slab} = layout(stationAxis);
  slab(-72,72,35,90);
  slab(-48,-28,90,190);
  slab(-28,-14,90,94);
  slab(-28,-14,115,121);
  slab(-28,-14,148,190);
  slab(-14,-9,90,190,0x958f85);
  for (const [a,b] of [[90,98],[115,123],[148,153],[169,174]]) slab(-9,-4.8,a,b);
  slab(-4.8,-3.6,90,190,0x958f85);
  slab(-3.6,38,90,190);
  return shapes;
}

function square() {
  const {shapes,slab} = layout(palaceAxis);
  slab(-30,30,-67,-22,0xafa79a,.08);
  slab(-2.5,2.5,-22,0,0xafa79a,.08);
  for (let u=-60;u<50;u+=10) {
    slab(u,u+9.4,0,89,0xb9b1a6,.075);
    slab(u+9.4,u+10,0,89,0x7d7770,.075);
  }
  return shapes;
}

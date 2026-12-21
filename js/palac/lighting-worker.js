import { bake } from './irradiance.js';

self.onmessage=({data:{boxes,lamps}})=>{
  const pixels=bake(boxes,lamps);
  self.postMessage(pixels,[pixels.buffer]);
};

import { weatherField } from './weather-material.js';
import { smooth } from './ground-contact.js';
import { snowFields, SPAN } from './snow-fields.js';

// Mip zero, as seen at the tyres. A nonzero edge weight means all four
// contributing directions are identical (see the inset in snow-fields).
function parcel(out,x,z) {
  const { centre, map } = snowFields;
  if (centre.z<=0 || !map) return false;
  const u=x-centre.x+SPAN/2-.5, v=z-centre.y+SPAN/2-.5;
  const i=Math.floor(u), j=Math.floor(v);
  if (i<0 || j<0 || i>=SPAN-1 || j>=SPAN-1) return false;
  const data=map.image.data, k=4*(i+j*SPAN), l=k+4*SPAN;
  const s=u-i, t=v-j;
  out.edge=((1-t)*((1-s)*data[k+2]+s*data[k+6])+t*((1-s)*data[l+2]+s*data[l+6]))/255;
  if (out.edge<=.001) return false;
  out.x=data[k]-128;
  out.z=data[k+1]-128;
  return true;
}

const lot={};
export function snowDeposit(x,z,bank,ripple) {
  if (!parcel(lot,x,z)) return;
  const dune=weatherField((41*x+31*z)/4800,(-93*x+123*z)/4800);
  const u=(.6*x-.8*z)/3, v=(.8*x+.6*z)/3;
  const dust=weatherField(u,v);
  const bend=.58*(dune-.5)+.38*(bank-.5)+.19*(ripple-.5)+.11*(dust-.5);
  const crest=Math.cos(2*Math.PI*((x*lot.x+z*lot.z)/48+bend));
  const clods=.58*(bank-.5)+.61*(ripple-.5)+.51*(dust-.5)+.12*(weatherField(u,v,1)-.5);
  lot.deposit=clods+.43*(dune-.5)-.16*crest;
  return lot;
}

export function fieldCover(coverage, depth, x, z, bank, ripple, up) {
  if (depth>=.995 || up<.93) return coverage;
  const sample=snowDeposit(x,z,bank,ripple);
  if (!sample) return coverage;
  const patchy=smooth(.16,.72,depth+sample.deposit);
  const broken=smooth(0,.28,depth)*(1-smooth(.68,.995,depth));
  return coverage+(patchy-coverage)*sample.edge*broken;
}

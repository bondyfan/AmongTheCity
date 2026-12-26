// Metres along the west front (u) and out into the gardens (v).
// The centre line crosses the path junction at v=38.8 and the tram
// curve at v=92. Both the paving and the stalls use these same axes.
import { Frame } from '../landmarksframe.js';

export const FRONT = [-94526.6, -4861, -.974, .225];
export const basilica = k => new Frame(k, ...FRONT);
export const theatre = k => new Frame(k, -94512.4, -4932.05, -.265, .964);
export const house = k => new Frame(k, -94444, -4881, -.974, .225);
export const STEPS = { nose:6.35, run:.32, rise:.166, count:15, half:4.48 };
export const pavingHeight = .198;
// Shared by the park mesh and pedestrian support. Last column is the
// transverse dark inlay across the whole strip.
export const pavingPlan = [
  [-7.3,7.3,6.26,14.4],[-12.28,12.28,14.4,17.6],
  [-14.86,14.86,17.6,22.64],[-14.86,14.86,22.64,23.08,true],
  [-20.62,-14.86,29.52,46.25],[14.86,20.62,29.52,46.25],
  [-14.86,-11.58,23.08,49.34],[-11.58,11.58,23.08,49.34],
  [11.58,14.86,23.08,49.34],[-14.86,14.86,49.34,49.81,true],
  [-12.1,12.1,49.81,54.1],[-3.85,3.85,54.1,81.97],
];
const axis = basilica(null);
export function pavedAt(x,z) {
  const dx=x-axis.ox, dz=z-axis.oz;
  if(dx>0 || dx< -82 || dz< -16 || dz>32)return false;
  const u=dx*axis.ux+dz*axis.uz, v=dx*axis.nx+dz*axis.nz;
  for(const band of pavingPlan)
    if(u>=band[0] && u<=band[1] && v>=band[2] && v<=band[3])return true;
  return false;
}
export const foot = axis.xz(0, STEPS.nose);
export function stairY(terrain,x,z,maxY) {
  if (Math.abs(x+94530)>5 || Math.abs(z+4861)>7) return -Infinity;
  const [u,v] = axis.local(x,z);
  if (Math.abs(u)>STEPS.half || v<0 || v>STEPS.nose) return -Infinity;
  const i = Math.min(STEPS.count, 1+Math.floor((STEPS.nose-v)/STEPS.run));
  const top = terrain.heightAt(...foot)+pavingHeight+i*STEPS.rise;
  return top<=maxY ? top : -Infinity;
}

// Both towers are also individual 60 m building parts in the source.
// The projecting rectangle between them belongs to the stairs, not a wall.
export function churchSolids(f) {
  const shape = f.o.filter(([x,z])=>axis.local(x,z)[1]<1);
  const piece = (u,v,w,d,top) => ({ring:axis.ring(u-w/2,u+w/2,v-d/2,v+d/2),top,bot:0});
  return [
    {ring:shape,top:14,bot:0},
    piece(0,.63,8.1,1.42,8.6),
    piece(0,-25.1,10.8,50.2,22.9), piece(0,-34.6,33,10.6,22.9),
    ...[-8.6,8.6].flatMap(u=>[piece(u,-4.75,6,6,42.4),piece(u,-4.75,3.3,3.3,51)]),
  ];
}

export const cleared = [
  [...axis.xz(0,-4), ...axis.xz(0,42), 16],
  [...axis.xz(0,35), ...axis.xz(0,42), 22],
  [...axis.xz(0,43), ...axis.xz(0,81), 5.2],
  [-94638,-4859,-94560,-4857,5.3],
  [-94512,-4934,-94519,-4916,9],
  [-94519,-4916,-94521,-4902,4.2],
];
export const capek = [-94549.9,-4895.5];
export const replaced = [[...capek,...capek,1.3]];

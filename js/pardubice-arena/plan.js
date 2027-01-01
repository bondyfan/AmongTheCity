// Tile 0_-1, main ring 9352 m² and a separately mapped 398 m² link.
// Heights in metres over the tile foundation (217.80 m). Cross-sections
// through ČÚZK DMP OK and DMP 1G give the eaves, crown and two ridges.
// Arcs, setbacks and the soffit heights are fits to the orthophoto and
// the arena's exterior gallery. The secondary elevations are estimates.
import { arenaPoint, CANOPY_POSTS, FRONT_V } from './placement.js';

export const rect = (u0,u1,v0,v1) => [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
export const worldRing = points => points.map(p => arenaPoint(...p));
export function arc(u,v,r,start,end,n=8) {
  return Array.from({length:n+1},(_,i)=>{
    const a=(start+(end-start)*i/n)*Math.PI/180;
    return [u+Math.cos(a)*r,v+Math.sin(a)*r];
  });
}
export const SW = arc(-16.8,37.3,16,90,180);
export const NW = arc(-19.1,-34.2,18.2,180,270);
const SE = arc(15.7,36.5,19.8,0,90);
export const BOWL = [
  ...NW,[20,-52.4],[35.5,-39],...SE, ...SW,[-34.55,37.3],[-34.55,24.7],
  [-37.7,24.7],[-37.7,-34.2],
];
export const DRUM = [
  ...arc(-18,-31,10,-180,-90), ...arc(18,-31,10,-90,0),
  ...arc(18,36.9,10,0,90), ...arc(-18,36.9,10,90,180),
];
export const HALL = rect(-31.25,31.25,-31.8,37.3);
export const RIDGES = [-8.6,13];
export const FOYER = rect(-17.05,15.85,45.8,FRONT_V);
export const SHOP = [...arc(-17,37.3,20,90,123,4),[-23,47],[-16,48]];
export const TICKETS = [...arc(15.7,34.1,26,61,90,5),[15.7,46],[23,47]];
export const LINK = [[42.15,30.4],[48.35,30.4],[48.3,50.5],[46.9,50.5],[46.9,60],
  [30.8,60],[30.6,49.1],...SE.slice(0,4).reverse(),[42.15,36.5]];
export const OFFICE = [[1,-75.8],[8.8,-75.8],[8.8,-81],[15.7,-81],[15.7,-50],[1,-50],
  [-.5,-53.9],[.9,-54.7],[.1,-56],[-3.1,-56],[-3.1,-64.5],[.7,-64.5],
  [-.6,-66.8],[.8,-67.6],[-.6,-70.1],[.8,-70.9],[-.6,-73.3],[1,-74.2]];
export const NORTH = [[22,-62.4],[37.9,-62.4],[37.9,-31.8],[29.5,-31.8],[29.5,-46],[22,-46]];
export const EAST_BAYS = [[-36.5,-28],[-21,-13],[-6.4,1.8],[8.6,16.5],[23,31.8]];
export const WEST_BAYS = [[-34.5,-16,41.1,11.75],[-16,20,41.3,15.25],[20,24.7,41.2,11.75]];
// The cycleway runs diagonally under the southern end of this cantilever.
export const WEST_POSTS = [[-32,40.45],[-18,40.45],[-9,40.45],[0,40.45],
  [9,40.45],[18,40.45],[23,39.12],[33.6,35.6]];
export const POST_V=63.9;
export const CANOPY = [[-12,59.7],[15.7,59.7],[15.7,56.5],[31.5,56.5],[31.5,65.6],[-12,65.6]];

export function arenaSolids() {
  const parts=[];
  const solid=(p,top,bot=-1)=>parts.push({ring:worldRing(p),top,bot});
  solid(BOWL,11.55);
  solid(DRUM,15.9,11.55);
  // Stepped collision follows the very shallow pitch, including the
  // higher strip in the middle and the two transverse roof lanterns.
  solid(HALL,17.9,11.55);
  solid(rect(-20,20,-31.8,37.3),18.75,17.9);
  for (const v of RIDGES) {
    solid(rect(-30,30,v-2.7,v+2.7),19.6,17.9);
    solid(rect(-24,24,v-1.25,v+1.25),21,19.6);
  }
  solid(FOYER,12.4);
  solid(SHOP,9.5);
  solid(TICKETS,11.2);
  solid(LINK,4.4);
  solid(OFFICE,10.7);
  solid(rect(15.7,30.2,-75.8,-62.4),4.4);
  solid(rect(15.7,29.5,-62.4,-45),11.7);
  solid(NORTH,13.7);
  solid(rect(-15.8,16,-53,-40),12.8,4.1);
  solid(rect(35.5,39.9,-31.8,36.5),15.7);
  for(const [a,b] of EAST_BAYS) solid(rect(39.9,a===-6.4?43.2:42.15,-b,-a),15.7);
  for(let i=1;i<EAST_BAYS.length;i++) {
    const slab=rect(39.9,42.15,-EAST_BAYS[i][0],-EAST_BAYS[i-1][1]);
    for (const y of [2.91,6.99,11.56]) solid(slab,y,y-.24);
  }
  solid(rect(39.9,42.15,-31.8,36.5),15.7,15);
  for(const [a,b,d,h] of WEST_BAYS) solid(rect(-d,-37.7,a,b),h,6.1);
  solid(rect(-37.7,-34.55,24.7,37.3),11.55,6.1);
  for(const [v,d] of WEST_POSTS) solid(rect(-d-.28,-d+.28,v-.28,v+.28),6.1);
  solid(CANOPY,7.05,6.45);
  for(const x of CANOPY_POSTS) solid(rect(x-.18,x+.18,POST_V-.18,POST_V+.18),6.6);
  return parts;
}

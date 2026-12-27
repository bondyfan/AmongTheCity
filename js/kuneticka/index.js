// Coordinates in the shipped OSM tile (0,-2). The names and building types
// changed between JSON and ATC1, including which footprint bears the name.
// Roof profiles and window positions estimated from the NPÚ exterior gallery
// https://www.hrad-kunetickahora.cz/cs/fotogalerie/7783-exteriery
// and ČÚZK orthophoto. The datum is for the unstreamed skyline.
import { palace, palaceSolids, tower, towerSolids } from './palace.js';
import { outerGate, fifthSolids, innerGate, sixthSolids, ticketOffice, ticketSolids,
  westHouse, westSolids, chapel, chapelSolids, drawWell, wellSolids, drawRuins, ruinSolids } from './bailey.js';
import { intake, intakeSolids, vents, ventSolids } from './reservoir.js';

function part(id,x,z,area,datum,top,draw,solids) {
  function build(kit) {
    kit.floodFn=(x,y)=>Math.max(0,Math.min(.67,(y+2)*.08,(top+3-y)*.12));
    draw(kit,true);
  }
  return {id:'kuneticka-'+id,at:[x,z],r:3,area,tol:.16,datum,top,build,solids,
    shellModel:{build:kit=>draw(kit,false)}};
}
export const castle=[
  {...part('palac',4076.37,-5378.22,879,311.03,18.3,palace,palaceSolids),courtPaving:true},
  part('vez',4090.71,-5365.24,95,308.82,23.9,tower,towerSolids),
  part('kaple',4044.9,-5392.46,71,311.87,7.62,chapel,chapelSolids),
  part('pata',4014.23,-5418.65,76,308.65,6.65,outerGate,fifthSolids),
  part('sesta',3989.66,-5406.71,241,309.21,10.48,innerGate,sixthSolids),
  part('sever',4020.57,-5398.98,464,310.45,12.67,ticketOffice,ticketSolids),
  part('zapad',3977.1,-5397.21,247,309.21,8.85,westHouse,westSolids),
  // ATC1 and the older tile differ by 8 m in centroid and 204 m² in area.
  {...part('jih',4010.7,-5371.85,845,304.11,9.95,drawRuins,ruinSolids),r:4.7},
  part('vodojem',4057.82,-5503.66,3629,274.81,3.8,vents,ventSolids),
  part('vstup',4032.11,-5510.13,169,277.19,3.35,intake,intakeSolids),
  part('studna',4153,-5435.66,32,291.52,5.56,drawWell,wellSolids),
];

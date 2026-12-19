// EBLG, the two runway axes and taxiway bends in the Liège map pack.
// Keep the stand, the passenger exit and its markings in the hall's frame.
import { LGG } from './airport-halls.js';
import { headingOf } from './flight-path.js';

export const LGG_RUNWAYS = [
  [[-4952.8,-146732.6],[-7579.9,-144128]],
  [[-5758.7,-146235.5],[-7419.4,-144586.7]],
];
const [[x,z],[endX,endZ]] = LGG_RUNWAYS[0];
const heading = headingOf(endX-x,endZ-z);
const along = d => ({ x:x-Math.sin(heading)*d, z:z-Math.cos(heading)*d, heading });
const local = (u,v,heading=LGG.heading) => {
  const [x,z] = LGG.point(u,v);
  return {x,z,heading};
};
const depart = along(134), exit = along(1988);
const pavement = points => points.map(([u,v]) => LGG.point(u,v));
export const EBLG = {
  id:'EBLG', iata:'LGG', region:'be-liege', name:'Liège', desk:LGG.desk,
  land:along(0), depart, exit, outbound:-112*Math.PI/180,
  stand:local(0,-148,3*Math.PI/4), airside:local(0,-78),
  taxiOut:[...pavement([[0,-148],[-48,-148],[-66,-174],[-66,-207],[-38,-235],
    [342,-233],[687,-232],[712,-240],[739,-268],[745,-292],[742,-381],[722,-405],[690,-413]]),
    [depart.x,depart.z]],
  taxiIn:[[exit.x,exit.z],...pavement([[-1072,-413],[-1014,-401],[-933,-372],[-759,-265],
    [-720,-243],[-692,-238],[-106,-235],[45,-235],[69,-208],[69,-171],[45,-148],[0,-148]])],
};
export const LGG_ENTRANCE = local(0,7);

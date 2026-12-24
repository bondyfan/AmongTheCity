// The middle doorway, not the station POI (which lies between platforms).
// u grows towards the bay platforms, v towards Nádražní. Distances in metres.
// Cross-sections of the mapped canopy outlines on CZ 12_19, [u, back, front].
export const origin = { x: 61393.2, z: 93489.9, angle: Math.atan2(.53, -.848) };
export const southExit = {u0:27.2,u1:32.8,v0:-95.55};
export const tracks = [
  [[-35,-35,-26.6],[-20,-38,-29.6],[0,-40.5,-30.6],[27,-42.7,-32.8],[60,-42,-32.8],[95,-39.8,-30.2],[152,-35.5,-26]],
  [[-7,-54.7,-48],[1,-56,-49],[16,-58.3,-50],[35,-59.4,-50.5],[56,-59,-50.3],[70,-58.1,-49.5],[115,-54.8,-46],[160,-51.6,-42.7],[187,-51.9,-43.6]],
  [[-8,-70.6,-63.5],[1,-72.8,-65.2],[18,-75.8,-67.5],[35,-77,-68.3],[55,-76.5,-68],[98,-72.8,-65],[155,-68.6,-60.6],[187,-67.5,-60.3]],
  [[-9,-87.4,-79.4],[7,-91.2,-82.9],[22,-92,-85],[39,-91.2,-85.5],[82,-87.9,-83.3],[157,-84,-77],[187,-83.5,-75.4]],
];
export function section(row, u) {
  for (let i=1; i<row.length; i++) {
    const [a,b,c]=row[i-1], [x,y,z]=row[i];
    if (u>=a && u<=x) {
      const t=(u-a)/(x-a);
      return [b+(y-b)*t,c+(z-c)*t];
    }
  }
  return null;
}

// Two railway underpasses and a separate pedestrian underpass below the
// tram islands. A flight starts on the corridor wall and ends in clear space.
export function brnoPlan() {
  const rooms = [], flights = [];
  function corridor(u,v0,v1,stops) {
    rooms.push({u0:u-2.25,u1:u+2.25,v0,v1});
    for (const [c,b,to,half=1.18] of stops)
      flights.push({axis:'u',c,a:u+Math.sign(b-u)*2.25,b,half,to,kind:'stairs'});
  }
  corridor(-1.3,-89,-25, [[-36,10,1],[-53.3,10,2],[-69.4,10,3],[-86.3,10,4]]);
  flights.push({axis:'v',a:-25,b:-14.5,c:-1.3,half:2.05,to:'hala',kind:'stairs'});
  corridor(61.5,-89,-9, [[-12,47,'hala',1.45],[-35,73,1],
    [-54.3,50.7,2],[-53.8,73,2],[-71.3,51.6,3],[-70.7,74,3],[-87,52.8,4],[-86.4,75,4]]);
  corridor(-7.3,11.8,52.7, [[14.5,8,4],[27.9,8,'2 / 3',1.5],[41.8,8,1],[50.9,7,'Centrum',1.28]]);
  rooms.push({u0:-9.55,u1:39.1,v0:8,v1:12.95});
  flights.push({axis:'v',a:8,b:-4.6,c:37.1,half:1.75,to:'Nádražní',kind:'stairs'});
  // The municipal crossing is separate from the two station passages.
  // Its southern mouth opens at grade below the embankment. The northern
  // steps land on the public pavement outside Letmo, clear of its shell.
  rooms.push({...southExit,v1:9.35,openSouth:true});
  // The low DEM bank would otherwise break through the tunnel ceiling.
  const cuts=[{span:{...southExit,v1:-72},below:3.26}];
  return { ...origin, name:'Brno hlavní nádraží', rooms, flights, cuts, walled:true, beyond:.65 };
}

// Replace only the particular opaque fences reproduced as open metal rails.
// Retaining walls, the track boundary and all other stops stay in the tile.
export const bayRailings=[
  [[61192.9,93627.5],[61200.1,93607.7],[61207.2,93610.2],[61200.2,93629.5]],
  [[61188.1,93625.8],[61195.7,93605.6],[61191.1,93603.9],[61189.3,93604.7]],
  [[61205.2,93632],[61212.5,93611.4],[61226.9,93616.7]],
  [[61226.9,93616.7],[61227,93618.1],[61234,93620.9],[61249.1,93606.7],
   [61269.1,93592.3],[61307.2,93572],[61308.9,93572.5],[61308.9,93576.3],[61299.5,93582]],
];
const fences = new Set([
  ...bayRailings.map(row=>row[0].join(',')),
  '61371.5,93461.6','61378.4,93474.5','61325.5,93515.7',
  '61380.4,93563.7','61359.6,93572.8','61421.6,93553.6','61412.5,93540',
  '61387.5,93579','61367.1,93587.6','61374.5,93601.8','61394.8,93593.4',
  '61430.8,93567.8','61356.8,93550.9',
]);
export function brnoBarriers(data, list) {
  if (data.tx!==12 || data.tz!==19 || !data.buildings?.some(b=>b.t==='train_station' &&
      b.o?.some(([x,z])=>Math.hypot(x-origin.x,z-origin.z)<1))) return list;
  return list.filter(b=>b.k!=='fence'||!fences.has(b.p[0].join(',')));
}

// Rails 3, 1, 2, 4, 6, 8, surveyed from the six separate ways. The POI
// would drop a passenger between two rails on half of them. Stop farther
// along the platforms, at the straight common section, on the serving side.
export const railSections=[
  [-8,-41.51,-46.23,-56.51,-61.24,-72.46,-77.51],
  [0,-42.50,-47.14,-58.08,-62.52,-74.49,-79.49],
  [10,-43.42,-47.81,-59.59,-63.92,-76.65,-81.55],
  [20,-44.02,-48.50,-60.50,-64.90,-78.07,-82.78],
  [35,-44.48,-48.91,-61.06,-65.50,-79.12,-83.35],
  [55,-44.20,-48.57,-60.82,-65.34,-78.65,-82.66],
  [70,-43.19,-47.63,-59.90,-64.36,-77.40,-81.51],
  [95,-41.26,-45.77,-58.02,-62.50,-75.52,-79.60],
  [115,-39.78,-44.29,-56.53,-61.02,-74.01,-78.07],
  [152,-37.10,-41.54,-53.69,-58.31,-71.23,-75.24],
  [170,-36.15,-41.03,-52.81,-57.33,-69.79,-73.91],
  [187,-36.72,-42.10,-53.58,-58.13,-69.24,-73.24],
];
const C=Math.cos(origin.angle), S=Math.sin(origin.angle);
// Allow the 38 m from the centre of a three-car train to the far door.
// The last stairs at u=75 must be behind every door in either orientation.
const stopSection=railSections.find(row=>row[0]===115);
export function brnoStop(route) {
  const [u,...rails]=stopSection;
  let at=null;
  for(let i=1;i<route.pts.length;i++){
    const [x,z]=route.pts[i-1], [xx,zz]=route.pts[i];
    const a=(x-origin.x)*C+(z-origin.z)*S, b=(xx-x)*C+(zz-z)*S;
    if(!b)continue;
    const t=(u-a)/b;
    if(t<0||t>1)continue;
    const v=(z-origin.z+t*(zz-z))*C-(x-origin.x+t*(xx-x))*S;
    const j=rails.findIndex(y=>Math.abs(y-v)<1.2);
    if(j<0)continue;
    // Keep the side reference at the centre of the served platform.
    const side=v+(j%2?-1:1)*5;
    at={s:route.cum[i-1]+t*(route.cum[i]-route.cum[i-1]),
      x:origin.x+u*C-side*S,z:origin.z+u*S+side*C};
    break;
  }
  return at;
}
export const platforms=tracks.map((row,i)=>railSections.map(([u,...r])=>{
  const roof=section(row,u);
  return [u,i===3?Math.min(roof[0],r[5]-5.5):r[i*2]+2.3,
    // After 115 m the service siding runs under the lip of the canopy.
    i===0?(u>=115?r[0]+9.65:roof[1]):r[2*i-1]-2.3];
}));

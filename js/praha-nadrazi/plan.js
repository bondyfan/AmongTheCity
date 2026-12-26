// CZ -20_-2. Metres along the station (u towards Vinohrady), then out
// towards Vrchlického sady (v). The long edges of the shed fix the bearing.
export const X=-94650, Z=-5740, C=-.426, S=Math.sqrt(1-C*C);
export const point=(u,v)=>[X+C*u-S*v,Z+S*u+C*v];
export const local=(x,z)=>[(x-X)*C+(z-Z)*S,(z-Z)*C-(x-X)*S];
export const doors=[-47.4,-11.4,24.6,60.6];
export const drums=[-29,43];
export const planters=[[-59,108.63,14.4],[-34.8,109.68,16.3],[-8.75,110.71,17.6]];
export const stairs=[-63.45,76.2];
export const PARK=203, STREET=210;
export const steps=42, stairTop=80, stairFoot=98;
export const stairY=i=>STREET+.23-i*(STREET-PARK)/steps;
export const levels=[-42.6,-63.6,-83.9,-109.1,-129,-148,-167];
// The rail lines converge slightly towards Vinohrady. Leave a full
// ballast shoulder on either side, also at the south end of the shed.
export const platforms=[[-48.65,-35.7],[-68.05,-59.05],[-89.25,-78.3],[-114.36,-104.05],
  [-133.25,-124.75],[-152.52,-143.93],[-171.42,-162.48]];
export const skew=u=>.0026*u;
export const rectangle=(a,b,c,d)=>[point(a,c),point(b,c),point(b,d),point(a,d)];

// The 20 m samples average the parking deck and the lower entrance into
// a single bank. Keep the transition behind the foyer, under the slab.
function level(a,b,c,d,base,fade) {
  return {pts:rectangle(a,b,c,d),closed:true,base,mode:'set',
    prof:[[-Math.min(b-a,d-c)/2-1,0,1],[0,0,1],[fade,0,0]]};
}
export const stationGrade=[
  level(-118,122,-174,31,STREET,21),
  level(-68,81,20,80,STREET,12),
  level(-68,81,87,113,PARK,7),
];

export function floor(u,v,limit=Infinity) {
  for(const x of stairs) if(Math.abs(x-u)<=1.58 && v>=stairTop-4 && v<=stairFoot){
    if(v<stairTop)return STREET+.23*(1-(stairTop-v)/4);
    return stairY(Math.floor((v-stairTop)*steps/(stairFoot-stairTop)));
  }
  if(limit>=STREET+.21 && v>=80 && v<=97.7 && drums.some(x=>Math.abs(u-x)<1.36))
    return STREET+.21;
  if(u>=-65&&u<=78&&v>=88&&v<=112) return PARK+.23;
  if(u>=-5.8&&u<=18.2&&v>=-36&&v<=-5) return STREET+.25;
  if(v< -35.6&&Math.abs(u)<114){
    const z=v-skew(u);
    for(const [a,b] of platforms)if(z>=a&&z<=b)return STREET+.29;
  }
  return null;
}


// Only the three opaque loops on the forecourt. Their footprint gets a
// low planted bed in the model. The six platform fences are kept intact.
const beds=new Set(['-94728.2,-5833.7','-94740.1,-5811.8','-94753,-5787.6']);
const here=data=>data.tx===-20&&data.tz===-2&&data.buildings?.some(b=>
  b.t==='train_station'&&b.o?.some(([x,z])=>Math.hypot(x+94764.2,z+5707.8)<.4));
export function forecourtFences(data,list){
  return here(data)?list.filter(b=>b.k!=='fence'||!beds.has(b.p[0].join(','))):list;
}

// Only these mapped walks lead up to the entrance fan. Widths estimated
// from photographs. Preserve both ends and all path and seat bearings.
const paths=new Map([
  ['-94816.9,-5778.2',3.65],['-94715,-5821',4.4],['-94789.4,-5829.4',3.3],
  ['-94733.3,-5934.1',3.5],['-94825.3,-5643.4',4.6],['-94756.9,-5784',3.1],
  ['-94769.6,-5739.9',3.65],['-94774.5,-5742.2',3.65]
]);
export function parkBench(x,z){
  if(x> -94710||x< -94800||Math.abs(z-Z)>127)return false;
  const [u,v]=local(x,z);
  return u> -76 && u<78 && v>114 && v<123;
}

// In the single-height road mesh a rooftop service lane at v=87 would
// descend to the pedestrian doors. Compress only the last parking aisle
// onto the deck. Apply the same mapping at every shared junction.
export function stationWays(data,roads){
  if(!here(data))return;
  for(const r of roads){
    if((r.t==='footway'||r.t==='steps')&&r.w===1.8){
      const width=paths.get(r.p[0].join(','));
      // The underground concourse shares the northern door's starting node.
      if(width && local(...r.p.at(-1))[1]>87)r.w=width;
      continue;
    }
    if(r.t!=='service'||!r.p.some(([x,z])=>x<X+5&&x>X-140&&Math.abs(z-Z)<130))continue;
    r.p=r.p.map(p=>{
      const [u,v]=local(...p);
      if(v<73.4||v>88||u< -94||u>114)return p;
      const weight=Math.min(1,(u+94)/28,(114-u)/32);
      return point(u,v-weight*(v-73.4)*.68);
    });
  }
}

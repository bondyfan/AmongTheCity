// The two car parks at Hůrka are ONE paved polygon. Filling from its
// longest edge puts parked cars in the west service lane. Use the actual
// OSM outline and a subset of the rows visible on the ČÚZK orthophoto.
// The existing cap, ownership, traffic, occupancy and line painter apply.
export function dubinaStalls(lot,pitch,cap) {
  const ring=lot.o;
  if(lot.t!=='parking' || ring.length!==17) return null;
  const match=(x,z)=>ring.some(([a,b])=>Math.abs(a-x)<.2 && Math.abs(b-z)<.2);
  if(!match(3448.2,-1403.1) || !match(3470,-1423) || !match(3527.3,-1434.4)) return null;
  const yaw=Math.atan2(13.9,15.2),c=Math.cos(yaw),s=Math.sin(yaw),out=[];
  function bay(u,v,h) {
    if(out.length>=cap) return;
    out.push({x:3454.8+u*c+v*s,z:-1409.1-u*s+v*c,h,car:null,burned:false});
  }
  // Keep the crossing at the finish and the two service loops clear,
  // including room for the longest pickup at the end of each row.
  for(let i=0;i<6;i++) {
    bay(-25.05,-23+i*pitch,yaw+Math.PI/2);
    bay(-19.1,-23+i*pitch,yaw-Math.PI/2);
  }
  for(let i=0;i<17;i++) {
    bay(9.75+i*pitch,10.15,yaw);
    if(i>=6) bay(9.75+i*pitch,16.05,yaw+Math.PI);
  }
  return out;
}

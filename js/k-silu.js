// Service bay off K Silu, Czech tile 0_0. The tow mission brings its
// removable canopy here. The paved access must survive chunk reloads.
export const SHELTER = { x:3993, z:470, h:3.015 };
export const STOP_HALF_WIDTH=2.85, STOP_HALF_LENGTH=9;
const c=Math.cos(SHELTER.h), s=Math.sin(SHELTER.h);

// u is positive towards the wall, v back towards the approaching van.
export function bayPoint(u,v) {
  return [SHELTER.x+c*u+s*v,SHELTER.z-s*u+c*v];
}
export function bayPosition({x,z}) {
  x-=SHELTER.x; z-=SHELTER.z;
  return {u:c*x-s*z,v:s*x+c*z};
}

// Stations along the bend, offset of the kerb, road height and height
// under the roof. Ramp over the kerb and taper back to the forest floor
// beyond both entrances. Absolute metres, including the footway at -14.
const rows=[
  [-21,-6.05,230.24,230.16],
  [-18,-5.45,230.28,230.46],
  [-14,-4.65,230.34,230.52],
  [-9,-3.65,230.39,230.54],
  [8,-3.5,230.51,230.66],
  [18,-4.6,230.57,230.72],
  [22,-5.1,230.59,230.32],
].map(([v,kerb,road,deck])=>[
  [kerb-1.6,v,road], [kerb-.18,v,road+.15], [kerb+.6,v,deck],
  [4.5,v,deck], [6.5,v,230.23-.005*v],
]);
const faces=[];
for(let i=1;i<rows.length;i++) for(let j=1;j<rows[i].length;j++) {
  const a=rows[i-1], b=rows[i];
  faces.push([a[j-1],b[j-1],b[j]],[a[j-1],b[j],a[j]]);
}

export function serviceBay(id) {
  // Index the apron as paving so grass, undergrowth and rocks respect it.
  const outline=rows.map(r=>r[0]).concat(rows.map(r=>r.at(-1)).reverse());
  return {_id:id,_kSilu:true,t:'service',s:'asphalt',o:outline.map(([u,v])=>bayPoint(u,v))};
}

export function bayPaving(sink,asphalt) {
  const start=sink.mark(), uv=sink.ln.length;
  sink.at(asphalt);
  for(const face of faces) {
    const points=face.flatMap(([u,v,y])=>{
      const [x,z]=bayPoint(u,v);
      return [x,y,z];
    });
    sink.tri(...points,.16,.17,.18);
  }
  // The WebGPU ground pass and tyre contact both read this cleared
  // asphalt tag. Do not change the winter surface of the through lanes.
  for(let i=uv+1;i<sink.ln.length;i+=2) sink.ln[i]=-.5;
  sink.fixFrom(start);
}

export function bayFloor(city,x,z) {
  if(Math.abs(x-SHELTER.x)>11 || Math.abs(z-SHELTER.z)>24 ||
    !city.chunkIndex.get('33,3')?.paved?.some(p=>p._kSilu)) return;
  const {u,v}=bayPosition({x,z});
  // Barycentric height on the actual triangles, including the bevels.
  for(const [a,b,d] of faces) {
    if(v<a[1] || v>Math.max(b[1],d[1])) continue;
    const ux=b[0]-a[0], uz=b[1]-a[1], vx=d[0]-a[0], vz=d[1]-a[1];
    const det=ux*vz-uz*vx;
    const t=((u-a[0])*vz-(v-a[1])*vx)/det, r=((v-a[1])*ux-(u-a[0])*uz)/det;
    if(t>=0 && r>=0 && t+r<=1) return a[2]+t*(b[2]-a[2])+r*(d[2]-a[2]);
  }
}

export function blocksBay(t,reach) {
  const {u,v}=bayPosition(t);
  // The road bends away here. Keep the sightline to the entry board clear.
  if(v>22+reach) return v<=36+reach && Math.abs(u+.33*(v-12.4))<=2.25+reach;
  return Math.abs(u)<=5+reach && v>=-21-reach;
}

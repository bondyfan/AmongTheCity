// Some coaches batch the upholstery, inner panels and exterior paint into
// one mesh. Keep outdoor shading on that mesh up to the cabin boundary.
export const TRAIN_BODY = 113;
export const TRAIN_GLASS = 114;

// One cone for the leading pair. The shared lamps sit outside both LODs.
// The front is local +X and the lens bounds follow the banking coach.
export function trainBeam(lights,mesh,centre,eye) {
  const x=centre.x-eye.x, y=centre.y-eye.y, z=centre.z-eye.z;
  if(x*x+y*y+z*z>=85*85) return;
  const m=mesh.matrixWorld.elements;
  // Start just behind the bezel so the combined source doesn't paint a
  // third hotspot in the middle of the grille.
  lights.push({x:x-.09*m[0],y:y-.09*m[1],z:z-.09*m[2],dx:m[0],dy:m[1],dz:m[2],trainBeam:true});
}

export function packTrain(data,start,u,eye) {
  const m=u.train.matrixWorld.elements;
  data.set(m,start);
  data[start+12]=m[12]-eye.x;
  data[start+13]=m[13]-eye.y;
  data[start+14]=m[14]-eye.z;
  data.set(u.layout,start+16);
}

export const trainShader=/* wgsl */`
fn coachColour(slot:u32,pos:vec3f,normal:vec3f,base:vec3f,outdoor:vec3f,person:bool) -> vec3f {
  let coach=bones[slot];
  let plan=bones[slot+1u];
  let axes=mat3x3f(coach[0].xyz,coach[1].xyz,coach[2].xyz);
  var p=(pos-coach[3].xyz)*axes;
  let n=normal*axes;
  let ends=plan[0];
  let lamps=plan[1];
  let classic=lamps.w>0.;
  // The Kolín train has all three cars in one coordinate system.
  if(classic) {p.x-=26.7*round((p.x-3.)/26.7);}
  let side=abs(p.z);
  if(!person && (p.x<ends.x || p.x>ends.y || p.y<.15 || p.y>2.71 || side>lamps.x-.04)) {
    return outdoor;
  }

  let along=fract((p.x-ends.z)/lamps.z)-.5;
  let aisle=1.-smoothstep(.38,1.08,side);
  let bay=1.-smoothstep(.29,.52,abs(along));
  let saloon=smoothstep(-.45,.35,min(p.x-ends.z,ends.w-p.x));
  let height=smoothstep(.15,2.4,p.y);
  let strip=abs(side-lamps.y);
  let pool=1./(1.+strip*strip*(.5+1.6*height));
  // Diffuse spill from the strips and the smaller lamps under the racks.
  // Across a bay, tables catch more light than the feet under the seats.
  let dir=normalize(vec3f(-along*.68,max(.38,2.64-p.y),lamps.y*clamp(p.z*3.,-1.,1.)-p.z));
  let wrap=.38+.62*max(0.,dot(n,dir));
  let bounce=.16+.115*height+.055*n.y;
  let direct=(.36+.14*height)*pool*wrap*(.86+.14*bay);
  let reading=select(.16,0.,classic)*(1.-aisle)*bay*(1.-smoothstep(1.87,2.19,p.y))*wrap;
  let footwell=mix(.43+.51*aisle,1.,smoothstep(.18,.88,p.y));
  let tint=mix(vec3f(1.),plan[2].rgb,.64);
  let ceiling=smoothstep(2.57,2.67,p.y)*(.08+.19*pool*bay);
  let lamp=tint*((bounce+direct+reading)*footwell+ceiling)*(.84+.16*saloon);
  let gain=frame.iris.z*min(1.,frame.iris.y);
  let day=1.-frame.ambient.w;
  let window=day*(.11+.28*(1.-aisle))*(.67+.33*n.y);
  if(person) {
    return base*(lamp*1.25+vec3f(.046)+vec3f(.84,.93,1.)*window)*gain;
  }
  // Keep the daylight variation at the windows without brightening the
  // same surfaces twice or letting the platform flood the car at night.
  return base*lamp*gain*(1.-.39*day)+outdoor*(.06+.69*day);
}
`;

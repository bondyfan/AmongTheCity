// Static chunk meshes have no skeleton. Reserve -1 for retained transforms
// and use -2-slot for a passage in the same frame's matrix storage.
export function packPassage(draws, site, eye, reserve) {
  const cached=draws.passages.get(site);
  if (cached!==undefined) return cached;
  const {x,z,c,s,under,flights,cuts,ceiling}=site;
  const count=flights.length+(cuts?.length ?? 0);
  const start=draws.boneCount, tag=-2-start/16;
  draws.passages.set(site,tag);
  draws.boneCount+=16*(1+Math.ceil(count/2));
  const data=draws.bones=reserve(draws.bones,draws.boneCount);
  data.set([x-eye.x,z-eye.z,ceiling.value-eye.y,count,c,s,-s,c,
    under.u0-1,under.v0-1,under.u1+1,under.v1+1],start);
  for (let i=0;i<count;i++) {
    const {span:r,below=0}=flights[i] ?? cuts[i-flights.length];
    data.set([r.u0-.01,r.v0-.01,r.u1+.01,r.v1+.01,below],start+16+i*8);
  }
  return tag;
}

export const passageShader=/* wgsl */ `
fn passageOpening(tag:f32,p:vec3f) -> bool {
  let slot=u32(-tag-2.);
  let site=bones[slot];
  let origin=site[0];
  if (p.y>=origin.z) {return false;}
  let d=p.xz-origin.xy;
  let uv=vec2f(dot(d,site[1].xy),dot(d,site[1].zw));
  if (any(uv<site[2].xy) || any(uv>site[2].zw)) {return false;}
  for (var i=0u;i<u32(origin.w);i++) {
    let pair=bones[slot+1u+i/2u];
    let row=2u*(i%2u);
    let r=pair[row];
    if (p.y<origin.z-pair[row+1u].x && all(uv>r.xy) && all(uv<r.zw)) {return true;}
  }
  return false;
}
`;

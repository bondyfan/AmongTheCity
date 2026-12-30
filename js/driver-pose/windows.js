// Each opening occupies a header and 33 pairs of edge coordinates, padded
// to five matrices. Only real near cabins use these slots after the door.
export const driverWindows = /* wgsl */ `
fn windowSpan(base:u32, i:u32) -> vec2f {
  let k=i+4u;
  let pair=bones[base+k/8u][(k/2u)%4u];
  return select(pair.xy,pair.zw,(k&1u)!=0u);
}
fn driverOpening(p:vec3f, first:u32, count:u32) -> bool {
  for (var i=0u; i<count; i++) {
    let base=first+5u*i;
    let a=bones[base][0];
    let d=bones[base][1];
    let q=select(select(p.zyx,p.xyz,a.x==2.),p.xzy,a.x==0.);
    if (q.y<a.y || q.y>a.w || q.z<d.x || q.z>d.y) { continue; }
    let r=clamp((q.y-a.y)*a.z,0.,32.);
    let j=min(31u,u32(r));
    let span=mix(windowSpan(base,j),windowSpan(base,j+1u),r-f32(j));
    if (q.x>=span.x && q.x<=span.y) { return true; }
  }
  return false;
}
`;

export const paneFinish = /* wgsl */ `
      if (!front && item.uv.x== -3.) {
        rgb=vec3f(.046,.051,.056)*lit;
        alpha=1.;
      }
    } else if (kind==29.) {
      let city=cityReflection(v.position,refl,skyColor,45.);
      let coat=mix(city,vec3f(dot(city,vec3f(.28,.58,.14))),.34);
      let view=clamp(abs(dot(n,eye)),0.,1.);
      if (v.params.x>0.) {
        // UVs measure distance to each exposed edge in metres. Broaden
        // subpixel cuts slightly, reducing their energy as they recede.
        let facet=v.params.x-1.;
        let band=clamp(pixel*.86,vec2f(.0012),vec2f(.008));
        let line=(1.-smoothstep(.16*band,band,v.uv))*min(vec2f(1.),.004/max(pixel,vec2f(.001)));
        let edge=max(line.x,line.y);
        let grazing=pow(1.-view,3.);
        let flash=pow(clamp(dot(n,h)+.013*(facet-.5),0.,1.),360.);
        let tint=vec3f(.61,.85,.91);
        let face=coat*tint*(.27+.36*facet+.32*grazing)+lit*tint*.095;
        let cut=tint*(.46+.47*facet)*(lit+.32*skyFill)+coat*.36;
        rgb=mix(face,cut,edge)+sun*flash*(.38+.69*edge);
        alpha=.35+.17*facet+.18*grazing+.28*edge;
      } else {
        let filmWeight=.23+.46*pow(1.-view,2.);
        rgb=select(vec3f(.025,.034,.045)*(.95-.81*night),coat*vec3f(.31,.36,.41)+sun*spec*1.6,front);
        alpha=mix(select(.57,filmWeight,front),.95,item.more.y);
        rgb*=1.-.7*item.more.y;
      }
`;

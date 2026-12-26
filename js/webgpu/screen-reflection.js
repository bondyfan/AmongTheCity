export const screenReflection = /* wgsl */ `
// Trace against the resolved scene, never against the car's own depth.
// Reject intersections at silhouettes or outside the view. The world
// material has already shaded those directions from the local maps.
fn vehicleScene(uv:vec2f,mask:f32,c:vec3f) -> vec3f {
  let id=(pack2x16float(vec2f(mask,0.))&65535u)-0x4000u;
  if (id>=12288u) { return c; }
  let inv=u.size.xy;
  let d=linearDepth(raw(uv/inv));
  let grid=vec2f(f32(id%96u)/95.,f32((id/96u)%64u)/63.)*2.-1.;
  let v=vec3f(grid,1.-abs(grid.x)-abs(grid.y));
  let ray=normalize(vec3f(v.xy-clamp(-v.z,0.,1.)*sign(v.xy),v.z));
  let scale=vec2f(1.,-1.)/inv/u.camera.x;
  let start=vec3f((uv-.5)*scale,1.)*d;
  var span=.44;
  var last=0.;
  for (var i=0;i<13;i++) {
    let p=start+ray*span;
    if (p.z<.35) { break; }
    let at=p.xy/p.z/scale+.5;
    let edge=min(at,1.-at);
    if (min(edge.x,edge.y)<.003) { break; }
    let z=linearDepth(raw(at/inv));
    if (z<p.z && textureLoad(scene,vec2i(at/inv),0).a> -2.) {
      var lo=last;
      var hi=span;
      for(var j=0;j<4;j++) {
        let mid=(lo+hi)*.5;
        let q=start+ray*mid;
        let pt=q.xy/q.z/scale+.5;
        if (linearDepth(raw(pt/inv))<q.z && textureLoad(scene,vec2i(pt/inv),0).a> -2.) {
          hi=mid;
        } else { lo=mid; }
      }
      let hit=start+ray*hi;
      let st=hit.xy/hit.z/scale+.5;
      let error=abs(linearDepth(raw(st/inv))-hit.z);
      let fade=(1.-smoothstep(.07,.34+hi*.052,error))*smoothstep(.008,.08,min(edge.x,edge.y))
        *smoothstep(.18,.68,hi)*(1.-smoothstep(12.,19.,d));
      var colour=textureSampleLevel(scene,bilinear,st,0.).rgb;
      // On dry clearcoat a road tile should spread across the lacquer
      // instead of reading like a second sharp image printed on the door.
      if (u.sun.w>.001) {
        let span=inv*min(5.,1.4+hi*.32);
        let a=textureSampleLevel(scene,bilinear,st+span,0.).rgb;
        let b=textureSampleLevel(scene,bilinear,st-span,0.).rgb;
        let c1=textureSampleLevel(scene,bilinear,st+span*vec2f(-1.,1.),0.).rgb;
        let d1=textureSampleLevel(scene,bilinear,st-span*vec2f(-1.,1.),0.).rgb;
        colour=mix(colour,.25*(a+b+c1+d1),u.sun.w*.73);
      }
      let fres=pow(1.+min(0.,dot(normalize(start),ray)*.5-.5),3.);
      let weight=(select(.075,.16,id>=6144u)+.37*fres)*(1.-.47*u.sun.w);
      return mix(c,min(colour,vec3f(2.)),fade*weight);
    }
    last=span;
    span=span*1.51+.16;
  }
  return c;
}

// Negative HDR alpha above -2 marks opaque wet paving and water. Normal
// alpha blending attenuates the mask under glass, people and contact shadows.
// Reconstruct the camera ray with forward +Z and reflect about world up.
fn reflectedScene(uv:vec2f,mask:f32,c:vec3f) -> vec3f {
  let inv=u.size.xy;
  let depth=linearDepth(raw(uv/inv));
  let water=mask>1.;
  if (depth>select(125.,350.,water) || depth<.32) { return c; }
  let gain=mask;
  let speed=vec2f(1.,-1.)/inv/u.camera.x;
  let r=vec3f((uv-.5)*speed,1.);
  let up=u.up.xyz;
  let angle=-dot(r,up);
  if (angle<.009) { return c; }
  if (water) {
    // HDR alpha encodes the reflected ray's elevation. Reconstruct the
    // horizontal direction from the view ray, keeping the camera roll.
    let brook=mask>1.86;
    let slope=clamp(select(mask-1.5,(mask-1.93)/.18,brook),-.35,.35);
    let lift=abs(angle+2.*slope*length(r))+.002;
    let ray=r+up*(angle+lift);
    if (ray.z<.08) { return c; }
    var travel=select(.56+.11*depth,.11+.041*depth,brook);
    for (var j=0;j<12;j++) {
      let q=r*depth+ray*travel;
      let at=q.xy/q.z/speed+.5;
      if (any(at<vec2f(0.)) || any(at>vec2f(1.))) { break; }
      let d=linearDepth(raw(at/inv));
      if (d<q.z && d>depth+.06) {
        let span=(d-depth)/ray.z;
        let hit=(r.xy*depth+ray.xy*span)/d/speed+.5;
        let z=linearDepth(raw(hit/inv));
        let height=(span*lift-depth*angle)*z/d+depth*angle;
        let edge=abs(hit-.5);
        let fade=smoothstep(.008,.11,height)*(1.-smoothstep(.055,.31,abs(z-d)/max(1.,d)))
          *(1.-smoothstep(.474,.5,max(edge.x,edge.y)))*(1.-smoothstep(215.,350.,d));
        if (fade>.04) {
          let sampleColor=textureSampleLevel(scene,bilinear,hit,0.);
          if (sampleColor.a>=-1.) {
            let grazing=pow(1.-clamp(angle/length(r)+slope,0.,1.),4.);
            let weight=select(min(.88,.14+.88*grazing),.08+.31*grazing,brook);
            let blur=inv*vec2f(.56,1.42)*smoothstep(4.,38.,span);
            let colour=.5*sampleColor.rgb+.25*(textureSampleLevel(scene,bilinear,hit-blur,0.).rgb
                        +textureSampleLevel(scene,bilinear,hit+blur,0.).rgb);
            return mix(c,min(colour,vec3f(3.5)),weight*fade);
          }
        }
      }
      travel=travel*1.94+select(.84,.24,brook);
      if (travel>select(560.,52.,brook)) { break; }
    }
    return c;
  }
  let reflected=r+up*(2.*angle);
  let end=r*depth+reflected*min(96.,depth*6.);
  if (end.z<.5) { return c; }
  // Sample tightly near the contact point, then span the horizon.
  let line=(end.xy/end.z-r.xy)/speed;
  let z0=1./depth;
  let z1=1./end.z;
  // At grazing angles several early steps can still address the origin
  // texel. Testing it against a progressively deeper ray made a whole
  // row of reflections switch off as the first step fell below 0.5 px.
  let spanPx=length(line/inv);
  if (spanPx<=1.5) { return c; }
  let bend=(mask-.45)*min(.006,.085*length(line));
  let jitter=vec2f(bend*.25,bend);
  let start=1.25/spanPx;
  var prev=start;
  for (var i=1;i<=15;i++) {
    let t=f32(i)*(1./15.);
    let k=mix(start,1.,t*(.35+.65*t));
    let at=uv+line*k+jitter*min(k*2.7,1.);
    if (any(at<vec2f(0.)) || any(at>vec2f(1.))) { break; }
    let surface=linearDepth(raw(at/inv));
    let expected=1./mix(z0,z1,k);
    if (surface<expected-.024) {
      // Refine the intersection. Foreground obstructions must not reflect
      // onto a river behind them or back onto the road through the dashboard.
      var lo=prev;
      var hi=k;
      for(var j=0;j<3;j++) {
        let q=(lo+hi)*.5;
        let testUV=uv+line*q+jitter*min(q*2.7,1.);
        if (linearDepth(raw(testUV/inv))<1./mix(z0,z1,q)) { hi=q; } else { lo=q; }
      }
      let hit=uv+line*hi+jitter*min(hi*2.7,1.);
      let z=1./mix(z0,z1,hi);
      let err=z-linearDepth(raw(hit/inv));
      let tolerance=1.3+z*.13;
      if (err>tolerance) { break; }
      let margin=min(hit,1.-hit);
      let fade=smoothstep(.002,.063,min(margin.x,margin.y))*(1.-smoothstep(70.,125.,depth));
      let span=inv*vec2f(.9,2.4)*(1.1-gain)*2.1;
      let centre=textureSampleLevel(scene,bilinear,hit,0.);
      var color=centre.rgb*.5;
      color+=.25*(textureSampleLevel(scene,bilinear,hit+span,0.).rgb+textureSampleLevel(scene,bilinear,hit-span,0.).rgb);
      let fres=pow(1.-clamp(angle/length(r),0.,1.),3.);
      let confidence=smoothstep(1.5,8.,spanPx)*smoothstep(.009,.036,angle)
        *(1.-smoothstep(.44*tolerance,tolerance,err))*smoothstep(.025,.12,gain);
      let weight=gain*(.24+.56*fres)*confidence;
      return mix(c,min(color,vec3f(3.)),fade*weight);
    }
    prev=k;
  }
  return c;
}
`;

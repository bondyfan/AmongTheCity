// The survey has a conservative floor under the streaming window. Recover
// its ridges *inside* the overlap, before a 120 m strip can disappear.
export const islandVertex = /* wgsl */ `
  if (item.surface.w==82.) {
    let edge=frame.ridgeEdge;
    let q=abs(p.xz-edge.xy);
    let d=max(q.x,q.y);
    let band=frame.islandBand.z;
    let far=mix(smoothstep(edge.w+40.,edge.w+155.,d),
                smoothstep(edge.w-540.,edge.w-170.,d),band);
    p.y=mix(p.y,v.position.w-frame.eye.y,far);
  }
  if (item.surface.w==3. && item.glow.w== -3. && v.position.w<2.5) {
    let d=max(abs(p.x),abs(p.z));
    let band=frame.islandBand;
    let y=p.y+frame.eye.y;
    let lod=smoothstep(band.x,band.y,d)*band.z;
    out.finish.y=y;
    if (lod>0. && y>.15) {
      // The cover grid holds a sample every ten metres. Filter the
      // height across groves so a clearing retains a soft margin.
      let q=p.xz+frame.eye.xz;
      let st=(q+5.)/14400.;
      let h=textureSampleLevel(emission,texSampler,st,0.).x*63.75;
      let distant=smoothstep(2200.,3300.,d);
      let coast=smoothstep(.35,2.4,y);
      let canopy=mix(smoothstep(1.,10.,h),.94,distant);
      out.finish.x=lod*coast*canopy;
      // The 4 m terrain carries real relief under the crowns. Taper
      // their height over the low beach and keep bare rock visible.
      let lift=smoothstep(1.,13.,y)*(1.-smoothstep(.72,.93,d/max(1.,band.w)));
      if (lift>0.) {
        let offset=vec2f(6.,6.)/14400.;
        let a=textureSampleLevel(emission,texSampler,st+offset,0.).x;
        let b=textureSampleLevel(emission,texSampler,st-offset,0.).x;
        let c=textureSampleLevel(emission,texSampler,st+vec2f(offset.x,-offset.y),0.).x;
        let e=textureSampleLevel(emission,texSampler,st+vec2f(-offset.x,offset.y),0.).x;
        let grove=(a+b+c+e)*15.9375;
        let top=noise(islandPoint(p.xyz)*.103);
        let height=min(22.,mix(h,grove,.62))*(.48+.38*top);
        p.y+=lod*lift*mix(height,7.,distant);
      }
    }
  }
`;

// Use a local origin for fine detail. All three layers (sea, land and
// cloud shadows) use metres in the same frame and follow the live clock.
export const islandLight = /* wgsl */ `
fn islandPoint(p:vec3f) -> vec2f {
  return p.xz+vec2f(frame.eye.x,frame.eye.z+96000.);
}
fn islandDay() -> f32 {
  return frame.islandBand.z*smoothstep(.03,.44,frame.solar.y)*(1.-frame.daylight.z);
}
fn tradeShade(q:vec2f,y:f32) -> f32 {
  let drift=frame.sky.x*vec2f(2.7,.95);
  let ray=frame.solar.xz/max(.38,frame.solar.y);
  let p=(q+ray*(1260.-y)-drift)*.00128;
  let bank=noise(p)*.62+noise(p*2.7+17.)*.26+noise(p*6.4)*.12;
  return smoothstep(.47,.74,bank);
}
fn islandHorizon() -> vec3f {
  return mix(frame.haze.rgb,vec3f(.55,.79,.97),.85*islandDay());
}
fn islandSky(col:vec3f,ray:vec3f,t:f32) -> vec3f {
  let k=islandDay();
  let h=max(0.,ray.y);
  let layer=mix(frame.zenith.rgb*vec3f(.8,.89,1.),islandHorizon(),exp(-h*7.4));
  let air=mix(col,layer,k*(1.-smoothstep(.04,.34,h)));
  if (h<=0. || h>=.19 || k==0.) { return air; }
  // Sample an annulus around the eye, so the bank has no azimuth seam.
  // The actual volumetric clouds pass in front of this distant layer.
  let site=ray.xz*(5.2+h*11.)+islandPoint(vec3f(0.))*.00046-t*vec2f(.00124,.00044);
  let vapour=.64*cumulus(site)+.36*cumulus(site*3.42);
  let top=smoothstep(.04,.18,h);
  let base=smoothstep(0.,.042,h);
  let body=smoothstep(.398,.625,vapour-.22*top);
  let detail=cumulus(site*7.);
  let light=smoothstep(.02,.13,h+.048*(detail-.5));
  let colour=mix(vec3f(.46,.656,.879),vec3f(1.34,1.30,1.22),light);
  return mix(air,colour,body*.87*base*(1.-top)*k);
}
`;

export const islandSurface = /* wgsl */ `
  // Use the original survey normal to light the whole hillside. Shading
  // with only the normals of the lifted triangles obscures the valleys.
  if (frame.islandBand.z>0. && (kind==82. ||
      (kind==3. && item.glow.w== -3. && v.params.x>=0. && v.params.x<2.5))) {
    let far=kind==82.;
    let q=islandPoint(v.position);
    let y=select(v.finish.y,v.position.y+frame.eye.y,far);
    let blend=select(smoothstep(frame.islandBand.x,frame.islandBand.y,
      max(abs(v.position.x),abs(v.position.z))),1.,far)*frame.islandBand.z;
    if (blend>0. && y>-.8) {
      let facet=normalize(cross(dpy,dpx)+vec3f(0.,1e-8,0.));
      let slope=normalize(select(v.normal,mix(v.normal,facet,.26),far));
      let sun=frame.solar.xz/max(.08,length(frame.solar.xz));
      let faces=dot(slope.xz,sun);
      let day=islandDay();
      let shade=tradeShade(q,y);
      let mass=noise(q*.0058);
      let grove=noise(q*.024+mass*1.6);
      let glade=smoothstep(.08,.94,grove*.58+mass*.42);
      let coast=smoothstep(.38,3.8,y);
      let forest=select(v.finish.x,blend*coast,far);
      let ridge=smoothstep(2300.,3800.,distance);
      // Include the lifted height here. The ground beneath a stand of
      // trees can be almost level even on the seaward face of its crown.
      let face=1.-smoothstep(.42,.82,abs(facet.y));
      let tangent=vec2f(.79,.61);
      let section=vec2f(dot(q,tangent),v.position.y+frame.eye.y);
      var leaf=vec4f(.5);
      var light=1.;
      if (!far && forest>.001 && ridge<1.) {
        // Keep both scales in metres and filter their projected area.
        let uv=q+vec2f(5.,-3.)*grove;
        let gx=dpx.xz;
        let gy=dpy.xz;
        let crown=textureSampleGrad(albedo,groundSampler,uv/334.,gx/334.,gy/334.);
        let fine=textureSampleGrad(albedo,groundSampler,uv/143.,gx/143.,gy/143.);
        leaf=mix(crown,fine,.43);
        let blocker=textureSampleGrad(albedo,texSampler,(uv+sun*4.)/334.,gx/334.,gy/334.);
        light=1.-.65*smoothstep(.02,.43,blocker.b-crown.b)*day;
        if (face>0.) {
          let sx=vec2f(dot(gx,tangent),dpx.y);
          let sy=vec2f(dot(gy,tangent),dpy.y);
          let side=textureSampleGrad(albedo,groundSampler,section/166.,sx/166.,sy/166.);
          leaf=mix(leaf,side,face);
          light=mix(light,1.,face);
        }
      }
      // The 40 m mesh needs finer relief than its interpolated normals.
      // Use the same world coordinates in both tiers of the overlap.
      let grit=noise(q*.081+grove*1.7);
      let clump=noise(q*.145+mass*6.);
      let distant=.43*grove+.30*grit+.27*clump;
      let variation=smoothstep(.09,.92,mix(leaf.a,distant,ridge)*.65+glade*.35);
      var trees=mix(vec3f(.008,.053,.025),vec3f(.122,.196,.034),variation);
      trees=mix(trees,trees*vec3f(.58,.82,1.35),smoothstep(80.,490.,y));
      // On granite faces sample a vertical section as well. A top-down
      // projection alone stretches foliage along the waterline cliffs.
      let cliff=max(1.-smoothstep(.53,.87,slope.y),.52*face*(1.-smoothstep(5.,21.,y)))*coast;
      let cracks=noise(section*.19+grit*2.);
      let rock=cliff*smoothstep(.22,.6,grove*.62+cracks*.38);
      let granite=mix(vec3f(.042,.038,.029),vec3f(.39,.34,.25),cracks*.71+mass*.29);
      let micro=mix(light*(.20+1.75*leaf.b),.42+.91*distant,ridge);
      let direction=smoothstep(-.42,.45,faces);
      let exposure=mix(vec3f(.43,.62,.78),vec3f(1.35,1.26,.93),direction);
      let wet=mix(vec3f(.48,.413,.255),vec3f(.82,.71,.50),glade);
      let beach=1.-smoothstep(.48,2.65,y+grove*.9);
      let growth=mix(trees*micro*(.72+.57*clump),granite,rock);
      base=mix(base,growth,forest);
      base=mix(base,wet,beach*blend);
      base*=mix(vec3f(1.),exposure,day*forest);
      base*=1.-.43*shade*blend*day;
      let lobe=(leaf.rg*2.-1.)*(1.-ridge);
      let raised=normalize(mix(slope,facet,.2)+vec3f(lobe.x,.06,lobe.y)*1.24);
      n=normalize(mix(n,raised,forest));
      rough=mix(rough,.94,blend);
    }
  }
`;

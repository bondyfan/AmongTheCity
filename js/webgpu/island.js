// Follow the same measured canopy and band as mahe/flight-terrain. Apply
// the lift after decoding quantised positions so it remains in metres.
export const islandVertex = /* wgsl */ `
  if (item.surface.w==82.) {
    let edge=frame.ridgeEdge;
    let q=abs(p.xz-edge.xy);
    let far=smoothstep(edge.w+40.,edge.w+155.,max(q.x,q.y));
    p.y=mix(p.y,v.position.w-frame.eye.y,far);
  }
  if (item.surface.w==3. && item.glow.w== -3. && v.position.w<2.5) {
    let d=max(abs(p.x),abs(p.z));
    let band=frame.islandBand;
    let y=p.y+frame.eye.y;
    let lod=smoothstep(band.x,band.y,d)*band.z*smoothstep(.8,3.2,y);
    let st=(p.xz+frame.eye.xz+5.)/14400.;
    let h=textureSampleLevel(emission,texSampler,st,0.).x*63.75;
    let density=smoothstep(2.,12.,h);
    let far=smoothstep(2150.,3100.,d);
    out.finish.x=lod*mix(density,.82,far);
    let rise=min(21.,h)*density*.74*smoothstep(.8,6.,y);
    p.y+=lod*mix(rise,7.,far)*(1.-smoothstep(.76,.94,d/max(1.,band.w)));
  }
`;

export const islandSurface = /* wgsl */ `
    if (item.glow.w== -3. && v.finish.x>.001) {
      let q=v.position.xz+frame.eye.xz;
      let grove=noise(q*.026);
      let leaf=textureSampleGrad(albedo,texSampler,(q+vec2f(7.,-4.)*grove)/256.,dx/256.,dy/256.);
      let hue=smoothstep(.13,.88,leaf.a*.67+grove*.33);
      let cover=mix(vec3f(.014,.081,.028),vec3f(.192,.255,.045),hue)*(.26+1.38*leaf.b);
      let ridge=smoothstep(2300.,3800.,distance);
      base=mix(base,mix(cover,vec3f(.063,.133,.029),ridge*.78),v.finish.x);
      let slope=(leaf.rg*2.-1.)*(1.-ridge);
      let facet=normalize(cross(dpy,dpx)+vec3f(0.,1e-8,0.));
      n=normalize(mix(n,facet+vec3f(slope.x,0.,slope.y)*1.7,v.finish.x*.8));
    }
`;

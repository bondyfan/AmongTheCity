export const interior = /* wgsl */ `
// The lamp casts a sharper shadow close to a pillar than across the cabin.
// Keep a solid core even in the narrowest pillar.
fn cabPaneEdge(margin:f32,t:f32,w:f32) -> f32 {
  let radius=.007+.025*clamp(t,0.,1.24);
  return smoothstep(-radius,radius,margin-.004)*step(0.,t)*step(.001,w);
}

// Same car-local planes as cabin-light.js. Distances are in metres.
fn openPane(p:vec3f,d:vec3f,side:f32) -> f32 {
  let screen=frame.screen;
  let trim=frame.trim;
  var w=screen.w*d.y-d.z;
  var t=(p.z-screen.z-screen.w*(p.y-screen.x))/max(w,.0001);
  let x=p.x+t*d.x;
  var y=p.y+t*d.y;
  let a=min(min(y-screen.x,screen.y-y),trim.x-trim.y*(y-screen.x)-abs(x)-.032);
  let front=cabPaneEdge(a,t,w);
  w=side*d.x+trim.y*d.y;
  t=(trim.x-side*p.x-trim.y*(p.y-screen.x))/max(w,.0001);
  y=p.y+t*d.y;
  let z=p.z+t*d.z;
  let edge=screen.z+screen.w*(y-screen.x);
  let b=min(min(y-frame.sill.x,screen.y-y),min(z-edge-.052,trim.w-z));
  let window=cabPaneEdge(min(b,abs(z-trim.z)-.056),t,w);

  // Below the belt line the ray must also clear the top of the fascia.
  // Compare at sill height, scaled by d.y to avoid another division.
  let belt=p.y-frame.sill.x;
  let clearance=(p.z-frame.sill.w)*d.y-min(belt,0.)*d.z;
  let exposed=smoothstep(-.014,.016,max(belt+.021,clearance));
  return max(front,window)*exposed;
}

// Bounded reflection lobe. Reuse the view reflection for both lamps
// and the wider instrument panel, including when view and light oppose.
fn cabinGlint(alignment:f32,width:f32) -> f32 {
  let lobe=width/(width+max(0.,1.-alignment));
  return lobe*lobe;
}

fn cabinLight(p:vec3f,normal:vec3f,eye:vec3f,base:vec3f,rough:f32) -> vec3f {
  let n=(frame.carLocal*vec4f(normal,0.)).xyz;
  let v=(frame.carLocal*vec4f(eye,0.)).xyz;
  let height=smoothstep(-.32,.04,p.y-frame.sill.x);
  let albedo=base/(1.+3.*base);
  let ray=reflect(-v,n);
  let grazing=1.-clamp(dot(n,v),0.,1.);
  let edge=grazing*grazing*grazing;
  let width=.012+.19*rough*rough;
  let shine=(.012+.115*(1.-rough)*(1.-rough))*(1.+1.4*edge);

  // The cluster faces the driver (+Z). Give it a finite radius and
  // a broader horizontal reach across the hands than down into the lap.
  let dial=frame.sill.yzw-p;
  let dir=dial*inverseSqrt(dot(dial,dial)+.0064);
  let glow=smoothstep(.0,.105,-dial.z)*exp2(-dot(dial*dial,vec3f(5.,13.,6.)));
  let facing=clamp(.17+.86*dot(n,dir),0.,1.);
  let echo=cabinGlint(dot(ray,dir),width+.13);
  let fill=vec3f(.68,.84,1.)*(.18+.82*height);
  let sky=clamp(.74+.29*n.y+.32*n.x*p.x,.25,1.);
  var sum=fill*(.0012+albedo*.017)*sky;
  sum+=fill*glow*facing*(albedo*.075+.003+.006*edge+.32*shine*echo);

  for (var i=0;i<2;i++) {
    let light=frame.cabLights[i];
    if (light.w<=0.) { continue; }
    let delta=light.xyz-p;
    let d=delta*inverseSqrt(max(.0001,dot(delta,delta)));
    let access=openPane(p,d,sign(light.x))*(.09+.91*height);
    if (access<=0.) { continue; }
    let incidence=dot(n,d);
    let wrap=.13*rough;
    let diffuse=max(0.,incidence*(1.-wrap)+wrap);
    let glint=cabinGlint(dot(ray,d),width)*max(0.,incidence);
    sum+=frame.cabTint[i].rgb*light.w*access*(albedo*diffuse*(.54+.15*edge)+shine*glint);
  }
  return sum;
}
`;

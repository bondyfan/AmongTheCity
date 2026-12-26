import { FRONT } from './street-instance.js';

export const frontShader = /* wgsl */ `
${Object.entries(FRONT).map(([name,value])=>'const FRONT_'+name.toUpperCase()+'='+value+'.;').join('\n')}

// Integrate wire thickness over the projected footprint. When wires are
// smaller than a pixel, coverage tends to the area of a single opening.
fn wireCoverage(uv:vec2f,fw:vec2f) -> f32 {
  let cells=vec2f(18.,9.);
  let pixel=max(vec2f(.0001),fw*cells);
  let d=abs(fract(uv*cells+.5)-.5);
  let r=vec2f(.041,.023);
  let bands=clamp((r+.5*pixel-d)/pixel,vec2f(0.),min(vec2f(1.),2.*r/pixel));
  let cover=mix(bands,2.*r,smoothstep(vec2f(.35),vec2f(1.),pixel));
  return 1.-(1.-cover.x)*(1.-cover.y);
}
fn streetLeaf(c:vec3f,item:Item) -> vec3f {
  let phase=fract(dot(item.model[0].xz,vec2f(1.71,2.38)));
  let light=smoothstep(.47,.94,c.r/max(.01,c.g));
  return deciduous(c,.55*light+.45*phase)*(1.-.2*frame.weather.y);
}

// These panels supply their own signed distance to the closest jamb,
// sill and lintel. Stone courses instead supply all four edge distances.
fn frontCoat(v:Varying,item:Item,kind:f32,tint:vec3f,n:vec3f,fw:vec2f,dx:vec3f,dy:vec3f) -> Ground {
  let span=abs(dx)+abs(dy);
  let avenue=kind==FRONT_AVENUE;
  let shell=kind==FRONT_SHELL;
  let world=v.position+frame.eye.xyz;
  let u=vec2f(-n.z,n.x);
  let site=select(vec2f(dot(v.position.xz+frame.ground.xy,u),world.y),world.xz,abs(n.y)>.82);
  let st=select(site,v.uv,avenue);
  let material=round(v.params.x);
  let pixel=max(.0005,max(length(span.xz),span.y));
  let near=1.-smoothstep(.028,.12,pixel);
  let domestic=shell || (kind==FRONT_HOUSE && material==3.);
  // Keep the aggregate off the axes of the larger patches. Fade it
  // at its projected size before the individual grains start to crawl.
  let fine=domestic && item.surface.x<1.;
  let grainUV=select(st*26.,mat2x2f(44.,31.,-31.,44.)*st,fine);
  let grain=(noise(grainUV)-.5)*(1.-smoothstep(.012,.046,pixel*select(1.,2.08,fine)));
  let fleckUV=select(st*6.4,mat2x2f(11.,-5.,5.,11.)*st,fine);
  let fleck=(noise(fleckUV)-.5)*select(1.,.68*near,fine);
  let plasterPatch=noise(st*.81)-.5;
  let streak=noise(st*vec2f(4.1,.37))-.5;
  let age=.25*plasterPatch+.15*fleck+.28*grain+.11*streak;
  var c=tint;
  var rough=.84;
  var height=0.;
  var relief=.066;
  let plastered=domestic || (avenue && material==1.);
  if (plastered) {
    height=select(v.params.y,v.uv.y,avenue);
    if (!avenue) {
      let cap=select(v.params.z,item.uv.y-world.y,shell);
      height=select(height,world.y-item.uv.x,shell);
      c=select(item.uv.xyz,item.color.rgb,shell)*(.55+.45*smoothstep(-.14,.86,cap+.07*plasterPatch));
    }
    let base=1.-smoothstep(.31,1.44,height+.39*fleck);
    let wear=select(item.surface.x,1.,avenue);
    let loss=smoothstep(.17,.22+.38*pixel,plasterPatch+.37*fleck+.15*grain)*base*wear;
    c*=1.+age*wear-.22*base;
    c=mix(c,vec3f(.29,.215,.149)*(1.+age*1.52),loss*.76);
    if (avenue && v.finish.z>.01) {
      let q=v.finish;
      let jamb=abs(q.x)-q.z;
      let side=max(0.,jamb-.15);
      let under=max(0.,-q.y-.14);
      let corner=length(vec2f(side,max(0.,max(-q.y,-q.w))));
      let ledge=exp(-7.*under-16.*side)*step(q.y,0.);
      let drip=abs(jamb-.17+.042*fleck+.013*grain+.026*plasterPatch);
      let stain=(1.-smoothstep(.003,.084+pixel,drip))*smoothstep(.01,.13,-q.y)*(1.-smoothstep(.03,.56,under));
      c*=1.-.22*exp(-12.*corner)-.31*ledge-stain*(.22+.24*streak);
    }
    relief=.094*wear+.13*loss;
    rough=.76+.08*wear;
  } else if (avenue) {
    let q=v.finish;
    let edge=min(q.xy,q.zw);
    if (material==2. || material==5. || material==7.) {
      let joint=1.-smoothstep(-pixel*.5,.014+pixel*.5,min(edge.x,edge.y));
      c*=(1.+age)*(1.-.39*joint);
      if (material==7.) { c*=.53+.47*smoothstep(.29,.85,st.y+.18*fleck); }
    } else {
      c*=1.+.51*age;
      if (material==3.) { rough=.42+.17*plasterPatch; }
    }
  } else if (kind==FRONT_HOUSE) {
    if (material==2.) {
      // Repaired lime over the darker foundation render.
      let h=v.params.y;
      let spall=smoothstep(.14,.20+.25*pixel,plasterPatch+.32*fleck+.12*grain-.18*h);
      c=mix(c,vec3f(.58,.52,.45),smoothstep(.02,.11,streak+.26*plasterPatch)*.78);
      c=mix(c,vec3f(.24,.17,.12),spall)*(1.+age)*(.48+.52*smoothstep(-.04,.22,h+.11*plasterPatch));
      relief=.23;
    } else if (material==4. && v.params.y> -1.) {
      let q=fract(v.params.yz);
      let seam=smoothstep(vec2f(.04,.087)-min(fw,vec2f(.23)),vec2f(.06,.11)+min(fw,vec2f(.23)),min(q,1.-q));
      c*=(.53+.47*seam.y)*(.74+.26*seam.x)*(1.+age);
    } else if (material==5.) {
      return wallMaterial(2.,v.position,n,tint,dx,dy);
    } else if (material==6.) {
      c=streetLeaf(tint,item);
    } else if (material==8.) {
      let edge=min(v.params.yz,1.-v.params.yz);
      c*=(.4+.58*smoothstep(.0,.11,min(edge.x,edge.y)))*(1.+age);
    } else {
      c*=1.+.56*age;
      if (material==1.) { rough=.38+.21*plasterPatch; }
    }
  } else if (kind==FRONT_TIMBER) {
    let bark=vec2f(st.x+.073*st.y+.043*fleck,st.y*.19);
    let split=abs(noise(bark*14.)-.5);
    c*=(.52+.78*smoothstep(.014,.24,split))*(1.+age);
    relief=.29;
  } else {
    let rim=abs(abs(v.uv)-.5);
    let joint=.5-max(rim.x,rim.y);
    c*=1.+1.47*age;
    if (v.uv.x<0.) { c*=1.-.51*(1.-smoothstep(.003,.019+pixel,joint)); }
    relief=.14;
  }
  let snow=frame.weather.x*smoothstep(.24,.85,n.y+plasterPatch*.24);
  let damp=frame.weather.y*(.18+.19*max(0.,n.y));
  c=mix(c*(1.-damp),vec3f(.81,.87,.94)*(1.+.27*age),snow);
  let slope=vec3f(u.x*grain,fleck,u.y*grain)*(near*relief*(1.-snow));
  return Ground(c,normalize(n+slope),mix(rough,.26,damp));
}
`;

export const frontVertex = /* wgsl */ `
  if (item.surface.w==FRONT_AVENUE) {
    let q=v.joints.xz+v.joints.yw*256u;
    out.finish=vec4f(v.paint,(vec2f(q)-32768.)*.001);
  }
  if (item.surface.w==FRONT_LINDEN || (item.surface.w==FRONT_FOLIAGE && v.uv.y>=0.)) {
    out.tint=vec4f(streetLeaf(out.tint.rgb,item),out.tint.a);
  }
`;

export const frontSurface = /* wgsl */ `
  if (kind>=FRONT_HOUSE && kind<=FRONT_BARK) {
    if (kind==FRONT_WIRE) {
      alpha*=wireCoverage(v.uv,pixel);
      if (alpha<.004) { discard; }
      rough=.46;
    } else if (kind==FRONT_LINDEN || kind==FRONT_FOLIAGE) {
      shell=vec2f(.68,.77);
      transmission=select(.3,.93,kind==FRONT_LINDEN || v.uv.y>=0.);
      emitted+=base*frame.sunlight.rgb*(.026+.047*max(0.,dot(-n,frame.sun.xyz)));
    } else if (kind==FRONT_BARK) {
      // Fissure albedo is packed in the normal map's alpha channel.
      let lod=log2(max(1.,length(pixel*vec2f(textureDimensions(emission)))));
      let grain=textureSampleLevel(emission,groundSampler,v.uv,lod);
      let split=textureSampleLevel(emission,groundSampler,v.uv*vec2f(2.86,2.1),lod+1.23).a;
      let snow=frame.weather.x*smoothstep(.22,.84,n.y+.16*(grain.a-.5));
      let bark=(.46+1.53*grain.a*grain.a)*(.33+.32*grain.a+1.1*split);
      base=mix(base*bark*(1.-.31*frame.weather.y),vec3f(.8,.85,.92),snow);
      let u=normalize(vec3f(-n.z,.0001,n.x));
      n=normalize(n+.69*(1.-snow)*(u*(grain.r-.5)+cross(u,n)*(grain.g-.5)));
      rough=.83;
    } else {
      let finish=frontCoat(v,item,kind,base,n,unitWidth,dpx,dpy);
      base=finish.base; rough=finish.rough; n=finish.normal;
      if (kind==FRONT_AVENUE && round(v.params.x)==6.) { emitted+=vec3f(2.,1.76,1.3); }
    }
  }
`;

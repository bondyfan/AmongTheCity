export const water = /* wgsl */ `
fn ring(w:vec2f,clock:f32,pixel:f32) -> vec2f {
  let st=w*2.;
  let id=floor(st);
  let seed=hash(id);
  let phase=fract(clock*1.67+seed*3.);
  let center=vec2f(seed,hash(id+7.))*.32+.34;
  let v=fract(st)-center;
  let d=length(v);
  let rim=d-.34*phase;
  let falloff=exp2(-550.*rim*rim)*phase*(1.-phase)*4.*(1.-smoothstep(.006,.043,pixel));
  return v*(falloff*cos(110.*rim)/max(d,.001));
}

// Cross-fade two short intervals of advection. A time since startup
// multiplied by a varying flow would eventually stretch waves into stripes.
fn drift(st:vec2f,vel:vec2f,t:f32,dx:vec2f,dy:vec2f) -> vec4f {
  let a=fract(t*.25);
  let blend=smoothstep(.22,.5,abs(a-.5));
  let s=textureSampleGrad(albedo,texSampler,st-vel*(4.*a),dx,dy);
  if (blend==0.) { return s; }
  let b=fract(a+.5);
  let s2=textureSampleGrad(albedo,texSampler,st-vel*(4.*b)+vec2f(.31,.67),dx,dy);
  // Both samples are centred at .5. Keep their combined variance steady
  // so the whole reflection doesn't calm down in sync at every cross-fade.
  let gain=inverseSqrt(1.-2.*blend*(1.-blend));
  return clamp((mix(s,s2,blend)-.5)*gain+.5,vec4f(0.),vec4f(1.));
}

// Cycles per metre. Filter each crest across its direction of travel so a
// grazing view can still resolve waves running along the opposite bank.
fn riverCrest(w:vec2f,k:vec2f,phase:f32,dx:vec2f,dy:vec2f) -> f32 {
  let cycles=max(abs(dot(dx,k)),abs(dot(dy,k)));
  return cos(6.2831853*(dot(w,k)-phase))*(1.-smoothstep(.18,.5,cycles));
}

fn wake(p:vec2f,boat:vec4f,clock:f32,froth:f32) -> vec3f {
  let d=p-boat.xy;
  if (boat.w==0. || dot(d,d)>1100.) { return vec3f(0.); }
  let back=vec2f(sin(boat.z),cos(boat.z));
  let right=vec2f(back.y,-back.x);
  let swim=boat.w<0.;
  let k=abs(boat.w);
  let along=dot(d,back)+select(1.75,.47,swim);
  let side=dot(d,right);
  let span=select(5.+25.*k,2.8,swim);
  let fade=k*smoothstep(-.4,.65,along)*(1.-smoothstep(0.,span,along));
  let r=abs(side)-select(.69+along*.32,.22+along*.44,swim);
  let band=exp(-abs(r)*select(1.55,5.,swim));
  let wash=select(exp(-abs(side)*1.24)*smoothstep(3.,5.,along),0.,swim);
  let slope=sin(r*select(6.7,23.,swim)+froth*2.-clock*4.6)*band*.23;
  return vec3f((right*sign(side)-back*.32)*slope,.82*smoothstep(.22,.62,froth*(wash+band)))*fade;
}

struct River { normal:vec3f, colour:vec3f, foam:f32 }
fn river(w:vec2f,p:vec2f,flow:vec3f,bank:vec3f,dx:vec2f,dy:vec2f,item:Item) -> River {
  let t=item.surface.y;
  let wind=item.surface.x;
  let pixel=max(length(dx),length(dy));
  let rain=frame.ground.w;
  // field.js packs bridge cover in a byte, shore distance and pier wakes
  // in uv1. Brooks reuse these channels for stone disturbance and depth.
  let legacy=all(flow.rg>vec2f(.98));
  let speed=select(flow.rg*2.-1.,vec2f(0.),legacy);
  let moving=smoothstep(.02,.26,length(speed));
  let brook=bank.z>1.5 && !legacy;
  let cover=clamp(bank.x/255.,0.,1.);
  let shade=select(cover,0.,legacy || brook);
  let eddy=select(bank.z*moving,cover,brook);
  let weir=select(flow.b,0.,legacy || brook);
  let churn=max(eddy,weir);
  let distance=select(bank.y*32.,5.,legacy || bank.x<0.);
  let depth=select(.3*distance,bank.y,brook);
  let shore=1.-smoothstep(.02,1.15,depth);

  // Both patches and both wind phases tile across the 4800 m origin wrap.
  // The flow is in world axes. Rotate only the fine patch and its gradients,
  // then rotate the sampled slopes back into the reflection's frame.
  let current=speed*(.64*moving);
  let broadMetres=12.;
  let waves=drift((w-vec2f(.24,.09)*t)/broadMetres,current/broadMetres,t,dx/broadMetres,dy/broadMetres);
  var small=vec4f(.5);
  let turn=mat2x2f(.8,.6,-.6,.8);
  if (pixel<.4) {
    let fineMetres=3.;
    let st=turn*(w-vec2f(.17,.06)*t)/fineMetres;
    let fine=drift(st,turn*current/fineMetres,t,turn*dx/fineMetres,turn*dy/fineMetres);
    small=mix(fine,small,smoothstep(.16,.4,pixel));
  }
  let silt=noise((p+frame.eye.xz)*.065);
  let bend=.21*(silt-.5)+.14*(waves.a-.5);
  let crest=vec2f(.017,.0068)*riverCrest(w,vec2f(.3125,.125),.43*t+bend,dx,dy)
           +vec2f(.010,-.006)*riverCrest(w,vec2f(.625,-.375),.65*t-bend,dx,dy);
  let gust=wind*(.61+.62*silt+.16*waves.a)*(.64+.36*moving)*(1.-.54*shade);
  let broad=(waves.rg-.5)*.154+crest;
  let ripple=(small.rg-.5)*turn;
  let swirl=vec2f(-speed.y,speed.x)*eddy*(waves.b-.5)*.15;
  let slope=broad*(gust*(1.-.72*shore)+.42*churn)+ripple*(.096*gust+.15*churn)+swirl;

  // Flecks collect on broken crests, at obstacles and below mapped weirs.
  // A quiet shoreline should not acquire a continuous white rim.
  let froth=.64*waves.b+.36*small.b;
  var contact=wake(p,item.glow,t,froth)+wake(p,item.uv,t,froth);
  let strength=item.color.a;
  if (strength>0. && !brook) {
    let d=p-item.more.xy;
    let age=item.more.z;
    let radius=(.4+2.7*age)*strength;
    if (dot(d,d)<(radius+1.6)*(radius+1.6)) {
      let r=length(d);
      let edge=r-radius;
      let smallHit=1.-smoothstep(.3,.65,strength);
      let ring=exp(-abs(edge)*(2.5+smallHit*3.))*(1.-smoothstep(.1,2.4,age));
      let wave=cos(edge*(14.+smallHit*12.))*.28*ring;
      let bubbles=ring*smoothstep(.26,.64,froth)*(1.-smallHit*.78);
      contact+=vec3f(d*(wave/max(.01,r)),bubbles);
    }
  }
  var tilt=contact.xy-slope;
  // Fine capillary ripples break the outlines in a pond reflection.
  // The gradients in 'small' already fade unresolved waves at distance.
  if (item.surface.z<0. && !legacy && !brook && bank.x<=0. && length(speed)<.025) {
    let shelter=1.-.55*shore;
    tilt-=ripple*(.078+.125*gust)*shelter;
  }
  if (rain>0. && pixel<.043) { tilt+=rain*ring(w,t,pixel)*.095; }
  let edge=1.-smoothstep(.02,.13+.37*waves.b,distance);
  let flecks=smoothstep(.57,.82,froth)*(.24*edge*moving+.46*eddy);
  let foam=flecks+weir*smoothstep(.67,.96,froth+.62*weir);

  // A suspended green-brown body hides the warmer bed as depth increases.
  let deep=vec3f(.042,.063,.046)*(.83+.34*silt);
  let bed=vec3f(.155,.132,.079)*(.62+.57*silt+.24*waves.b);
  let body=mix(deep,bed,exp2(-3.1*depth))*(1.-.24*shore)*(1.-.54*shade);
  let white=min(.96,foam+contact.z)*(1.-.48*shade);
  return River(normalize(vec3f(tilt.x,1.,tilt.y)),body,white);
}

// Water collects in the low spots, breaking up the highlight on cobbles.
fn wetStone(w:vec2f,layer:i32,pixel:f32,liquid:f32) -> vec3f {
  let cracks=noise(w*3.1);
  let pool=smoothstep(.465,.71,noise(w*.53)*.54+.28*noise(w*1.64)+.18*cracks);
  let pavement=select(.92,1.,layer==8 || layer==9);
  let amount=min(1.,liquid*(1.+frame.weather.x*1.05))*pavement;
  let ringlet=ring(w,frame.ground.z,pixel)*frame.ground.w;
  return vec3f(amount*(.07+.09*cracks+.84*pool),ringlet*(.008+.062*pool));
}
`;

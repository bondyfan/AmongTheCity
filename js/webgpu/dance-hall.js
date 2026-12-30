import { STAIR } from '../clubs/plan.js';

// One untextured architecture batch per hall. Its two texture slots carry
// the moving audience mask and the room's static lamp and contact field.
export const danceHall=/* wgsl */`
fn guestShadow(uv:vec2f) -> f32 {
  let d=uv-vec2f(.5,.29);
  let edge=smoothstep(.0,.15,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
  let foot=exp(-dot(d*d,vec2f(32.,96.)));
  let body=exp(-dot(d*d,vec2f(21.,5.8)));
  return edge*min(.76,.39*body+.48*foot);
}

fn hallAudience(p:vec2f,zone:vec4f) -> f32 {
  let uv=(p-zone.xy)*zone.zw;
  let edge=min(uv,1.-uv);
  return textureSampleLevel(albedo,texSampler,uv,0.).r*smoothstep(.0,.04,min(edge.x,edge.y));
}

// People arrive in camera-relative space. The building batch is already
// in hall metres, so use the inverse room transform only on the people.
fn dancePerson(slot:u32,pos:vec3f,normal:vec3f,eye:vec3f,base:vec3f) -> vec3f {
  let room=bones[slot];
  let plan=bones[slot+4u][0];
  let space=bones[slot+5u];
  let p=dxLocal(space[2].xy,pos-space[1].xyz);
  let n=dxLocal(space[2].xy,normal);
  let uv=(p.xz-room[3].xy)*room[3].zw;
  let bar=textureSampleLevel(emission,texSampler,uv,0.).g;
  let hall=smoothstep(plan.y-.3,plan.y+1.6,p.z);
  let wash=mix(room[1].rgb,room[2].rgb,.5+.43*sin(.9*room[0].x+.44*p.x+.49*p.z));
  let key=normalize(vec3f(-p.x,2.8-p.y,plan.z-p.z)+vec3f(.0001));
  let facing=max(0.,dot(n,key));
  let amber=vec3f(1.,.51,.21);
  var light=vec3f(.22,.177,.205)*(.96+.48*n.y);
  light+=amber*(.11+.77*bar+.25*(1.-hall))*(1.+.42*n.y);
  if(hall>0.) {
    light+=hall*(wash*(.33+.45*facing+.15*room[0].y)+vec3f(.35,.29,.26)*facing);
    light+=stageRig(slot,p,n,vec3f(0.),false,true,0.)*.83;
  }
  let edge=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
  let rim=mix(.63*amber,wash+.13,hall)*edge*(.059+.22*facing);
  return base*light+rim;
}

fn danceSurface(slot:u32,pos:vec4f,paint:vec3f,n:vec3f,eye:vec3f,aa:f32) -> vec3f {
  let room=bones[slot];
  let plan=bones[slot+4u][0];
  let p=pos.xyz;
  let f=round(pos.w);
  let t=room[0].x;
  let pulse=room[0].y;
  let floorImage=f==4. && n.y>.65;
  if(f==1.) {return paint*(1.22+.18*pulse);}
  if(f==10.) {return vec3f(2.85,1.34,.4);}
  if(f==11.) {
    let channel=floor(p.x/.081+.5);
    let wave=.33+.18*sin(t*4.5+channel*.89)+.11*sin(t*7.+channel*.5)+.46*pulse;
    let segment=(p.y-.25-.72*step(plan.w,.01))*25.;
    return paint*(.035+1.24*step(floor(segment),floor(13.*wave)))*(.23+.77*smoothstep(.05,.3,fract(segment)));
  }
  let st=select(vec2f(select(p.z,p.x,abs(n.z)>.65),p.y),p.xz,abs(n.y)>.65);
  let wear=noise(st*3.7)-.5;
  let grain=(noise(st*68.)-.5)*(1.-smoothstep(.007,.05,aa));
  let ray=reflect(-eye,n);
  let rim=pow(1.-clamp(dot(n,eye),0.,1.),3.);
  let hall=smoothstep(plan.y-.3,plan.y+1.6,p.z);
  let stepY=plan.w*clamp((${STAIR.end}-p.z)/${STAIR.end-STAIR.start},0.,1.);
  let h=p.y-stepY;
  let uv=(p.xz-room[3].xy)*room[3].zw;
  let fieldAt=textureSampleLevel(emission,texSampler,uv,0.);
  let amber=vec3f(1.,.51,.21);
  let wash=mix(room[1].rgb,room[2].rgb,.5+.43*sin(.9*t+.44*p.x+.49*p.z));
  let lamp=vec3f(select(-1.721,1.721,p.x>0.),2.87,plan.y-.37)-p;
  let warm=1./(1.+3.7*dot(lamp,lamp));
  let bar=fieldAt.g*fieldAt.g/(1.+1.84*(p.y-1.82)*(p.y-1.82));
  let dj=dxFalloff(vec2f(p.x,p.z-plan.z),vec2f(3.2,2.1));
  let toStage=normalize(vec3f(-p.x,2.8-p.y,plan.z-p.z)+vec3f(.0001));
  let facing=max(0.,dot(n,toStage));
  var light=vec3f(.118,.092,.146)*(.92+.4*n.y);
  light+=amber*(.12+warm*2.7+bar*1.35+fieldAt.g*.24)*(.81+.31*n.y);
  light+=hall*(wash*(.28+.19*pulse+.26*facing)+vec3f(.67,.53,.42)*dj*(.48+.8*facing));
  if(plan.w>.0 && p.z<${STAIR.end+.6}) {
    let strip=exp(-3.2*abs(h-2.52))+exp(-4.3*abs(h-.18));
    light+=vec3f(.14,.071,.085)+strip*mix(room[2].rgb,amber,.55);
  }
  var base=paint*(1.+.15*wear+.17*grain);
  if(f==2.) {
    // Stagger the joints, then fade them out below a pixel.
    var b=st*vec2f(3.82,10.6)+.016*wear;
    b.x+=(floor(b.y)%2.)*.5;
    let edge=min(fract(b),1.-fract(b))*vec2f(2.78,1.);
    let seam=min(edge.x,edge.y);
    let detail=1.-smoothstep(.012,.076,aa);
    base*=1.+detail*(.57*(hash(floor(b))-.5)+.37*grain);
    base=mix(base,vec3f(.093,.074,.07),detail*(1.-smoothstep(.015,.055+aa,seam)));
    base*=1.-.4*detail*(1.-smoothstep(.04,.10,seam));
    base*=.63+.37*smoothstep(0.,.59,h);
  }
  if(f==3.) {
    let wood=noise(st*vec2f(71.,2.1)+.46*wear);
    base*=(.59+.58*wood)*(1.-.46*mallTile(vec2f(st.x*7.7,.5),aa*7.7));
  }
  let contact=1.-.81*fieldAt.r*exp(-max(0.,h)*3.2);
  var gloss=.0;
  if(floorImage && ray.y>.04) {
    let zone=bones[slot+5u][0];
    let slope=ray.xz/max(.13,ray.y);
    let blocked=.8*hallAudience(p.xz+slope*.77,zone)+.6*hallAudience(p.xz+slope*1.52,zone);
    gloss=(1.-min(.96,blocked))*(.48+.52*rim);
  }
  var spots=vec3f(0.);
  if(hall>0.) {spots=stageRig(slot,p,n,ray,false,true,gloss);}
  var lit=base*(light+spots)*contact;
  if(floorImage) {
    let tiles=st*1.88+vec2f(.5,.12);
    let fleck=hash(floor(tiles));
    let hit=p.xz+ray.xz*(2.87/max(.16,ray.y))+.21*vec2f(grain,wear);
    let lamps=dxFalloff(vec2f(abs(hit.x)-1.721,hit.y-plan.y+.37),vec2f(.39,2.25));
    let spill=textureSampleLevel(emission,texSampler,(hit-room[3].xy)*room[3].zw,0.).g;
    let reflection=amber*(lamps*.23+.082*spill*spill)+hall*(spots*.16+wash*.038);
    lit=lit*(.71+.28*fleck)+reflection*contact*gloss*(.82+.31*grain+.39*wear);
    lit*=1.-.53*mallTile(tiles,aa*1.88);
  }
  if(f==6. || f==7. || f==9.) {
    let key=pow(max(0.,dot(ray,normalize(lamp+.0001))),28.);
    let sheen=amber*(.038+.48*key+.12*max(0.,ray.y))+(wash*.22+spots*.17)*hall;
    lit+=sheen*(.41+rim+.2*grain)*mix(vec3f(1.),base,.48);
  }
  if(f==8.) {lit*=.79+.18*sin(p.z*392.)*(1.-smoothstep(.001,.009,aa));}
  return max(lit,vec3f(0.));
}
`;

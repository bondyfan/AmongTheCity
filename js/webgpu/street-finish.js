import { ROAD } from './street-instance.js';

// crossingGrade stores a metre delta on each vertex of a surveyed bar.
// Apply it after the chunk transform so compressed and raw meshes agree.
export const gradePaint = /* wgsl */ `
  if (item.surface.w==3. && item.more.z==${ROAD.asphalt}. && v.position.w==11. && v.uv.y>.99) {
    p.y+=v.uv.x-.5;
  }
`;

// Each variant owns its existing pair of textures for exactly as long as
// the associated geometry. Preserve the full coverage of subpixel lines.
export const streetFinish = /* wgsl */ `
fn strip(d:f32,r:f32,px:f32) -> f32 {
  return clamp((r+.5*px-d)/px,0.,min(1.,2.*r/px));
}
// A continuous film survives between pools on polished setts. Rough
// granules, high joints and the brick edge reflect less than a worn face.
fn rainFilm(pool:f32,s:Street,layer:i32,tag:f32) -> f32 {
  let rain=frame.ground.w*s.water;
  if (rain<.001 || tag>=0. || layer==10) { return pool; }
  let polish=clamp(1.42-3.1*s.rough,0.,1.);
  let sheet=select(.16,.33,tag==${ROAD.avenue}.)*rain*polish;
  return mix(pool,1.,sheet);
}
// The east cap at the avenue mouth overlaps different paving batches.
// Weather and the granite under it must use the same street projection.
fn avenueDeck(layer:i32,along:f32,side:f32,y:f32,up:f32) -> f32 {
  if (y<=215. || y>=224. || up<=.83 || along<=21. || along>=261. || side>=11.5 ||
      layer<6 || (layer>9 && layer!=12) || (layer==7 && side>=3.36)) { return 0.; }
  let throat=1.-smoothstep(3.43,5.6,side);
  let end=mix(247.,256.,throat);
  return smoothstep(21.,27.,along)*(1.-smoothstep(end,end+5.,along))*(1.-smoothstep(9.,11.5,side));
}
fn brozCentre(p:vec2f) -> f32 {
  let turn=max(0.,-39.2-p.x);
  return p.y+.0009*p.x+.039*max(0.,p.x-4.85)-.102*turn-.111*max(0.,turn-10.2);
}
// fitJunction removed exactly six painted quads. Lay them on the slope
// of the pad, even during map fade-in and from beyond the close-up range.
fn crossingPaint(p:vec2f,px:vec2f) -> f32 {
  let q=mat2x2f(.99892,-.0463,.0463,.99892)*(p-vec2f(4.875,3.664));
  let col=clamp(floor(q.x/1.03+3.),0.,5.)-2.5;
  return strip(abs(q.x-col*1.03),.275,min(.54,px.x))*strip(abs(q.y),1.8,min(.54,px.y));
}
struct RoadCoat { base:vec3f, bump:vec2f, rough:f32, paint:f32, bank:f32 }
fn roadCoat(old:RoadCoat,tag:f32,gain:f32,layer:i32,w:vec2f,dx:vec2f,dy:vec2f,uv:vec2f,fw:vec2f,
            lane:f32,gutter:f32,d:f32) -> RoadCoat {
  let local=tag==${ROAD.brozanska}. || tag==${ROAD.crossing}.;
  let asphalt=layer==6 && uv.y>=0.;
  let paint=layer==11 && (local || uv.y>.99);
  let flags=layer==12 && uv.y>=.49;
  let curb=layer==7 && uv.y>.05 && uv.y<.45;
  let fence=layer==7 && uv.y>.55;
  if (!(asphalt || paint || flags || curb || fence)) { return old; }
  let basis=mat2x2f(.98005,.1987,-.1987,.98005);
  let p=select(w,(w-vec2f(1618.75,1044.94))*basis,local);
  let a=select(dx,dx*basis,local);
  let b=select(dy,dy*basis,local);
  let px=max(abs(a)+abs(b),vec2f(.0008));
  let close=1.-smoothstep(.028,.16,max(px.x,px.y));
  var k=gain*(1.-smoothstep(36.,63.,d));
  var result=old;
  if (local) {
    k*=(1.-smoothstep(40.,58.,abs(p.x)))*(1.-smoothstep(8.,13.,abs(p.y)));
    if (tag==${ROAD.crossing}. && asphalt && abs(p.x-4.875)<3.6 && abs(p.y-3.664)<2.4) {
      result.paint=crossingPaint(p,px);
      result.base=mix(old.base,vec3f(.69,.67,.61),result.paint);
    }
  }
  if (k<.001) { return result; }
  let grit=textureSampleGrad(albedo,groundSampler,p*.59,a*.59,b*.59);
  let run=vec2f(uv.x*256.,(uv.y-.5)*16.);
  let span=max(fw*vec2f(256.,16.),vec2f(.001));
  let grain=grit.r-.52;
  var c=old.base;
  var bump=(grit.gb-.5)*.32*close;
  var rough=.87;
  if (paint || asphalt) {
    let spanMetres=vec2f(32.,16.);
    let at=p+select(vec2f(0.),vec2f(19.,8.),local)+.024*(grit.gb-.5);
    let cut=textureSampleGrad(emission,groundSampler,at/spanMetres,a/spanMetres,b/spanMetres).rgb;
    let f=vec2f(-.29,.29);
    let stone=textureSampleGrad(albedo,groundSampler,p.yx*f,a.yx*f,b.yx*f);
    let chips=grain+.62*(stone.r-.52);
    let tar=clamp(.94*cut.g+1.22*cut.b,0.,1.);
    let age=noise(p*.36);
    let dust=noise(p*1.77+4.);
    let pits=(1.-grit.a)*close;
    var wear=clamp(uv.y,0.,1.)*exp(-91.*(lane-.255)*(lane-.255));
    var bank=gutter;
    var lip=0.;
    if (local) {
      let main=brozCentre(p);
      let side=p.x-4.846+mix(.009,.046,step(0.,p.y))*p.y;
      let u=abs(abs(main+.11*(noise(vec2f(.14*p.x,14.))-.5))-1.84)-.84;
      let v=abs(abs(side)-1.82)-.81;
      wear=max(exp(-8.8*u*u)*(1.-smoothstep(3.2,4.35,abs(main))),
               .81*exp(-10.*v*v)*(1.-smoothstep(3.,4.1,abs(side))));
      let east=step(4.85,p.x);
      let tangent=mix(mix(-5.05,-5.65,step(0.,p.y)),mix(15.18,14.16,step(0.,p.y)),east);
      let arc=vec2f(max(0.,(p.x-tangent)*(1.-2.*east)),min(0.,abs(main)-10.22));
      let edge=abs(length(arc)-6.+.048*(grit.g-.5));
      bank=1.-smoothstep(.03,.38,edge);
      lip=1.-smoothstep(.016,.09,edge);
      result.bank=mix(gutter,bank,k);
    }
    let repair=cut.r*select(smoothstep(.22,.62,age),1.,local);
    c=mix(vec3f(.126,.124,.122),vec3f(.066,.066,.071),repair)*(.79+.32*age+.14*dust);
    c*=max(.24,1.+(1.11-.23*wear)*chips+.45*max(0.,chips));
    c*=(1.-.16*wear-.58*tar-.28*pits)*(1.-.28*bank-.47*lip);
    let flake=clamp(.83*tar+(pits+.76*(1.-stone.a))*.72+.62*smoothstep(.37,.84,chips+.44*wear),0.,.97);
    let white=select(vec3f(.74,.69,.635),old.base,paint && !local);
    c=mix(c,white*(1.-.12*wear+.23*chips),max(result.paint,select(0.,1.,paint))*(1.-flake));
    rough=clamp(.87-.18*wear-.13*repair-.26*tar+.13*chips,.33,.97);
    bump=(.51*(grit.gb-.5)+.29*vec2f(stone.b-.5,.5-stone.g))*(1.-.37*wear-.56*tar)*close;
  } else if (flags) {
    let size=vec2f(.32,.185);
    let cell=run/size+vec2f(fract(floor(run.y/.185)*.5),0.);
    let q=fract(cell)-.5;
    let edge=(.5-abs(q))*size+grain*.002;
    let joint=max(strip(edge.x,.0035,span.x),strip(edge.y,.0035,span.y));
    let bevel=vec2f(strip(edge.x,.009,span.x),strip(edge.y,.009,span.y));
    let near=1.-smoothstep(.09,.32,max(span.x,span.y));
    let salt=hash(floor(cell)%vec2f(400.,128.))-.5;
    c=vec3f(.29,.268,.238)*(1.+.32*grain+.31*salt*near+.12*max(bevel.x,bevel.y)-.58*joint);
    c*=.77+.23*smoothstep(.03,.27,run.y);
    bump+=sign(q)*bevel*.23*near;
  } else if (curb) {
    let joint=strip(abs(fract(run.x+.5)-.5),.008,span.x);
    let wash=1.-smoothstep(.10,.21,uv.y);
    let rim=1.-smoothstep(.003,.024,abs(uv.y-.2));
    let salt=hash(vec2f(floor(run.x)%128.,37.))-.5;
    c=vec3f(.26,.244,.22)*(1.+.35*salt+.42*grain-.47*wash+.16*rim)*(1.-.66*joint);
  } else {
    // fence-panel.js packs 16 metres per quarter. Only closed boards
    // need joint shading. Openwork has real gaps from fenceGap.
    let panel=fract(uv.x*4.)*16.-.25;
    let slat=step(.75,uv.x)*strip(abs(fract(panel*8.+.5)-.5),.035,span.x*2.);
    let damp=1.-smoothstep(.6,.76,uv.y);
    c*=1.+.2*grain-.49*slat-.39*damp;
  }
  if (local) { bump=basis*bump; }
  return RoadCoat(mix(result.base,c,k),mix(old.bump,bump,k),mix(old.rough,rough,k),result.paint,result.bank);
}

// The 8 by 16 granite atlas is addressed per sett. Derivatives describe
// the continuous road, never a jump from one atlas cell to the next.
fn avenueStone(st:vec2f,dx:vec2f,dy:vec2f) -> RoadCoat {
  let basis=mat2x2f(.9259,-.3778,.3778,.9259);
  let a=dx*basis;
  let b=dy*basis;
  let px=max(abs(a)+abs(b),vec2f(.0006));
  let side=abs(st.y);
  let across=select(st.y/.204+.5,sign(st.y)*(13.+(side-2.79)/.204),side>2.67);
  let row=floor(across);
  let size=vec2f(.35+.098*hash(vec2f(row,11.)),.204);
  let cell=vec2f(st.x/size.x+hash(vec2f(13.,row)),across);
  let tile=floor(hash(floor(cell)+83.)*128.);
  let salt=hash(floor(cell)+17.);
  let tone=hash(floor(cell)+36.);
  let flip=step(vec2f(.5),vec2f(salt,tone))*2.-1.;
  let q=fract(cell)-.5;
  let scale=vec2f(.125,.0625)*vec2f(1.,-1.);
  let uv=vec2f(0.,1.)+(vec2f(tile%8.,floor(tile*.125))+.5+q*flip)*scale;
  let gx=a*flip*scale/size;
  let gy=b*flip*scale/size;
  let rock=textureSampleGrad(albedo,groundSampler,uv,gx,gy).rgb;
  let facet=textureSampleGrad(emission,groundSampler,uv,gx,gy).rg-.5;
  let near=1.-smoothstep(.055,.21,max(px.x,px.y));
  let wear=exp(-6.*(side-.87)*(side-.87))+.57*exp(-2.*abs(side-5.8));
  let edge=(.5-abs(q))*size;
  let joint=max(strip(edge.x,.002,px.x),strip(edge.y,.002,px.y));
  let bevel=1.-smoothstep(vec2f(.001),.007+px*.41,edge);
  var c=mix(rock*vec3f(.90,1.,1.19),vec3f(dot(rock,vec3f(.3,.59,.11))),.48);
  c=max(vec3f(.046),.245+(c-.131)*2.12);
  c*=1.+near*(.31*(tone-.5)+vec3f(.11,.02,-.12)*(salt-.5));
  c*=(.86+.25*noise(st*.24)-.10*wear)*(1.+.15*max(bevel.x,bevel.y)-.49*joint);
  let d=abs(side-2.67);
  let curb=strip(d,.12,px.y);
  let seam=abs(fract((st.x+.17)/1.20)-.5)*1.20;
  let slot=strip(d,.012,px.y)*(1.-strip(seam,.016,px.x));
  let rim=strip(abs(d-.021),.003,px.y);
  c=mix(c,vec3f(.31,.294,.265)*(.92+.22*tone-.55*strip(seam,.003,px.x)),curb);
  c=(c+.21*rim)*(1.-.94*slot-.32*strip(abs(d-.12),.004,px.y));
  let bump=clamp(facet*flip*vec2f(1.69,2.24),vec2f(-.72),vec2f(.72))+.17*bevel*sign(q)*(1.-joint);
  return RoadCoat(c,basis*bump*near*(1.-curb),.63+.22*salt-.11*wear+.19*joint,0.,0.);
}
`;

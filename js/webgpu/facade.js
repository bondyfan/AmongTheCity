import { ATLAS_N, ATLAS_M, ROOF_ROWS } from '../typologycells.js';
import { ROOF_CELL, ROOF_GRID, ROOF_GUT, ROOF_PX } from '../roofatlas.js';

// Pin UVs name a roof style. Reconstruct physical courses on both pitched
// and flat faces, sampling with pre-wrap derivatives as in facadeatlas.js.
export const facade = /* wgsl */ `
fn roofStyle(uv:vec2f) -> i32 {
  let col=i32(floor(uv.x*${ATLAS_N}.));
  if (uv.y<=${1-1/ATLAS_M} || col<1 || col>5) { return -1; }
  let row=i32(floor((1.-uv.y)*${ROOF_ROWS*ATLAS_M}.));
  let index=col-1+5*row;
  return select(-1,index,index>=0 && index<16);
}
fn roofColour(id:i32,p:vec3f,n:vec3f,dx:vec3f,dy:vec3f,tint:vec3f) -> vec3f {
  let scale=frame.roofMetres[id/4][id%4];
  let avg=max(.001,frame.roofAverage[id/4][id%4]);
  let slope=length(n.xz);
  let u=select(vec3f(1.,0.,0.),vec3f(-n.z,0.,n.x)/max(.17,slope),slope>.17)/scale;
  let v=select(vec3f(0.,0.,1.),vec3f(0.,1./max(.17,slope),0.),slope>.17)/scale;
  let inner=${(ROOF_CELL-2*ROOF_GUT)/ROOF_PX};
  let cell=vec2f(f32(id%${ROOF_GRID}),f32(${ROOF_GRID-1}-id/${ROOF_GRID}))/${ROOF_GRID}.;
  let st=cell+${ROOF_GUT/ROOF_PX}+fract(vec2f(dot(p,u),dot(p,v)))*inner;
  let a=vec2f(dot(dx,u),dot(dx,v))*inner;
  let b=vec2f(dot(dy,u),dot(dy,v))*inner;
  let lod=.5*log2(max(dot(a,a),dot(b,b))*${ROOF_PX*ROOF_PX}.+1.e-8);
  let tile=textureSampleGrad(emission,groundSampler,st,a,b).rgb;
  let pattern=mix(tile/avg,vec3f(1.),smoothstep(2.45,3.85,lod));
  let faded=.855+.20*noise(p.xz*.17+p.y*.13)+.09*noise(p.zx*.61);
  let frost=frame.weather.x*smoothstep(.30,.71,n.y+.15*(noise(p.xz*.76)-.5));
  return mix(tint*pattern*faded,vec3f(.77,.827,.89)*(.84+.2*noise(p.xz*.34)),frost*.96);
}
fn plaster(p:vec3f,n:vec3f,dist:f32) -> f32 {
  let point=p+(frame.eye.xyz-frame.town.xyz);
  let st=vec2f(dot(p.xz+frame.ground.xy,vec2f(-n.z,n.x)),p.y+frame.eye.y);
  let marks=noise(st*vec2f(2.3,.24));
  var light=.85+.22*marks+.09*noise(st*1.35);
  let at=(point.xz-.49*n.xz)*frame.town.w;
  if (frame.town.w>0. && max(abs(at.x),abs(at.y))<.48) {
    let h=textureSampleLevel(field,repeatSampler,at+.5,0.).gb*127.5-32.;
    let splash=1.-smoothstep(0.,1.12,point.y-h.y+.33*(marks-.5));
    let eave=1.-smoothstep(0.,.78,abs(h.x-point.y));
    light*=1.-smoothstep(2.,3.,h.x-h.y)*(.36*splash+.26*eave);
  }
  return mix(light,1.,smoothstep(35.,70.,dist));
}

// Resolve the joint in metres. Only the continuous wall coordinates enter
// the footprint, so a change of row cannot produce a stripe of blurred bricks.
fn wallMaterial(style:f32,p:vec3f,n:vec3f,tint:vec3f,dx:vec3f,dy:vec3f) -> Ground {
  let world=p+frame.eye.xyz;
  let side=length(n.xz);
  let u=select(vec3f(1.,0.,0.),vec3f(-n.z,0.,n.x)/max(.1,side),side>.1);
  let v=cross(u,n);
  let st=vec2f(dot(world,u),dot(world,v));
  let pixel=max(vec2f(.0001),abs(vec2f(dot(dx,u),dot(dx,v)))+abs(vec2f(dot(dy,u),dot(dy,v))));
  let footprint=max(pixel.x,pixel.y);
  let d=length(p);
  var c=tint;
  var slope=vec2f(0.);
  var rough=.89;
  let age=noise(st*vec2f(1.34,.228));
  if (style==0.) {
    // Mineral plaster, with long rain marks below ledges and short grain
    // filtered by the projected size of its pores.
    if (side>.92) { c*=plaster(p,n,d); }
    c*=.92+.094*age+.066*noise(st*.52);
    let detail=1.-smoothstep(.028,.115,footprint);
    if (detail>0.) {
      let grit=noise(st*12.7)-.5;
      c*=1.+detail*(.062*grit+.048*(noise(st*vec2f(5.1,.81))-.5));
      let pores=noise(st*49.)-.5;
      c*=1.+pores*.094*(1.-smoothstep(.013,.034,footprint));
      slope=vec2f(grit,noise(st*10.4)-.5)*.052*detail;
    }
  } else if (style==16.) {
    // Weathered quarry faces, vertical joints and rust stains on the scree.
    let rock=vec2f(world.x+.63*world.z,.45*world.y-.17*world.z);
    let strata=noise(rock*vec2f(.65,.32));
    let seam=noise(rock*vec2f(2.4,.62)+strata*.53);
    let grit=noise(rock*7.7);
    let crack=smoothstep(.013,.113,abs(seam-.52));
    let moss=smoothstep(.47,.88,strata*.75+seam*.28+.15*n.y);
    c=mix(c,vec3f(.118,.132,.052),moss)*(.45+.44*strata+.4*crack+.29*grit);
    c*=mix(vec3f(.78,.82,.91),vec3f(1.08,.96,.78),noise(rock*.41));
    slope=vec2f(seam-.5,grit-.5)*.51;
  } else if (style==15.) {
    // Kunětická hora. Irregular dark blocks, pale lime joints. Keep the
    // pattern on the masonry even when the camera origin changes.
    let q=st*vec2f(2.65,4.1);
    let bend=noise(q*.67)-.5+.23*(noise(q*3.1)-.5);
    let row=floor(q.y+.39*bend);
    let p0=vec2f(q.x*(.78+.48*hash(vec2f(row,43.)))+hash(vec2f(4.,row))+.35*bend,q.y+.39*bend);
    let cell=floor(p0);
    let b=abs(fract(p0)-.5);
    let edge=max(max(b.x,b.y),.65*(b.x+b.y));
    let blur=clamp(footprint*1.52,.018,.25);
    let mortar=smoothstep(.43-blur,.47+blur,edge);
    let tone=.26+.91*hash(cell)+.36*noise(q*4.8);
    let fade=1.-smoothstep(.12,.48,footprint);
    c*=mix(1.,mix(tone,1.8,mortar),fade)*(.78+.29*age+.15*noise(st*.43));
    slope=(fract(p0)-.5)*(.25+.39*mortar)*fade;
    rough=.95;
  } else if (style==4.) {
    // Patinated copper on the Green Gate and other surveyed roofs.
    // Each folded seam follows the eave. Fade it before the thin ribs
    // alias, keeping the broader runoff streaks visible across the street.
    let panel=st.x/.56;
    let rib=abs(fract(panel+.5)-.5)*.56;
    let line=strip(rib,.012,pixel.x)*(1.-smoothstep(.15,.43,pixel.x));
    let runoff=noise(st*vec2f(2.3,.27));
    let oxide=smoothstep(.22,.86,.54*age+.46*runoff);
    c*=mix(vec3f(.65,.72,.68),vec3f(.86,1.26,1.18),oxide)*(1.-.39*line);
    rough=mix(.47,.78,oxide)-.17*frame.weather.y;
    slope.x=.18*line*sign(fract(panel+.5)-.5);
  } else if (style==8.) {
    rough=.47+.18*age;
    c*=.85+.22*age;
  } else if (style==7. || style==12.) {
    let line=fract(st.x/.14);
    let grain=noise(vec2f(st.x*19.,st.y*.81));
    let cut=1.-smoothstep(.06,.06+pixel.x/.14,min(line,1.-line));
    let slat=select(0.,cut,style==12.);
    c*=.91+.14*age+(1.-smoothstep(.03,.11,pixel.x))*(.4*(grain-.5)-.38*slat);
    rough=.73;
  } else if (style==1. || style==2. || style==3. || style==6. || style==9. || style==11.) {
    let ceramic=style==9.;
    let brick=style==2.;
    var size=vec2f(.24,.33);
    if (brick) { size=vec2f(.30,.085); }
    if (style==3.) { size=vec2f(.86,.43); }
    if (style==6.) { size=vec2f(.30,.20); }
    if (ceramic) { size=vec2f(.30,.15); }
    if (style==11.) { size=vec2f(6.,1.); }
    let fw=pixel/size;
    let fade=1.-smoothstep(.33,1.18,max(fw.x,fw.y));
    let bond=st/size;
    let q=bond+vec2f(select(fract(floor(bond.y)*.5),0.,ceramic || style==11.),0.);
    let tone=hash(floor(q));
    let pos=fract(q);
    let edge=min(pos,1.-pos)*size;
    let joint=select(.0055,.0035,brick);
    let halfPixel=pixel*.5;
    let border=1.-smoothstep(joint-halfPixel,joint+halfPixel,edge);
    let grout=max(border.x,border.y);
    var unit=.84+.32*tone;
    if (ceramic) {
      unit=select(select(.79,.957,tone>.34),1.10,tone>.67);
      rough=.46+.17*tone*fade;
      c*=mix(vec3f(1.01,.92,.876),vec3f(.99,1.,1.),tone*fade);
    }
    if (style==1. || style==6.) { unit*=.81+.19*smoothstep(0.,.56,pos.y); }
    if (style==11.) { unit=.965+.07*tone; }
    let seam=select(select(.68,.53,ceramic),1.54,brick);
    c*=mix(.951,mix(unit,seam,grout),fade)*(.919+.16*age);
    if (style==3.) {
      let damp=frame.weather.y*(.18+.23*age);
      c*=(.86+.25*noise(st*vec2f(1.06,.22)))*(1.-damp);
      rough-=damp*.65;
    }
    let bevel=1.-smoothstep(vec2f(joint),joint+.012+halfPixel,edge);
    slope=(1.-2.*step(vec2f(.5),pos))*bevel*(1.-border)*.32*fade;
    rough=mix(rough,.96,grout*fade);
  }
  return Ground(c,normalize(n+u*slope.x+v*slope.y),rough);
}

// Reflected sky and local silhouettes move across the whole facade. The
// slightly bowed panes and the depth of the seals are local to each light.
fn facadeGlass(p:vec3f,n:vec3f,eye:vec3f,pane:vec2f,detail:f32,tint:vec3f,lit:vec3f,sun:vec3f) -> vec3f {
  let tangent=vec3f(-n.z,0.,n.x);
  let edge=min(pane,1.-pane);
  let bend=sin(pane*6.283185)*detail;
  let normal=normalize(n+.007*(tangent*bend.x+vec3f(0.,bend.y,0.)));
  let ray=reflect(-eye,normal);
  let angle=clamp(dot(eye,normal),.001,1.);
  let grazing=pow(1.-angle,5.);
  let h=max(ray.y,0.);
  let air=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(.02,.65,h));
  var sky=air;
  if (h>.01 && frame.sky.z>.0) {
    let coord=vec2f(atan2(ray.z,ray.x)*.159155+.26+.00027*frame.sky.x,.5-asin(min(h,1.))*.31831);
    let map=textureSampleLevel(cirrus,repeatSampler,coord,1.6).rgb;
    sky=mix(air,map*vec3f(.77,.96,1.08),.77*smoothstep(.01,.14,h)*frame.sky.z*(1.-.91*frame.daylight.z));
  }
  let city=reflectedWindow(p,n,bend*.61,ray,sky,86.);
  let recess=pane-.044*vec2f(dot(eye,tangent),eye.y)/max(.24,angle);
  let seal=1.-smoothstep(.02,.09,min(min(recess.x,1.-recess.x),min(recess.y,1.-recess.y)));
  let dust=1.-smoothstep(.015,.118,min(edge.x,edge.y));
  let visibility=1.-detail*(.37*seal+.15*dust);
  // A shallow reveal behind the window has parallax relative to the seals.
  // Keep the frame coherent even when a large bay spans several panes.
  let world=p+frame.eye.xyz;
  let wall=vec2f(dot(world,tangent),world.y);
  let inner=wall-vec2f(dot(eye,tangent),eye.y)*(.74/max(angle,.26));
  let cell=inner/vec2f(3.82,3.10);
  let split=fract(cell);
  let room=hash(floor(cell));
  let detailFade=1.-smoothstep(42.,86.,length(p));
  let reveal=1.-smoothstep(.013,.029,min(split.x,1.-split.x));
  let ceiling=smoothstep(.83,.88,split.y);
  let depth=(.39*room-.19-.41*reveal-.3*ceiling)*detailFade;
  let reflected=city*vec3f(.85,.94,.99)*(.235+.55*grazing);
  let spill=smoothstep(.04,.31,split.y)*(1.-smoothstep(.57,.91,split.y));
  let inside=tint*(.132+.4*lit)*(.78+.46*smoothstep(-.05,.26,h)+depth+.31*spill*detailFade)*(1.-grazing);
  return (reflected+inside)*visibility+sun*pow(max(0.,dot(ray,frame.sun.xyz)),550.)*.61;
}
`;

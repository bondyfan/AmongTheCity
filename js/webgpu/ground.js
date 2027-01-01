import { bedSoil } from './forest-bed.js';
import { streetFinish } from './street-finish.js';
import { ROAD } from './street-instance.js';
import { reliefGPU } from '../snow-relief.js';
import { patchesGPU } from '../soil-patches.js';

// The same scanned granite, per-class normals and footprint field used by
// surfaces.js. Explicit derivatives keep texture filtering stable across seams.
export const ground = /* wgsl */ `
${reliefGPU}
fn hash(p:vec2f) -> f32 {
  var a=fract(vec3f(p.xyx)*vec3f(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
fn noise(st:vec2f) -> f32 {
  let i=floor(st);
  let f=fract(st);
  let k=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),k.x),
             mix(hash(i+vec2f(0,1)),hash(i+1.),k.x),k.y);
}
// R is diffuse cover. G and B are the tighter silhouette and treetop
// height used for off-screen reflection rays on still water.
fn grove(p:vec2f) -> vec3f {
  return textureSampleLevel(normals,repeatSampler,(frame.eye.xz+p)/1024.,i32(textureNumLayers(normals))-2,0.).rgb;
}
fn reflectedGrove(p:vec2f,ray:vec3f) -> f32 {
  let reach=min(94.,20./max(.16,ray.y));
  var cover=0.;
  for (var i=0; i<6; i++) {
    let t=(f32(i)+.5)/6.;
    let d=reach*t*(.57+.43*t);
    let trees=grove(p+ray.xz*d);
    let rise=max(.0,ray.y*d);
    let top=trees.b*31.875;
    let leaf=smoothstep(.04,.75,trees.g)*(1.-smoothstep(top-2.,top+1.,rise));
    cover=max(cover,leaf);
  }
  return cover;
}
fn graniteUV(p:vec2f) -> vec2f {
  return vec2f(dot(p,vec2f(.932,-.362)), -dot(p,vec2f(.362,.932))) / vec2f(3.35,2.4);
}
struct Ground { base:vec3f, normal:vec3f, rough:f32 }
// The packed negative V tag is shared with forest-track-material.js.
// U is metres from the lane axis so wheel tracks follow bends and grades.
fn trackSurface(p:vec2f,uv:vec2f,dx:vec2f,dy:vec2f,base:vec3f) -> Ground {
  let tag=(-uv.y-.02)*25.;
  let kind=floor(tag);
  let hw=fract(tag)*8.;
  let gauge=select(min(.77,.61*hw),0.,kind<.5);
  let region=noise(p*.128+14.);
  let soil=noise(p*.77);
  let grain=noise(p*5.31);
  let grit=textureSampleGrad(paving,repeatSampler,p*.69,5,dx*.69,dy*.69).g-.386;
  let rag=(soil-.5)*.24+(grain-.5)*.21+grit*.43;
  let shoulder=smoothstep(-.54,.18,abs(uv.x)-hw+rag+.24*(region-.5));
  let axis=abs(uv.x-.27*(noise(p*.21+45.)-.5)-.067*(soil-.5));
  let d=abs(axis-gauge)+rag*.26;
  let width=select(.16,.29,kind<.5)+.07*(grain-.5);
  let wear=1.-smoothstep(width-.08,width+.32,d+.64*rag);
  let band=1.-smoothstep(width-.1,width+.1,d);
  let clump=clamp(.45*soil+.34*grain+.21*region+grit*.6,0.,1.);
  let moss=select(0.,1.-smoothstep(.23,.71,axis+rag),kind>0. && kind<4.);
  let turf=max(shoulder*(.52+.58*clump),moss*smoothstep(.22,.71,clump+select(0.,.39,kind==1.)))*(1.-wear);
  let gravel=clamp(.1+select(0.,.58,kind==3.)+.68*(soil-.45)+.29*wear+.36*shoulder,0.,1.);
  let loam=mix(vec3f(.083,.047,.024),vec3f(.247,.177,.107),.32*soil+.68*region);
  var bed=mix(loam,mix(vec3f(.147,.12,.091),vec3f(.312,.281,.245),soil),gravel);
  bed*=max(.15,.71+.58*grain+1.32*grit)*(1.-(.25+.32*soil)*band-.24*(1.-band)*wear);
  let seal=step(3.5,kind)*(1.-shoulder);
  bed=mix(bed,mix(base*.75,vec3f(.107,.094,.079),.29+.21*soil),seal);
  let shoots=mix(vec3f(.038,.062,.012),vec3f(.161,.191,.041),clump)*grassTint();
  bed=mix(bed,shoots*(.53+.67*grain+.26*soil),turf);
  let close=1.-smoothstep(.028,.12,max(length(dx),length(dy)));
  // Rotate the aggregate relative to the track and break the grid with
  // a soil-dependent offset. Some cells have only fine grit.
  let grid=mat2x2f(.8,.6,-.6,.8)*p*10.+vec2f(soil,grain)*.65;
  let cell=floor(grid);
  let h=hash(cell+7.);
  let stone=fract(grid)-.5+.45*(vec2f(h,hash(cell.yx+29.))-.5);
  let skew=hash(cell+33.)-.5;
  let q=vec2f(stone.x+skew*stone.y,stone.y-skew*stone.x)*vec2f(1.49-.55*h,1.);
  let r=length(q)+.24*abs(q.x+.37*q.y)-.081-.193*h;
  let k=(.31+.64*gravel)*(1.-.91*seal)*(1.-.8*turf)*close*smoothstep(.12,.42,hash(cell-13.));
  bed*=1.+close*.39*(noise(p*35.)-.5);
  let chip=(1.-smoothstep(-.052,.04,r))*k;
  let rock=mix(vec3f(.107,.086,.061),vec3f(.39,.362,.312),hash(cell+13.));
  bed=mix(bed*(1.-.66*k*(1.-smoothstep(.0,.1,r))),rock*(1.-.81*q.x-.72*q.y),chip);
  // Rain collects in the compacted ruts. Loose gravel and the grassy
  // centre retain a broad highlight instead of reflecting the sky.
  let pool=band*smoothstep(.33,.79,.63*soil+.37*region)*(1.-.55*gravel);
  let sheen=mix(.76+.08*turf,.23,max(pool,seal*.76));
  return Ground(max(vec3f(.008),bed),vec3f(q.x,0.,q.y)*chip*1.72,sheen);
}

// The one metre wood mask selects the actual forest floor, including
// mixed photographic terrain. Crossfade two scales of the game's litter.
fn forestBed(p:vec3f,w:vec2f,dx:vec2f,dy:vec2f,s:Ground,wood:ptr<function,f32>) -> Ground {
  let dist=length(p);
  if (frame.wood.z==0. || dist>=112. || frame.weather.x>.995) { return s; }
  let st=(p.xz-frame.wood.xy)/vec2f(textureDimensions(woodlandMap))+.5;
  // The mask follows the player. A detached camera may see beyond it.
  if (any(st<=vec2f(.001)) || any(st>=vec2f(.999))) { return s; }
  let mask=textureSampleLevel(woodlandMap,repeatSampler,st,1,0.).r;
  if (mask<.002) { return s; }
  let turn=mat2x2f(.6,.8,-.8,.6);
  let a=textureSampleGrad(woodlandMap,groundSampler,w/3.,0,dx/3.,dy/3.);
  let b=textureSampleGrad(woodlandMap,groundSampler,turn*w/4.,0,turn*dx/4.,turn*dy/4.);
  let bank=noise(w*.24);
  let soil=noise(w*1.17);
  let k=smoothstep(.26,.72,.56*bank+.44*soil);
  let leaf=mix(a.rg,b.rg,k);
  let fall=frame.season.z;
  let pigment=smoothstep(.27,.75,leaf.g+.17*(bank-.5))*(.49+.51*fall);
  let moss=smoothstep(.46+.06*fall,.63+.07*fall,.45*noise(w*.53+18.)+.31*soil+.24*b.r);
  let litter=mix(vec3f(.127,.094,.069),vec3f(.32,.176,.085),pigment);
  var bed=mix(litter,vec3f(.106,.132,.052),moss);
  let light=.76+.65*bank+.36*soil+.27*smoothstep(18.,58.,dist);
  var speck=mix(.26+3.45*leaf.r,.65+1.50*leaf.r,moss);
  var rough=.75+.1*moss;
  ${bedSoil}
  let cover=mask*(1.-smoothstep(74.,112.,dist))*(1.-smoothstep(15.,52.,abs(p.y)));
  *wood=cover;
  let slope=mix(a.ba-.5,(b.ba-.5)*turn,k)*.96*cover;
  return Ground(mix(s.base,bed*speck*light,cover),s.normal+vec3f(slope.x,0.,slope.y),mix(s.rough,rough,cover));
}
${streetFinish}
${patchesGPU}
struct Street { base:vec3f, normal:vec3f, rough:f32, water:f32, gutter:f32 }
fn street(layer:i32, p:vec3f, dx:vec2f, dy:vec2f, tint:vec3f, n:vec3f, uv:vec2f, ortho:bool, across:f32,
          item:Item, fw:vec2f, photoTurf:f32, crest:vec2f, deck:Ground) -> Street {
  let d=length(p);
  let horizontal=abs(n.y)>.55;
  let world=p+frame.eye.xyz;
  let w=p.xz+frame.ground.xy;
  let st=select(vec2f(dot(w,vec2f(-n.z,n.x)),world.y),w,horizontal);
  // The cut slope and the lawn beyond it share a world-space grass pattern.
  // A separate meadow normal map made every change of slope a straight seam.
  let woodland=!ortho && layer==2 && horizontal && frame.wood.z!=0.;
  let turfBed=woodland || (!ortho && layer<2 && horizontal);
  // Use only fine mineral grain under Charles Bridge's own courses.
  // The generic cobble maps contain a second set of joints.
  let textureLayer=select(select(layer,0,turfBed),6,deck.rough>0.);
  let scale=frame.scales[textureLayer/4][textureLayer%4];
  let pattern=textureSampleGrad(paving,groundSampler,st/scale,textureLayer,dx/scale,dy/scale).rgb;
  let relief=textureSampleGrad(normals,groundSampler,st/scale,textureLayer,dx/scale,dy/scale);
  let pixel=max(abs(dx.x)+abs(dy.x),abs(dx.y)+abs(dy.y));
  let detail=1.-smoothstep(.035,.22,pixel);
  let dryDay=(1.-frame.ambient.w)*(1.-max(frame.weather.x,frame.weather.y));
  let age=noise(w*.21);
  let mottle=.84+.32*noise(w*.033);
  var base=tint*mix(pattern*2.*mottle,vec3f(1.),smoothstep(42.,105.,d));
  var bump=(relief.xy*2.-1.)*detail;
  var rough=relief.w;
  let track=!ortho && uv.y<-.019 && uv.y>-.21 && layer>=4 && layer<=6;
  let lane=abs(fract((uv.x-.25)*16.)-.5);
  let edge=min(across,1.-across);
  let margin=smoothstep(.004,.25,uv.y);
  var gutter=(1.-smoothstep(.009,.058,edge))*margin;
  let local=world.xz-vec2f(1204.,-547.45);
  let along=dot(local,vec2f(.9259,-.3778));
  let lateral=dot(local,vec2f(.3778,.9259));
  let crossRoad=abs(lateral);
  let zone=avenueDeck(layer,along,crossRoad,world.y,n.y);
  var rut=0.;
  if (ortho) {
    // Keep a single filtered texture pair. Fade its contrast and relief
    // at a material change so a coarse planting cell never draws an edge.
    let contrast=smoothstep(0.,.32,abs(photoTurf-.5));
    base=mix(tint,base*(.85+.28*noise(w*.82)),detail*.84*contrast);
    bump*=contrast;
    rough=mix(.85,rough,contrast);
  } else if (deck.rough>0.) {
    let blend=1.-smoothstep(42.,82.,d);
    base=mix(tint,deck.base*(1.+detail*(pattern.g-.4)),blend);
    bump=(deck.normal.xz+.48*bump)*blend;
    rough=mix(.82,deck.rough,blend);
  } else if ((layer==9 || zone>.001) && frame.shift.w>.001 && d<74.) {
    let a=graniteUV(dx);
    let b=graniteUV(dy);
    let coords=graniteUV(st);
    var rock=textureSampleGrad(stone,groundSampler,coords,a,b).rgb;
    let r=textureSampleGrad(stoneNormal,groundSampler,coords,a,b).xy*2.-1.;
    let grain=textureSampleGrad(stoneRough,groundSampler,coords,a,b).r;
    let blend=select(zone,1.,layer==9)*(1.-smoothstep(32.,74.,d));
    let stain=smoothstep(.49,.81,noise(st*.63+4.)*.59+age*.41);
    rock=mix(rock*vec3f(.84,1.,1.16),vec3f(dot(rock,vec3f(.3,.59,.11))),.54);
    rock=max(vec3f(.019),(rock-.12)*1.26+.12);
    let worn=mix(vec3f(1.),vec3f(.69,.61,.48),stain);
    base=mix(base,(rock*1.42+.012)*(.74+.54*age)*worn,blend*.96);
    bump=mix(bump,vec2f(dot(r,vec2f(.932,.362)),dot(r,vec2f(-.362,.932)))*1.23,blend);
    rough=mix(rough,.35+.56*grain,blend);
  } else if (layer==6) {
    // Negative V belongs to forest tracks, cleared decks and runways.
    let dry=select(0.,dryDay,horizontal && uv.y>=0.);
    let seam=smoothstep(.55,.64,noise(w*.087)+noise(w*.62)*.24);
    let resurface=noise(w*.92)*.55+.45*age;
    // A fresh repair interrupts both polished tyre bands. Sun-bleached
    // asphalt between repairs is warmer and scatters more light.
    let wear=clamp(uv.y,0.,1.)*exp(-105.*(lane-.255)*(lane-.255))*(1.-.38*dry*seam);
    let roughEdge=1.-smoothstep(.006,.026,edge);
    base*=1.-.34*roughEdge*margin-.18*gutter-.19*wear-.17*seam;
    base*=mix(vec3f(.78,.76,.72),vec3f(1.19,1.21,1.24)+dry*vec3f(.06,0.,-.10),resurface);
    // Keep the old .28 * (.5 - .4) mean gravel contribution at all
    // distances. Only sample its local variation while still resolved.
    rough+=.028+.27*(resurface-.5)-.16*wear+dry*(.09*gutter-.055*seam);
    if (detail>0.) {
      let angle=mat2x2f(.8,.6,-.6,.8)*(1./5.48);
      let grit=textureSampleGrad(paving,repeatSampler,angle*w,6,angle*dx,angle*dy).g-.5;
      let stones=textureSampleGrad(paving,groundSampler,w*.81,5,dx*.81,dy*.81).rgb;
      let chips=dot(stones,vec3f(.25,.55,.2))-.5;
      // Pick exposed mineral faces from the two filtered asphalt scales.
      // Their highlights disappear before a pixel spans a whole chip.
      let fine=dry*(1.-smoothstep(.006,.032,pixel));
      let fleck=fine*smoothstep(.545,.65,pattern.g+.38*grit);
      base*=max(.41,1.+detail*(1.08*grit+.78*(chips+.1)+.32*(noise(w*4.4)-.5))
        +.36*fleck-.035*fine);
      bump*=.55-.24*wear+fine*(.19-.12*wear);
      rough+=detail*mix(.28,-.16,dry)*chips-.075*fleck;
    }
    rough=clamp(rough,.42+.14*dry,.98);
  } else if (layer==8 || layer==12 || layer==9) {
    // Columns, rows and alternate-row shift from surfaces.js. Fade the
    // finish by the short side of a stone before the joints blur together.
    let grid=select(select(vec3f(4.,8.,0.),vec3f(16.,16.,.5),layer==9),vec3f(10.,20.,.5),layer==12);
    let unitDetail=1.-smoothstep(.12,.55,pixel*grid.y/scale);
    base*=1.+detail*(.16*age-.11);
    if (unitDetail>0.) {
      let cell=st/scale*grid.xy;
      let offset=fract(floor(cell.y)*grid.z);
      let pigment=hash(floor(cell+vec2f(offset,0.)))-.5;
      // Height is already encoded in alpha. The recesses collect dust,
      // while the faces pick up a softer variation in polish per stone.
      let joint=smoothstep(.72,.80,relief.w);
      let dry=dryDay*unitDetail;
      let spread=select(.24,.13,layer==12);
      base*=1.+unitDetail*pigment*(vec3f(spread)+vec3f(-.1,0.,.09))-.18*dry*joint;
      rough=min(.98,rough+dry*(.105*joint-.085*pigment+.08*(age-.5)));
    }
  } else if (layer==7) {
    let seam=abs(fract(st*vec2f(.25,2.))-.5);
    let kerb=select(0.,1.,uv.y>.05 && uv.y<.45);
    base*=.98+detail*(.23*(noise(st*1.7)-.5)-kerb*.21*smoothstep(.469,.496,seam.y));
  } else if (layer<2) {
    let dry=smoothstep(.41,.78,age*.7+.3*noise(st*2.35));
    base*=mix(vec3f(.75,.83,.86),vec3f(1.53,1.08,.81),dry);
  }
  if (layer<2 || photoTurf>0. || woodland) {
    let patchTone=noise(w*.047);
    let clump=noise(w*.68);
    let dry=clamp(.31+1.26*(patchTone-.5)+.89*(clump-.5),0.,1.);
    let root=mix(vec3f(.073,.135,.021),vec3f(.225,.216,.054),dry);
    let value=dot(base,vec3f(.2126,.7152,.0722));
    let lawn=mix(base*.63,root*clamp(.65+value*1.35,.67,1.35),.78)*(.58+.64*clump);
    // Retain the filtered six-metre grass pattern beyond the blade ring.
    let fleck=select(1.,1.+.96*(pattern.g-.55)*smoothstep(.5,.85,photoTurf),ortho);
    if (!woodland) { base=mix(base,lawn*grassTint()*fleck,select(1.,.78*photoTurf,ortho)); }
    // Inside the wood mask, the filtered litter below supplies the edge
    // between trees and open ground. A dark polygon underneath defeats it.
    if (turfBed || (ortho && layer==0 && textureDimensions(albedo).x==1u)) {
      let sod=fieldColour(root,world.xz,groundCover(w,p,d),0.,d);
      let strength=select(.87,1.-smoothstep(68.,112.,d),woodland);
      base=mix(base,sod*(.58+.64*clump)*(.47+.96*pattern.g)*grassTint(),strength);
    }
  }
  var crossing=0.;
  if (!ortho && item.more.z<0.) {
    if (item.more.z==${ROAD.avenue}.) {
      let k=zone*(-item.glow.w)*(1.-smoothstep(25.,52.,d));
      if (k>.001) {
        let laid=avenueStone(vec2f(along,lateral),dx,dy);
        base=mix(base,laid.base,k);
        bump=mix(bump,laid.bump,k);
        rough=mix(rough,laid.rough,k);
      }
    } else {
      let finish=roadCoat(RoadCoat(base,bump,rough,0.,gutter),item.more.z,-item.glow.w,layer,w,dx,dy,uv,fw,lane,gutter,d);
      base=finish.base; bump=finish.bump; rough=finish.rough; crossing=finish.paint; gutter=finish.bank;
    }
  }
  var wetRough=select(.24,.7,layer<3);
  var wood=0.;
  if (track) {
    let bed=trackSurface(w,uv,dx,dy,base);
    base=bed.base; bump=bump*.63+bed.normal.xz; wetRough=bed.rough;
    let tag=(-uv.y-.02)*25.;
    let gauge=select(min(.77,4.88*fract(tag)),0.,tag<1.);
    let path=abs(uv.x-.27*(noise(w*.21+45.)-.5));
    rut=1.-smoothstep(.104,.32,abs(path-gauge)+.09*(noise(w*3.)-.5));
  }
  // The cut stream bed carries dry height in U and the fraction of the
  // exposed slope in -V-3. Use the same lighting path as the adjacent
  // land, with a damp gravel toe and irregular patches of rooted turf.
  let streamBank=!ortho && layer==4 && uv.y< -2.95 && uv.y> -4.05;
  let lip=select(1.,-uv.y-3.,streamBank);
  let rim=smoothstep(.48,.97,lip);
  if (streamBank || crest.x>0.) {
    let damp=select(0.,1.-smoothstep(.05,.97,uv.x),streamBank);
    let growth=smoothstep(.22,.96,lip+(1.-rim)*(.45*(age-.5)+.28*(pattern.g-.5)));
    let grass=textureSampleGrad(paving,groundSampler,w/6.,0,dx/6.,dy/6.);
    let shingle=textureSampleGrad(paving,groundSampler,w/2.5,5,dx/2.5,dy/2.5);
    let pebbles=vec3f(.122,.097,.069)*(.48+1.07*shingle.rgb);
    let silt=mix(base,pebbles,.58*damp)*mix(vec3f(1.),vec3f(.52,.56,.58),damp);
    // At the crest continue the land's world-space pasture and litter
    // fields. Independent colours here outline the last row of triangles.
    let clump=noise(w*.68);
    let dry=clamp(.31+1.26*(noise(w*.047)-.5)+.89*(clump-.5),0.,1.);
    let roots=mix(vec3f(.073,.135,.021),vec3f(.225,.216,.054),dry);
    let sod=fieldColour(roots,world.xz,groundCover(w,p,d),0.,d);
    let cover=select(crest.x,1.,streamBank);
    base=mix(base,mix(silt,sod*(.58+.64*clump)*(.47+.96*grass.g)*grassTint(),growth),cover);
    rough=mix(mix(rough,.94,rim*cover),.31+.22*shingle.r,damp);
    bump*=1.-cover*(.26+.34*damp+.74*rim);
    wetRough=mix(wetRough,.7,cover*rim);
  }
  // Ultra road materials can also contain grass, meadows and forest fills.
  if (ortho || layer<3 || (streamBank && rim>0.)) {
    let bed=forestBed(p,w,dx,dy,Ground(base,vec3f(bump.x,0.,bump.y),wetRough),&wood);
    // A forest outline between the road and water masks may leave a
    // narrow treeless strip. Use the actual crowns to place its litter.
    var scatter=rim;
    if (wood>0. && (streamBank || crest.y>0.)) {
      let shade=smoothstep(.04,.64,grove(p.xz).g);
      scatter*=mix(1.,.045+.955*shade,select(crest.y,1.,streamBank));
    }
    if (wood>0. && turfBed) {
      let crowns=grove(p.xz);
      scatter*=.08+.92*smoothstep(.04,.64,max(crowns.g,.80*crowns.r));
    }
    base=mix(base,bed.base,scatter);
    bump=mix(bump,bed.normal.xz,scatter);
    wetRough=mix(wetRough,bed.rough,scatter);
    wood*=scatter;
  }
  var snow=0.;
  let up=smoothstep(.48,.93,n.y);
  if (d<43. && up>.2 && zone<.01 && frame.weather.x<.05) {
    let known=select(layer<=4 && uv.y>-.25,layer==0 && textureDimensions(albedo).x>1u,ortho);
    let natural=select(select(0.,wood,ortho || streamBank),1.,known);
    if (natural>.01) {
      let shade=select(select(0.,.07,layer>=3),.11,layer==2);
      let loam=soilPatch(world.xz,w,d,select(shade,.11*wood,ortho || streamBank),frame.wall.w,frame.weather.x);
      let amount=loam.a*natural*up;
      base=mix(base,loam.rgb,amount);
      rough=mix(rough,.49,amount);
      wetRough=mix(wetRough,.42,amount);
    }
  }
  if (frame.weather.x>.001 && up>0.) {
    let slice=i32(textureNumLayers(paving))-1;
    let turn=mat2x2f(.6,.8,-.8,.6);
    let bank=textureSampleGrad(paving,groundSampler,w/24.,slice,dx/24.,dy/24.);
    let ripple=textureSampleGrad(paving,groundSampler,w.yx/8.,slice,dx.yx/8.,dy.yx/8.);
    let dust=textureSampleGrad(paving,groundSampler,turn*w/3.,slice,turn*dx/3.,turn*dy/3.);
    let settled=mix(bank.rg,ripple.rg,.28);
    let grit=dot(settled,vec2f(.82,.18));
    var drift=select(.97,.25+.735*smoothstep(.24,.51,grit),layer>=6);
    if (layer==6) {
      let tyre=smoothstep(.078,.185,abs(lane-.255)+.08*(settled.r-.5));
      drift=(.016+.55*smoothstep(.42,.69,grit))*mix(1.,tyre,step(.004,uv.y));
      drift=mix(drift,.8+.19*settled.g,gutter);
      drift*=1.-.86*crossing;
    }
    if (layer==11 || (layer==6 && uv.y<-.25)) { drift=0.; }
    if (track) {
      // Same gauge and broken edges as wheelBand in forest-track-weather.
      let tag=(-uv.y-.02)*25.;
      let kind=floor(tag);
      let gauge=select(0.,min(.77,fract(tag)*4.88),kind>0.);
      let axis=abs(uv.x+.32*(bank.r-.5)+.07*(ripple.r-.5));
      let width=select(.245,.105+.018*kind,kind>0.);
      rut=1.-smoothstep(width-.07,width+.094,abs(axis-gauge)+.14*(settled.g-.5));
      drift=.97-rut*clamp(.64+.54*(ripple.r-.5)+.73*(settled.g-.5),.26,.91);
    }
    if (layer==10) { drift*=.48; }
    // Aerial imagery supplies colour, never lane or runway UVs. The
    // summer asphalt estimate must not cut holes in the winter blanket.
    if (ortho) { drift=.97; }
    // At the eastern end, the taper and the adjoining paving meet
    // the cleared lane. Fade to snow in street coordinates,
    // independent of the layer and wheel UV of the topmost triangle.
    if (world.y>215. && world.y<224. && along>21. && along<266. && crossRoad<11.5 &&
        n.y>.83 && (ortho || layer==6 || layer==8 || layer==9 || layer==12 || (layer==7 && crossRoad<3.36))) {
      let reach=smoothstep(21.,27.,along)*(1.-smoothstep(260.,266.,along))*(1.-smoothstep(9.,11.5,crossRoad));
      let clearEnd=smoothstep(250.,260.,along+3.8*(grit-.5));
      let cleared=smoothstep(1.9,2.85,crossRoad+1.23*(grit-.5));
      let path=smoothstep(.5,1.32,abs(crossRoad-5.8));
      let banked=(.046+.86*cleared)*(.4+.60*path)+.49*(grit-.36);
      drift=mix(drift,mix(banked,.89+.18*(grit-.5),clearEnd),reach);
    }
    snow=clamp(drift,0.,1.)*up*smoothstep(0.,.56+.48*(1.-grit),frame.weather.x);
    let ridge=.61*bank.r+.39*ripple.r;
    let hollow=1.-smoothstep(.19,.48,ridge+.16*(dust.r-.5));
    let grain=.18*(dust.r-.5)+.15*(ripple.g-.5)+.19*(dust.g-.5);
    var powder=vec3f(.79,.845,.904)*clamp(.82+.25*ridge+grain,.62,1.08)
      *(1.-vec3f(.26,.21,.155)*hollow);
    let zero=128./255.;
    var slope=.136*(bank.ba-zero)+.106*(ripple.ab-zero)+.083*((dust.ba-zero)*turn);
    let survey=frame.scales[3].yzw;
    if (survey.z>=0. && (ortho || layer<6 || track)) {
      var lot=vec3f(0.);
      if (survey.z>.5 && n.y>.93 && (ortho || layer==0 || layer==3) && d<56.) {
        let at=(frame.eye.xz-survey.xy)+p.xz;
        if (max(abs(at.x),abs(at.y))<127.) {
          lot=textureSampleLevel(normals,repeatSampler,at/256.+.5,i32(textureNumLayers(normals))-1,0.).rgb;
          lot.b*=1.-smoothstep(33.,56.,d);
        }
      }
      let packSnow=snowRelief(w,dx,dy,bank,ripple,dust,frame.weather.x,snow,base,lot,survey.z);
      base=packSnow.soil;
      snow=packSnow.cover;
      powder=packSnow.powder;
      slope=packSnow.slope;
    }
    if (streamBank || (!ortho && layer==5 && abs(uv.y+2.)<.01)) {
      snow*=smoothstep(.06,.91,uv.x);
    }
    base=mix(base,powder,snow);
    rough=mix(rough,.94,snow);
    bump=bump*(1.-select(.83,1.,ortho)*snow)+slope*snow;
  }
  // Contact shadows must also darken a fresh layer of snow.
  if (d<72.) {
    if (frame.town.w>0.) {
      let at=(world.xz-frame.town.xz)*frame.town.w;
      let ao=textureSampleLevel(field,repeatSampler,at+.5,0.).r;
      base*=1.-.77*ao*(1.-smoothstep(.405,.495,max(abs(at.x),abs(at.y))))*(1.-smoothstep(54.,72.,d));
    }
    let off=world-frame.foot.xyz;
    let d2=dot(off.xz,off.xz);
    base*=1.-frame.foot.w*(1.-smoothstep(.12,.6,abs(off.y)))*(.36*exp(-4.8*d2)+.53*exp(-21.*d2));
  }
  let wet=frame.weather.y*up*(1.-snow);
  if (!ortho && item.more.z<0. && layer>=6 && layer!=10) {
    let rain=wet*frame.ground.w;
    wetRough=mix(wetRough,.17+.16*smoothstep(.53,.97,rough),rain);
    base*=1.-rain*(.06+.11*zone);
  }
  let water=wet*select(1.,rut,track)*select(1.,0.,layer==10);
  let film=wet*smoothstep(.49,.77,age+pattern.g*.18);
  let groundN=select(n,normalize(mix(n,vec3f(0.,1.,0.),.65)),turfBed);
  let normal=normalize(groundN+select(vec3f(0.),vec3f(bump.x,0.,bump.y)*(1.-film*.85),horizontal));
  let depression=select(0.,select(gutter,rut,track),layer==6);
  return Street(base*(1.-wet*.26),normal,mix(rough,wetRough-.12*film,wet),water,depression);
}
`;

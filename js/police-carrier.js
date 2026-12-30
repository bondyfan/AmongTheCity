import { Float32BufferAttribute } from 'three';
import { parts } from './police-gear-parts.js';
import { flag, policeTape } from './police-stencil.js';

const sides=[-1,1], half=Math.PI/2;
const seal=0x101419, rubber=0x23252a, iron=0x32373b, steel=0x5c6468, alloy=0x969da0;
const glass=0x122933, lamp=0xc9d9dc, running=0xe0f3ff, amber=0xe78d28;
const tail=0x8c1e19, brake=0x5d1014, ivory=0xd6ddda;
const olive=0x616542, earth=0x857550, spruce=0x393e30;

// Same packed finishes as carmerge, without a paint tint or breakable
// civilian glass. Keep all fixed surfaces and lights in one shared draw.
const finishes=new Map([
  [glass,[.055,0,2.4]], [steel,[.41,.63,.79]], [alloy,[.3,.7,.9]],
  [iron,[.56,.53,.44]], [seal,[.82,.02,.08]], [rubber,[.88,.02,.08]],
  [lamp,[.16,.07,1.1,1,0,1]], [running,[.2,.05,.97,.55,0,0]],
  [tail,[.18,.05,1,0,1,1]], [brake,[.18,.05,1,0,2,0]], [amber,[.23,.09,.93]],
]);

// Cross-sections in plan, clipping the four corners before lofting the
// bonnet, shoulder and roof. The panes below follow the actual inclines.
function shell(a,rows) {
  let prev;
  for (const [c,y,w,nose,back,ch] of rows) {
    const ring=[[-w+ch,y,nose],[w-ch,y,nose],[w,y,nose+ch],[w,y,back-ch],
      [w-ch,y,back],[-w+ch,y,back],[-w,y,back-ch],[-w,y,nose+ch]];
    if (!prev) a.face(c,ring);
    else for(let j=0;j<8;j++){
      const n=(j+1)%8;
      a.face(c,[prev[j],ring[j],ring[n],prev[n]]);
    }
    prev=ring;
  }
  a.face(rows.at(-1)[0],prev.reverse());
}

// A plate with clipped corners in the local plane of a window or hatch.
// Raised reveals use the same inset path, avoiding coplanar overpainting.
function panel(a,c,point,width,height,cut,depth=0,base=null) {
  const x=width/2,y=height/2,k=cut;
  const contour=[[-x+k,-y],[x-k,-y],[x,-y+k],[x,y-k],[x-k,y],[-x+k,y],[-x,y-k],[-x,-y+k]];
  const edge=contour.map(([u,v])=>point(u,v,depth));
  a.face(c,edge);
  if (base==null) return;
  const foot=contour.map(([u,v])=>point(u,v,base));
  for (let i=0;i<8;i++){
    const j=(i+1)%8;
    a.face(c,[foot[i],foot[j],edge[j],edge[i]]);
  }
}

function windowFrame(a,point,w,h,trim) {
  panel(a,trim,point,w,h,.073,.032,-.005);
  panel(a,seal,point,w-.064,h-.062,.057,.039);
  panel(a,glass,point,w-.115,h-.118,.041,.045);
  a.close(()=>{
    for(const s of sides) for(const t of sides){
      const bolt=(x,y,d)=>point(x+s*(w/2-.083),y+t*(h/2-.017),d);
      panel(a,steel,bolt,.018,.018,.005,.034);
    }
  });
}

function arches(a,s,z,paint,trim) {
  // Polygonal fender returns, with dark liners inside the lip and a
  // separate trailing mudflap. Leave room for the steering sweep.
  const path=[[-.636,.45],[-.592,.786],[-.346,1.043],[.346,1.043],[.592,.786],[.636,.45]];
  const at=(i,x,d)=>{
    const [u,y]=path[i];
    return [s*x,y+(y-.45)*d,z+u*(1+d)];
  };
  for(let i=0;i<path.length-1;i++){
    const j=i+1;
    const strip=(c,x,d,w,h)=>{
      const points=[at(i,x,d),at(j,x,d),at(j,w,h),at(i,w,h)];
      a.face(c,s<0 ? points : points.reverse());
    };
    strip(seal,.707,0,1.145,0);
    strip(trim,1.145,0,1.145,.135);
    strip(paint,1.145,.135,1.084,.18);
    strip(paint,1.084,.18,.872,.18);
    if(i>0 && i<4){
      const [x,y,t]=at(i,1.149,.07);
      a.close(()=>a.box(steel,.009,.025,.025,x,y,t));
    }
  }
  a.box(rubber,.324,.307,.033,s*.935,.373,z+.649,.062);
}

function nose(a,army,body,trim) {
  // Only the front surface of each lens is visible in its recessed ring.
  const lens=(x,y,z,r)=>a.face(lamp,Array.from({length:14},(_,i)=>{
    const t=i*Math.PI/7;
    return [x+r*Math.cos(t),y-r*Math.sin(t),z];
  }));
  // Recessed radiator, reinforced mounts, recovery eyes and winch fairlead.
  a.box(body,1.924,.535,.29,0,.937,-2.324);
  a.box(seal,1.043,.514,.14,0,.972,-2.421);
  a.close(()=>{
    const bars=army?9:6;
    for(let j=0;j<bars;j++){
      if(army)a.box(iron,.052,.44,.037,(j-4)*.111,.974,-2.501);
      else a.box(j===4?steel:iron,.971,.026,.043,0,.776+j*.077,-2.504,.13);
    }
  });
  a.plate(iron,1.76,.216,.233,0,.587,-2.455,2.053,.25);
  a.close(()=>{
    a.box(seal,.774,.194,.079,0,.613,-2.548);
    a.box(steel,.435,.099,.042,0,.628,-2.57);
    a.box(seal,.342,.051,.02,0,.628,-2.588);
  });
  a.plate(steel,.754,.198,.28,0,.414,-2.342,.856,.24,-.05);
  for(const s of sides) {
    const x=s*.743;
    a.box(seal,.412,.303,.063,x,.994,-2.471);
    if(army){
      a.close(()=>a.tube(iron,.139,.04,x,.999,-2.484,half));
      a.close(()=>a.tube(alloy,.11,.056,x,.999,-2.484,half));
      lens(x,.999,-2.515,.083);
      a.close(()=>{ for(const j of sides) a.box(iron,.332,.018,.022,x,.999+.081*j,-2.534); });
      a.box(amber,.06,.133,.05,s*.918,.98,-2.496);
    }else{
      a.box(steel,.363,.188,.041,x,1.01,-2.493);
      for(const j of sides){
        a.close(()=>a.tube(seal,.082,.048,x+j*.088,1.01,-2.5,half));
        lens(x+j*.088,1.01,-2.531,.063);
      }
      a.box(running,.343,.023,.052,x,.884,-2.495);
      a.box(amber,.032,.2,.04,s*.933,.995,-2.501);
    }
    a.close(()=>{
      a.box(seal,.214,.087,.033,x,.596,-2.579);
      a.box(alloy,.157,.052,.025,x,.596,-2.586);
    });
    a.box(iron,.076,.704,.097,s*.524,.958,-2.529,-.091);
    a.close(()=>{
      a.box(rubber,.082,.389,.036,s*.524,1.069,-2.572,-.091);
      a.box(steel,.084,.144,.069,s*.436,.521,-2.53);
      a.box(seal,.046,.066,.013,s*.436,.505,-2.568);
      a.box(iron,.089,.061,.46,s*.672,1.356,-1.62,.109);
    });
  }
  if(army) a.tube(iron,.034,1.944,0,1.292,-2.506,0,0,half);
  else {
    a.tube(iron,.034,1.123,0,1.294,-2.527,0,0,half);
    a.close(()=>a.tube(steel,.02,1.012,0,.81,-2.553,0,0,half));
  }
  a.plate(body,1.49,.119,1.225,0,1.349,-1.704,1.263,.917,.104);
  a.box(seal,.904,.022,.49,0,1.409,-1.747);
  a.close(()=>{ for(let i=0;i<6;i++)a.box(trim,.884,.031,.047,0,1.423,-1.943+.078*i,.26); });
}

function door(a,s,z,i,army,body,trim) {
  const side=(u,v,d)=>[s*(1.015+d),1.161+v,z-s*u];
  const h=i===2 ? .335 : i===1 ? .604 : .667;
  const center=(u,v,d)=>side(u,v+.17-h/2,d);
  panel(a,seal,center,.91,h+.067,.052,.009,-.045);
  panel(a,i===2?trim:body,center,.884,h+.037,.047,.021,.005);
  if (i<2) {
    // The hinges face the nose and the pull sits over a dark finger well.
    a.close(()=>{
      for(const dy of [1.223,.92]){
        a.box(iron,.039,.061,.122,s*1.048,dy,z-.416);
        a.box(steel,.042,.084,.033,s*1.061,dy,z-.451);
      }
      a.box(seal,.021,.092,.218,s*1.041,1.269,z+.269);
      a.box(steel,.045,.026,.183,s*1.063,1.285,z+.269);
      for(const j of sides) a.box(iron,.054,.037,.026,s*1.056,1.272,z+.269+j*.076);
    });
  }
  if(army){
    const paint=(c,pts)=>a.face(c,pts.map(([u,y])=>side(u,y,.024)));
    paint(i===1?earth:spruce,[[-.419,-.13],[-.16,-.13],[.019,-.007],[-.176,.181],[-.419,.181]]);
    if(i===0) flag(a,.171,(x,y,d=0)=>side(x+s*.18,y+.012,.027+d));
    if(i===1) paint(spruce,[[.02,-.124],[.425,-.151],[.425,.004],[.177,.041]]);
  }else{
    if(i===0) policeTape(a,ivory,.731,.14,(x,y)=>side(x,y-.033,.028));
    if(i===1) flag(a,.155,(x,y,d=0)=>side(x,y-.026,.027+d));
    for(let j=0;j<6;j++) {
      const spot=(x,y,d)=>side(x+(j-2.5)*.142,y-.127,d);
      a.face(j%2 ? 0x5377a7 : 0xb9c4c6,[[0,-.015],[.131,-.015],[.131,.015],[0,.015]].map(([x,y])=>spot(x-.065,y,.028)));
    }
  }
}

function tailgate(a,army,body,trim,roof) {
  a.box(iron,2.082,.182,.171,0,.568,2.474);
  a.box(rubber,1.332,.083,.173,0,.688,2.498);
  a.box(body,1.92,.557,.273,0,.917,2.323);
  for(const s of sides){
    const mid=(roof+.606)/2;
    const rear=(u,v,d)=>[u+s*.401,mid+v,2.46+d];
    panel(a,seal,rear,.8,roof-.772,.057,.036,-.02);
    panel(a,body,rear,.766,roof-.815,.052,.047,.032);
    windowFrame(a,(u,v,d)=>[u+s*.401,v+roof-.356,2.508+d],.598,army ? .266 : .371,trim);
    a.close(()=>{
      for(const h of [.953,roof-.644]){
        a.box(iron,.156,.061,.035,s*.769,h,2.526);
        a.box(steel,.036,.087,.036,s*.789,h,2.534);
      }
      a.box(seal,.097,.288,.031,s*.118,1.168,2.514);
      a.box(steel,.034,.221,.044,s*.118,1.168,2.541);
    });
    a.box(seal,.137,.468,.102,s*.901,.987,2.448);
    for(const [i,c] of [ivory,brake,tail,amber].entries()){
      a.box(c,.106,.08,.063,s*.901,.841+i*.098,2.483);
    }
    if(s<0) {
      if(!army) policeTape(a,ivory,.564,.105,(x,y)=>rear(x,y+1.415-mid,.052));
      else flag(a,.188,(x,y,d=0)=>rear(x,y+1.416-mid,.052+d));
    }else{
      a.close(()=>{
        a.box(iron,.502,.185,.021,.43,1.389,2.519);
        for(let j=0;j<4;j++) a.box(trim,.462,.021,.033,.43,1.324+j*.043,2.533,.29);
      });
    }
  }
  a.box(seal,.406,.077,.063,0,roof-.047,2.474);
  a.box(brake,.332,.036,.037,0,roof-.047,2.514);
}

function roofGear(a,army,roof) {
  if(army){
    a.tube(spruce,.535,.094,0,roof+.071,.036);
    a.tube(olive,.48,.111,0,roof+.168,.036);
    a.tube(spruce,.408,.043,0,roof+.233,.036);
    a.box(olive,.504,.151,.172,0,roof+.24,-.326,-.19);
    a.box(seal,.42,.074,.025,0,roof+.242,-.424);
    for (const s of sides) {
      a.box(spruce,.484,.054,1.285,s*.51,roof+.068,1.677);
      a.plate(earth,.439,.267,1.16,s*.51,roof+.226,1.677,.419,1.109);
      a.close(()=>{
        for (const z of [1.301,2.044]) a.box(spruce,.45,.279,.074,s*.51,roof+.226,z);
        a.tube(iron,.036,.142,s*.709,roof+.122,.813);
      });
      a.tube(rubber,.009,.984,s*.709,roof+.666,.874,.127);
    }
  } else {
    // The moving red and blue banks are supplied by police-gear.
    for(const s of sides){
      a.box(iron,.102,.107,.194,s*.457,roof+.081,-.428);
      a.box(steel,.034,.072,2.772,s*.763,roof+.082,.89);
      a.box(iron,.063,.073,2.792,s*.763,roof+.118,.89);
    }
    a.box(seal,1.286,.046,.239,0,2.481,-.428);
    a.box(iron,1.283,.016,.224,0,2.578,-.428);
    a.box(iron,.094,.084,.226,0,2.537,-.428);
    a.close(()=>{
      for(const z of [.114,1.236,2.107]) a.box(iron,1.489,.05,.072,0,roof+.107,z);
      a.tube(iron,.027,.077,.49,roof+.063,1.864);
      a.tube(rubber,.006,.42,.49,roof+.296,1.906,.198);
    });
  }
}

export function carrier(army) {
  const pbr=[],fx=[], body=army?olive:0x282e35, trim=army?0x727553:0x414951;
  const matte=[army ? .76 : .57,army ? .12 : .29,army ? .32 : .54];
  const a=parts((color,count)=>{
    const [rough,metal,reflection,head=0,signal=0,night=0]=finishes.get(color)??matte;
    for(let i=0;i<count;i++){
      pbr.push(rough,metal,reflection,0);
      fx.push(0,head,signal,night);
    }
  });
  const roof=army?2.12:2.36, halfRoof=army ? .803 : .921, front=army?-.68:-.797;
  a.box(seal,1.428,.507,4.827,0,.712,0);
  a.plate(body,1.853,.674,2.081,0,.836,0,2.016,2.216);
  shell(a,[[iron,.966,.926,-2.362,2.41,.115],[body,1.194,1.031,-2.479,2.46,.125],
    [body,1.346,1.012,-2.366,2.46,.121],[trim,1.392,.993,-1.294,2.46,.086]]);
  shell(a,[[body,1.392,.993,-1.215,2.457,.093],[body,roof,halfRoof,front,2.457,.078]]);
  shell(a,[[iron,roof-.022,halfRoof+.024,front-.029,2.48,.071],
    [trim,roof+.012,halfRoof+.02,front-.028,2.48,.072],[body,roof+.049,halfRoof-.031,front+.03,2.428,.072]]);
  nose(a,army,body,trim);
  const sideSlope=(.993-halfRoof)/(roof-1.392), rake=(front+1.215)/(roof-1.392);
  for(const s of sides){
    const wind=(u,v,d)=>[s*.411-u,(roof+1.392)/2+v,(front-1.215)/2+v*rake-d];
    windowFrame(a,wind,.788,army ? .51 : .741,army?spruce:iron);
    const y=army?-.196:-.312;
    a.close(()=>{
      a.face(iron,[wind(-.291,y,.053),wind(.314,y+.081,.053),wind(.314,y+.105,.053),wind(-.291,y+.024,.053)]);
      a.face(seal,[wind(-.271,y-.082,.06),wind(.088,y+.053,.06),wind(.079,y+.075,.06),wind(-.285,y-.062,.06)]);
    });
    for(const z of [-1.68,1.68]) arches(a,s,z,body,army?spruce:iron);
    a.box(iron,.197,.082,2.031,s*1.025,.457,0);
    a.box(steel,.064,.024,1.959,s*1.092,.507,0);
    a.box(army?spruce:iron,.162,.213,2.048,s*.959,.636,0);
    for(let j=0;j<3;j++){
      const z=-.153+j*.918;
      door(a,s,z,j,army,body,trim);
      const pane=(u,v,d)=>[s*((.993+halfRoof)/2-v*sideSlope+d),(roof+1.392)/2+v,z-s*u];
      windowFrame(a,pane,j===2 ? .669 : .822,army?(j===2 ? .286 : .445):(j===2 ? .469 : .619),army?spruce:iron);
    }
    a.box(steel,.212,.037,.053,s*1.008,roof-.579,-.757);
    a.box(iron,.127,.276,.112,s*1.096,roof-.459,-.739);
    a.box(alloy,.1,.235,.011,s*1.096,roof-.459,-.679);
    a.box(amber,.028,.048,.15,s*1.04,1.221,-1.887);
  }
  roofGear(a,army,roof);
  tailgate(a,army,body,trim,roof);
  const g=a.geometry();
  g.setAttribute('cpbr',new Float32BufferAttribute(pbr,4));
  g.setAttribute('cfx',new Float32BufferAttribute(fx,4));
  g.userData.responseCabin=army?'army':'tactical';
  if(!army)g.scale(.9,1,1);
  return g;
}

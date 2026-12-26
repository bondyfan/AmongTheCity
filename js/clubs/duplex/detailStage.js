import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';
import { head, truss } from '../detailRig.js';

const dark=0x1b1821,gunmetal=0x353140,bronze=0xad7951,amber=0xffac53;
const {PI}=Math;

// Filaments ride a shared travelling wave. Keep the centre of the upper
// panel quiet behind the channel letters. The desk has a narrower crop.
export function ribbons(root,clock,x,y,z,w,h,desk) {
  const mat=new T.MeshBasicMaterial();
  mat.defines={USE_UV:1};
  mat.customProgramCacheKey=()=> 'duplex-ribbons';
  indoorProfile(mat,'dx-ribbons',{clock,desk});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.showTime=clock;
    shader.uniforms.desk={value:desk?1:0};
    shader.fragmentShader='uniform vec2 showTime; uniform float desk;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      float t=showTime.x;
      float u=vUv.x*2.-1., x=abs(u), y=vUv.y;
      float crest=.336+.42*x*x+.045*sin(8.*u+t*.9)+.038*sin(16.*x-1.6*t+.6*u);
      float v=y-crest+.12*desk*sin(6.*u+t);
      float hot=0.,light=0.;
      for(int j=0;j<5;j++){
        float f=float(j)-2.;
        float line=v+f*(.041+.042*x)+.035*sin(11.*u+f*.79-t)
          +.024*sin(21.*x-t*1.6+f*2.7)+.008*sin(41.*x+t*2.4+f);
        float rate=.53+.34*cos(f*1.45+t+u*5.);
        float d=abs(line)/(rate+.36);
        hot+=exp(-117.*d)*rate;
        light+=exp(-22.*d)*rate;
      }
      float flare=.46+.64*showTime.y;
      float halo=exp(-6.*abs(v));
      vec3 colour=vec3(.039,.013,.027)+vec3(.32,.08,.008)*halo;
      colour+=vec3(.87,.187,.014)*light*(.67+flare*.5);
      colour+=vec3(2.4,1.14,.28)*hot*flare;
      float centre=(1.-smoothstep(.42,.61,x))*smoothstep(.56,.71,y);
      colour=mix(colour,vec3(.032,.009,.019),centre*(1.-desk)*.94);
      vec2 texel=vUv*vec2(324.,156.-108.*desk);
      float grid=cos(texel.x*6.283)*cos(texel.y*6.283);
      float fade=1.-smoothstep(.14,.55,max(fwidth(texel.x),fwidth(texel.y)));
      outgoingLight=colour*(1.-.24*grid*fade)*(1.-.42*desk);
      #ifdef TONE_MAPPING
        outgoingLight/=max(1.,toneMappingExposure);
      #endif
      #include <opaque_fragment>`);
  };
  const screen=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  screen.name=desk?'DupleX / console':'DupleX / waves';
  screen.position.set(x,y,z);
  screen.rotation.y=PI;
  root.add(screen);
}

export function stacks(kit,x,z,edm) {
  // EDM faces the opposite direction. Mirror the whole rack, including
  // controls and the angled monitors, with the console facing the floor.
  const box=(u,y,v,w,h,d,c,style,rx=0,ry=0)=>kit.box(u,y,edm?2*z-v:v,w,h,d,c,style,rx,edm?-ry:ry);
  const cyl=(u,y,v,...args)=>kit.cyl(u,y,edm?2*z-v:v,...args);
  const edge=edm?0x7091ff:0xffcf82;
  for(const s of [-1,1]){
    const u=x+s*3.301,v=z+.873;
    box(u,2.053,v,.89,3.25,.931,dark);
    for(let j=0;j<4;j++){
      const y=.867+j*.786;
      box(u,y,v-.476,.876,.774,.042,0x231e26);
      cyl(u,y,v-.505,.677,.022,.677,bronze,7,PI/2);
      cyl(u,y,v-.52,.654,.028,.654,0x15141c,0,PI/2);
      cyl(u,y,v-.533,.596,.022,.596,gunmetal,5,PI/2);
      cyl(u,y,v-.548,.519,.019,.519,0x201e27,5,PI/2);
      cyl(u,y,v-.562,.212,.031,.212,0x131016,7,PI/2);
      for(const d of [-1,1])box(u+d*.363,y+.335,v-.506,.045,.012,.014,bronze,7);
    }
    // Side-fill monitors, recessed grille and grab handle.
    const a=-s*.32,b=x+s*2.29;
    box(b,1.784,z-.64,.394,.387,.362,0x14141b,0,0,a);
    box(b-.192*Math.sin(a),1.798,z-.64-.192*Math.cos(a),.341,.271,.023,gunmetal,7,0,a);
    box(b,1.983,z-.64,.182,.014,.025,dark);
    box(x+s*2.591,.962,z-.588,.103,1.06,1.04,dark,7);
    box(x+s*2.471,.994,z-1.117,.076,1.072,.048,bronze,7);
  }
  box(x,1.524,z-1.182,5.08,.023,.024,edge,1);
  box(x,.465,z-1.153,5.075,.066,.059,gunmetal,7);
  for(let n=-4;n<=4;n++)box(x+n*.836,.189,z-1.852,.812,.313,.021,0x14111b,5);
  for(let n=-3;n<=3;n++){
    const u=x+n*.116;
    for(let j=0;j<4;j++){
      const v=z-.47-j*.085;
      cyl(u,1.711,v,.038,.066,.038,gunmetal,7);
      box(u,1.746,v,.007,.005,.021,0xffcf8d,1);
    }
    box(u,1.688,z-.333,.026,.008,.155,0x08070b);
    box(u,1.702,z-.333+.043*Math.sin(8*n),.081,.029,.035,0x777182,7);
  }
}

export function stageRig(kit,x,z,rigH,edmHeight) {
  const {box}=kit;
  for(let j=0;j<4;j++){
    const H=edmHeight&&!j?edmHeight:rigH;
    const v=z-(edmHeight?-1:1)*(.65+j*2.53);
    truss(kit,x,H-.118,v,10,38,.171,gunmetal);
    for(const s of [-1,1]){
      const drop=edmHeight&&j?.79:.364;
      box(x+s*4.86,H-.102+drop/2,v,.052,drop,.051,gunmetal,7);
      box(x+s*2.43,H-.119,v,.19,.211,.204,dark,7);
    }
    for(let k=-2;k<=2;k++){
      const live=j<3&&Math.abs(k)===(j===0?1:2);
      const lens=edmHeight?(k<0?0x3198ff:0xad45ff):0xffdea6;
      head(kit,x+k*2.15,H-.53,v,live?lens:edmHeight?0x3c2b63:0x704734);
      box(x+k*2.15,H-.235,v,.076,.114,.081,gunmetal,7);
    }
  }
}

function lantern({box,cyl},u,y,v) {
  cyl(u,y+.353,v,.021,.55,.021,bronze,7);
  cyl(u,y+.177,v,.085,.098,.085,gunmetal,7);
  for(const s of [-1,1]){
    box(u,y+s*.124,v,.218,.033,.218,bronze,7);
    for(const d of [-1,1])box(u+.091*s,y,v+.091*d,.019,.265,.019,gunmetal,7);
  }
  box(u,y,v,.156,.208,.156,0xffc073,1);
}

export function canopy(kit,H) {
  const {box}=kit;
  // Dark backing stops the light-coloured underside of the gallery showing
  // through the cables. The central stairwell is left completely open.
  box(7.145,H-.061,19,13.61,.092,23.86,0x14121b);
  box(-4.39,H-.061,26.236,9.42,.092,9.37,0x14121b);
  for(let j=0;j<12;j++){
    const z=8.557+j*1.934;
    box(7.1,H-.146,z,13.73,.074,.061,gunmetal,7);
    for(const d of [-1,1])box(7.1,H-.134,z+.074*d,13.73,.037,.026,dark,7);
    if(j%2){
      lantern(kit,11.1,H-.71,z);
      if(z>21.5)lantern(kit,-4.43,H-.71,z);
    }
  }
  for(let k=0;k<22;k++){
    const x=.52+k*.399;
    box(x,H-.159,20.86,.049,.054,17.41,gunmetal,7);
    for(let j=0;j<7;j++){
      const q=11*k+17*j;
      const z=13.46+2.357*j+.35*Math.sin(7.21*q);
      const len=.82+.73*(.5+.5*Math.cos(q*2.91));
      if((j+3*k)%11===0)continue;
      const color=[amber,0xffd294,0xfc8b38,0xffbc68,0x995026][(j+7*k)%5];
      box(x,H-.204,z,.042,.032,len,color,1);
      for(const d of [-1,1])box(x,H-.192,z+d*(len*.5+.028),.064,.066,.052,dark,7);
    }
  }
  // Faceted wall panelling behind the two returns of the DJ stage.
  for(let j=0;j<29;j++){
    const x=-7.19+j*.373;
    box(x,1.94,32.264,.364,3.81,.068,j%2?0x342332:0x261d27,5,0,j%2?.14:-.14);
    if(j%3===0)box(x+.181,1.927,32.206,.024,3.739,.025,bronze,7);
  }
  for(let j=0;j<8;j++){
    const v=17.88+j*2.12;
    box(13.873,1.82,v,.065,3.637,.045,bronze,7);
    box(13.816,3.489,v,.058,.024,2.105,0xbd7335,1);
  }
}

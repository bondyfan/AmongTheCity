import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';
import { DOOR } from './plan.js';
import { posters } from './detailBrand.js';
import { head, truss } from '../detailRig.js';

const {PI,cos,sin,hypot}=Math;
const iron=0x332935,black=0x15141c,brass=0xc28b46,polished=0xcdd1da;
const gold=0xffb865,blue=0x706cff;

function posts(root,{cyl},streetY) {
  // A single turned profile for the foot, neck, hooks and spherical finial.
  const profile=[[0,0],[.169,0],[.177,.008],[.177,.024],[.17,.029],[.067,.044],
    [.055,.048],[.047,.063],[.042,.084],[.034,.092],[.03,.099],[.03,.873],
    [.038,.878],[.038,.89],[.05,.897],[.05,.915],[.038,.92],[.038,.93],[.026,.941]];
  for(let j=1;j<=14;j++){
    const a=PI*(j/14-.5);
    profile.push([.067*cos(a),1.003+.067*sin(a)]);
  }
  const geo=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),24);
  // A local environment for the polished steel. A strip of warm storefronts,
  // the indigo truss and a dark band for the crowd move with the reflection.
  const chrome=new T.MeshBasicMaterial({toneMapped:false});
  chrome.customProgramCacheKey=()=> 'duplex-stanchion';
  indoorProfile(chrome,'dx-stanchion');
  chrome.onBeforeCompile=shader=>{
    const decl='varying vec3 railNormal,railEye;\n';
    shader.vertexShader=decl+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      railNormal=normal;
      railEye=(cameraPosition-(modelMatrix*instanceMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);
    `);
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 r=reflect(-normalize(railEye),normalize(railNormal));
      float a=atan(r.x,abs(r.z)+.0001);
      float stripe=pow(clamp(.5+.5*sin(a*7.+.2*r.y),0.,1.),8.);
      float row=exp(-19.*abs(r.y-.43));
      float shop=smoothstep(.22,.37,r.y)*(1.-smoothstep(.59,.87,r.y));
      outgoingLight=vec3(.014,.011,.029)+vec3(.63,.35,.13)*shop*(.2+stripe)
        +vec3(.27,.18,.69)*pow(max(0.,r.y),3.)
        +vec3(.21,.16,.23)*max(0.,-r.y)
        +vec3(1.,.88,.8)*(stripe*(.14+row*4.)+.36*row)
        +vec3(.66,.61,.98)*pow(clamp(.5+.5*cos(a*3.1),0.,1.),34.);
      outgoingLight*=.45;
      #include <opaque_fragment>`);
  };
  const poles=new T.InstancedMesh(geo,chrome,6),matrix=new T.Matrix4();
  poles.name='DupleX / chrome';
  let index=0;
  for(const s of [-1,1]){
    const x=DOOR+s*1.52;
    let last;
    for(const v of [-.9,-2.5,-4.1]){
      const foot=streetY(x,v);
      poles.setMatrixAt(index++,matrix.makeTranslation(x,foot,v));
      if(last!==undefined){
        // Integrate the measured slope into the rope and its polished clasps.
        const sample=t=>foot+.905+(last-foot)*t-1.04*t*(1-t);
        for(let j=0;j<20;j++){
          const a=j/20,b=(j+1)/20,dy=sample(b)-sample(a);
          const clasp=j===0||j===19,diam=clasp?.054:.044;
          cyl(x,(sample(a)+sample(b))/2,v+1.6*(a+b)/2,diam,hypot(.08,dy)+.005,diam,
            clasp?brass:0x710f36,clasp?7:5,Math.atan2(.08,dy));
        }
      }
      last=foot;
    }
  }
  root.add(poles);
}

function door({box,cyl},glass,s) {
  const x=DOOR+s*1.408,angle=-s*.142;
  const point=(t,d=0)=>[x+t*sin(angle)+d*cos(angle),t*cos(angle)-d*sin(angle)];
  const rail=(t,y,w,h,depth,color,d=0)=>{
    const [u,v]=point(t,d);
    box(u,y,v,w,h,depth,color,7,0,angle);
  };
  const [u,v]=point(.665);
  glass(u,1.411,v,.024,2.64,1.218,0xb4a1db,angle);
  for(const t of [.027,1.301]){
    rail(t,1.405,.072,2.78,.054,black);
    rail(t,1.405,.007,2.75,.026,polished,-s*.039);
  }
  for(const y of [.069,2.745])rail(.665,y,.077,.102,1.33,iron);
  for(const y of [.19,1.42,2.61]){
    const [u,v]=point(.048);
    cyl(u,y,v,.083,.162,.083,brass,7);
  }
  for(const d of [-1,1]){
    const [u,v]=point(1.184,d*.079);
    cyl(u,1.277,v,.031,1.04,.031,polished,7);
    for(const y of [.84,1.72])rail(1.184,y,.078,.031,.031,brass,d*.039);
  }
}

function threshold(root,kit,glass,rise,streetY) {
  const {box,cyl}=kit;
  // Top face follows the walking ramp from v=-2.4 to v=0.
  const a=Math.atan2(rise,2.4);
  box(DOOR,-rise/2-.078*cos(a),-1.2+.078*sin(a),2.85,.16,hypot(2.4,rise),0x3e3542,4,-a);
  box(DOOR,.011,0,2.83,.019,.119,brass,7);
  box(DOOR,2.986,-.29,4.52,.302,.61,black,9);
  box(DOOR,2.852,-.286,2.84,.039,.49,iron,7);
  for(const s of [-1,1]){
    const x=DOOR+s*1.75,angle=s*.18;
    box(x,1.36,-.194,.671,3,.756,black,9);
    box(x,1.46,-.596,.623,2.551,.077,iron,7,0,angle);
    for(const d of [-1,1]){
      box(x+d*.278*cos(angle),1.46,-.64-d*.278*sin(angle),.015,2.45,.017,0x9660f8,1,0,angle);
      box(x,1.46+d*1.218,-.64,.57,.022,.017,polished,7,0,angle);
    }
    const edge=DOOR+s*1.428;
    box(edge,1.383,-.313,.064,2.94,.681,iron,7);
    box(edge,1.383,-.664,.011,2.94,.019,polished,7);
    box(x+s*.335,1.358,-.286,.064,3.015,.681,iron,7);
    box(x+s*.365,1.358,-.634,.016,3.015,.022,gold,1);
    // Ends of the truss sit on brackets above the two illuminated cases.
    box(x,3.008,-.676,.105,.148,.511,iron,7);
    cyl(x,2.828,-.401,.097,.022,.097,gold,10);
    door(kit,glass,s);
  }
  posters(root,DOOR);
  truss(kit,DOOR,2.98,-.78,4.93,34,.189,polished);
  for(const k of [-2.19,-1.73,0,1.73,2.19])head(kit,DOOR+k,3.38,-.84,k===0?0x3e81ff:blue,true);
  posts(root,kit,streetY);
}

export function foyer(root,kit,glass,plan,rise) {
  const {box,cyl}=kit;
  surround(kit);
  threshold(root,kit,glass,rise,plan.streetY??(()=>-rise));
  box(DOOR,-.08,2.973,4.14,.16,5.94,0x6a584f,4);
  box(DOOR,3.266,2.71,4.12,.384,6.14,iron,7);
  for(let j=0;j<4;j++){
    const v=.62+j*1.35;
    for(let n=-1;n<=1;n++)
      box(DOOR+1.295*n,3.072,v,1.28,.032,1.33,n?0x76513c:0x493438,7);
    for(const s of [-1,1]){
      const x=DOOR+s*.93;
      cyl(x,3.045,v,.193,.026,.193,black,7);
      cyl(x,3.032,v,.154,.018,.154,brass,7);
      cyl(x,3.02,v,.111,.011,.111,gold,10);
    }
  }
  for(const s of [-1,1]){
    const x=DOOR+s*2;
    box(x,1.6,3,.14,3.34,6.1,iron);
    box(x-s*.092,.115,3,.055,.23,5.98,black,7);
    for(const y of [.227,2.936])box(x-s*.14,y,2.925,.038,.019,5.67,gold,1);
    for(let j=0;j<5;j++){
      const v=.685+j*1.088;
      box(x-s*.088,1.58,v,.048,2.671,1.073,j%2?0x8c5632:0x78512f,j%2?9:2);
      box(x-s*.119,1.58,v-.538,.033,2.671,.039,brass,7);
      if(j%2){
        for(const y of [.45,1.52,2.59])
          box(x-s*.121,y,v,.04,.019,1.041,brass,7);
        for(const d of [-1,1])box(x-s*.119,1.52,v+d*.35,.044,2.12,.017,polished,7);
      }else{
        box(x-s*.14,1.79,v,.073,.68,.189,iron,7);
        for(let k=-1;k<=1;k++)cyl(x-s*.199,1.79,v+k*.058,.041,.59,.041,gold,1);
        for(const y of [1.507,2.073])box(x-s*.181,y,v,.145,.05,.227,brass,7);
      }
    }
    box(DOOR+s*1.29,.004,2.82,.019,.007,5.58,brass,7);
    box(DOOR+s*1.675,3.042,2.82,.017,.024,5.58,gold,1);
  }
}

// Limit the relief to the edge of the opening. The window of the next
// business stays clear and the stone courses return to the adjoining pier.
function surround({box,cyl}) {
  // At -2.52 m the building steps forward. Keep both the neighbouring
  // shop and the moving heads outside the volume of the stonework.
  for(const s of [-1,1]){
    const x=DOOR+s*2.303;
    for(let j=0;j<20;j++){
      const y=.044+j*.379;
      box(x,y,-.113,.397,.365,.238,j%2?0xa78a73:0xb89c84,2);
      box(x,y+.164,-.245,.398,.028,.03,0xddbb94,2);
    }
    for(const y of [.24,2.788,4.58,7.166]){
      box(x,y,-.141,.439,.142,.308,0xb7997a,2);
      box(x,y+.077,-.153,.474,.043,.344,0xe4c6a9,2);
    }
  }
  for(const y of [4.507,4.58])box(DOOR,y,-.201,4.372,.062,.141,0xc0ad99,2);
  box(DOOR,4.531,-.287,4.44,.029,.035,0x796351,7);
  const x=DOOR-2.905;
  for(let n=0;n<20;n++){
    const y=.044+n*.379;
    box(x,y,-1.198,.777,.364,.088,n%2?0xbe9a7a:0xb48f73,2,0,-.083);
    box(DOOR-2.515,y,-.651,.055,.364,.992,0xb89777,2);
    box(x,y+.161,-1.25,.78,.024,.021,0xd7b592,2,0,-.083);
  }
  for(const y of [.23,2.788,4.58,7.166]) {
    box(x,y,-1.237,.803,.13,.163,0xa07d60,2,0,-.083);
    box(x,y+.073,-1.269,.823,.044,.194,0xe6c6a4,2,0,-.083);
  }
  // Brass wall lantern with a stepped cap and four glazing bars.
  box(x,2.31,-1.283,.208,.548,.067,brass,7);
  box(x,2.373,-1.408,.067,.053,.29,iron,7);
  cyl(x,2.317,-1.536,.151,.453,.151,0xffcf78,10);
  for(const d of [-1,1]){
    box(x,2.317+d*.228,-1.536,.274,.048,.274,brass,7);
    box(x,2.317+d*.266,-1.536,.186,.033,.186,iron,7);
    for(const a of [-1,1])box(x+d*.106,2.317,-1.536+a*.106,.018,.438,.018,iron,7);
  }
  const shop=DOOR+4.963;
  for(let n=0;n<4;n++)
    box(shop+(n-1.5)*1.232,3.346,-.055,1.22,1.333,.119,0x392d33,9);
  for(const y of [2.695,3.967,4.054]){
    box(shop,y,-.137,4.971,.078,.152,0x584434,7);
    box(shop,y-.036,-.207,4.971,.022,.074,0x93755a,7);
  }
}

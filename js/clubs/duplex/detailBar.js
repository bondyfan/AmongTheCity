import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';

const {PI}=Math;
const iron=0x241e27,bronze=0xad7649,honey=0xffac5e,pearl=0xffe6be,glass=0xbaab95;

function drinks({cyl},x,y,z,offset) {
  for(const s of [-1,1]){
    const v=z+s*offset;
    cyl(x,y+.008,v,.137,.012,.137,iron,7);
    cyl(x,y+.069,v,.076,.112,.076,glass,7);
    cyl(x,y+.058,v,.079,.065,.079,0x985111,7);
    cyl(x,y+.124,v,.08,.008,.08,pearl,1);
  }
}

export function lounge(kit,{u,v,sign:s}) {
  const {box,cyl}=kit;
  box(u,.196,v,1.015,.392,2.638,iron,7);
  box(u+s*.39,.752,v,.243,.922,2.638,iron,5);
  for(let j=-4;j<=4;j++){
    const z=v+j*.288;
    box(u+s*.208,.79,z,.183,.748,.278,0x955335,5,0,0,s*.14);
    box(u-.047*s,.428,z,.824,.133,.28,0x854227,5);
    for(const y of [.649,.91])cyl(u+s*(.113+(y-.791)*.14),y,z,.033,.062,.033,bronze,7,0,0,PI/2);
  }
  for(const d of [-1,1]){
    box(u-s*.516,.59,v+d*1.25,1.942,.91,.133,0x422532,5);
    box(u-s*.516,1.063,v+d*1.25,1.944,.042,.14,bronze,7);
  }
  box(u-s*.514,.126,v,.021,.027,2.46,0xca7841,1);
  box(u+s*.425,1.861,v,.091,1.412,2.637,iron,9);
  box(u+s*.318,1.202,v,.032,.024,2.597,honey,1);
  for(let j=-2;j<=2;j++)for(const d of [-1,1]){
    const z=v+.528*j,tilt=d*.467;
    box(u+s*.353,1.883+d*.303,z,.054,.678,.497,0x4a2d32,5,tilt);
    box(u+s*.322,1.883+d*.303,z-.238,.018,.692,.041,bronze,7,tilt);
    box(u+s*.306,1.883+d*.303,z-.238,.016,.681,.021,honey,1,tilt);
  }
  for(const d of [-1,1]){
    const x=u-s*1.13,z=v+d*.613;
    cyl(x,.041,z,.444,.066,.444,iron,7);
    cyl(x,.38,z,.073,.686,.073,bronze,7);
    cyl(x,.692,z,.723,.049,.723,bronze,7);
    cyl(x,.72,z,.733,.033,.733,iron,9);
    drinks(kit,x,.736,z,.198);
    box(x,.818,z,.116,.159,.116,0xffab4b,1);
    for(const y of [.747,.897])box(x,y,z,.134,.021,.134,bronze,7);
    for(const a of [-1,1])for(const b of [-1,1])
      box(x+a*.058,.821,z+b*.058,.009,.151,.009,bronze,7);
  }
}

// A shoulder, neck, punt and foil collar instead of stacked cylinders.
// Instance colours tint the glass. Labels and bar-light streaks are in
// bottle space, with the view direction transformed to the shelf axes.
function bottles(root,list) {
  const profile=[[0,0],[.041,0],[.046,.012],[.046,.193],[.043,.219],[.019,.249],
    [.018,.308],[.021,.312],[.021,.335],[0,.335]].map(([r,y])=>new T.Vector2(r,y));
  const geo=new T.LatheGeometry(profile,10);
  const mat=new T.MeshBasicMaterial({toneMapped:false});
  mat.customProgramCacheKey=()=> 'duplex-shelf';
  indoorProfile(mat,'dx-shelf');
  mat.onBeforeCompile=shader=>{
    const decl='varying vec3 bottleN,bottleEye;varying float bottleY,variant;\n';
    shader.vertexShader=decl+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      bottleY=position.y;
      bottleN=normal;
      variant=fract(instanceMatrix[3].z*6.37);
      bottleEye=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix)
        -(instanceMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 n=normalize(bottleN),eye=normalize(bottleEye);
      vec3 refl=reflect(-eye,n);
      float y=clamp(bottleY,0.,.335);
      float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
      float stripe=pow(min(1.,abs(refl.z)),14.);
      vec3 pale=vec3(.69,.442,.194);
      vec3 glass=outgoingLight*(.39+rim+1.23*exp(-39.*y));
      float tag=step(abs(y-.116),.029+.034*variant);
      vec3 label=mix(vec3(.057,.015,.008),pale*.84,step(.31,variant));
      label*=1.-.78*step(abs(y-.13),.008);
      if(y>.305)glass=pale*(.08+.68*variant);
      outgoingLight=mix(glass,label,tag)+pale*(.41*stripe+.39*rim+.25*max(n.y,0.))*(1.-.82*tag);
      #include <opaque_fragment>`);
  };
  const batch=new T.InstancedMesh(geo,mat,list.length);
  const m=new T.Matrix4(),tint=new T.Color();
  batch.name='DupleX / shelf';
  list.forEach(({x,y,z,h,w,color},i)=>{
    batch.setMatrixAt(i,m.makeScale(w,h,w).setPosition(x,y,z));
    batch.setColorAt(i,tint.set(color));
  });
  root.add(batch);
}

function counter(kit,{u,v,d,sign:s},list) {
  const {box,cyl}=kit,x=u+s*1.653;
  // Suspend the pendants from a continuous canopy tied to the backbar.
  box(u+s*.742,3.874,v,2.273,.143,d+.029,iron);
  box(u-s*.336,3.78,v,.084,.085,d,bronze,7);
  for(const a of [-1,1])box(x,3.395,v+a*(d/2-.022),.163,.826,.045,bronze,7);
  box(u,.517,v,.746,1.034,d,0x452833,3);
  box(u,1.064,v,.89,.1,d+.048,iron,9);
  box(u-s*.435,1.002,v,.021,.018,d,honey,1);
  for(let j=0;j<d/.121;j++)
    box(u-s*.388,.538,v-d/2+.052+j*.121,.037,.868,.019,bronze,7);
  cyl(u-s*.434,.158,v,.052,d,.052,bronze,7,PI/2);
  box(x+s*.18,1.523,v,.076,3.027,d,iron,9);
  const bays=Math.ceil(d/1.26),width=d/bays;
  for(let j=0;j<=bays;j++)
    box(x,1.9,v-d/2+j*width,.348,2.126,.04,bronze,7);
  for(let row=0;row<4;row++){
    const y=.941+row*.513;
    box(x,y,v,.326,.065,d,iron,7);
    box(x-s*.171,y,v,.028,.017,d,honey,1);
    box(x+s*.112,y+.083,v,.024,.083,d,0xff9f40,1);
    for(let j=0;j<bays;j++){
      const n=4+(j*3+row*7)%4;
      for(let k=0;k<n;k++){
        const key=row*23+j*7+k;
        const z=v-d/2+width*(j+.5)+(k-(n-1)/2)*.154;
        const color=[0xbc6920,0x335045,0xefd991,0x723313,0xa34b15,0x616163][key%6];
        list.push({x:x-.026*s+.037*Math.sin(5.1*key),y:y+.034,z,
          h:.93+.158*Math.cos(key*3.47),w:1.04+.181*Math.sin(key*2.7),color});
      }
    }
  }
  box(x,2.981,v,.397,.067,d,bronze,7);
  box(x,2.941,v,.13,.021,d,honey,1);
  for(let j=-2;j<=2;j++){
    const z=v+j*d/5;
    drinks(kit,u-s*.214,1.115,z,.125);
    if(j%2===0){
      cyl(u,3.079,z,.013,1.457,.013,bronze,7);
      cyl(u,2.273,z,.21,.174,.21,iron,7);
      cyl(u,2.194,z,.216,.021,.216,bronze,7);
      cyl(u,2.173,z,.178,.035,.178,pearl,10);
    }
  }
  for(const k of [-1,1]){
    cyl(u,1.321,v+.353*k,.042,.415,.042,bronze,7);
    cyl(u,1.531,v+.353*k,.05,.391,.05,bronze,7,PI/2);
    for(const d of [-1,1]){
      const z=v+.353*k+.111*d;
      cyl(u,1.632,z,.028,.162,.028,iron,7);
      cyl(u+s*.064,1.488,z,.042,.161,.042,bronze,7,0,0,PI/2);
    }
  }
}

export function mainBars(root,kit,bars) {
  const list=[];
  for(const bar of bars)counter(kit,bar,list);
  bottles(root,list);
}

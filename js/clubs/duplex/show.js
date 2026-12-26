import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';
import { sign } from '../materials.js';
import { stage } from './plan.js';
import { danceBeams, stageGlow } from './lightBeams.js';

const stages=new WeakMap();

export function lights(rig,p,rigH) {
  const i=stages.get(rig.parent);
  return danceBeams(rig,rigH,i,p.palette);
}

// Narrow fans over the crowd. All rays of a bank are transformed together,
// with a soft core and falloff along their length. Keep them below the
// balcony and above the heads of dancers.
export function lasers(root,i) {
  if(i===2)return stageGlow(root);
  const [x,z]=stage[i];
  const geom=new T.BufferGeometry(),pos=[],uv=[];
  const n=i===1?10:7;
  for(let j=0;j<n;j++){
    const dx=(2*j/(n-1)-1)*5.85;
    for(const [a,b] of [[0,0],[1,1],[0,1],[0,0],[1,0],[1,1]]) {
      pos.push(dx*a,(b-.5)*(.022+.048*a),a*11.85);
      uv.push(a,b);
    }
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const banks=[];
  for(const s of [-1,1]){
    const mat=new T.MeshBasicMaterial({color:i===1?0xff5322:s===1?0x2269ff:0x9a3aff,
      blending:T.AdditiveBlending,depthWrite:false,transparent:true,side:T.DoubleSide});
    mat.forceSinglePass=true;
    mat.defines={USE_UV:1};
    mat.customProgramCacheKey=()=> 'duplex-fan';
    indoorProfile(mat,'dx-fan');
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float core=max(0.,1.-abs(vUv.y*2.-1.));
        diffuseColor.a*=core*core*(1.-smoothstep(.2,1.,vUv.x));
        #include <opaque_fragment>`);
    };
    const fan=new T.Mesh(geom,mat);
    fan.position.set(x+s*2.7,3.03,z+(i===3?1:-1)*1.59);
    root.add(fan);banks.push(fan);
  }
  return (time,pulse)=>{
    for(const [j,m] of banks.entries()) {
      const side=2*j-1;
      m.rotation.set(.021+.024*Math.cos(time*.76+j), (i===3?0:Math.PI)
        +side*(i===3?-1:1)*(.21+.125*Math.sin(time*.49)),
        .061*side*Math.sin(time*1.12),'YXZ');
      m.material.opacity=i===1?.54+.34*Math.sin(time*.81)+.21*pulse:
        .18+.12*Math.sin(time*1.17+j)+.13*pulse;
    }
  };
}

export function fittings(root,{box,cyl},plan) {
  const {i,H}=plan,metal=0xa09375,iron=0x32313c;
  stages.set(root,i);
  if(i===2) {
    // Cloakroom at the end of the arrival lobby.
    box(-11.56,1.98,7.36,6.45,3.96,.28,iron);
    box(-11.56,.52,9.25,6.4,1.04,.67,0x603437,3);
    box(-11.56,1.07,9.25,6.53,.1,.79,metal,7);
    box(-11.56,.98,9.62,6.4,.032,.04,0xff963f,1);
    cyl(-11.56,2,7.97,.055,6,.055,metal,7,0,0,Math.PI/2);
    for(let n=0;n<38;n++){
      const x=-14.39+n*.15;
      box(x,1.87,7.97,.022,.27,.25,metal,7);
      box(x,1.13,7.97,.145,1.05+.28*Math.sin(n),.49,[0x342535,0x792f31,0x1f3140,0x6a6273][n%4]);
    }
    sign(root,'ŠATNA    /    CLOAKROOM','',-11.56,2.77,8.52,4.14,.42,'#ffb88a',0);
  }
  if(i===2||i===3) {
    const terraceBar=plan.bars.find(b=>i===2?b.u>14:b.u< -9);
    const {u,v,d,sign:s}=terraceBar;
    box(u+s*.84,H-.05,v,2.73,.14,d+.21,iron,7);
    for(const dir of [-1,1])box(u+s*1.72,H/2,v+dir*d/2,.085,H,.085,metal,7);
    box(u-s*.52,H-.12,v,.057,.061,d,0xffcb70,1);
    const dir=i===2?1:-1;
    const edge=i===2?7:-9;
    // Wind screens, planters and uplights running along the edge.
    for(const b of plan.blocks.filter(b=>b.kind==='plant')){
      const {u,v}=b;
      cyl(u,.32,v,.57,.64,.57,0x8c7d72,7);
      cyl(u,.627,v,.631,.087,.631,metal,7);
      cyl(u,.18,v,.586,.029,.586,0x78edff,1);
      for(let j=0;j<18;j++) {
        const a=j*2.4,h=.59+.53*(.5+.5*Math.sin(j*3.1)),spread=.57+.48*Math.cos(j*.49);
        let r=.035,y=.63;
        for(let k=0;k<4;k++) {
          const angle=spread*(.24+k*.35),dr=h*.25*Math.sin(angle),dy=h*.25*Math.cos(angle);
          box(u+(r+dr*.5)*Math.sin(a),y+dy*.5,v+(r+dr*.5)*Math.cos(a),
            [.036,.091,.066,.022][k],h*.267,.017,j%3?0x35764a:0x7fa452,5,
            Math.atan2(dr*Math.cos(a),dy),0,-Math.asin(Math.sin(angle)*Math.sin(a)));
          r+=dr;y+=dy;
        }
      }
    }
    for(let n=0;n<13;n++) {
      const u=i===2?12.75-2.37*n:-9.46,v=i===2?edge-.49:8+n*1.39;
      box(u,H-.22,v,i===2?2.45:.9,.22,i===2?.99:1.55,iron,7);
      cyl(u,H-.35,v,.137,.044,.137,0xffbb73,10);
      box(u,H-.31,v-.45*dir,i===2?2.4:.063,.038,i===2?.028:1.39,0x9b58fc,1);
    }
  }
  if(i===3)return mirrorBalls(root,cyl);
  if(i===2||i===1){
    const [x,z]=stage[i];
    // Suspended mirrored coffers and exposed air ducts over the long room.
    const y=i===1?3.29:3.71;
    for(const s of [-1,1]) {
      cyl(x+5.25*s,y,z-6,.37,11.9,.37,iron,7,Math.PI/2);
      for(let j=0;j<12;j++)cyl(x+s*5.25,y,z-j,.393,.069,.393,metal,7,Math.PI/2);
    }
    if(i===2)return;
    for(let k=-4;k<=4;k++)for(let j=0;j<12;j++) {
      const h=y+.031*Math.sin(j*37+k);
      box(x+k,h,z-.96*j,.989,.076,.946,j%2?0x512845:0x294457,5);
      for(const s of [-1,1])box(x+k+s*.27,h-.052,z-.96*j,.029,.021,.67,
        [0x498aa3,0x9a4967,0x3e4c54,0x38394a][(j+4+k)%4],1,0,.4*Math.sin(k*j));
    }
  }
}

// Square facets catch the two opposed banks of moving heads above the EDM floor.
function mirrorBalls(root,cyl) {
  const material=new T.MeshBasicMaterial();
  material.defines={USE_UV:1};
  material.customProgramCacheKey=()=> 'duplex-mirror';
  const time={value:0};
  indoorProfile(material,'dx-ball',{time});
  material.onBeforeCompile=shader=>{
    shader.uniforms.phase=time;
    shader.fragmentShader='uniform float phase;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 st=(vUv+vec2(phase,0.))*vec2(34.,17.);
      vec2 tile=floor(st),joint=abs(fract(st)-.5);
      vec2 a=tile*0.185+vec2(-phase*6.283,0.);
      float left=pow(max(0.,cos(a.x*3.+a.y*2.+phase*3.)),14.);
      float right=pow(max(0.,sin(a.x*2.-a.y*4.)),12.);
      float sparkle=fract(sin(dot(tile,vec2(14.1,83.37)))*4313.);
      outgoingLight=(.08+sparkle*1.7)*(vec3(.16,.18,.28)
        +vec3(.4,.8,1.)*left+vec3(1.,.53,.81)*right);
      outgoingLight*=1.-.84*smoothstep(.35,.5,max(joint.x,joint.y));
      #include <opaque_fragment>`);
  };
  const cluster=new T.InstancedMesh(new T.SphereGeometry(.5,24,16),material,13);
  const matrix=new T.Matrix4();
  for(let n=0;n<13;n++) {
    const a=n*Math.PI/6,r=n===12?0:n%2?1.56:2.73;
    const x=3+r*Math.cos(a),z=16+r*.84*Math.sin(a);
    const y=n===12?4.95:5.41+.38*Math.cos(4*a),size=n===12?.93:n%2?.54:.38;
    cyl(x,(7.3+y)/2,z,.014,7.3-y,.014,0xa09375,7);
    cluster.setMatrixAt(n,matrix.makeScale(size,size,size).setPosition(x,y,z));
  }
  root.add(cluster);
  return t=>{time.value=(t*.079)%1;};
}

import { BodyMesh } from '../../../bodymesh.js';
import { buildHead } from '../../../bodyhead.js';
import { bodyDims,BONE } from '../../../bodyshape.js';
import { buildJoints } from '../../../bodyjoints.js';
import { indoorMaterial } from '../../../indoor-light/core.js';

const jet=0x25172e,gold=0xffcf71;
const looks=[
  {skin:0xc98762,hair:0x321822,hairStyle:'pony',cloth:0xe12254,trim:0xff9a60},
  {skin:0xf5b890,hair:0xa84b2a,hairStyle:'bob',cloth:0x4c46d6,trim:0x83efff}
];

// A single skinned surface per performer, including boots, jewellery and gloves.
function costume(D,look) {
  const m=new BodyMesh(),{skin,cloth,trim}=look;
  const {pelvis,torso,chest,head}=BONE;
  const stripe=(j,n)=>j===0||j===n/2?trim:j%4===0?jet:cloth;
  const ring=(y,b,c,extra={})=>({...D.trunkAt(y),y,b,c,...extra});
  m.tube([
    {y:.824,rx:0,b:pelvis},
    ring(.841,pelvis,jet),ring(.923,pelvis,jet),
    ring(.989,[pelvis,torso,.5],jet,{c2:gold}),
    ring(1.002,torso,gold,{c2:cloth}),ring(1.074,torso,cloth,{cf:stripe}),
    ring(1.086,torso,gold,{c2:skin}),ring(1.139,torso,skin),
    ring(1.201,[torso,chest,.5],skin,{c2:jet}),ring(1.232,chest,jet,{c2:gold}),
    ring(1.243,chest,gold,{cf2:stripe}),ring(1.34,chest,cloth,{cf:stripe}),
    ring(1.385,chest,trim,{c2:skin}),ring(1.425,chest,skin),
    ring(1.478,chest,skin),ring(1.503,chest,skin),
    {y:1.505,rx:0,c:skin,b:chest},
  ],{segs:16});
  m.tube([{y:1.503,rx:.057,c:jet},{y:1.518,rx:.049,c:gold}],{b:chest});
  for(const s of [-1,1]) {
    const side=s<0?'L':'R',hip=BONE['leg'+side],knee=hip+1,foot=hip+2;
    const arm=BONE['arm'+side],elbow=arm+1,hand=arm+2;
    const x=s*D.hipX,u=s*(D.shoulderX+.004);
    // Gold-edged shorts, tall patent boots and a narrow ankle strap.
    m.tube([
      {y:.072,rx:.046,c:jet,b:foot},{y:.123,rx:.042,c:jet,b:knee,c2:gold},
      {y:.135,rx:.042,c:gold,b:knee,c2:jet},{y:.316,rx:.063,rz:.07,z:.016,c:jet,b:knee},
      {y:.441,rx:.051,c:jet,b:knee,c2:trim},{y:.455,rx:.052,c:trim,b:knee,c2:skin},
      {y:.498,rx:.059,rz:.066,c:skin,b:[knee,hip,.5]},
      {y:.562,rx:.061,rz:.069,c:skin,b:hip},
      {y:.707,rx:.081,rz:.089,c:skin,b:hip},{y:.783,rx:.088,rz:.098,c:skin,b:hip,c2:gold},
      {y:.795,rx:.089,rz:.099,c:gold,b:hip,c2:jet},{y:.865,rx:.091,rz:.106,c:jet,b:hip},
      {y:.922,rx:.085,rz:.104,c:jet,b:[hip,pelvis,.4]},
      {y:.974,rx:.063,rz:.072,c:jet,b:pelvis}
    ].map(r=>({...r,x})),{segs:12});
    m.tube([
      {y:0,rx:0,z:-.06},{y:0,rx:.049,rz:.117,z:-.059},
      {y:.023,rx:.051,rz:.12,z:-.059,c:cloth,c2:jet},
      {y:.056,rx:.05,rz:.113,z:-.053},{y:.091,rx:.047,rz:.063,z:-.013},
      {y:.117,rx:.041,rz:.043}
    ].map(r=>({...r,x})),{p:2.9,c:jet,b:foot,segs:10});
    // Two satin shoulder straps following the bodice, front and back.
    for(const d of [-1,1]) {
      const strip=[];
      for(const y of [1.38,1.385,1.425,1.478,1.495]) {
        const r=D.trunkAt(y);
        for(const offset of [-.012,.012]) {
          const wx=.089+offset;
          const depth=(d<0?r.fz:r.bz)*Math.sqrt(Math.max(0,1-(wx/r.rx)**2));
          strip.push([s*wx,y,d*(y===1.495?0:depth+.009)]);
        }
      }
      m.poly(strip,[[0,1,2],[2,1,3],[2,3,4],[4,3,5],[4,5,6],[6,5,7],[6,7,8],[8,7,9]],
        cloth,chest,{from:[0,1.33,0]});
    }
    m.blob(s*.147,1.433,0,.058,.049,.054,skin,chest,{segs:10,rings:6});
    m.tube([
      {y:1.49,rx:0,b:arm},{y:1.473,rx:.042,b:arm},{y:1.413,rx:.054,b:arm},
      {y:1.296,rx:.046,b:arm},{y:1.191,rx:.036,b:arm},
      {y:D.elbowY,rx:.036,b:[arm,elbow,.5]},{y:1.1,rx:.04,b:elbow},
      {y:1.044,rx:.039,b:elbow,c2:gold},{y:1.032,rx:.039,b:elbow,c:gold,c2:jet},
      {y:.94,rx:.03,b:elbow,c:jet},{y:.908,rx:.029,b:elbow,c:trim},
      {y:D.wristY,rx:.028,b:elbow,c:jet}
    ].map(r=>({...r,x:u})),{segs:10,c:skin});
    m.blob(u,D.wristY-.042,0,.039,.069,.042,jet,hand,{segs:10,rings:7});
    m.blob(u-.026*s,D.wristY-.059,-.023,.022,.035,.019,cloth,hand);
    m.blob(.08*s,1.611,-.01,.011,.029,.012,gold,head);
  }
  buildHead(m,D,{...look,arch:'f30',fem:true,eyes:0x453031});
  return m.build();
}

function satin(T,clock,i) {
  const material=new T.MeshBasicMaterial({vertexColors:true});
  return indoorMaterial(material,'brezuvky-stage',{stageClock:{value:clock},phase:{value:i*Math.PI}},
    shader=>{
      const vary='varying vec3 stageNormal,stageEye;\n';
      shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        stageNormal=normalMatrix*objectNormal;
        stageEye=-mvPosition.xyz;`);
      shader.fragmentShader=vary+'uniform vec4 stageClock; uniform float phase;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        vec3 n=normalize(stageNormal);
        float key=max(0.,dot(n,normalize(vec3(.32,.68,.77))));
        float edge=pow(1.-clamp(abs(dot(n,normalize(stageEye))),0.,1.),3.);
        float sweep=.5+.5*sin(stageClock.x*2.+phase);
        vec3 rim=mix(vec3(.26,.39,1.),vec3(1.,.099,.19),sweep);
        float glint=pow(max(0.,dot(n,normalize(vec3(-.48,.57,.72)))),36.);
        outgoingLight=(diffuseColor.rgb*(vec3(.39,.31,.32)+key*vec3(1.24,1.02,.92)
          +rim*(.25+.41*max(0.,-n.x)))+rim*edge*.46+.23*glint)*indoorDim(stageClock.y);
        #include <opaque_fragment>`);
    });
}

export function performer({T,clock},index) {
  const D=bodyDims('f30',1.78);
  const group=new T.Group(),body=new T.Group();
  group.add(body);
  const {bones,J}=buildJoints(D,group,body);
  group.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(bones);
  const mesh=new T.SkinnedMesh(costume(D,looks[index]),satin(T,clock,index));
  mesh.bind(skeleton,new T.Matrix4());
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.68);
  group.add(mesh);
  group.name=index?'Moulin Rouge | Safír':'Moulin Rouge | Rubín';
  group.scale.setScalar(index?.923:.95);
  return {D,J,group,mesh,dispose() {
    group.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    skeleton.dispose();
  }};
}

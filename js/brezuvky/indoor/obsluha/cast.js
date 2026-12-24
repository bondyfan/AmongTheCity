import { BodyMesh, shade } from '../../../bodymesh.js';
import { bodyDims, BONE as B } from '../../../bodyshape.js';
import { buildJoints } from '../../../bodyjoints.js';
import { buildHead } from '../../../bodyhead.js';
import { buildBody } from '../../../bodybuild.js';
import { indoorMaterial } from '../../../indoor-light/core.js';

const gold=0xffce73, satin=0x291832, wine=0xb91946;
const staff=[
  {skin:0xe6a078,hair:0x55201b,hairStyle:'bun',eyes:0x38766e,topColor:wine},
  {skin:0xffc49d,hair:0xd5994c,hairStyle:'long',eyes:0x495880,topColor:0x234d69}
];
const guests=[
  {skin:0xd39872,hair:0x322022,hairStyle:'part',top:'shirt',topColor:0x426787,beard:true},
  {skin:0xf0b989,hair:0x896248,hairStyle:'short',top:'tee',topColor:0x99624e,glasses:true}
];

// Keep the GPU's float32 bone palette near the origin. Putting the
// 140 km city offset in each bone costs almost 16 mm of precision.
export function localSkin(T,model,material,rig,bones) {
  const mesh=new T.SkinnedMesh(model.build(),material);
  rig.updateMatrixWorld(true);
  mesh.bindMode=T.DetachedBindMode;
  mesh.bind(new T.Skeleton(bones));
  return mesh;
}

// The warm lights under the canopy and the changing spill from the dance floor.
// Use the hotel's exposure compensation even on Low, without adding point lights.
export function barMaterial(T,clock) {
  const mat=new T.MeshBasicMaterial({vertexColors:true});
  return indoorMaterial(mat,'night-bar',{barClock:{value:clock}},shader=>{
    const vary='varying vec3 barNormal,barEye;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      barNormal=objectNormal;
      barEye=-mvPosition.xyz*mat3(modelViewMatrix);`);
    shader.fragmentShader=vary+'uniform vec4 barClock;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 n=normalize(barNormal);
      vec3 key=vec3(1.,.76,.56)*(.27+.67*max(0.,dot(n,normalize(vec3(-.44,.78,-.43)))));
      float edge=pow(1.-clamp(dot(n,normalize(barEye)),0.,1.),3.);
      vec3 spill=mix(vec3(.17,.18,.7),vec3(.85,.08,.23),.5+.5*sin(barClock.x*2.));
      outgoingLight=(diffuseColor.rgb*(key+spill*(.19+.13*n.x))+
        (.15*spill+vec3(.09,.052,.025))*edge)*indoorDim(barClock.y);
      #include <opaque_fragment>`);
  });
}

function uniform(m,d,o) {
  const {skin,topColor}=o, k=d.k;
  const ring=(y,rx,rz,c,b=B.torso)=>({y:y*k,rx:rx*k,rz:rz*k,c,b});
  // Pencil skirt, piped hem, sash and buckle.
  m.tube([ring(.59,.17,.13,gold,B.pelvis),ring(.601,.172,.13,satin,B.pelvis),
    ring(.92,.182,.13,satin,B.pelvis),ring(1.015,.15,.106,satin),
    ring(1.02,.15,.106,wine),ring(1.069,.14,.104,wine),ring(1.078,.14,.103,gold),
    ring(1.078,0,0,gold)],{segs:16});
  m.blob(0,1.04*k,-.106*k,.025,.02,.005,gold,B.torso);
  for(const s of [-1,1]) {
    const x=s*d.hipX,foot=s<0?B.footL:B.footR;
    m.tube([[.07,.034,1],[.24,.043,.71],[.37,.056,.48],[.5,.047,.29],[.69,.062,0]].map(([y,rx,w])=>
      ({...ring(y,rx,rx,0x684046,[foot,B.pelvis,w]),x})));
    m.blob(x,.054*k,-.038,.052,.054*k,.112,satin,foot);
    m.blob(x,.027*k,-.1,.048,.027*k,.074,satin,foot);
    m.blob(x,.032*k,.035,.023,.032*k,.025,satin,foot);

    const arm=s<0?B.armL:B.armR, ax=s*(d.shoulderX+.004*k);
    m.blob(s*.134*k,d.shoulderY,0,.066*k,.046*k,.056*k,skin,B.chest,{segs:10});
    m.blob(ax,d.elbowY,0,.034,.033,.034,skin,arm);
    const limb=(b,rows)=>m.tube(rows.map(([y,r,c=skin])=>({...ring(y,r,r,c,b),x:ax})),{segs:10});
    limb(arm,[[1.484,0],[1.468,.037],[1.424,.049],[1.33,.043],[1.146,.033],[1.12,0]]);
    limb(arm+1,[[1.173,0],[1.145,.033],[1.08,.038],[.938,.025],[.933,.028,gold],
      [.915,.027,gold],[.91,.024],[.878,.023],[.86,0]]);
    // A curled grip. The centre of the palm is 7 cm beyond the wrist.
    m.blob(ax,d.wristY-.051,0,.023,.066,.041,skin,arm+2);
    m.blob(ax-.013*s,d.wristY-.034,-.032,.016,.024,.014,skin,arm+2);
    for(let i=0;i<4;i++)m.blob(ax-.021*s,d.wristY-.12,(i-1.5)*.017,.039,.013,.009,skin,arm+2);
    m.blob(s*.079*k,d.chinY+.084*k,0,.009,.021,.009,gold,B.head);
  }
  m.tube([ring(1.493,.056,.059,satin,B.chest),ring(1.512,.054,.057,satin,B.chest)],{segs:12});
  m.blob(0,1.488*k,-.06*k,.012,.017,.007,gold,B.chest);
  // Side-swept fringe and pinned strands on the temples.
  m.blob(-.02*k,d.crownY-.034*k,-.064*k,.066*k,.038*k,.042*k,o.hair,B.head,{segs:10,rings:6});
  for(const s of [-1,1]) {
    const length=o.hairStyle==='bun'?.07:.133;
    m.blob(s*.072*k,d.crownY-length,-.026*k,.022*k,length*.88,.045*k,
      shade(o.hair,s>0?.94:1.04),B.head,{segs:8,rings:7});
  }

  // Order the indices as bodice / common / uncovered. The two ranges
  // share everything except the torso. No second skin underneath the fabric.
  const common=m.near.length;
  m.tube([[1.04,.146,.11,.108],[1.12,.126,.103,.096],[1.226,.145,.131,.1],
    [1.279,.152,.168,.104],[1.323,.154,.172,.104],[1.38,.155,.145,.103],
    [1.427,.15,.099,.098],[1.46,.136,.083,.086],[1.495,.056,.055,.057]]
    .map(([y,rx,fz,bz],i)=>({...ring(y,rx,bz,i===8?gold:topColor,
      i===0?B.torso:i===1?[B.torso,B.chest,.7]:B.chest),fz:fz*k,p:2.65})),{segs:16});
  for(const [y,z] of [[1.197,.13],[1.253,.151],[1.309,.172],[1.365,.154]])
    m.blob(0,y*k,-z*k,.007,.007,.007,gold,B.chest);
  const day=m.near.length;
  m.near.unshift(...m.near.splice(common));
  m.tube(d.trunk.slice(2).map((r,i)=>({...r,b:i===0?B.torso:i===1?[B.torso,B.chest,.7]:B.chest,c:skin})),{segs:16});
  for(const s of [-1,1]) {
    m.blob(.063*s*k,1.316*k,-.08*k,.072*k,.083*k,.069*k,skin,B.chest,{segs:12,rings:8});
    m.blob(.07*s*k,1.308*k,-.147*k,.009,.009,.004,shade(skin,.8),B.chest);
  }
  return {day,nightStart:day-common};
}

export function adult(T,parent,material,index,serving) {
  const arch=serving?'f30':'m30', d=bodyDims(arch,serving?[1.735,1.775][index]:[1.79,1.745][index]);
  const o={arch,fem:serving,shoes:'shoe',shoeColor:0x20182a,bottomColor:0x242034,
    bottom:'trousers',top2:0xecccac,...(serving?staff:guests)[index]};
  const model=new BodyMesh(),base=new T.Group(),rig=new T.Group();
  const {bones,J}=buildJoints(d,base,rig);
  const face={};
  buildHead(model,d,o,face);
  const mouth=new T.Vector3(0,face.lipY,face.surface(0,face.lipY)-.003*d.headK);
  model.blob(0,d.chinY+.006,.009,d.neckR*.91,.066,d.neckR*.9,o.skin,B.head,{segs:10});
  model.blob(0,d.chinY+.103*d.headK,-.096*d.headK,.013,.028,.017,o.skin,B.head);
  if(!serving)buildBody(model,d,o);
  for(const s of [-1,1]) {
    const hand=s<0?B.handL:B.handR,x=s*(d.shoulderX+.004*d.k);
    // Close the wrist as the palm pivots independently of the forearm.
    model.blob(x,d.wristY-.008,0,.023,.032,.024,o.skin,hand);
    if(!serving && s===(index?-1:1)) {
      // Fingers curl around the far side of the glass, opposite the thumb.
      for(let i=0;i<4;i++)model.blob(x-s*.026,d.wristY-.082*d.k-.06,
        (i-1.5)*.019,.037,.012,.01,o.skin,hand);
    }
  }
  const ranges=serving?uniform(model,d,o):null;
  const mesh=localSkin(T,model,material,rig,bones);
  mesh.name=base.name=serving?'Barmanka':'Host na stoličce';
  base.add(mesh);
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.25);
  parent.add(base);
  if(!serving) {
    // Stool cushion at .82, knees clear the underside of the overhang.
    base.position.set(0,.82+.112*d.k-d.hipY,.844);
    for(const s of [-1,1]) {
      const side=s<0?'L':'R';
      J['leg'+side].rotation.set(1.419,-s*.19,0,'YXZ');
      J['knee'+side].rotation.x=-1.849;
      J['foot'+side].rotation.x=.80;
    }
  } else base.rotation.y=Math.PI;

  // Solve the elbow circle from the shoulder to the wrist. Everything here
  // lives in the station frame, never in the city's large world coordinates.
  const root=new T.Quaternion(),inv=new T.Quaternion(),fore=new T.Quaternion();
  const down=new T.Vector3(0,-1,0),shoulder=new T.Vector3(),dir=new T.Vector3(),bend=new T.Vector3();
  const palm=new T.Quaternion(),forward=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2);
  const grip=new T.Vector3(),rest=new T.Quaternion(),across=new T.Vector3(),up=new T.Vector3();
  function reach(s,target,rotation=rest) {
    const side=s<0?'L':'R', arm=J['arm'+side],elbow=J['elbow'+side];
    root.copy(base.quaternion).multiply(J.torso.quaternion);
    shoulder.copy(arm.parent.position).add(J.chest.position).applyQuaternion(root)
      .add(J.torso.position).add(base.position);
    palm.copy(rotation).multiply(base.quaternion).multiply(forward);
    grip.set(0,serving?.07:.082*d.k,0).applyQuaternion(palm);
    dir.subVectors(target,shoulder).add(grip);
    const length=dir.length(),a=d.upper,b=d.fore;
    dir.normalize();
    const span=Math.min(a+b,Math.max(.06,length));
    const u=(span*span+a*a-b*b)/(2*span);
    // Drop the elbows, rotating them out around the reach axis only as
    // far as needed to clear the counter. This preserves both arm lengths.
    const radius=Math.sqrt(Math.max(0,a*a-u*u));
    bend.set(s*.48,-1,.5).applyQuaternion(base.quaternion);
    bend.addScaledVector(dir,-bend.dot(dir)).normalize().multiplyScalar(radius);
    const minY=(serving?1.18:1.192)-shoulder.y-dir.y*u;
    up.set(0,1,0).addScaledVector(dir,-dir.y).normalize();
    across.crossVectors(dir,up).multiplyScalar(s);
    const vertical=Math.min(radius,Math.max(bend.dot(up),minY/Math.max(.0001,up.y)));
    bend.copy(up).multiplyScalar(vertical).addScaledVector(across,Math.sqrt(Math.max(0,radius*radius-vertical*vertical)));
    bend.addScaledVector(dir,u);
    fore.setFromUnitVectors(down,dir.multiplyScalar(span).sub(bend).normalize());
    arm.quaternion.setFromUnitVectors(down,bend.normalize());
    elbow.quaternion.copy(arm.quaternion).invert().multiply(fore);
    J['hand'+side].quaternion.copy(fore).invert().multiply(palm);
    arm.quaternion.premultiply(inv.copy(root).invert());
  }
  return {base,J,d,reach,rig,mouth,
    dress(show){
      const start=show===true?ranges.nightStart:0;
      mesh.geometry.setDrawRange(start,start?mesh.geometry.userData.nearCount-start:ranges.day);
    },
    dispose(){mesh.skeleton.dispose();mesh.geometry.dispose();}
  };
}

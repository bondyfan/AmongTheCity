import * as THREE from 'three';

const V=THREE.Vector3;
const vertexShader=`
  attribute vec3 pigment;
  varying vec3 vClay,vStone,vNormalS,vViewS;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vNormalS=normalMatrix*normal;
    vViewS=-p.xyz;
    vClay=position;
    vStone=pigment;
    gl_Position=projectionMatrix*p;
  }
`;
const fragmentShader=`
  varying vec3 vClay,vStone,vNormalS,vViewS;
  uniform float age,fade;
  void main(){
    vec3 n=normalize(vNormalS);
    vec3 v=normalize(vViewS);
    float edge=pow(1.-clamp(dot(n,v),0.,1.),2.);
    vec3 q=vClay*vec3(.39,.21,.38);
    vec3 grain=sin(q+sin(q.zxy*2.7)+.39*sin(q.yxz*6.));
    float stone=dot(grain,vec3(.6,.5,.5));
    float vein=abs(stone+.28*cos(dot(q,vec3(3.,4.,5.))));
    float cut=.015/(.019+vein);
    float sun=clamp(dot(normalize(n+.12*grain),vec3(-.69,.67,.31)),0.,1.);
    float rim=clamp(dot(n,vec3(.69,.17,-.65)),0.,1.);
    float pulse=.57+.43*sin(age*1.1+q.y*2.+q.x);
    vec3 amber=vec3(1.,.207,.034);
    vec3 c=vStone*(.3+1.65*sun+.13*stone);
    c+=edge*vec3(.26,.177,.14)+rim*rim*amber*.41;
    c+=amber*cut*cut*(.24+2.55*pulse);
    if(vStone.r>1.) c=vStone*(.88+.12*pulse);
    gl_FragColor=vec4(c,fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// One buffer per moving part. Ellipsoids can be sculpted in unit space before
// the normals are transformed, tubes taper from joint to joint.
export function carve(uniforms) {
  const pos=[],norm=[],colors=[],indices=[];
  const vec=new V(),scale=new V(),rotation=new THREE.Quaternion();
  function append(g,ink,transform) {
    const {position:p,normal:n}=g.attributes;
    const first=pos.length/3, index=g.index;
    for(let i=0;i<p.count;i++) {
      vec.fromBufferAttribute(p,i);
      if(transform) transform(vec,false);
      pos.push(vec.x,vec.y,vec.z);
      vec.fromBufferAttribute(n,i);
      if(transform) transform(vec,true);
      norm.push(vec.x,vec.y,vec.z);
      colors.push(...ink);
    }
    for(let i=0;i<index.count;i++) indices.push(first+index.getX(i));
    g.dispose();
  }
  return {
    oval(center,radii,ink,turn=0,bend) {
      const g=new THREE.SphereGeometry(1,bend?68:20,bend?50:14);
      if(bend) {
        const p=g.attributes.position;
        for(let i=0;i<p.count;i++){
          vec.fromBufferAttribute(p,i);
          bend(vec);
          p.setXYZ(i,vec.x,vec.y,vec.z);
        }
        g.computeVertexNormals();
      }
      rotation.setFromEuler(new THREE.Euler(...(Array.isArray(turn)?turn:[0,0,turn])));
      scale.set(...radii);
      const offset=new V(...center);
      append(g,ink,(p,n)=>n?p.divide(scale).applyQuaternion(rotation).normalize():
        p.multiply(scale).applyQuaternion(rotation).add(offset));
    },
    branch(points,radii,ink) {
      const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new V(...p))),points.length*4,1,9,false);
      const p=g.attributes.position,n=g.attributes.normal;
      for(let i=0;i<p.count;i++) {
        const f=Math.floor(i/10)/(points.length*4)*(radii.length-1);
        const j=Math.min(radii.length-2,Math.floor(f));
        const dr=THREE.MathUtils.lerp(radii[j],radii[j+1],f-j)-1;
        p.setXYZ(i,p.getX(i)+dr*n.getX(i),p.getY(i)+dr*n.getY(i),p.getZ(i)+dr*n.getZ(i));
      }
      g.computeVertexNormals();
      append(g,ink);
    },
    mesh(name) {
      const g=new THREE.BufferGeometry();
      for(const [key,data] of [['position',pos],['normal',norm],['pigment',colors]]) {
        g.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
      }
      g.setIndex(indices);
      const m=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:true});
      const mesh=new THREE.Mesh(g,m);
      mesh.name=name;
      return mesh;
    }
  };
}

// One indexed mesh and one atlas for the finishes. Local Z points out to the street.
import * as T from 'three';
import { indoorProfile } from './indoor-light/profiles.js';

function notices() {
  const c=document.createElement('canvas');
  c.width=768; c.height=1024;
  const g=c.getContext('2d');
  g.fillStyle='#956040';g.fillRect(0,0,768,1024);
  let seed=437;
  function rng(){seed=seed*16807%2147483647;return seed/2147483647}
  for(let i=0;i<42000;i++){
    g.fillStyle=rng()>.5?'#efba811f':'#392f2847';
    g.fillRect(rng()*768,rng()*1024,2+6*rng(),2+6*rng());
  }
  g.fillStyle='#214746';g.fillRect(0,0,768,118);
  g.fillStyle='#ffefc9'; g.font='bold 54px sans-serif';g.textAlign='center';
  g.fillText('DOMOVNÍ  ZPRÁVY',384,77);
  function card(x,y,w,h,t,rot,col){
    g.save();g.translate(x,y);g.rotate(rot);g.fillStyle='#29160473';g.fillRect(7,11,w,h);
    g.fillStyle=col;g.fillRect(0,0,w,h);
    g.fillStyle='#34312c';g.font='bold 23px sans-serif';g.fillText(t,w/2,58,w-22);
    g.fillStyle='#726c61';
    for(let i=86;i<h-24;i+=14) if(i%98!==2)g.fillRect(21,i,(w-41)*(.55+.45*rng()),4);
    g.fillStyle='#aa3928';g.beginPath();g.arc(w*.5,12,8,0,7);g.fill();g.restore();
  }
  card(38,148,340,482,'Domovní řád',-.035,'#f3eee1');
  card(431,170,286,351,'Úklid domu',.045,'#fffae5');
  card(426,574,283,373,'Odečet vody',-.064,'#cadbdc');
  card(67,663,309,288,'Schůze vlastníků',.025,'#f9d99d');
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

const vertexShader=`
  attribute vec3 tint;
  attribute float finish;
  varying vec3 P,N,C;
  varying float K;
  varying vec2 U;
  void main(){
    C=tint;K=finish;P=position;N=normal;U=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragmentShader=`
  varying vec3 P,N,C;
  varying float K;
  varying vec2 U;
  uniform sampler2D poster;
  uniform vec3 eye;
  float hash(vec2 p){
    vec3 b=fract(p.xyx*.1031);b+=dot(b,b.yzx+33.33);
    return fract((b.x+b.y)*b.z);
  }
  float band(float a,float b,float x,float aa){
    return smoothstep(a-aa,a+aa,x)*(1.-smoothstep(b-aa,b+aa,x));
  }
  vec3 tiles(vec2 p){
    vec2 grid=p/.3075,ij=floor(grid),q=abs(fract(grid)-.5);
    float aa=clamp(fwidth(grid.x)+fwidth(grid.y),.002,.145)*.55;
    float edge=max(q.x,q.y);
    float dist=abs(p.x);
    vec3 chalk=vec3(.69,.60,.44), green=vec3(.055,.105,.094);
    vec3 c=mix(chalk,green, smoothstep(.83-aa,.83+aa,q.x+q.y));
    float border=band(.906,1.116,dist,.3075*aa);
    float brass=band(.947,.967,dist,.3075*aa)+band(1.055,1.075,dist,.3075*aa);
    c=mix(c,mix(green,vec3(.57,.30,.112),brass),border*band(-4.44,0.,p.y,.025));
    c*=.93+.126*hash(ij);
    return mix(c,vec3(.173,.15,.124),.74*smoothstep(.492-aa,.496+aa,edge));
  }
  vec3 pool(vec3 bulb,vec3 n,vec3 view){
    vec3 ray=bulb-P;
    float r=dot(ray,ray);
    vec3 l=normalize(ray);
    float broad=max(0.,dot(n,l));
    float shine=pow(max(0.,dot(n,normalize(l+view))),K>2.5?45.:19.);
    return vec3(1.,.763,.475)*((.11+broad)*1.17+shine*.59)/(1.+.49*r);
  }
  void main(){
    vec3 n=normalize(N), view=normalize(eye-P);
    vec3 surface=C;
    vec2 coord=abs(n.y)>.6?P.xz:(abs(n.x)>.6?P.zy:P.xy);
    float grain=hash(floor(coord*475.))-.5;
    float stone=hash(floor(coord*143.))-.5;
    if(K>.5 && K<1.5) surface*=tiles(P.xz);
    if(K>1.5 && K<2.5){
      float wood=sin(coord.x*209.+.66*sin(coord.x*120.+2.*coord.y)+.5*sin(coord.y*7.));
      surface*=1.+wood*.082+stone*.08;
    }
    if(K>4.5 && K<5.5)surface=texture2D(poster,U).rgb;
    if(K>5.5 && K<6.5)surface*=.77+.2*sin(P.x*590.)+.32*grain;
    float z=-P.z;
    vec3 light=vec3(.158,.157,.171)+.075*n.y;
    light+=pool(vec3(.0,2.38,-1.7),n,view)+pool(vec3(0.,2.38,-4.88),n,view);
    light+=pool(vec3(.65,2.52,-7.77),n,view);
    light+=pool(vec3(-3.7,2.45,-5.75),n,view)+pool(vec3(3.7,2.45,-5.75),n,view);
    // Diffuse street light and the late-afternoon shadow of the fanlight.
    float falloff=1./(1.+.41*pow(max(z,0.),2.));
    light+=vec3(.78,.93,1.07)*falloff*(.6+.5*max(n.z,0.));
    float sx=P.x-.32*z,sy=P.y+.49*z;
    float sun=band(-.90,.90,sx,.038)*band(-.3,2.32,sy,.06);
    sun*=1.-.78*band(1.94,2.02,sy,.046);
    sun*=1.-.87*band(.05,.18,abs(sx),.046)*smoothstep(1.94,2.03,sy);
    light+=sun*vec3(1.,.77,.45)*max(0.,dot(n,normalize(vec3(-.32,.49,1.))))*1.72;
    float side=max(0.,1.22-abs(P.x));
    float ao=1.-.32*exp(-abs(P.y)*7.)*(1.-abs(n.y));
    ao*=1.-.28*exp(-side*8.)*abs(n.y)*band(0.,4.57,z,.1);
    ao*=1.-.21*exp(-abs(P.y-2.67)*7.)*(1.-abs(n.y));
    ao*=1.-.36*band(.86,2.61,z,.12)*band(.65,1.88,P.y,.115)*step(1.18,-P.x);
    ao*=1.-.39*band(1.5,2.74,z,.11)*band(.89,2.22,P.y,.11)*step(1.18,P.x);
    float spec=pow(max(0.,dot(reflect(-view,n),normalize(vec3(.04,.77,-.65)))),17.);
    vec3 col=surface*light*ao*(1.+grain*.09+stone*.06);
    if(K>.5 && K<1.5)col+=vec3(.138,.112,.07)*spec;
    if(K>2.5 && K<3.5)col+=vec3(.51,.42,.3)*(spec+.28*pow(1.-abs(dot(view,n)),3.));
    if(K>3.5 && K<4.5) col=surface*(1.4+.68*dot(view,n));
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`;

export function hallBatch() {
  const xyz=[],normals=[],tints=[],kinds=[],uv=[],ix=[];
  const vec=new T.Vector3(),tint=new T.Color(),rot=new T.Quaternion(),m=new T.Matrix4(),normal=new T.Matrix3();
  const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,16,10),round=new T.CylinderGeometry(1,1,1,10);
  const up=new T.Vector3(0,1,0),scale=new T.Vector3(),pos=new T.Vector3();
  function add(shape,x,y,z,w,h,d,col,k,q){
    tint.setHex(col);const offset=kinds.length;
    m.compose(pos.set(x,y,-z),q,scale.set(w,h,d));normal.getNormalMatrix(m);
    const a=shape.attributes;
    for(let i=0;i<a.position.count;i++){
      vec.fromBufferAttribute(a.position,i).applyMatrix4(m);
      xyz.push(vec.x,vec.y,vec.z);
      vec.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
      normals.push(vec.x,vec.y,vec.z);
      tints.push(tint.r,tint.g,tint.b);kinds.push(k);
      uv.push(a.uv.getX(i),a.uv.getY(i));
    }
    for(const i of shape.index.array)ix.push(offset+i);
  }
  function box(x,y,z,w,h,d,c,k=0,yaw=0) {add(cube,x,y,z,w,h,d,c,k,rot.setFromAxisAngle(up,yaw))}
  function orb(x,y,z,r,h,d,c,k=0){add(ball,x,y,z,r,h,d,c,k,rot.identity())}
  function rod(x,y,z,X,Y,Z,r,c,k=0){
    vec.set(X-x,Y-y,z-Z);const len=vec.length();
    add(round,(x+X)/2,(y+Y)/2,(z+Z)/2,r,len,r,c,k,rot.setFromUnitVectors(up,vec.normalize()));
  }
  function finish(){
    const geo=new T.BufferGeometry();
    for(const [key,data,len] of [['position',xyz,3],['normal',normals,3],['tint',tints,3],['finish',kinds,1],['uv',uv,2]])
      geo.setAttribute(key,new T.Float32BufferAttribute(data,len));
    geo.setIndex(ix);geo.computeBoundingSphere();
    const tex=notices(), eye=new T.Vector3();
    const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{eye:{value:eye},poster:{value:tex}}});
    indoorProfile(mat,'tenement-hall');
    const mesh=new T.Mesh(geo,mat);
    mesh.name='tenement:street-hall';
    mesh.onBeforeRender=(renderer,scene,camera)=>mesh.worldToLocal(eye.copy(camera.position));
    return {mesh,dispose(){mesh.removeFromParent();geo.dispose();mat.dispose();tex.dispose()}};
  }
  return {box,orb,rod,finish};
}

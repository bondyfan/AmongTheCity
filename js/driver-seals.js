import * as THREE from 'three';
import { cabinMaterial } from './cabin-light.js';

// The cabin stays level with the eye. The shell moves on its suspension.
// Span their joint with one small, vertex-coloured mesh on the seated car.
// An outer row follows the shell, while the inner edge stays on the trim.
export function cabinSeals(s, faces, car, hull) {
  const pos=[], colours=[], moving=[], index=[];
  const body=car.mesh.userData.body;
  const foot=s.g?Math.max(s.pillarX,s.iwF+.017):s.pillarX;
  const y=s.beltY, z=s.cowlZ, top=s.scrY;
  // Carry the stationary corners under the pillar feet. Allow for the
  // sideways displacement of the outer lip under combined roll and pitch.
  const half=Math.max(foot+.012,s.iwF+.044);
  const seal=0x1b2028, soft=0x343b45, edge=0x454c55, recess=0x13181e;
  const tint=new THREE.Color();
  // Listed in successive cross sections so every adjoining strip shares
  // both end points. Only the mobile vertices need updating after a turn.
  function point(x,y,z,attached=false){return [x,y,z,attached]}
  function vertex(p,c){
    if(p[3])moving.push(pos.length/3);
    pos.push(p[0],p[1],p[2]);
    tint.setHex(c);colours.push(tint.r,tint.g,tint.b);
  }
  function tri(a,b,c,hex) {
    const n=pos.length/3;
    for(const p of [a,b,c])vertex(p,hex);
    index.push(n,n+1,n+2);
  }
  function quad(a,b,c,d,hex) {
    const n=pos.length/3;
    for(const p of [a,b,c,d])vertex(p,hex);
    index.push(n,n+1,n+2,n,n+2,n+3);
  }
  function bridge(a,b,colors){
    for(let i=0;i<colors.length;i++)quad(a[i],a[i+1],b[i+1],b[i],colors[i]);
  }
  // Follow the actual ring where the bonnet meets the glass. Its centre
  // can be several centimetres above scrY. Carry a 3 mm overlap through
  // suspension travel, then flex back to the stationary dashboard bead.
  // On cab-overs topAt would sample the roof, so use the screen foot.
  function scuttle(x, outerX, height) {
    const lip=[outerX,height+.003,z];
    if(s.g)hull.warp(lip);
    return [
      point(lip[0],y-.07,lip[2]-.044,true),
      point(...lip,true),
      point(x,top+.001,z-.003),
      point(x,top+.003,z+.005),
      point(x,top+.001,z+.012),
      point(x,y+.008,z+.028),
      point(x,y-.006,z+.044),
      point(x,y-.085,z+.043),
    ];
  }
  const centre=scuttle(0,0,s.g?hull.topAt(z,0):top);
  const strips=[recess,seal,soft,seal,0x292f37,soft,recess];
  for(const side of [-1,1]){
    const face=faces.find(f=>f.side===side);
    const mount=face?.mount;
    const at=(x,h,d,moving=false)=>point(side*x,h,d,moving);
    let end=centre;
    if(s.g){
      // The bonnet spans the ring from the centre out to the roof corner.
      const span=hull.edgeAt(z,9)[0];
      for(let j=hull.M-2;j>=9;j--){
        const [x,h]=hull.edgeAt(z,j);
        const next=scuttle(side*half*x/span,side*x,h);
        bridge(end,next,strips);
        end=next;
      }
    }else{
      end=scuttle(side*half,side*half,top);
      bridge(centre,end,strips);
    }
    const inboard=Math.min(s.iwF-.028,s.dwHi-.037,foot-.024);
    const heel=Math.max(half,foot+.013);
    // A solid foot under the raked A-pillar also caps the open forward
    // end of the door card and the rounded end of the fascia.
    const shape=x=>[
      at(x,y-.126,z-.012),at(x,top+.002,z-.012),at(x,top+.009,z+.022),
      at(x,top-.004,z+.071),at(x,y+.006,z+.127),at(x,y-.126,z+.127)
    ];
    const a=shape(inboard),b=shape(heel);
    bridge(a,b,[seal,soft,soft,soft,seal]);
    quad(a[5],a[0],b[0],b[5],seal);
    for(const v of [a,b]) {
      quad(v[0],v[1],v[2],v[5],soft);
      quad(v[5],v[2],v[3],v[4],soft);
    }
    quad(end[0],end[1],end[2],end[7],seal);
    // Contoured pillar cap over the rectangular structural post. The cross
    // section is measured along the glass normal, just inside the headliner.
    const dy=s.roofY-top,dz=s.hdrZ-z,len=Math.hypot(dy,dz);
    const depth=s.g ? .046 : .070;
    function cap(t){
      const offset=depth+.008;
      const strip=(x,d)=>at(foot+(s.pillarX-foot)*t+x,top+dy*t-dz*d/len,z+dz*t+dy*d/len);
      return [
        strip(-.027,.007),strip(-.030,offset-.008),strip(-.030,offset+.001),
        strip(-.028,offset+.007),strip(-.025,offset+.009),
        strip(-.022,offset+.010),strip(-.020,offset+.009),
        strip(-.017,offset+.012),strip(.008,offset+.014),
        strip(.018,offset+.012),strip(.023,offset+.008),strip(.026,offset),strip(.022,.007)
      ];
    }
    const toe=cap(0), head=cap(1);
    bridge(toe,head,[seal,recess,soft,edge,0x737983,0x32353a,0x626671,0x656974,
      0x585e67,edge,soft,seal]);
    for(const row of [toe,head]){
      for(let i=1;i<row.length-1;i++) tri(row[0],row[i],row[i+1],soft);
    }
    if(!mount)continue;
    const {x:mx,y:my,z:mz,scale:k}=mount;
    // A tapered sail from the pillar to the actual mirror bracket. The
    // inner and outer lips overlap the door cap and the moving socket.
    const t=Math.min(.30,Math.max(.09,(mz-z-.09*k)/(s.hdrZ-z)),.245/len);
    const crestX=foot+(s.pillarX-foot)*t;
    const crestY=top+(s.roofY-top)*t;
    const crestZ=z+(s.hdrZ-z)*t;
    const rim=s.dwHi-.032;
    const sail=(outer)=>{
      const x=outer?mx-.012:rim;
      return [
        at(outer?heel:inboard,y-.059,z+.026),
        at(outer?heel:inboard,top+.004,z+.014),
        at(crestX+(outer ? .019 : -.011),crestY-.027,crestZ+.012),
        at(outer?mx-.017:rim,my-.009*k,mz-.034*k,outer),
        at(x,my-.035*k,mz+.028*k,outer),
        at(x,y-.009,mz+.091*k,outer),
        at(x,y-.051,mz+.091*k,outer)
      ];
    };
    const inner=sail(false),outer=sail(true);
    bridge(inner,outer,[seal,seal,edge,soft,soft,seal]);
    quad(inner[6],inner[0],outer[0],outer[6],seal);
    for(const v of [inner,outer]) {
      quad(v[0],v[1],v[2],v[6],soft);
      quad(v[6],v[2],v[3],v[4],soft);
      tri(v[6],v[4],v[5],soft);
    }
    // Small tweeter recessed in the triangular mirror sail.
    const sx=rim-.006, sy=y+.043, sz=mz-.006*k;
    const ring=(radius,dx,i)=>at(sx+dx,sy+Math.cos(i*Math.PI/12)*radius,sz+Math.sin(i*Math.PI/12)*radius);
    const speaker=.028*Math.min(k,1.08);
    for(let i=0;i<24;i++){
      quad(ring(speaker,.020,i),ring(speaker,.020,i+1),ring(speaker,0,i+1),ring(speaker,0,i),seal);
      quad(ring(speaker,0,i),ring(speaker,0,i+1),ring(speaker*.90,-.002,i+1),ring(speaker*.90,-.002,i),0x8e959d);
      tri(ring(speaker*.9,-.002,i),ring(speaker*.9,-.002,i+1),at(sx-.002,sy,sz),recess);
    }
    for(let i=-5;i<=5;i++){
      const l=speaker*Math.sqrt(.71-i*i*.0225);
      const h=sy+i*speaker*.15;
      quad(at(sx-.003,h,sz-l),at(sx-.003,h,sz+l),at(sx-.003,h+.0016,sz+l),at(sx-.003,h+.0016,sz-l),edge);
    }
    // Longitudinal window seal, flush with the top of the door trim.
    const sill=d=>{
      const [x,belt]=face.beltAt(d);
      return [
        at(rim-.011,y-.011,d),at(rim-.011,y+.001,d),
        at(rim-.008,belt+.003,d,true),at(rim+.005,belt+.005,d,true),
        at(x-.035,belt+.008,d,true),at(x-.027,belt+.016,d,true),
        at(x-.012,belt+.016,d,true),at(x-.007,belt+.007,d,true),
        at(x-.007,belt-.031,d,true)
      ];
    };
    const start=z+.075;
    let last=sill(start);
    for(let i=1;i<=5;i++){
      const row=sill(start+(s.bpillarZ+.014-start)*i/5);
      bridge(last,row,[seal,edge,soft,soft,seal,0x353942,seal,recess]);
      last=row;
    }
  }
  const g=new THREE.BufferGeometry(),xyz=new THREE.Float32BufferAttribute(pos,3);
  xyz.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',xyz);
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setIndex(index);
  const mesh=new THREE.Mesh(g,new THREE.MeshLambertMaterial({
    vertexColors:true,side:THREE.DoubleSide,emissive:0x101216,flatShading:true
  }));
  cabinMaterial(mesh.material);
  mesh.name='Driver seals';
  mesh.frustumCulled=false;
  const old=new THREE.Matrix4().makeScale(0,0,0),p=new THREE.Vector3();
  function update(){
    if(!body)return;
    body.updateMatrix();
    if(old.equals(body.matrix))return;
    old.copy(body.matrix);
    for(const i of moving) {
      p.fromArray(pos,i*3).applyMatrix4(old);
      xyz.setXYZ(i,p.x,p.y,p.z);
    }
    xyz.needsUpdate=true;
  }
  update();
  g.computeVertexNormals();
  return {mesh,update};
}

import * as THREE from 'three';

// One draw per geometry per distance band. Coordinates are metres relative
// to the street datum. Front of a sign faces local +Z.
const up = new THREE.Vector3(0,1,0);
const p=new THREE.Vector3(), q=new THREE.Quaternion(), s=new THREE.Vector3();
const m=new THREE.Matrix4(), tint=new THREE.Color();
export class YardKit {
  constructor() {
    this.batches=new Map();
    this.pos=[]; this.rgb=[];
  }
  at(x,z,angle=0,y=0) {
    this.x=x; this.z=z; this.y=y;
    this.a=angle; this.c=Math.cos(angle); this.s=Math.sin(angle);
  }
  put(type,colour,fine) {
    if (this.motion) {
      m.compose(p,q,s).toArray(this.motion,this.index);
      this.index+=16;
      return;
    }
    const key=type+(fine ? '-detail' : '');
    if (!this.batches.has(key)) this.batches.set(key,{type,fine,matrix:[],colours:[]});
    const b=this.batches.get(key);
    m.compose(p,q,s).toArray(b.matrix,b.matrix.length);
    tint.setHex(colour).toArray(b.colours,b.colours.length);
  }
  box(x,y,z,w,h,d,col,fine=false,type='box') {
    p.set(this.x+this.c*x-this.s*z,this.y+y,this.z+this.s*x+this.c*z);
    q.setFromAxisAngle(up,-this.a);
    s.set(w,h,d);
    this.put(type,col,fine);
  }
  // Beams and hydraulic rams use endpoints, so a change of pose keeps
  // both ends connected. Round sections use the same local Y axis.
  rod(x,y,z,u,v,w,r,col,fine=false,depth=r,type='box') {
    const dx=u-x, dy=v-y, dz=w-z, length=Math.hypot(dx,dy,dz);
    if (length<.001) return;
    p.set(this.x+(this.c*(x+u)-this.s*(z+w))/2,this.y+(y+v)/2,this.z+(this.s*(x+u)+this.c*(z+w))/2);
    s.set((dx*this.c-dz*this.s)/length,dy/length,(dx*this.s+dz*this.c)/length);
    q.setFromUnitVectors(up,s);
    s.set(r,length,depth);
    this.put(type,col,fine);
  }
  tube(x,y,z,u,v,w,r,col) {
    this.rod(x,y,z,u,v,w,r,col,true,r,'tube');
  }
  face(a,b,c,d,col) {
    tint.setHex(col);
    for (const pt of d ? [a,b,c,a,c,d] : [a,b,c]) {
      this.pos.push(...pt);
      this.rgb.push(tint.r,tint.g,tint.b);
    }
  }
  finish(root) {
    const mat=new THREE.MeshLambertMaterial();
    for (const [key,b] of this.batches) {
      const geo=b.type==='tube' ? new THREE.CylinderGeometry(.5,.5,1,10) :
        b.type==='heap' ? new THREE.CylinderGeometry(.16,.5,1,9) :
        b.type==='sign' ? new THREE.PlaneGeometry() : new THREE.BoxGeometry();
      const mesh=new THREE.InstancedMesh(geo,b.type==='sign' ? signMaterial() : mat,b.matrix.length/16);
      if(b.type==='lamp') mesh.material=new THREE.MeshLambertMaterial({emissive:0xffeabd});
      if(b.type==='beacon') mesh.material=new THREE.MeshLambertMaterial({emissive:0xff1802,emissiveIntensity:2});
      mesh.instanceMatrix.array.set(b.matrix);
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(b.colours),3);
      mesh.name='Pernerka / '+key;
      mesh.userData.detail=!!b.fine;
      mesh.castShadow=!b.fine;
      mesh.receiveShadow=true;
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
    if(!this.pos.length) return;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geo.computeVertexNormals();
    const uv=[];
    for(let i=0;i<this.pos.length;i+=9) {
      const vertical=Math.abs(geo.attributes.normal.getY(i/3))<.5;
      for(let j=i;j<i+9;j+=3) {
        const [x,y,z]=[this.pos[j],this.pos[j+1],this.pos[j+2]];
        uv.push((x+(vertical ? z : 0))/11,(vertical ? y : z)/11);
      }
    }
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const ground=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({map:gravel(),vertexColors:true,side:THREE.DoubleSide}));
    ground.receiveShadow=true;
    ground.name='Pernerka / výkop';
    root.add(ground);
  }
}

function gravel() {
  const n=256, data=new Uint8Array(n*n*4);
  let seed=18;
  for(let i=0;i<n*n;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const x=i%n, z=Math.floor(i/n);
    const v=Math.floor(220+(seed/4294967296-.5)*43+7*Math.cos(x*Math.PI/32)*Math.sin(z*Math.PI/16));
    data[i*4]=data[i*4+1]=data[i*4+2]=v;
    data[i*4+3]=255;
  }
  const map=new THREE.DataTexture(data,n,n);
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function signMaterial() {
  if(typeof document==='undefined') return new THREE.MeshLambertMaterial({color:0x19333a});
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=192;
  const g=canvas.getContext('2d');
  g.fillStyle='#192e36'; g.fillRect(0,0,1024,192);
  g.fillStyle='#e65b3a';
  for(let i=0;i<4;i++) g.fillRect(35+i*28,95-i*18,22,62+i*18);
  g.fillStyle='#faf1df';
  g.font='bold 30px sans-serif'; g.fillText('G A L E R I E',185,58);
  g.font='bold 97px sans-serif'; g.fillText('PERNERKA',180,153);
  g.fillRect(754,33,2,126);
  g.font='bold 25px sans-serif';
  g.fillText('STAVENIŠTĚ',789,68);
  g.fillStyle='#ffb87b'; g.fillText('NEPOVOLANÝM',789,113); g.fillText('VSTUP ZAKÁZÁN',789,145);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return new THREE.MeshLambertMaterial({map});
}

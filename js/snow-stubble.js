import * as T from 'three';
import { CHUNK } from './config.js';
import { GroundContact, smooth } from './ground-contact.js';
import { weatherField } from './weather-material.js';
import { snowFields } from './snow-fields.js';
import { snowDeposit } from './snow-settle.js';

function seed(i,j,salt) {
  let n=Math.imul(i,374761393)^Math.imul(j,668265263)^salt;
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

// Split, cut stems, about 5 mm across. Two facets make the stalks visible
// edge-on. The lower part is shaded by the hole through the snow.
function stems() {
  const pos=[], colours=[], indices=[];
  function stem(x,z,h,lean,bend,width) {
    for (const [a,b] of [[width,0],[0,width]]) {
      const k=pos.length/3;
      for (const [t,f,l] of [[-.08,1,.28],[.72,.73,.88],[1,.55,1]]) {
        const u=x+t*lean, v=z+Math.max(0,t-.72)*bend;
        pos.push(u-a*f,h*t,v-b*f,u+a*f,h*t,v+b*f);
        for(let i=0;i<2;i++) colours.push(.55*l,.36*l,.155*l);
      }
      indices.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4,k+4,k+3,k+5);
    }
  }
  stem(0,0,1,.012,-.041,.0038);
  stem(-.018,.006,.56,-.027,.058,.003);
  stem(.017,-.02,.76,.038,.12,.0026);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const mesh=new T.InstancedMesh(g,mat,625);
  mesh.name='winter-stubble';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  return mesh;
}

// One fixed lattice in metres. Only use the face actually seen by the
// tyres. A road, rut material, pavement or stream hides the stems below.
function bed(triangles,x,z) {
  let y=-Infinity, id;
  for (const t of triangles) {
    const dx=x-t.x, dz=z-t.z, b=dx*t.ux+dz*t.uz;
    if (b<0 || b>1) continue;
    const c=dx*t.vx+dz*t.vz;
    if (c<0 || b+c>1) continue;
    const top=t.y+dx*t.sx+dz*t.sz;
    if (top>y) { y=top; id=t.id; }
  }
  return (id===-1 || id===0 || id===3) ? y : null;
}

export class SnowStubble {
  contact=new GroundContact();
  pose=new T.Matrix4();
  tint=new T.Color();
  update(scene,world,x,z,depth,settings) {
    const active=snowFields.centre.z===2 && depth>.04 && settings?.grass!==false;
    if (!active) {
      if (this.mesh) { this.mesh.visible=false; this.mesh.count=0; }
      this.x=undefined;
      return;
    }
    const version=snowFields.map.version;
    const chunk=world.built?.get(Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK));
    if (this.version===version && this.chunk===chunk && Math.abs(depth-this.depth)<.015 &&
        (x-this.x)**2+(z-this.z)**2<.64) return;
    this.x=x; this.z=z; this.depth=depth; this.version=version; this.chunk=chunk;
    const contact=this.contact;
    const step=.85;
    let count=0, gathered=false;
    for (let i=Math.floor((x-10)/step); i<=(x+10)/step; i++) {
      for (let j=Math.floor((z-10)/step); j<=(z+10)/step; j++) {
        const u=(i+seed(i,j,0x71b9))*step, v=(j+seed(i,j,0xb19820))*step;
        const d2=(u-x)**2+(v-z)**2;
        if (d2>=100) continue;
        const bank=weatherField(u/24,v/24);
        const sample=snowDeposit(u,v,bank,weatherField(v/8,u/8));
        if (!sample || sample.edge<.9) continue;
        // Taller remnants survive on scoured crests. In deep deposits
        // even the highest tips are buried.
        const cut=.075+.209*seed(i,j,0x789641);
        const height=cut-depth*(.204+.076*sample.deposit+.068*(bank-.5));
        const fade=(1-smooth(36,100,d2))*smooth(.04,.18,depth);
        if (height*fade<.009) continue;
        if (!gathered) { contact.prepare(world,x,z,1); gathered=true; }
        const y=bed(contact.triangles,u,v);
        if (y===null) continue;
        if (!this.mesh) { this.mesh=stems(); scene.add(this.mesh); }
        const width=fade*(.65+.65*seed(i,j,0x694051))*smooth(.004,.04,height);
        const angle=6.283*seed(i,j,0x912352);
        const a=width*Math.cos(angle), b=width*Math.sin(angle);
        // Keep millimetre stem widths even in the west of the map.
        this.pose.set(a,0,b,u-snowFields.centre.x, 0,height*fade,0,y,
          -b,0,a,v-snowFields.centre.y, 0,0,0,1);
        this.mesh.setMatrixAt(count,this.pose);
        this.mesh.setColorAt(count,this.tint.setScalar(.52+.64*seed(i,j,0x50923)));
        count++;
      }
    }
    if (this.mesh) {
      this.mesh.position.set(snowFields.centre.x,0,snowFields.centre.y);
      this.mesh.count=count;
      this.mesh.visible=count>0;
      for (const data of [this.mesh.instanceMatrix,this.mesh.instanceColor]) {
        data.clearUpdateRanges();
        if (count) { data.addUpdateRange(0,count*data.itemSize); data.needsUpdate=true; }
      }
    }
  }

  dispose() {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
    this.mesh?.dispose();
  }
}

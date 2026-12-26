import * as THREE from 'three';

// Weighted rubber foot, reflective bands, recessed collar for the tape.
function bollard() {
  const profile = [
    [0,0],[.185,0],[.185,.045],[.165,.06],[.065,.07],[.06,.09],
    [.04,.11],[.036,.28],[.036,.29],[.035,.47],[.035,.48],
    [.032,.64],[.032,.65],[.032,.81],[.032,.82],[.04,.87],
    [.04,.89],[.028,.89],[.028,.99],[.04,.99],[.04,1.02],[0,1.03],
  ];
  const geo = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)), 12);
  const pos = geo.attributes.position;
  const tint = new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3);
  const c = new THREE.Color();
  for (let i=0; i<pos.count; i++) {
    const y = pos.getY(i);
    c.setHex(y < .10 || y > .86 ? 0x23282f :
      (y > .285 && y < .475) || (y > .645 && y < .815) ? 0xe9f0f3 : 0xe7381a);
    tint.setXYZ(i,c.r,c.g,c.b);
  }
  return geo.setAttribute('color',tint);
}

function print() {
  const canvas = globalThis.document?.createElement('canvas');
  if (!canvas) return null;
  canvas.width = 1024;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#fff9ec';
  g.fillRect(0,0,1024,64);
  g.fillStyle = '#d3182b';
  g.fillRect(0,0,1024,4);
  g.fillRect(0,60,1024,4);
  for (const x of [40,410,938]) {
    g.save();
    g.translate(x,0);
    g.transform(1,0,-.55,1,0,0);
    for (let i=0; i<3; i++) g.fillRect(34*i,0,21,64);
    g.restore();
  }
  g.fillStyle = '#132949';
  g.font = '900 55px Arial, sans-serif';
  g.fillText('POLICIE',151,52,209);
  g.font = 'bold 43px Arial, sans-serif';
  g.fillText('VSTUP ZAKÁZÁN',521,49,359);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

// Distinct faces keep the lettering readable from either side. Mesh-local
// coordinates retain the small folds even far from the world origin.
const CUTS = 16;
function ribbon(material) {
  const geo = new THREE.BufferGeometry();
  const count = (CUTS+1)*4;
  for (const [name,n] of [['position',3],['uv',2],['normal',3]]) {
    geo.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(count*n),n));
  }
  const indices = [];
  for (let i=0; i<CUTS*4; i+=4) indices.push(
    i,i+4,i+1, i+1,i+4,i+5, i+2,i+3,i+6, i+3,i+7,i+6);
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo,material);
  mesh.name = 'police-tape';
  mesh.visible = false;
  mesh.receiveShadow = true;
  return mesh;
}

function stretch(mesh,a,b) {
  const dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz);
  mesh.visible = length > .09;
  if (!mesh.visible) return;
  const { position, uv, normal } = mesh.geometry.attributes;
  const nx = -dz/length, nz = dx/length;
  mesh.position.set(a.x,a.y+.94,a.z);
  for (let i=0; i<=CUTS; i++) {
    const t=i/CUTS, arc=4*t*(1-t), u=t*length/1.82;
    const y=t*(b.y-a.y)-arc*Math.min(.23,.021*length);
    const ripple=.025*arc*Math.sin(10*t);
    for (let j=0; j<4; j++) {
      const k=i*4+j, face=j<2 ? 1 : -1;
      position.setXYZ(k,t*dx+nx*ripple,y+(j%2-.5)*.114,t*dz+nz*ripple);
      normal.setXYZ(k,nx*face,0,nz*face);
      uv.setXY(k,face*u,j%2);
    }
  }
  position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();
}

export function makeTape(scene) {
  const group = new THREE.Group();
  group.name = 'police-cordon';
  const map = print();
  const cloth = new THREE.MeshStandardMaterial({map, roughness:.54, color:map ? 0xffffff : 0xfbdb67});
  const posts = new THREE.InstancedMesh(bollard(),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.72,
  }),4);
  posts.count = 0;
  posts.castShadow = posts.receiveShadow = true;
  const strips = [ribbon(cloth),ribbon(cloth)];
  group.add(posts,...strips);
  scene.add(group);
  const matrix = new THREE.Matrix4();
  const feet = [null,null,null,null];
  return {
    anchor(index,p) {
      feet[index] = p;
      if (!posts.count && p) posts.position.set(p.x,p.y,p.z);
      const o=posts.position;
      posts.count = 0;
      for (const q of feet) if (q) {
        posts.setMatrixAt(posts.count++,matrix.makeTranslation(q.x-o.x,q.y-o.y,q.z-o.z));
      }
      posts.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
    },
    draw(slot,a,b) { stretch(strips[slot],a,b); },
    dispose() {
      group.removeFromParent();
      posts.dispose();
      posts.geometry.dispose();
      posts.material.dispose();
      for (const strip of strips) strip.geometry.dispose();
      cloth.dispose();
      map?.dispose();
    },
  };
}

import * as THREE from 'three';

// Replace the fp02 sandals in the officials' copy only. Loft the toe,
// instep, padded collar and sole around the two ankle joints in bind space.
export function trainers(rig) {
  const pos=[],uv=[],bones=[],weights=[],indices=[];
  const profile=[
    // height, half width, toe, heel
    [.001,0,0,0],[.001,.05,-.135,.121],[.012,.059,-.15,.126],
    [.036,.06,-.149,.128],[.041,.055,-.146,.123],[.067,.053,-.143,.122],
    [.084,.051,-.099,.12],[.123,.047,-.045,.119],[.16,.045,-.008,.117],
    [.176,.043,.004,.113],[.175,.031,.013,.105],[.154,.025,.02,.1],
  ];
  const n=20;
  for (const sign of [-1,1]) {
    const foot=rig.map[sign<0 ? 'footL' : 'footR'];
    const x=rig.worldP[3*foot];
    for (const [y,w,front,back] of profile) for(let j=0;j<=n;j++) {
      const t=2*Math.PI*j/n, c=Math.cos(t);
      const z=THREE.MathUtils.lerp(front,back,.5+.5*c);
      const i=pos.length/3;
      pos.push(x+Math.sin(t)*w+sign*(.05-z)*.11,y,z);
      uv.push((40+920*j/n)/1792,(1250-y*1110)/1280);
      bones.push(foot,0,0,0);
      weights.push(1,0,0,0);
      if (j<n && w) indices.push(i-n-1,i-n,i, i,i-n,i+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Unused bottom strip of the fp02 body tile.
export function shoePanels(bar,dye,dark,white) {
  bar(0,1032,1000,240,dark);
  bar(0,1210,1000,32,white);
  bar(0,1203,1000,7,dye);
  bar(0,1051,1000,13,dye);
  for(const x of [40,960]) bar(x-56,1058,112,118,dye);
  for(let i=0;i<5;i++) bar(457,1104+i*16,86,8,white);
  for(let i=0;i<55;i++) {
    for(const s of [-1,1]) {
      bar(500+s*(352-3*i),1130+i,29*s,2,white);
      bar(500+s*(304-3*i),1130+i,29*s,2,dye);
    }
  }
}

import * as THREE from 'three';

// The vortex lives on the celestial sphere. Its pole is set once per act, so
// looking away or turning back reveals the same part of the storm.
export const vortex = `
  if(prismTier>1.5) {
    vec3 rightP = normalize(cross(prismPole,vec3(0.,1.,0.)));
    vec2 uvP = vec2(dot(rightP,dir),dot(cross(rightP,prismPole),dir));
    float radiusP = length(dir-prismPole);
    float phiP = atan(uvP.y,uvP.x+.00001);
    float turnP = phiP*7. + 13.*log(radiusP+.09) - 1.1*prismTime;
    float petalsP = sin(turnP + sin(phiP*3.+prismTime*.32));
    float strataP = radiusP*36.+petalsP*1.6+n.x+2.7*sin(phiP*5.+a);
    float ripplesP = pow(.5+.5*cos(strataP),4.);
    float rimP = .012 / (.009+abs(radiusP-.19-.021*petalsP));
    float maskP = smoothstep(.08,.2,radiusP);
    float mistP = .5+.5*sin(petalsP+radiusP*4.-a);
    vec3 nebulaP = mix(vec3(.013,.012,.095),vec3(.39,.025,.32),mistP);
    nebulaP += mix(vec3(.09,.79,.86),vec3(1.,.51,.1),.5+.5*petalsP)*
       (rimP*.9+ripplesP*.48+.09)*maskP;
    nebulaP = mix(vec3(.004,.002,.025),nebulaP,maskP)+starField(dir,px)*3.;
    if (prismTier>2.5) {
      float stormP = smoothstep(-1.,1.,n.x+n.z*.55+crest*.48);
      nebulaP = mix(vec3(.018,.012,.052),vec3(.44,.082,.054),stormP);
      nebulaP += vec3(1.,.34,.08)*(.13*ripplesP+.72*rimP+.21*silk);
      nebulaP += vec3(.035,.2,.26)*band + starField(dir,px)*2.;
    }
    col = mix(col,nebulaP,prismPower*(.72+.28*smoothstep(-.05,.14,dir.y)));
  }
`;

// One instanced draw. Each shard rises on its own helix. The centres are in
// metres around the street, with the ground supplied by the player's height.
export function shards(scene,level,seed) {
  const count=level===2?156:238;
  const geometry=new THREE.OctahedronGeometry(1);
  const material=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending, fog:false, toneMapped:false});
  const mesh=new THREE.InstancedMesh(geometry,material,count);
  mesh.name='Prism helix';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled=false;
  const item=new THREE.Object3D();
  const colors=level===2?[0x55e6f4,0xffaf55,0xd66cff,0xff8094]:[0xff7022,0xffd792,0xff3754];
  for(let i=0;i<count;i++) mesh.setColorAt(i,new THREE.Color(colors[i%colors.length]));
  scene.add(mesh);
  return {
    step(player,t,power,soft) {
      material.opacity=power*(level===2 ? .62 : .87);
      mesh.position.set(player.pos.x,player.y,player.pos.z);
      for(let i=0;i<count;i++) {
        const f=(i*.618034+t*.046+seed)%1;
        const arc=i*2.39996+f*3.1+t*.13;
        const r=3+14*((i*.37461)%1)+f*5;
        const size=Math.sin(Math.PI*f)*(.035+.12*((i*.963)%1))*(level===2?1:.34)*(soft ? .6 : 1);
        item.position.set(r*Math.cos(arc),f*f*21+.08,r*Math.sin(arc));
        item.scale.set(size,size*(2.5+Math.sin(arc)),size*.65);
        item.rotation.set(t*.73+i,arc,Math.cos(arc)*.68);
        item.updateMatrix();
        mesh.setMatrixAt(i,item.matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
    },
    dispose(){mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();}
  };
}

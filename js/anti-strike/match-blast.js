import * as T from 'three';

// Model the stage burst in metres. Fire and dust billboards use the
// normal textured WebGPU draw path and are occluded by cover.
function plume() {
  const tile=document.createElement('canvas');
  tile.width=tile.height=192;
  const c=tile.getContext('2d');
  for(let i=0;i<64;i++){
    const a=2.4*i,r=Math.sqrt(i)*6.9;
    const x=96+Math.cos(a)*r,y=96+Math.sin(a)*r;
    const outer=58-r*.41;
    const g=c.createRadialGradient(x,y,0,x,y,outer);
    g.addColorStop(0,'#ffffffab');g.addColorStop(.4,'#ffffff3d');g.addColorStop(1,'#ffffff00');
    c.fillStyle=g;c.fillRect(x-outer,y-outer,2*outer,2*outer);
  }
  return new T.CanvasTexture(tile);
}

export function explosion(scene) {
  const root=new T.Group();
  scene.add(root);
  const map=plume(),quad=new T.PlaneGeometry(),temp=new T.Object3D();
  const dust=new T.InstancedMesh(quad,new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,color:0x836952,
  }),13);
  const flame=new T.InstancedMesh(quad,new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  }),19);
  const sparks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,color:0xff9f40,
  }),48);
  for(const [i,m] of [dust,flame,sparks].entries()){
    m.frustumCulled=false;m.renderOrder=i+1;root.add(m);
  }
  const tint=new T.Color();
  return (age,origin,camera,light,preparing)=>{
    if(preparing) {
      // Draw the two blend modes once in the hidden frame. Neither writes
      // depth. The additive pipeline is also the first shot's tracer.
      root.visible=true;
      dust.material.opacity=flame.material.opacity=sparks.material.opacity=0;
      return;
    }
    root.visible=age>=0 && age<1.6;
    light.power=0;
    if(!root.visible)return;
    root.position.copy(origin);
    Object.assign(light,origin,{y:1.15,power:85*Math.exp(-age*7)});
    const lift=1-Math.exp(-7*age);
    for(const mesh of [dust,flame]){
      const smoke=mesh===dust;
      mesh.material.opacity=smoke ? .56*lift*(1-age/1.6) : .93*(1-T.MathUtils.smoothstep(age,.05,.69));
      mesh.visible=mesh.material.opacity>0;
      if(!mesh.visible)continue;
      for(let i=0;i<mesh.count;i++) {
        const a=i*2.4,k=i/mesh.count,r=(smoke?4:2.1)*Math.sqrt(k)*lift;
        const h=lift*(1-k)*1.98+(smoke?age*2.1:0);
        temp.position.set(r*Math.cos(a),.31+h,r*Math.sin(a));
        temp.scale.setScalar((smoke?3.5:2.7)*(.3+lift)*(.8+.3*Math.cos(i)));
        temp.quaternion.copy(camera.quaternion);temp.rotateZ(a+.37*age);
        temp.updateMatrix();mesh.setMatrixAt(i,temp.matrix);
        if(!smoke)mesh.setColorAt(i,tint.setRGB(1,.14+.72*(1-k)*(1-lift*.52),.02+.32*(1-k)*(1-lift)));
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(!smoke)mesh.instanceColor.needsUpdate=true;
    }
    sparks.material.opacity=1-T.MathUtils.smoothstep(age,.12,.91);
    sparks.visible=sparks.material.opacity>0;
    if(!sparks.visible)return;
    for(let i=0;i<sparks.count;i++){
      const a=i*2.4,speed=5+7*Math.abs(Math.sin(i*3.1)),vy=2+7*Math.sin(i)**2;
      const x=Math.cos(a)*speed,z=Math.sin(a)*speed;
      temp.position.set(x*age,.46+vy*age-4.9*age*age,z*age);
      temp.lookAt(temp.position.x+x,temp.position.y+vy-9.8*age,temp.position.z+z);
      temp.scale.set(.023,.023,.24*(1-age));temp.updateMatrix();
      sparks.setMatrixAt(i,temp.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;
  };
}

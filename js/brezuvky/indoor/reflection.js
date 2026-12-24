// Planar reflection of just the pool room. Use the existing static geometry,
// never the game scene, post effects, lights, shadows or the water itself.
export function poolReflection({T,root,clock},water,objects) {
  const view=new T.PerspectiveCamera(),scene=new T.Scene();
  const model=new T.Matrix4(),look=new T.Vector3(),eye=new T.Vector3();
  const uniforms=water.material.userData.pool;
  const mirror=new T.ShaderMaterial({
    uniforms:{night:{value:0}},
    vertexShader:`
      attribute float surface;
      attribute vec3 color;
      varying vec3 tint;
      varying float height;
      uniform float night;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float bulb=float(surface==3.||surface==12.);
        tint=color*mix((.51+.27*normal.y+.14*normal.z)*(1.-.52*night),2.,bulb);
        height=position.y;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float height;
      void main(){
        if(height<.025)discard;
        gl_FragColor=vec4(tint,1.);
      }`
  });
  for(const item of objects)scene.add(new T.Mesh(item.geometry,mirror));
  scene.background=new T.Color();
  const origin=new T.Vector3(),forward=new T.Vector3();
  let target=null,previousNight=-1;
  water.onBeforeRender=(renderer,_scene,camera)=>{
    if(!camera.isPerspectiveCamera || camera.isArrayCamera || renderer.xr?.isPresenting)return;
    model.copy(root.matrixWorld).invert().multiply(camera.matrixWorld);
    eye.setFromMatrixPosition(model);
    if(eye.x<15 || eye.x>29 || eye.z< -6.45 || eye.z>11.2 || eye.y<.03)return;
    look.setFromMatrixColumn(model,2);
    if(eye.distanceToSquared(origin)<.00001 && look.distanceToSquared(forward)<.000001 &&
      Math.abs(clock.y-previousNight)<.012)return;
    if(!target) {
      target=new T.WebGLRenderTarget(512,320);
      uniforms.poolMap.value=target.texture;
    }
    origin.copy(eye);forward.copy(look);previousNight=clock.y;
    view.position.copy(eye);
    view.position.y=.04-eye.y;
    view.up.setFromMatrixColumn(model,1);
    view.up.y*=-1;
    look.y*=-1;
    look.negate().add(view.position);
    view.lookAt(look);
    view.projectionMatrix.copy(camera.projectionMatrix);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    view.updateMatrixWorld();
    uniforms.poolProjection.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
    mirror.uniforms.night.value=clock.y;
    scene.background.setRGB(.73,.884,1).multiplyScalar(1-.963*clock.y);
    const previous=renderer.getRenderTarget(),auto=renderer.autoClear;
    try {
      renderer.setRenderTarget(target);
      renderer.autoClear=true;
      renderer.render(scene,view);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.autoClear=auto;
    }
  };
  water.geometry.addEventListener('dispose',()=>{
    scene.clear();mirror.dispose();target?.dispose();
    uniforms.poolMap.value=null;
  });
}

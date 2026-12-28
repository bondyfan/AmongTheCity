// The same sprung body carries the doors and the driver's seat. Its matrix
// has already been updated by SceneDraws. Keep translation eye-relative.
export const contactFloats=12;
export function packCropCar(data,at,eye,car) {
  const m=car?.mesh?.userData?.body?.matrixWorld?.elements;
  if(!m || !(car.wid>0 && car.len>0)){
    data.fill(0,at,at+contactFloats);
    return;
  }
  data[at]=m[12]-eye.x;
  data[at+1]=m[13]-eye.y;
  data[at+2]=m[14]-eye.z;
  data[at+3]=Math.max(-1,Math.min(1,(car.speed||0)/9));
  for(let i=0;i<3;i++){
    data[at+4+i]=m[i];
    data[at+8+i]=m[8+i];
  }
  data[at+7]=car.wid*.5+.045;
  data[at+11]=car.len*.5+.055;
}

export const contactFields=/* wgsl */ `
  cropCar: vec4f,
  cropRight: vec4f,
  cropBack: vec4f,
`;

export const cropContact=/* wgsl */ `
fn brushCar(root:vec3f,blade:vec3f,h:f32)->vec3f {
  let base=root-frame.cropCar.xyz;
  let right=frame.cropRight;
  let back=frame.cropBack;
  if(right.w<=0. || max(abs(base.x),abs(base.z))>back.w+3.){return root+blade;}
  let up=cross(back.xyz,right.xyz);
  let ground=dot(base,up);
  let q=vec2f(dot(base,right.xyz),dot(base,back.xyz));
  let edge=abs(q)-vec2f(right.w,back.w);
  if(ground>3.5 || ground< -1.35*h-.3 || max(edge.x,edge.y)>3.){return root+blade;}

  // One supporting plane for the entire plant. Even a long leaf whose
  // ends straddle a corner cannot cut a chord through the windscreen.
  let side=smoothstep(-.26,.26,edge.x-edge.y);
  let axis=normalize(vec2f(side,1.-side));
  let gap=dot(edge,axis);
  let normal=right.xyz*(axis.x*sign(q.x))+back.xyz*(axis.y*sign(q.y));
  let lift=max(0.,blade.y);
  let speed=frame.cropCar.w;
  // The bumper lays stalks flat. At the doors they stand closer and
  // trail the moving panel. Keep the existing wind and tyre offsets.
  let reach=mix(.54+.23*abs(speed),.27,side);
  let pressure=1.-smoothstep(0.,reach,gap);
  let drag=back.xyz*speed*mix(.56*side,-.42,smoothstep(.02,.58,-gap));
  let lean=mix(normal,vec3f(0.),smoothstep(0.,.57,-gap));
  var delta=blade-up*(dot(blade,up)*pressure);
  delta+=(lean*mix(.76,.34,side*abs(speed))+drag)*(lift*pressure);
  if(gap<0.){
    // Compressed stems remain below the floor, including on a slope.
    delta+=up*min(.042-ground-dot(delta,up),.035*lift);
  }else{
    // Fold tips grazing a panel along its surface. Roots stay planted.
    delta+=normal*max(0.,-gap-dot(delta,normal));
  }
  return root+delta;
}
`;

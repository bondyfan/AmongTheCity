// Short sun rays in view space fill the gap between a wheel or a shoe
// and its biased shadow map. Long shadows still come from the shadow map.
export function contactSun(out,offset,camera,sky,enabled,weather) {
  const power=enabled && sky?.sun?.castShadow ? sky.sunI : 0;
  const k=Math.min(1,Math.max(0,(power-.35)/2.1))*(1-(weather?.wet ?? 0));
  if (!(k>0)) {
    out.fill(0,offset,offset+4);
    return;
  }
  const {x,y,z}=sky.sunDir, m=camera.matrixWorld.elements;
  for (let i=0;i<3;i++) out[offset+i]=x*m[i*4]+y*m[i*4+1]+z*m[i*4+2];
  out[offset+3]=k;
}

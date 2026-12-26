// The mapped park also covers the paths and the bench ring around Hus.
// Retain the turf within the stone edging. Allow for half a raster cell.
export function trimMemorialPaths(mask,x0,z0,size,step){
  const x=-95648.2-x0,z=-6230.9-z0,edge=size*step;
  if(x < -18 || x > edge+18 || z < -17 || z > edge+17)return;
  for(let j=Math.max(0,Math.floor((z-17)/step));j<size&&j*step<=z+17;j++){
    const b=((j+.5)*step-z)**2;
    for(let i=Math.max(0,Math.floor((x-18)/step));i<size&&i*step<=x+18;i++){
      const a=((i+.5)*step-x)**2;
      if(a/18**2+b/17**2>1)continue;
      if(a/9.93**2+b/10.44**2>1||a/7.52**2+b/10.64**2<1)mask[j*size+i]=0;
    }
  }
}

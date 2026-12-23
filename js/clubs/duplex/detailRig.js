const {PI,hypot,atan2}=Math;
const black=0x161522,steel=0x44404c;

// Four chords with alternating diagonal webs, including the underside seen
// from the dance floor. Cylinders receive specular highlights around the tube.
export function truss({cyl},x,y,z,span,n,diameter,metal) {
  const size=span/n,bar=diameter*.14,lacing=bar*.56;
  for(const a of [-1,1])for(const b of [-1,1])
    cyl(x,y+a*diameter/2,z+b*diameter/2,bar,span+.036,bar,metal,7,0,0,PI/2);
  for(let j=0;j<n;j++){
    const u=x-span/2+size*(j+.5);
    const lean=(j%2?1:-1)*atan2(size,diameter),long=hypot(size,diameter);
    cyl(u,y,z-diameter/2,lacing,long,lacing,metal,7,0,0,lean);
    cyl(u,y,z+diameter/2,lacing,long,lacing,metal,7,0,0,-lean);
    cyl(u,y-diameter/2,z,lacing,long,lacing,metal,7,PI/2,0,lean);
  }
  for(const a of [-1,0,1])for(const b of [-1,1]){
    cyl(x+a*span/2,y,z+b*diameter/2,bar,diameter,bar,metal,7);
    cyl(x+a*span/2,y+b*diameter/2,z,bar,diameter,bar,metal,7,PI/2);
  }
}

// A fixed yoke, axle caps, ventilated housing, nested barrel and a lens.
// The mounting point and optical centre match the floor's lighting rig.
export function head({box,cyl},x,y,z,lens,up=false) {
  const d=up?1:-1,tilt=up?-.315:0;
  const h=y-d*.177,k=z-(up?-.058:0);
  box(x,h-d*.222,k,.338,.076,.24,black,7);
  cyl(x,h-d*.176,k,.21,.046,.21,steel,7);
  for(const s of [-1,1]){
    box(x+s*.136,h-d*.067,k,.044,.219,.124,black,7);
    cyl(x+s*.158,h,k,.091,.012,.091,steel,7,0,0,PI/2);
  }
  function barrel(offset,w,len,color,style=7) {
    cyl(x,y-d*offset*Math.cos(tilt),z-d*offset*Math.sin(tilt),w,len,w,color,style,tilt);
  }
  barrel(.173,.21,.224,black);
  barrel(.089,.223,.048,steel);
  barrel(.043,.178,.072,black);
  barrel(.006,.145,.019,steel);
  barrel(0,.122,.021,lens,1);
}

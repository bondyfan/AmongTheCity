// Through tracks between the platforms at Pardubice hl. n. Keep the
// extra faces on the station straight, out of the sidings and turnouts.
export function atPlatforms(x,z) {
  return x>-109 && x<131 && z>.02*x-47 && z<.02*x+20;
}

// The yard and the paved islands used to share the same 10 cm offset.
// Retain the mapped footprint outside the station. Between the platforms
// the gravel subgrade must lie below the sloping ballast shoulders and
// above the inferred urban surface (3 cm). Fade out before the switches.
export function gradeStationYard({attributes:{position:p,color:c}},bounds) {
  if (bounds[0]>-210 || bounds[1]>-48 || bounds[2]<250 || bounds[3]<54) return;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i)-14.9, v=p.getZ(i)+32.9-.02*x;
    const k=Math.min(1,(270-Math.abs(x))/36,(v+25)/10,(97-v)/10);
    if (k<=0) continue;
    p.setY(i,p.getY(i)-.04*k);
    c.setXYZ(i,c.getX(i)*(1-.42*k),c.getY(i)*(1-.36*k),c.getZ(i)*(1-.24*k));
  }
}

// Concrete sleepers with bevelled sides down into the crushed stone.
// The rail seats are below the running surface and keep the way's gauge.
export function stationSleeper(sink, {x,z,dx,dz}, y, gauge, along) {
  const tone=.31+.047*Math.sin(37*along);
  const X=(u,v)=>x+dx*u+dz*v;
  const Z=(u,v)=>z+dz*u-dx*v;
  const strip=(a,h,b,k,v,w,c)=>{
    sink.quad(X(a,v),y+h,Z(a,v),X(b,v),y+k,Z(b,v),
      X(b,w),y+k,Z(b,w),X(a,w),y+h,Z(a,w),c,c*.964,c*.884);
  };
  strip(-.115,0,.115,0,-1.25,1.25,tone);
  strip(-.148,-.046,-.115,0,-1.25,1.25,tone*.59);
  strip(.115,0,.148,-.046,-1.25,1.25,tone*.59);
  for (const sign of [-1,1]) {
    const v=sign*gauge;
    strip(-.107,.011,.107,.011,v-.163,v+.163,.066);
  }
}

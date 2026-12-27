// The same uniform cubic B-spline in both axes. Sample at knots and half
// steps for the contact mesh. In the fragment shader the full curve is
// evaluated at the pixel, independent of which triangle covers it.
function subdivide(src,n,stride,base,dest,offset,inc) {
  let a=src[base],b=a;
  for(let i=0;i<n;i++,base+=stride,offset+=2*inc) {
    const c=i+1<n ? src[base+stride] : b;
    const d=i+2<n ? src[base+2*stride] : c;
    dest[offset]=(a+4*b+c)/6;
    if(i+1<n) dest[offset+inc]=(a+23*(b+c)+d)/48;
    a=b;b=c;
  }
}

function refine(src,n) {
  const size=2*n-1;
  const rows=new Float32Array(size*n), field=new Float32Array(size*size);
  for(let j=0;j<n;j++) subdivide(src,n,1,j*n,rows,j*size,1);
  for(let i=0;i<size;i++) subdivide(rows,n,size,i,field,i,size);
  return field;
}

export function shoreGrid(n,step,left,top,beds,depths,grass) {
  // Depth is signed. A dry sample must pull the curve below the bed,
  // including along diagonals. Limit the last wet row at hard boundaries
  // so even deep water cannot smear onto a path, bridge or house.
  const source=new Float32Array(depths);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const k=j*n+i;
    if (depths[k]<=0) continue;
    for(let y=Math.max(0,j-1);y<=Math.min(n-1,j+1);y++)
      for(let x=Math.max(0,i-1);x<=Math.min(n-1,i+1);x++)
        if (depths[x+n*y]<=-.079)
          source[k]=Math.min(source[k],x===i || y===j ? .045 : .095);
  }
  const capacities=refine(source,n);
  let peak=0;
  for(const d of capacities) peak=Math.max(peak,d);
  if (peak<=.012) return null;
  return {n:2*n-1,step:step*.5,left,top,beds:refine(beds,n),
    capacities,grass:refine(grass,n),peak,source};
}

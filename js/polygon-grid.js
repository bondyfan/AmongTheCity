// Even/odd rasterisation at cell centres. Large land-use rings can cross
// hundreds of chunks. Visit each edge once, adding its X intersection only
// to rows it actually crosses. The padded paving grid uses the same rule.
export function stampPolygon(grid,width,step,x0,z0,outer,holes,value,pad=0) {
  const rows=[];
  let first=width,last=-1;
  function add(ring) {
    for(let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[i+1===ring.length?0:i+1];
      const az=a[1], bz=b[1];
      if (az===bz) continue;
      const lo=Math.max(0,Math.ceil((Math.min(az,bz)-z0)/step-.5)+pad);
      const hi=Math.min(width,Math.ceil((Math.max(az,bz)-z0)/step-.5)+pad);
      if (lo>=hi) continue;
      first=Math.min(first,lo);
      last=Math.max(last,hi-1);
      const ax=a[0], dx=b[0]-ax;
      for(let j=lo;j<hi;j++) {
        const z=z0+(j-pad+.5)*step;
        (rows[j]??=[]).push(ax+((z-az)/(bz-az))*dx);
      }
    }
  }
  add(outer);
  for (const hole of holes??[]) if (hole.length>=3) add(hole);
  for(let j=first;j<=last;j++) {
    const xs=rows[j];
    if (!xs || xs.length<2) continue;
    xs.sort((a,b)=>a-b);
    for(let k=0;k+1<xs.length;k+=2) {
      const start=Math.max(0,Math.ceil((xs[k]-x0)/step-.5)+pad);
      const end=Math.min(width-1,Math.floor((xs[k+1]-x0)/step-.5)+pad);
      if (start<=end) grid.fill(value,j*width+start,j*width+end+1);
    }
  }
}

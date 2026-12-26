// A 24 x 12 m patch of wind deposits. Paint curved, asymmetric tongues
// in metres, then differentiate the combined surface once, including at
// both wrap seams. The shader warps this in a second world-space basis.
export function windDeposits(data,n) {
  const bed=new Float32Array(n*n);
  let seed=94271;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for (let k=0;k<246;k++) {
    const x=rand()*n, z=rand()*n;
    const rx=(.45+2.42*rand())*n/24, rz=(.12+.64*rand())*n/12;
    const height=(.017+.082*rand())*(k%5===0 ? -.38 : 1);
    const skew=(rand()-.5)*1.48, bend=(rand()-.5)*1.85;
    for (let i=Math.floor(x-rx);i<=x+rx;i++) {
      const u=(i-x)/rx, mid=z+rz*u*(skew+bend*u);
      for (let j=Math.floor(mid-rz);j<=mid+rz;j++) {
        const v=(j-mid)/rz;
        const lobe=1-u*u-v*v;
        if (lobe<=0) continue;
        bed[((j+n)%n)*n+(i+n)%n]+=height*lobe*lobe*(1+.64*v);
      }
    }
  }
  const encode=v=>Math.min(255,Math.max(0,Math.round(128+v*255)));
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const k=j*n+i;
    const dx=(bed[j*n+(i+n-1)%n]-bed[j*n+(i+1)%n])*n/48;
    const dz=(bed[(k+bed.length-n)%bed.length]-bed[(k+n)%bed.length])*n/24;
    data[4*k]=encode(2.5*bed[k]);
    data[4*k+1]=encode(dx);
    data[4*k+2]=encode(dz);
    data[4*k+3]=255;
  }
}

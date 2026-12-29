// Player proportions in the HG bind pose. Clothes and skin use the same
// continuous displacement across UV seams. Leave height, bones, hair,
// hands and feet alone so seated poses and contact points stay registered.
// Each band is [centre, half height, width gain, depth gain] per slider step,
// measured relative to this particular skeleton's hip and shoulder line.
const bands = [
  [.94,.235,.034,.008],
  [.65,.35,.027,.049],
  [.28,.38,.055,.064],
  [-.10,.49,.038,.039],
];

export function shapeBody(geometry, dims, values) {
  const {hipY, shoulderY, shoulderX} = dims;
  const height = shoulderY-hipY;
  if (!(height>0 && shoulderX>0) || !values?.some(Boolean)) return;
  const {position,normal,feature} = geometry.attributes;
  const p = position.array;
  for (let i=0; i<position.count; i++) {
    const j=i*3, x=p[j], h=(p[j+1]-hipY)/height, z=p[j+2];
    if (h<=-.6 || h>=1.18 || feature.getX(i)===2) continue;
    // Taper along the outstretched sleeves before reaching the forearm.
    const u = Math.max(0,Math.abs(x)/shoulderX-1.10);
    if (u>=1) continue;
    const fade = 1-u*u*(3-2*u), slope = 6*u*(u-1)*Math.sign(x)/shoulderX;
    let w=0,d=0,wy=0,dy=0;
    for (let k=0;k<bands.length;k++) {
      if (!values[k]) continue;
      const b=bands[k], t=(h-b[0])/b[1];
      if (Math.abs(t)>=1) continue;
      const gain=values[k]*(1-t*t);
      const f=gain*(1-t*t), df=-4*t*gain/(b[1]*height);
      w+=b[2]*f; d+=b[3]*f;
      wy+=b[2]*df; dy+=b[3]*df;
    }
    if (!w && !d) continue;
    p[j]=x*(1+w*fade);
    p[j+2]=z*(1+d*fade);
    // Inverse transpose of the local stretch preserves authored folds.
    const nz=normal.getZ(i)/(1+d*fade);
    const nx=(normal.getX(i)-nz*z*d*slope)/(1+w*(fade+x*slope));
    const ny=normal.getY(i)-fade*(nx*x*wy+nz*z*dy);
    const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
    normal.setXYZ(i,nx/length,ny/length,nz/length);
  }
  geometry.userData.proportioned=true;
  normal.needsUpdate=position.needsUpdate=true;
}

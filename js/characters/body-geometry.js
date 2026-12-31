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

export function shapeBody(geometry, dims, values, mass=0, size) {
  const {hipY, shoulderY, shoulderX} = dims;
  const height = shoulderY-hipY;
  const contours=size?.age>=18 && (size.bust || size.seat);
  if (!(height>0 && shoulderX>0) || (!mass && !values?.some(Boolean) && !contours)) return;
  if (mass) values=[1.6*mass,4*mass,6*mass,4.5*mass];
  values ??= [];
  const {position,normal,feature} = geometry.attributes;
  const p = position.array;
  for (let i=0; i<position.count; i++) {
    const j=i*3, x=p[j], h=(p[j+1]-hipY)/height, z=p[j+2];
    if (feature.getX(i)===2) continue;
    // Expand each trouser leg about its own centreline. Blend out above the
    // hip and before the shoes. Sleeves thicken without moving the wrists.
    if (mass && h<0) {
      const t=(p[j+1]-dims.ankleY)/(hipY-dims.ankleY);
      if (t>0 && t<1) {
        const gain=mass*.26*Math.sin(Math.PI*t)**2;
        const centre=Math.sign(x)*Math.min(dims.hipX,Math.abs(x)*.94);
        p[j]+=(x-centre)*gain;
        p[j+2]+=z*gain;
      }
    } else if (mass && h>.6 && h<1.32) {
      const t=(Math.abs(x)-shoulderX)/(dims.upper+dims.fore);
      if (t>0 && t<1) {
        const gain=mass*.21*Math.sin(Math.PI*t)**2;
        p[j+1]+=(p[j+1]-shoulderY)*gain;
        p[j+2]+=z*gain;
      }
    }
    if (h<=-.6 || h>=1.18) continue;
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
    if (contours) {
      // Keep the same continuous fit across cloth, seams and skin. The
      // front and back taper to zero on the centre plane of the skeleton.
      const front=z<0, amount=front ? size.bust : size.seat;
      const span=front ? .235 : .285, t=(h-(front ? .725 : -.015))/span;
      if (amount && Math.abs(t)<1) {
        const gain=amount*(front ? .071 : .067)*(1-t*t);
        d+=gain*(1-t*t);
        dy-=4*t*gain/(span*height);
      }
    }
    if (!w && !d) continue;
    p[j]+=x*w*fade;
    p[j+2]+=z*d*fade;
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

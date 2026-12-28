// Compose each column directly from an InstancedMesh's matrix buffer. Keep
// Matrix4's operation order, including w, and narrow only after subtracting
// the eye so large coordinates retain their sub-centimetre offsets.
export function writeProduct(out,k,a,b,offset,eye) {
  for (let j=offset; j<offset+12; j+=4,k+=4) {
    const x=b[j], y=b[j+1], z=b[j+2], w=b[j+3];
    out[k]   = a[0]*x + a[4]*y + a[8]*z  + a[12]*w;
    out[k+1] = a[1]*x + a[5]*y + a[9]*z  + a[13]*w;
    out[k+2] = a[2]*x + a[6]*y + a[10]*z + a[14]*w;
    out[k+3] = a[3]*x + a[7]*y + a[11]*z + a[15]*w;
  }
  const x=b[offset+12], y=b[offset+13], z=b[offset+14], w=b[offset+15];
  out[k]   = a[0]*x + a[4]*y + a[8]*z  + a[12]*w - eye.x;
  out[k+1] = a[1]*x + a[5]*y + a[9]*z  + a[13]*w - eye.y;
  out[k+2] = a[2]*x + a[6]*y + a[10]*z + a[14]*w - eye.z;
  out[k+3] = a[3]*x + a[7]*y + a[11]*z + a[15]*w;
}

export function writeRect(out,k,rect,i) {
  const u=rect.getX(i), v=rect.getY(i);
  out[k+28]=rect.getZ(i)-u;
  out[k+29]=rect.getW(i)-v;
  out[k+30]=u;
  out[k+31]=v;
  if (out[k+30]<0) out[k+20]=out[k+21]=out[k+22]=.02;
}

export function writeGlass(out,k,lit,home,i) {
  out[k+25]=lit.getW(i);
  out[k+38]=home.getX(i);
  out[k+20]=lit.getX(i);
  out[k+21]=lit.getY(i);
  out[k+22]=lit.getZ(i);
}

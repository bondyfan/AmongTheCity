// Write straight into the Float32 instance table. Subtract the eye (or the
// retained origin) in double precision before narrowing each translation.
export function writeTransform(out,k,matrix,eye) {
  const e=matrix.elements;
  out[k]=e[0];     out[k+1]=e[1];  out[k+2]=e[2];   out[k+3]=e[3];
  out[k+4]=e[4];   out[k+5]=e[5];  out[k+6]=e[6];   out[k+7]=e[7];
  out[k+8]=e[8];   out[k+9]=e[9];  out[k+10]=e[10]; out[k+11]=e[11];
  out[k+12]=e[12]-eye.x;
  out[k+13]=e[13]-eye.y;
  out[k+14]=e[14]-eye.z;
  out[k+15]=e[15];
}

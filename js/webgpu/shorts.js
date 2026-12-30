// The accessory follows the fitted body's original joints. Its own rest
// positions are already shaped. Only close and street meshes need the rim.
export function readShorts(data) {
  const view=new DataView(data);
  if (view.getUint32(0)!==0x48475332) throw Error('Expected HGS2');
  let at=4;
  function take(Type,n) {
    const v=new Type(data,at,n);
    at+=v.byteLength;
    return v;
  }
  const bank=[];
  for (let level=0;level<2;level++) {
    const key=view.getUint32(at,true), n=view.getUint32(at+4,true), count=view.getUint32(at+8,true);
    at+=12;
    if (!n || n>20000 || !count || count>90000 || count%3) throw Error('Invalid HGS2 size');
    const position=take(Int16Array,3*n), info=take(Int8Array,4*n);
    const rise=take(Uint16Array,n), skin=take(Uint8Array,8*n), index=take(Uint16Array,count);
    if (index.some(i=>i>=n)) throw Error('Invalid HGS2 index');
    for (let i=0;i<n;i++) {
      const t=8*i, code=info[4*i+3];
      if (code< -15 || code> -12 || Math.max(skin[t],skin[t+1],skin[t+2],skin[t+3])>=53 ||
          skin[t+4]+skin[t+5]+skin[t+6]+skin[t+7]!==255) throw Error('Invalid HGS2 vertex');
    }
    bank.push({key,n,position,info,rise,skin,index});
  }
  if (at!==data.byteLength) throw Error('Trailing HGS2 data');
  return bank;
}

export function appendShorts(a,first,part) {
  // All other attributes have their usual zero defaults (including hgRoot).
  for (let i=0;i<part.n;i++) {
    const v=first+i;
    for (let j=0;j<3;j++) {
      a.position.array[3*v+j]=part.position[3*i+j]/16000;
      a.normal.array[3*v+j]=part.info[4*i+j];
      a.color.array[3*v+j]=255;
    }
    a.feature.array[v]=part.info[4*i+3];
    a.uv.array[2*v]=part.rise[i];
    for (let j=0;j<4;j++) {
      a.skinIndex.array[4*v+j]=part.skin[8*i+j];
      a.skinWeight.array[4*v+j]=part.skin[8*i+j+4];
    }
  }
}

// Neighbouring cemeteries can start on the same corner. Match the entire
// original outline before applying a correction, independent of tile order.
export function outlineKey(f) {
  let n=2166136261;
  for(const [x,z] of f.o) {
    n=Math.imul(n^Math.round(x*10),16777619);
    n=Math.imul(n^Math.round(z*10),16777619);
  }
  return (n>>>0).toString(36);
}

// Decode only the resident tile. Decimetre deltas preserve the ATC1 grid.
function unpack(numbers) {
  const points=[];
  let x=0,z=0;
  for(let i=0;i<numbers.length;i+=2) {
    x+=numbers[i]; z+=numbers[i+1];
    points.push([x/10,z/10]);
  }
  return points;
}

export function restoreCemeteries(data,rows) {
  const old=new Map();
  for(const f of data.green) if(f.t==='cemetery') {
    const k=outlineKey(f), prev=old.get(k);
    if(prev) {
      if(f.i?.length && !prev.i?.length) prev.i=f.i;
      f._burialDuplicate=true;
    } else old.set(k,f);
  }
  const packed=typeof rows==='string';
  for(const [key,rite,outer,holes] of (packed ? JSON.parse(rows) : rows ?? [])) {
    const o=packed && outer ? unpack(outer) : outer;
    const i=packed ? holes?.map(unpack) : holes;
    const found=old.get(key);
    if(found) {
      if(o) {
        found.o=o;
        if(i) found.i=i;
        old.set(outlineKey(found),found);
      }
      if(rite) found.rite=rite;
    } else if(!key && o && !old.has(outlineKey({o}))) {
      const plot={o,i:i || undefined,t:'cemetery',rite};
      (data.burials ??= []).push(plot);
      old.set(outlineKey(plot),plot);
    }
  }
}

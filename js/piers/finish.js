import { DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter,
  MeshStandardMaterial, DoubleSide } from 'three';

// A tile spans eight sawn boards. Knots deflect the fibres and the grain
// breaks into silver raised streaks and dark checks along each plank.
export function finish(material) {
  const size=256, bytes=new Uint8Array(size*size*4);
  let seed=57049;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const wood=material==='wood', metal=material==='metal';
  const lines=Array.from({length:size},()=>noise());
  const tones=[.97,.83,.88,1,.85,.96,.91,.77];
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const k=4*(j*size+i), u=i/size, v=j/size;
    let c;
    if (wood) {
      const row=j>>5, b=j%32, knot=(u-.15-.68*lines[row])*9;
      const r=knot*knot+((b-9-lines[row+51]*13)/9)**2;
      const flow=j+.7*Math.sin(6.283*u+row)+.48*Math.sin(18.85*u+row)+3.7*Math.exp(-r);
      const vein=lines[(Math.floor(flow)+size)%size];
      const grain=.78+.125*vein+.055*Math.sin(flow*2.7)+.09*noise();
      c=tones[row]*grain;
      if (r<1) c*=.81+.16*Math.cos(Math.sqrt(r)*29);
      if (r<.1) c*=.64;
      if (b===0) c=.28;
      if (b===1) c=.99;
      if (b===31) c*=.73;
      // Countersunk pairs on the joist lines.
      const d=Math.hypot((i%64)-31,Math.min(Math.abs(b-6),Math.abs(b-26)));
      if (d<1.6) c=d<.7 ? .83 : .42;
    } else if (metal) {
      const x=(i%16)-8, y=(j%16)-8;
      const s=(i>>4 ^ j>>4)&1 ? 1 : -1;
      c=Math.abs(x+s*y)<3 && Math.abs(x-s*y)<10 ? .99 : .73+.09*noise();
      if (i<2 || j<2) c=.39;
    } else {
      c=.8+.15*noise()+.037*Math.sin(12.57*u+Math.sin(25.13*v));
      if (j<2 || i<2) c=.48;
      if (j===2 || i===2) c=.98;
    }
    const value=Math.round(255*Math.min(1,c));
    bytes.set([value,value,value,255],k);
  }
  // The same mesh carries the plain metalwork, edge boards and supports.
  bytes.fill(255,0,16);
  const map=new DataTexture(bytes,size,size);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return new MeshStandardMaterial({map,side:DoubleSide,vertexColors:true,
    metalness:metal ? .36 : .04,roughness:metal ? .56 : .87});
}

import * as T from 'three';

// Deterministic tileable pore heights. Sample adjacent heights to bake the
// warm raking light and cool self-shadow into a single RGB texture.
export function texture(size, paint) {
  const data = new Uint8ClampedArray(size*size*4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++)
    paint(data,(y*size+x)*4,x,y);
  const map=new T.DataTexture(new Uint8Array(data.buffer),size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

export function grain(clay) {
  const size=256;
  let seed=97637;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const heights=Float32Array.from({length:size*size},rand);
  const at=(x,y)=>heights[(x&255)+((y&255)<<8)];
  function layer(x,y,step) {
    const side=1<<step, a=x&-side,b=y&-side, f=(x-a)/side,g=(y-b)/side;
    return (at(a,b)*(1-f)+at(a+side,b)*f)*(1-g)+(at(a,b+side)*(1-f)+at(a+side,b+side)*f)*g;
  }
  return texture(size,(data,i,x,y)=>{
    const g=at(x,y), mid=layer(x,y,2), coarse=layer(x,y,4);
    // Entrained air in the pour. Dark on the light-facing edge, with
    // a fine bright crescent on the opposite wall of each little pit.
    const pore=clay ? Math.max(0,1-mid/.185) : 0;
    const lip=pore*(layer(x+1,y+1,2)-layer(x-1,y-1,2));
    const edge=(at(x-1,y+1)-at(x+1,y-1))*(clay?83:36);
    const v=clay ? 58+59*g+71*mid+78*coarse+edge-(g<.075?59:0)-94*pore-206*lip
      : 121+42*g+30*mid+51*coarse+edge+(g>.95 ? 49 : 0);
    data[i]=v;
    data[i+1]=v+(mid-.5)*18;
    data[i+2]=v+(coarse-.5)*31;
    data[i+3]=255;
  });
}

// Keep grain in object space so the painted alloy and leather move with
// the tool, including when seeking in reverse.
export function weather(mesh,scale) {
  const geometry=mesh.geometry, {position:p,color:c}=geometry.attributes;
  const uv=new Float32Array(p.count*2);
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    uv[i*2]=(x+.61*z)*scale;
    uv[i*2+1]=(y-.57*z)*scale;
    const dust=.013*Math.max(0,Math.sin(x*143+y*251)+Math.cos(z*109-x*83));
    c.setXYZ(i,c.getX(i)+dust,c.getY(i)+dust*.75,c.getZ(i)+dust*.52);
  }
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
  return mesh;
}

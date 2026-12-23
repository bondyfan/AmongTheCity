// Plan coordinates are metres. Half extents and unit axes describe a fitting
// or a blocker. Both the mall worker and compact rooms use these channels.
export const sq=x=>x*x;
export const dist=(x,z,w,d)=>sq(Math.max(0,Math.abs(x)-w))+sq(Math.max(0,Math.abs(z)-d));

export function pool(paint,{n=0,u,v,w,d,power=1}) {
  paint(n,u,v,w,d,4,1,(x,z)=>power*Math.exp(-.32*dist(x,z,w,d)));
}

export function contact(paint,{u,v,w,d,du=1,dv=0},n=0,high=true) {
  paint(n,u,v,w*Math.abs(du)+d*Math.abs(dv),w*Math.abs(dv)+d*Math.abs(du),high?1.7:.94,0,(x,z)=>{
    const r=dist(x*du+z*dv,z*du-x*dv,w,d);
    return .68/(1+38*r)+.28/(1+(high?2.8:7)*r);
  });
}

export function daylight(paint,{u,v,w,d,du=1,dv=0},n=0) {
  paint(n,u,v,w*Math.abs(du)+d*Math.abs(dv),w*Math.abs(dv)+d*Math.abs(du),6,2,
    (x,z)=>Math.exp(-.12*dist(x*du+z*dv,z*du-x*dv,w,d)));
}

// The same footprint is sampled for the direct pool and its reflected image.
// Only shade rectangles near a source. Bound large hypermarkets to 256 KiB per store, 512 KiB across floors.
export function roomField(u0,v0,u1,v1,levels=1,density=5) {
  const width=Math.max(1,Math.min(256,Math.ceil((u1-u0)*density)));
  const height=Math.max(1,Math.min(256,Math.floor(512/levels),Math.ceil((v1-v0)*density)));
  const sx=width/(u1-u0),sz=height/(v1-v0);
  const data=new Uint8Array(width*height*levels*4);
  function paint(n,u,v,w,d,pad,channel,value) {
    const x0=Math.max(0,Math.floor((u-w-pad-u0)*sx)),x1=Math.min(width,Math.ceil((u+w+pad-u0)*sx));
    const z0=Math.max(0,Math.floor((v-d-pad-v0)*sz)),z1=Math.min(height,Math.ceil((v+d+pad-v0)*sz));
    for(let z=z0;z<z1;z++)for(let x=x0;x<x1;x++) {
      const i=4*((n*height+z)*width+x)+channel;
      const strength=255*value((x+.5)/sx+u0-u,(z+.5)/sz+v0-v);
      if(strength>data[i])data[i]=Math.min(255,strength);
    }
  }
  return {data,width,height:height*levels,paint,bounds:[u0,v0,1/(u1-u0),1/(v1-v0)]};
}

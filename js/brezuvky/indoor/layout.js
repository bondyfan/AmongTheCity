// Floor survey in local metres. The west entrance looks along +X.
// From there -Z is the left side, +Z the side of the pool table.
export const entry=3.15, attic=2*entry;
export const desk={x:-2.15,z:-9.44}, counter={x:4.5,z:-7.35}, poolTable={x:-.32,z:-3.88};
export const lower={x:9.14,start:2.4,end:-2,width:1.6};
export const upper={z:-3.02,start:10.15,end:14.86,width:1.57};

// Rotate an entire fitting by a quarter turn, including its contact shadows,
// light sources, type and collision bounds. Bake into the room's shared batch.
export function alongX(k,x0,y0,z0,turn=-1) {
  const local={...k};
  for(const name of ['box','ball','cone','pot','cyl','rock']) {
    local[name]=(x,y,z,w,h,d,c,f,rx=0,ry=0,rz=0)=>
      k[name](x0+turn*z,y0+y,z0-turn*x,w,h,d,c,f,rx,ry+turn*Math.PI/2,rz);
  }
  local.block=(x,z,w,d,top,base=0)=>k.block(x0+turn*z,z0-turn*x,d,w,y0+top,y0+base);
  local.solid=(x,y,z,w,h,d,...rest)=>k.solid(x0+turn*z,y0+y,z0-turn*x,d,h,w,...rest);
  local.rod=(x,y,z,u,v,t,...rest)=>k.rod(x0+turn*z,y0+y,z0-turn*x,x0+turn*t,y0+v,z0-turn*u,...rest);
  local.lamp=(x,z,y,...rest)=>k.lamp(x0+turn*z,z0-turn*x,y+y0,...rest);
  local.light=(x,z,power,w,d)=>k.light(x0+turn*z,z0-turn*x,power,d,w,1);
  local.label=(text,x,y,z,w,h,angle=0,...rest)=>
    k.label(text,x0+turn*z,y0+y,z0-turn*x,w,h,angle+turn*Math.PI/2,...rest);
  return local;
}

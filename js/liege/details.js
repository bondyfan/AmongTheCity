// Open iron rails with a stone base in the existing road and quay batches.
const iron=[.048,.079,.086],cap=[.43,.41,.38];
export function rail(sink,x,z,a,b,h,k,bridge) {
  const length=Math.hypot(a-x,b-z);
  if(length<.01) return;
  const segment=(u,v,lo,hi,c)=>{
    const ax=x+(a-x)*u,az=z+(b-z)*u,ay=h+(k-h)*u;
    const bx=x+(a-x)*v,bz=z+(b-z)*v,by=h+(k-h)*v;
    sink.quad(ax,ay+lo,az,bx,by+lo,bz,bx,by+hi,bz,ax,ay+hi,az,...c);
    sink.quad(ax,ay+hi,az,bx,by+hi,bz,bx,by+lo,bz,ax,ay+lo,az,...c);
  };
  segment(0,1,0,.24,cap);
  segment(0,1,.91,1.02,iron);
  segment(0,1,.48,.54,iron);
  const n=Math.ceil(length/(bridge ? .55 : 3.2));
  for(let i=0;i<n;i++) segment(i/n,Math.min(1,(i+.16)/n),.24,.91,bridge?iron:cap);
}

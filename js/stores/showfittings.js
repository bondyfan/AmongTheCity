// Furniture uses the store's instanced geometry and its own collision bounds.
// A double-sided frond needs two triangles on each face.
export function planter(g) {
  g.box(-.245,.245,0,.045,-.245,.245,0x191816)
   .box(-.26,.26,.045,.49,-.26,.26,0x847c71)
   .box(-.235,.235,.49,.5,-.235,.235,0x362b21);
  const leaf=(a,b,c,d,hex)=>{
    g.quad(a,b,c,d,[0,.86,.51],hex);
    g.quad(d,c,b,a,[0,-.86,-.51],hex);
  };
  const greens=[0x304f31,0x647846,0x465f32,0x82985a,0x283e28];
  for(let i=0;i<38;i++) {
    const t=i*2.399, x=Math.cos(t),z=Math.sin(t),dy=.56+1.05*i/38,
      reach=.54-.27*i/38+.09*Math.sin(i),w=.028+.021*Math.cos(i*5);
    const p=(s,h,l)=>[x*s+z*l,.5+h,z*s-x*l];
    const a=p(.095,0,-.009),b=p(.095,0,.009),c=p(reach*.56,dy*.88,w),d=p(reach*.56,dy*.88,-w);
    const tint=greens[i%5];
    leaf(a,b,c,d,tint);
    leaf(d,c,p(reach,dy,.004),p(reach,dy,-.004),tint);
  }
  return g;
}

export function lounge(g) {
  g.box(-3.3,3.3,0,3.53,-.15,.09,0x342c28)
    .box(-3.3,3.3,3.4,3.54,.09,.43,0x483a31)
    .box(-3.3,3.3,0,.11,.09,.19,0x433830);
  const oak=[0x995d37,0x9d613e,0xaa724c,0x895335,0xb47c55];
  for(let i=0;i<66;i++){
    const u=-3.3+i*.1;
    g.box(u,u+.064,.11,3.4,.09,.161,oak[i*7%5]);
  }
  // Slim aluminium header, a strip of light below it, a leather settee.
  g.box(-1.78,1.78,1.78,2.59,.16,.22,0x22282c)
    .box(-3.22,3.22,3.39,3.43,.405,.433,0xffddb5)
    .box(-1.64,1.64,0,.13,.27,.87,0x2a211c)
    .box(-1.82,1.82,.13,.34,.23,.99,0x5d4434);
  for(let i=-1;i<=1;i++) {
    const l=i*1.1-.54;
    g.box(l,l+1.08,.34,.46,.39,1,0x996949)
      .box(l,l+1.08,.34,.87,.23,.43,0x895536);
  }
  for(const u of [-1.745,1.745]) g.box(u-.08,u+.08,.28,.66,.23,1,0x704831);
  return g;
}

export function stand(g) {
  const edge=0x30363c;
  g.box(-.177,.177,0,.021,-.139,.139,edge)
   .box(-.152,.152,.021,.029,-.12,.12,0x838383)
   .box(-.054,.054,.029,1.1,-.027,.007,edge)
   .box(-.04,.04,.034,1.05,.007,.01,0x90979b);
  const a=[-.214,.96,.095], b=[.214,.96,.095], c=[.214,1.23,-.063], d=[-.214,1.23,-.063];
  const back=([x,y,z])=>[x,y-.012,z-.02];
  g.quad(a,b,c,d,[0,.505,.863],edge)
   .quad(back(d),back(c),back(b),back(a),[0,-.505,-.863],edge)
   .quad(d,c,back(c),back(d),[0,.863,-.505],0x90979b)
   .quad(back(a),back(b),b,a,[0,-.863,.505],edge)
   .quad(back(d),back(a),a,d,[-1,0,0],edge)
   .quad(b,back(b),back(c),c,[1,0,0],edge);
  return g;
}

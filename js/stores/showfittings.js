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
  for (const x of [-2.26,2.26]) {
    g.box(x-.04,x+.04,.44,2.96,.161,.21,0x272623)
      .box(x-.018,x+.018,.46,2.94,.21,.214,0xffdea2);
  }
  for (const x of [-1.48,1.48]) {
    g.box(x-.17,x+.17,.46,.75,.41,.62,0x244247)
      .box(x-.14,x+.14,.49,.73,.62,.635,0x366369);
  }
  return g;
}

// Oak screen, two stitched seats, a side table and a sample strip for
// narrow glazed shops. All parts share a single instance.
export function loungeCompact(g) {
  g.box(-1.55,1.55,0,2.63,-.12,.08,0x302721)
    .box(-1.55,1.55,2.63,2.72,-.12,.31,0x1e292e)
    .box(-1.51,1.51,2.59,2.63,.24,.31,0xffe6bf);
  for(let i=0;i<31;i++) {
    const x=-1.55+i*.1;
    g.box(x,x+.066,.08,2.62,.08,.157,[0x9d613e,0xb47c55,0x995d37,0xaa724c][i%4]);
  }
  g.box(-1.31,1.31,1.67,2.32,.16,.22,0x202c32)
    .box(-1.34,.62,.02,.22,.28,.89,0x24201e)
    .box(-1.44,.72,.18,.36,.19,.97,0x644435);
  for(const x of [-1.34,.62]) g.box(x-.1,x+.1,.33,.68,.19,.97,0x86563d);
  for(const x of [-1.24,-.35]) {
    g.box(x,x+.87,.35,.47,.39,.98,0xb47b56)
      .box(x,x+.87,.46,.96,.2,.43,0x9b6242)
      .box(x+.035,x+.835,.89,.902,.43,.436,0xcd9263);
  }
  for (const [i,color] of [0xe3e4de,0x18272e,0x52636c,0x1d5262,0xa43026].entries()) {
    const x=.74+i*.142;
    g.box(x,x+.122,1.04,1.44,.16,.193,color);
  }
  g.box(.82,1.48,0,.54,.24,.89,0x293136).box(.78,1.52,.54,.59,.22,.94,0xcca478);
  cup(g,1.1,.59,.63);
  return g;
}

function drum(g,x,y,z,r,h,paint,top,n=16) {
  const p = i => [x+r*Math.cos(i*2*Math.PI/n),y,z+r*Math.sin(i*2*Math.PI/n)];
  for (let i=0;i<n;i++) {
    const a=p(i),b=p(i+1),c=[b[0],y+h,b[2]],d=[a[0],y+h,a[2]];
    const t=(i+.5)*2*Math.PI/n;
    g.quad(b,a,d,c,[Math.cos(t),0,Math.sin(t)],paint);
    if (i<n/2) g.quad(c,d,[d[0],y+h,2*z-d[2]],[c[0],y+h,2*z-c[2]],[0,1,0],top);
  }
}

function cup(g,x,y,z) {
  drum(g,x,y,z,.095,.013,0xbcb8b2,0xf5f2e9);
  drum(g,x,y+.013,z,.058,.084,0xf4f0e2,0xfdf6f0);
  drum(g,x,y+.097,z,.048,.002,0x4d3021,0x4d3021);
  g.box(x+.047,x+.088,y+.035,y+.081,z-.009,z+.009,0xf4f0e2);
}

export function coffeeTable(g) {
  for (const x of [-.54,.54]) {
    drum(g,x,0,0,.19,.025,0x1f2426,0x373c3d);
    drum(g,x,.024,0,.048,.349,0x313336,0x383a3c);
  }
  g.box(-.83,.83,.37,.398,-.36,.36,0x47372f)
    .box(-.83,.83,.398,.436,-.36,.36,0xcba376)
    .box(-.21,.17,.437,.462,-.17,.105,0xe6e1d3)
    .box(-.21,.17,.462,.467,-.17,.105,0x1a3039)
    .box(-.185,-.022,.467,.469,-.126,-.106,0x73cbbc);
  cup(g,-.53,.436,.06);
  cup(g,.56,.436,-.08);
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

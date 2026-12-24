const wood=0x9b5934, cream=0xf5ebd6, iron=0x3c3934, red=0xad1928;
function cafe(k,x,y,z,color) {
  const {box,rod,part,solid}=k;
  rod([x,y,z],[x,y+2.68,z],.05,wood);
  rod([x,y+.71,z],[x,y+.784,z],1.22,cream);
  rod([x,y,z],[x,y+.12,z],.48,iron);
  part('cone','flat',color,x,y+2.44,z,3.04,.69,3.04);
  for(let i=0;i<10;i++){
    const a=2*Math.PI*i/10,dx=Math.sin(a),dz=Math.cos(a);
    rod([x,y+2.73,z],[x+dx*1.52,y+2.09,z+dz*1.52],.024,cream);
    box(x+dx*1.445,y+2.024,z+dz*1.445,.934,.151,.02,color,'flat',[0,a,0]);
  }
  part('bulb','flat',cream,x,y+2.81,z,.112,.14,.112);
  solid(x-.55,x+.55,y,y+.82,z-.55,z+.55);
  for(const [a,b] of [[-.95,0],[.95,0],[0,.95],[0,-.95]]) {
    const u=x+a,v=z+b;
    for(const s of [-1,1]) for(const t of [-1,1])
      rod([u+s*.23,y,v+t*.23],[u+s*.19,y+.47,v+t*.19],.04,cream);
    box(u,y+.45,v,.51,.069,.51,cream);
    box(u+a*.25,y+.71,v+b*.25,a?.052:.5,.56,b?.052:.5,cream);
    box(u,y+.509,v,.445,.065,.445,color);
    solid(u-.235,u+.235,y,y+.89,v-.235,v+.235);
  }
}

// The little two-axle carriage standing on the grass in the 2013 gallery.
function carriage(k,x,z) {
  const {box,rod,solid}=k;
  for(const d of [-1.13,1.02]) {
    const r=d<0?.46:.675;
    rod([x+d,r-.05,z-.98],[x+d,r-.05,z+.98],.11,iron);
    for(const s of [-1,1]) {
      const centre=[x+d,r-.05,z+s*.91];
      const at=a=>[centre[0]+Math.cos(a)*r,centre[1]+Math.sin(a)*r,centre[2]];
      for(let i=0;i<20;i++) {
        const a=i*Math.PI/10;
        rod(at(a),at(a+Math.PI/10),.063,wood);
        if(i%2===0)rod(centre,at(a),.035,0xcc8639);
      }
    }
  }
  box(x,.74,z,2.96,.14,1.57,wood,'wood');
  for(let i=0;i<5;i++){
    for(const s of [-1,1])box(x,.88+i*.115,z+s*(.73+i*.035),2.95,.108,.072,0xb87837,'wood');
    box(x+1.44,.88+i*.116,z,.1,.11,1.5+i*.064,wood);
  }
  for(const u of [-.97,.64]) {
    box(x+u,1.31,z,.68,.13,1.46,0x522929);
    box(x+u+.33,1.52,z,.1,.54,1.45,0x673533);
  }
  for(const s of [-1,1])rod([x-1.42,.74,z+s*.52],[x-3.13,.14,z+s*.57],.082,wood);
  solid(x-1.55,x+1.72,-.06,1.71,z-.93,z+.93);
}

function planters(k) {
  const {part,rod,solid}=k;
  for(const [x,z,y] of [[-3.31,.61,0],[3.3,.61,0],[-6.2,-9.41,3.15],[-6.2,-5.65,3.15],[33.5,7.44,0],[36.47,7.44,0]]) {
    rod([x,y,z],[x,y+.48,z],.63,0x93492b);
    rod([x,y+.43,z],[x,y+.53,z],.724,0xbc7148);
    rod([x,y+.54,z],[x,y+1.02,z],.055,wood);
    for(let i=0;i<19;i++) {
      const a=i*2.4,r=.28*Math.sin(i),u=x+r*Math.sin(a),v=z+r*Math.cos(a);
      part('leaf','flat',i%3?0x356633:0x709047,u,y+.82+.3*Math.cos(i),v,.39,.45,.38);
      if(i%2===0)part('leaf','flat',red,u,y+.63,v,.117,.091,.119);
    }
    solid(x-.33,x+.33,y,y+1.2,z-.33,z+.33);
  }
}

export function terrace(k) {
  cafe(k,-7.62,3.15,-3.36,red);
  cafe(k,-7.62,3.15,.06,0xb82225);
  cafe(k,-7.62,3.15,2.88,red);
  cafe(k,19,-.032,13.18,cream);
  cafe(k,26.83,-.032,13.51,cream);
  carriage(k,10.98,15.77);
  planters(k);
}

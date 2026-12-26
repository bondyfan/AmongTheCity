import { clamp, ease, tau } from './studio.js';

// Synchronous, seeded grain and steam so a skip leaves no pending textures.
export function finishes(art) {
  let seed=127;
  function random() {
    seed=Math.imul(seed,1664525)+1013904223|0;
    return (seed>>>0)/4294967296;
  }
  const lattice=Float32Array.from({length:4096},random);
  function noise(x,y) {
    const i=Math.floor(x), j=Math.floor(y), f=x-i, g=y-j;
    const a=64*(j&63), b=64*((j+1)&63), l=i&63, r=(i+1)&63;
    return (lattice[a+l]*(1-f)+lattice[a+r]*f)*(1-g)+(lattice[b+l]*(1-f)+lattice[b+r]*f)*g;
  }
  function field(size,draw,repeat=false) {
    const pixels=new Uint8Array(size*size*4);
    for(let i=0;i<size*size;i++) {
      const v=draw((i%size)/size,(i>>Math.log2(size))/size);
      if(typeof v==='number') {
        pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=255*clamp(v);
        pixels[4*i+3]=255;
      } else {
        for(let j=0;j<4;j++) pixels[4*i+j]=255*clamp(v[j]??1);
      }
    }
    return art.texture(size,pixels,repeat);
  }
  const timber=field(128,(u,v)=>{
    const y=v+.016*Math.sin(u*tau+Math.sin(v*tau))+.003*Math.sin(6*u*tau);
    const grain=.52+.26*noise(4*u,64*y)+.19*noise(14*u,77*y)+random()*.068;
    return grain-.105*Math.cos(23*y*tau);
  },true);
  const vapor=field(128,(u,v)=>{
    const x=(u-.5)*2, y=(v-.5)*2, bend=x+.27*Math.sin(5*y+1.6*noise(4*u,5*v));
    const filaments=noise(13*bend+7,5*v)*.47+noise(4*bend,4*v)*.42+noise(22*u,22*v)*.11;
    const fade=(1-x*x)*(1-y*y);
    return [1,.934,.816,fade*fade*ease(filaments,.21,.78)*(.35+.65*Math.exp(-6*bend*bend))];
  });
  // Distorted paprika oil, with small islands of lighter fat.
  const oil=field(art.mobile ? 128 : 256,(u,v)=>{
    const bend=noise(12*u,12*v);
    const speck=noise(65*u+3*bend,64*v-4*bend);
    const grains=random()*.18;
    const swirl=noise(7*u+2*bend,6*v-bend)+.17*speck;
    const fat=ease(swirl,.63,.79);
    const foam=ease(speck,.76,.9);
    return [.43+.41*fat+grains+.24*foam,.32+.44*fat+grains+.53*foam,.29+.3*fat+grains+.48*foam];
  },true);
  return {handle:{map:timber, project:(uv,p)=>uv.push(p.y*2.9,(p.x+p.z*.64)*9)},vapor,oil};
}

// Original eight-bar instrumental loops. The room mixer spatialises this
// buffer exactly like a station, with no network or separate master volume.
export const tempos=[0,94,116,128];
export function instrumental(ctx,i) {
  const hz=24000, beat=60/tempos[i], n=Math.round(hz*32*beat);
  const buffer=ctx.createBuffer(2,n,hz);
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  const {sin,exp,PI}=Math,tau=2*PI;
  const urban=i===1,edm=i===3;
  let seed=53211;
  function noise(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  }
  function note(step,length,amp,voice,pan=0){
    const start=Math.round(step*beat*hz/4),N=Math.round(length*hz);
    for(let k=0;k<N;k++){
      const index=(start+k)%n;
      const a=amp*voice(k/hz)*Math.min(1,k/55,(N-k)/380);
      left[index]+=a*(1-pan);
      right[index]+=a*(1+pan);
    }
  }
  const tone=(step,key,duration,amp,pan,bright)=>{
    const freq=tau*55*2**(key/12);
    note(step,duration,amp,t=>{
      const phase=t*freq;
      return exp(-2.2*t/duration)*(sin(phase)+bright*(.43*sin(phase*2.009)+.25*sin(phase*3.012)+.15*sin(phase*4.99)));
    },pan);
  };
  const roots=urban?[0,0,-2,-5,0,3,-2,-5]:edm?[0,0,3,7,-4,-4,-2,3]:[0,-4,3,-2,0,-4,3,7];
  for(let b=0;b<8;b++){
    const offset=b*16,key=roots[b];
    for(let j=0;j<16;j++){
      const s=offset+j;
      if(urban?[0,6,9,14].includes(j):j%4===0) {
        note(s,.39,.45,t=>sin(tau*(49*t+2.18*(1-exp(-46*t))))*exp(-10*t));
      }
      if(j%8===4){
        for(let k=0;k<3;k++)note(s+k*.083,.17,.106,t=>noise()*exp(-22*t),.21*(k-1));
        note(s,.115,.103,t=>sin(tau*193*t)*exp(-25*t));
      }
      if(j%2===0||urban&&b%2&&j>=13){
        let last=0;
        note(s,j%4===2?.138:.057,j%4===2?.055:.031,t=>{
          const sample=noise(),x=sample-last;last=sample;
          return x*exp(-(j%4===2?27:69)*t);
        },j%4===2?.29:-.27);
      }
      if(urban?[0,6,9].includes(j):j%4===2)tone(s,key,beat*(urban?1.1:.48),.243,0,.49);
      if(edm && j%2===0 || !edm && [2,5,8,11,14].includes(j)){
        const index=(Math.floor(j/2)+(b===7?3:0))%8;
        const chord=[0,7,12,15,12,7,3,7][index];
        tone(s,key+24+chord,beat*(urban?1.7:.6),urban?.055:.079,j>7?.31:-.31,edm?1:.45);
        tone(s+3,key+24+chord,beat*.68,.023,j>7?-.51:.51,.33);
      }
    }
    for(const k of [0,7,key===3||key===-2?16:15]){
      tone(offset,key+12+k,beat*3.96,.053,k===0?-.44:.34,.39);
      tone(offset+8,key+12+k,beat*1.94,.035,k===0?.34:-.44,.65);
    }
  }
  return buffer;
}

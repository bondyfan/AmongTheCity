// Offline foley from existing non-musical game recordings. Run from the
// project root via atc-heavy. No downloads or synthesis service.
import { execFileSync } from 'node:child_process';

if(!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const rate=32000, path='public/assets/sounds/';
const raw=['-ac','1','-ar',String(rate),'-f','f32le'];
const convert=(args,input)=>execFileSync('ffmpeg',['-v','error','-threads','1','-filter_threads','1',...args],
  {input,maxBuffer:4*1024*1024});
function read(name,seconds,cut) {
  const b=convert(['-i',path+name+'.mp3','-t',String(seconds),'-af','highpass=f='+cut+',lowpass=f=11600',...raw,'-']);
  return new Float32Array(b.buffer,b.byteOffset,b.length/4);
}
const foliage=read('scapes/canopy',12,480);
const light=read('steps/soles',12,790), body=read('steps/soles',12,340);
let seed=815;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;

function make(name,duration,heavy) {
  const pcm=new Float32Array(Math.round(duration*rate));
  // Overlap tapered fragments at irregular intervals. Each fragment has
  // its own speed and energy, independent of the later in-game playback.
  function sweep(t,source,offset,span,speed,level) {
    const n=Math.floor(rate*span/speed);
    const start=Math.floor(t*rate), pos=offset*rate;
    let energy=0;
    for(let i=0;i<n;i++)energy+=source[Math.floor(pos+i*speed)]**2;
    const gain=level/Math.sqrt(.000004+energy/n);
    for(let i=0;i<n;i++){
      const x=pos+i*speed,k=Math.floor(x);
      const value=source[k]+(source[k+1]-source[k])*(x-k);
      const fade=Math.sin(Math.PI*i/n);
      pcm[(start+i)%pcm.length]+=gain*value*fade*fade;
    }
  }
  for(let t=0;t<duration;t+=.064+.092*random())
    sweep(t,foliage,6.6+3*random(),.27+.29*random(),.94+.56*random(),heavy?.18:.42);
  // Slots 0–6 contain brittle leaves, 21–27 are grass. Skip the heel
  // strikes and use only the scrape and release of the vegetation.
  for(let t=0;t<duration;t+=(heavy?.038:.017)*(.4+random()**2*2.7)){
    const slot=(heavy && random()<.58?21:0)+Math.floor(7*random());
    const start=.115+.068*random();
    sweep(t,heavy?body:light,slot*.42+start,.065+.067*random(),
      (heavy?.54:.81)+random()*.43,.24+.79*random()**2);
  }
  const rms=Math.sqrt(pcm.reduce((sum,v)=>sum+v*v,0)/pcm.length);
  if(!(rms>0))throw Error('Missing source samples');
  for(let i=0;i<pcm.length;i++)pcm[i]=.87*Math.tanh(.155*pcm[i]/rms);
  convert([...raw,'-i','-','-codec:a','libmp3lame','-b:a','96k','-y',path+name+'.mp3'],pcm);
}
make('crop-leaves',8.37,false);
make('crop-stems',7.23,true);

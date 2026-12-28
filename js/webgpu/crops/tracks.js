import { offroadWheels } from '../../offroad-contact.js';
import { slotKey } from './survey.js';

// 20 cm per sample, four samples in each GPU word. Only dirty 12 m blocks
// are uploaded. An empty plot never allocates tyre history on the CPU.
export const TRACK_WORDS=901;
export class Tracks {
  slots=[];
  dirty=new Set();
  previous=[];
  // Match cropTrack in the shader, including wraparound of old slots.
  at(x,z) {
    const a=Math.floor(x*5),b=Math.floor(z*5);
    const i=Math.floor(a/60),j=Math.floor(b/60);
    const t=this.slots[(i&15)+16*(j&15)];
    return t?.words[0]===slotKey(i,j)?t.bytes[(b-60*j)*60+a-60*i]/255:0;
  }

  mark(x,z,intensity=1) {
    const u=x*5-.5,v=z*5-.5;
    for(let b=Math.floor(v)-1;b<=v+1.65;b++)for(let a=Math.floor(u)-1;a<=u+1.65;a++){
      const amount=Math.round(255*intensity*Math.max(0,1-((u-a)**2+(v-b)**2)*.38));
      if(!amount) continue;
      const i=Math.floor(a/60),j=Math.floor(b/60),slot=(i&15)+16*(j&15);
      const key=slotKey(i,j);
      let t=this.slots[slot];
      if(!t){
        const words=new Uint32Array(TRACK_WORDS);
        this.slots[slot]=t={words,bytes:new Uint8Array(words.buffer,4),slot};
      }
      if(t.words[0]!==key){ t.words[0]=key; t.bytes.fill(0); }
      const k=(b-60*j)*60+a-60*i;
      if(amount>t.bytes[k]){t.bytes[k]=amount;this.dirty.add(t);}
    }
  }

  update(vehicle,read,upload) {
    if(this.last!==vehicle){this.last=vehicle;this.previous.length=0;}
    const wheels=vehicle&&!vehicle.air?offroadWheels(vehicle):[];
    this.previous.length=wheels.length;
    for(let k=0;k<wheels.length;k++){
      const w=wheels[k],prev=this.previous[k];
      if(!w.grounded||!read(w.x,w.z)){this.previous[k]=null;continue;}
      const d=prev?Math.hypot(w.x-prev.x,w.z-prev.z):0;
      if(prev && d<.05)continue;
      const count=d>0 && d<8 ? Math.ceil(d/.15):1;
      for(let j=0;j<count;j++){
        const f=j/count;
        this.mark(w.x+((prev?.x??w.x)-w.x)*f,w.z+((prev?.z??w.z)-w.z)*f);
      }
      this.previous[k]={x:w.x,z:w.z};
    }
    // The chassis parts the plants between the darker tyre marks.
    if(wheels.length===4 && this.dirty.size && read(vehicle.x,vehicle.z)){
      const dx=Math.cos(vehicle.heading),dz=-Math.sin(vehicle.heading);
      for(let k=-.6;k<=.61;k+=.2) this.mark(vehicle.x+k*dx,vehicle.z+k*dz,.56);
    }
    for(const t of this.dirty) upload(t.slot,t.words);
    this.dirty.clear();
  }

  reset(upload){
    for(const t of this.slots)if(t){t.words[0]=0;upload(t.slot,t.words.subarray(0,1));}
    this.previous.length=0;
  }
}

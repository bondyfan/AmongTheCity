export function summarize(deltas){
  const n=deltas.length;
  if(!n)return null;
  const ms=deltas.reduce((a,b)=>a+b,0);
  const p99=[...deltas].sort((a,b)=>a-b)[Math.ceil(.99*n)-1];
  return {frames:n,seconds:+(ms/1000).toFixed(2),fps:+(n*1000/ms).toFixed(1),low:+(1000/p99).toFixed(1)};
}

// Count only newly submitted game frames actually presented to the window.
// Slow frames are included, even on a severely overloaded laptop.
export class Meter{
  constructor(){this.reset();}
  reset(){
    this.start=this.previous=this.sampleAt=null;
    this.count=0;
    this.fps=null;
    this.deltas=[];
    this.left=0;
  }
  begin(){
    this.reset();
    this.left=30;
  }
  present(now){
    if(this.previous===null){
      this.start=this.previous=this.sampleAt=now;
      return;
    }
    const dt=now-this.previous;
    if(dt<=0)return;
    this.previous=now;
    this.count++;
    const interval=now-this.sampleAt;
    if(interval>=500){
      this.fps=Math.round(this.count*1000/interval);
      this.count=0;
      this.sampleAt=now;
    }
    if(!this.left)return;
    this.deltas.push(dt);
    this.left=Math.max(0,30-Math.floor((now-this.start)/1000));
    if(!this.left)return summarize(this.deltas);
  }
}

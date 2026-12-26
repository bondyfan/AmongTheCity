const between = (lo,hi) => lo+(hi-lo)*Math.random();
const pick = points => points[Math.floor(Math.random()*points.length)];
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const sat = k => Math.min(1,Math.max(0,k));

// Excerpts in seconds, separated by silence in the mono files. A calling
// frog can prompt a different voice from another part of the bank.
const croaks = [[0,.59],[.7,.68],[1.49,1],[2.6,.6],[3.31,.44]];
const trills = [[0,4.57],[4.72,3.35]];

export class PondVoices {
  constructor(t) {
    this.insect=t+between(2,5);
    this.call=t+between(1,3);
  }

  frog(ear,edge,t,dusk,gain) {
    const near=edge.filter(p=>distance(p,ear)>2 && distance(p,ear)<27);
    const answer=this.reply && pick(near.filter(p=>distance(p,this.previous)>7));
    const point=answer || pick(near);
    this.call=t+between(4.5,10)/(1+.65*dusk);
    this.reply=false;
    if (!point) return;
    const phrase=pick(croaks.filter(c=>c!==this.lastCroak));
    this.lastCroak=phrase;
    this.previous=point;
    if (!answer && Math.random()<.36+.36*dusk) {
      this.reply=true;
      this.call=t+phrase[1]+between(.23,1.3);
    }
    return {name:'pond-frog',point,gate:'frogs',range:39,ref:12,air:280,hz:12000,
      offset:phrase[0],span:phrase[1],fade:.015,rate:between(.82,1.04),
      gain:gain*between(.7,1.05)};
  }

  mix(ear,land,climate,hour,t,pond,lookup) {
    const {rain,flakes,bare,snow,spring,autumn,cloud}=climate;
    if (bare || flakes>.1 || snow>.1) return;
    const edge=pond?.sites?.edge;
    const dusk=sat(1-Math.abs(hour-20.5)/3)+sat(1-Math.abs(hour-5.5)/2);
    const warmth=(1-autumn)*(1-rain*.8);
    const sunny=sat(Math.min(hour-9,19-hour)/2)*warmth*(1-spring)*(1-cloud);
    const clearing=land.grass>.08 || (land.trees>.04 && land.trees<.88);
    ear.frogs=!!edge && warmth>.15;
    ear.rises=(!!edge || !!pond?.shot) && rain<=.64;
    ear.cicadas=sunny>.24 && (clearing || !!edge);
    ear.reeds=!!edge && !ear.insects && warmth>.38 && (hour>=17 || hour<=7);

    if (!ear.frogs) {
      this.reply=false;
      this.call=Math.max(this.call,t+1);
    } else lookup('pond-frog');
    if (ear.rises) lookup('fish-rise');
    if (ear.cicadas) lookup('cicada');
    if (ear.reeds) lookup('cricket');
    if (ear.rises && pond.rise) {
      const {strong,listener}=pond.rise;
      let point=pond.rise.point;
      // Only a directed jump is heard from the film camera. Preserve
      // the normal listener for footsteps, wildlife and all other beds.
      if (listener) point={x:ear.x+(point.x-listener.x),z:ear.z+(point.z-listener.z)};
      return {name:'fish-rise',point,gate:'rises',ref:14,range:32,air:200,hz:15000,
        offset:strong ? .875 : 0,span:strong ? 1.153 : .765,fade:.006,
        rate:between(.86,1.06),gain:strong ? 1.48 : .66};
    }
    if (ear.frogs && t>=this.call)
      return this.frog(ear,edge,t,dusk,Math.sqrt(warmth)*(.81+.29*dusk));
    if (!ear.cicadas && !ear.reeds) {
      this.insect=Math.max(this.insect,t+2);
    } else if (t>=this.insect) {
      this.insect=t+between(7,15);
      const points=ear.reeds ? edge : [...land.wood,...land.field,...(edge??[])];
      const point=pick(points.filter(p=>distance(p,ear)>3 && distance(p,ear)<18));
      if (!point) return;
      if (ear.reeds) return {name:'cricket',gate:'reeds',point,range:32,hz:12800,
        gain:4.6*warmth,rate:between(.83,1.08),offset:between(.6,2),span:between(2,4),fade:.42};
      const phrase=this.lastTrill===trills[1] ? trills[0] : trills[1];
      this.lastTrill=phrase;
      return {name:'cicada',point,gate:'cicadas',range:34,ref:13,hz:15500,air:260,
        offset:phrase[0],span:phrase[1],fade:.3,rate:between(.84,1.08),gain:1.13*sunny};
    }
  }
}

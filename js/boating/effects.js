import * as T from 'three';
import { audioGraph } from '../audio.js';
import { clamp } from './motion.js';

// Reuse the game's mixer, including its volume and mute controls.
class WaterSound {
  splash(k) {
    const graph=audioGraph();
    if (!graph) return;
    const {ctx,dry}=graph;
    if (!this.noise) {
      this.noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const samples=this.noise.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
    }
    const t=ctx.currentTime, src=ctx.createBufferSource(), gain=ctx.createGain(), lp=ctx.createBiquadFilter();
    src.buffer=this.noise;
    lp.frequency.setValueAtTime(1900+1600*Math.random(),t);
    lp.frequency.exponentialRampToValueAtTime(280,t+.15+.33*k);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.exponentialRampToValueAtTime(.18*k,t+.022);
    gain.gain.exponentialRampToValueAtTime(.001,t+.18+.56*k);
    src.connect(lp).connect(gain).connect(dry);
    src.start(t); src.stop(t+.21+.56*k);
  }

  engine(b) {
    const graph=audioGraph();
    if(!b || !graph) {
      if(this.motor) {
        const {ctx,gain,oscs}=this.motor;
        gain.gain.setTargetAtTime(0,ctx.currentTime,.04);
        for(const n of oscs) n.stop(ctx.currentTime+.3);
        this.motor=null;
      }
      return;
    }
    const {ctx,dry}=graph, t=ctx.currentTime;
    if(!this.motor) {
      const gain=ctx.createGain(), lp=ctx.createBiquadFilter();
      gain.gain.value=0;
      const oscs=[1,1.51,2.008].map(()=>{
        const n=ctx.createOscillator();
        n.type='triangle'; n.connect(lp); n.start();
        return n;
      });
      lp.connect(gain).connect(dry);
      this.motor={ctx,gain,oscs,lp};
    }
    const k=clamp(Math.abs(b.speed)/b.type.speed,0,1);
    const {oscs,gain,lp}=this.motor;
    const rpm=(b.type.id==='cabin'?31:49)+k*(b.type.id==='cabin'?56:93)+Math.sin(t*7)*.75;
    for(let i=0;i<3;i++) oscs[i].frequency.setTargetAtTime(rpm*[1,1.51,2.008][i],t,.11);
    lp.frequency.setTargetAtTime(210+580*k,t,.14);
    gain.gain.setTargetAtTime(.028+.044*k,t,.13);
  }
}

// Ballistic spray uses one bounded batch. Ripples and the V-shaped wake
// are resolved in both water shaders and inherit their day/night lighting.
export class Splashes {
  constructor(scene,world,sea) {
    this.scene=scene;
    this.materials=[world.mats.water,sea?.mesh.material].filter(Boolean);
    this.sound=new WaterSound();
    this.drops=[];
    this.age=9;
    this.contacts=[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)];
  }

  burst(x,y,z,k,impact=false) {
    if(!this.mesh) {
      const geo=new T.OctahedronGeometry(1);
      const mat=new T.MeshLambertMaterial({color:0xc2e1e3,transparent:true,opacity:.77,depthWrite:false});
      this.mesh=new T.InstancedMesh(geo,mat,240);
      this.mesh.frustumCulled=false; this.mesh.count=0;
      this.mesh.name='water-spray';
      this.scene.add(this.mesh);
      this.tmp=new T.Object3D();
    }
    if(impact) {
      this.age=0; this.hit={x,z,k};
      this.sound.splash(k);
    }
    const count=Math.ceil(k*(impact?95:13));
    for(let i=0;i<count && this.drops.length<240;i++) {
      const a=6.283*Math.random(), r=k*(.24+Math.random()*.95), v=1+Math.random()*3;
      this.drops.push({x,y,z,dx:Math.sin(a),dz:Math.cos(a),r,v,vy:1+(2+3.1*Math.random())*k,
        size:(.018+Math.random()*.047)*Math.sqrt(k), t:0});
    }
  }

  update(dt,b,ai,swim,p,night) {
    this.age+=dt;
    this.sound.engine(b);
    for(let j=0;j<2;j++) {
      const a=j?ai:b, v=this.contacts[j];
      if(a) {
        const k=clamp(Math.abs(a.speed)/11,0,1);
        v.set(a.x,a.z,a.heading+(a.speed<0?Math.PI:0),k);
        a.spray=(a.spray??0)-dt;
        if(k>.21 && a.spray<=0) {
          a.spray=.055;
          const sign=Math.random()<.5?-1:1, side=sign*a.type.beam*.43;
          this.burst(a.x+Math.cos(a.heading)*side,a.y,a.z-Math.sin(a.heading)*side,.38*k);
          if(!j && (a.wash=(a.wash??0)-.055)<=0) { this.sound.splash(.23*k); a.wash=.16; }
        }
      } else if(!j && swim) v.set(p.pos.x,p.pos.z,p.heading,-.24-.48*swim.effort);
      else v.w=Math.abs(v.w)<.01 ? 0 : v.w*Math.exp(-dt*3);
    }
    for(const mat of this.materials) {
      const u=mat.uniforms;
      u.uContact.value.copy(this.contacts[0]);
      u.uPassing.value.copy(this.contacts[1]);
      if(this.age<2.4) u.uImpact.value.set(this.hit.x,this.hit.z,this.age,this.hit.k);
      else u.uImpact.value.w=0;
    }
    if(!this.mesh) return;
    let n=0;
    for(const d of this.drops) {
      d.t+=dt;
      const h=d.t*(d.vy-5.8*d.t);
      if(h<-.02) continue;
      const r=d.r+d.v*d.t,k=d.size/(1+1.6*d.t);
      this.tmp.position.set(d.x+d.dx*r,d.y+h,d.z+d.dz*r);
      this.tmp.scale.set(k,k*1.52,k);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(n,this.tmp.matrix);
      this.drops[n++]=d;
    }
    this.mesh.visible=n>0;
    this.mesh.count=n;
    this.mesh.material.opacity=.78-.27*night;
    if(n) this.mesh.instanceMatrix.needsUpdate=true;
    this.drops.length=n;
  }
}

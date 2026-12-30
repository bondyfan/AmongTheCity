import * as T from 'three';
import { audioGraph } from '../audio.js';
import { Wake } from '../water/wake.js';
import { LocalDetail } from '../water/detail.js';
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
    this.detail=new LocalDetail(world);
    this.materials=[world.mats.water,sea?.mesh.material].filter(Boolean);
    this.sound=new WaterSound();
    this.drops=[];
    this.age=9;
    this.contacts=[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)];
  }

  ensureMesh() {
    if(!this.mesh) {
      const geo=new T.OctahedronGeometry(1);
      const mat=new T.MeshLambertMaterial({color:0xc2e1e3,transparent:true,opacity:.77,depthWrite:false});
      this.mesh=new T.InstancedMesh(geo,mat,800);
      this.mesh.frustumCulled=false; this.mesh.count=0;
      this.mesh.name='water-spray';
      this.scene.add(this.mesh);
      this.tmp=new T.Object3D();
    }
  }

  burst(x,y,z,k,impact=false,audible=true) {
    this.ensureMesh();
    if(impact) {
      this.age=0; this.hit={x,z,k};
      if(audible) this.sound.splash(k);
    }
    const count=Math.ceil(k*(impact?95:13));
    for(let i=0;i<count && this.drops.length<800;i++) {
      const a=6.283*Math.random(), r=k*(.24+Math.random()*.95), v=1+Math.random()*3;
      this.drops.push({x,y,z,dx:Math.sin(a),dz:Math.cos(a),r,v,vy:1+(2+3.1*Math.random())*k,
        size:(.018+Math.random()*.047)*Math.sqrt(k), t:0});
    }
  }

  // Emit continuously along the hull path, including the distance covered
  // between frames. Droplets leave with only part of the hull velocity.
  spray(b,k,dt,traffic) {
    if(k<.2)return;
    this.ensureMesh();
    const s=Math.sin(b.heading),c=Math.cos(b.heading),v=b.speed,side=Math.sign(v);
    const rate=(traffic?230:1230)*k*k;
    b.mist=(b.mist??0)+dt*rate;
    const count=Math.floor(b.mist);
    b.mist-=count;
    for(let i=0;i<count && this.drops.length<800;i++) {
      const wake=Math.random()<.30, sign=Math.random()<.5?-1:1;
      const back=wake?side*b.type.len*.52:side*b.type.len*(Math.random()*.29-.22);
      const width=wake?(Math.random()-.5)*.84:b.type.beam*(.44+Math.random()*.09)*sign;
      const age=dt*(i+.5)/count;
      const f=v*(wake?-.14:.48+.34*Math.random());
      const out=sign*(wake ? .26 : 1.04)*(1+Math.random()*2.9)*k;
      const vy=(.5+Math.random()**1.65*(wake?2.16:3.26))*k;
      const r=back+age*v;
      this.drops.push({x:b.x+s*r+c*width,z:b.z+c*r-s*width,
        y:b.y-b.heave-back*(b.grade??0)+(wake ? .015 : .086),dx:-s*f+c*out,dz:-c*f-s*out,r:0,v:1,vy,
        size:(.006+.024*Math.random()**2)*k,t:age-dt,jet:true});
    }
  }

  water(dt,b) {
    if(!this.wake && (!b || Math.abs(b.speed)<=.3))return;
    if(!this.wake) {
      this.wake=new Wake();
      const {map,size}=this.wake;
      this.field=new T.DataTexture(map,size,size);
      this.field.minFilter=this.field.magFilter=T.LinearFilter;
    }
    const a=this.wake;
    const active=a.update(dt,b),width=a.width;
    const focusX=a.x+width*.5,focusZ=a.z+width*.5;
    const detailed=active && typeof a.boat?.w!=='symbol' && this.materials[0].uniforms.uQuality.value>0;
    this.detail.update(detailed?focusX:null,focusZ);
    if(active)this.field.needsUpdate=true;
    for(const mat of this.materials) {
      const u=mat.uniforms;
      u.uWake.value=active?this.field:null;
      u.uWakeBox.value.set(focusX,focusZ,active?1/width:0,detailed?clamp(Math.min(a.time,3.6-a.idle)*2,0,1):0);
    }
    if(!active) {
      this.field.dispose();
      this.field=this.wake=null;
    }
  }

  update(dt,b,ai,swim,p,night) {
    this.age+=dt;
    this.water(dt,b);
    this.sound.engine(b);
    for(let j=0;j<2;j++) {
      const a=j?ai:b, v=this.contacts[j];
      if(a) {
        const k=clamp(Math.abs(a.speed)/11,0,1);
        v.set(a.x,a.z,a.heading+(a.speed<0?Math.PI:0),k);
        this.spray(a,k,dt,j);
        if(!j && k>.21 && (a.wash=(a.wash??0)-dt)<=0) {
          this.sound.splash(.23*k);a.wash=.16;
        }
      } else if(!j && swim && !swim.fall && !swim.climb)
        v.set(p.pos.x,p.pos.z,p.heading,-(.24+.48*swim.effort)*(.28+.72*swim.blend));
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
      const h=d.t*(d.vy-4.905*d.t);
      if(h<-.02) continue;
      const r=d.r+d.v*d.t,k=d.size/(1+1.6*d.t);
      this.tmp.position.set(d.x+d.dx*r,d.y+h,d.z+d.dz*r);
      if(d.jet) {
        this.tmp.rotation.set(Math.atan2(d.dz,d.vy-9.81*d.t),0,-Math.atan2(d.dx,Math.hypot(d.vy-9.81*d.t,d.dz)),'XYZ');
      } else this.tmp.rotation.set(0,0,0);
      this.tmp.scale.set(k,k*(d.jet?2.16:1.52),k);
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

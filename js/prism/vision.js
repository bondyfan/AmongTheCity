import * as THREE from 'three';
import { DURATION, strength, LEVELS } from './inventory.js';
import { VisionMaterials } from './materials.js';
import { shards } from './skies.js';
import { Colossus } from './colossus.js';

function setPole(camera,pole,height) {
  camera.getWorldDirection(pole);
  const yaw=Math.atan2(pole.x,pole.z);
  pole.set(Math.sin(yaw),height,Math.cos(yaw)).normalize();
}

export class Vision {
  constructor(pocket,world) {
    this.world=world;
    this.pocket=pocket;
    this.soft=matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  init(player,scene,camera) {
    const {x,z}=player.pos;
    const origin=new THREE.Vector3(Math.round(x/128)*128,player.y,Math.round(z/128)*128);
    const level=this.pocket.level;
    const pole=new THREE.Vector3();
    setPole(camera,pole,level===3 ? .34 : .24);
    this.uniforms={t:{value:0}, power:{value:0}, origin:{value:origin},tier:{value:level},pole:{value:pole}};
    if(level>1) this.shards=shards(scene,level,Math.random());
    this.materials=new VisionMaterials(this.uniforms);
    this.badge=document.createElement('div');
    this.badge.style.cssText='position:fixed;bottom:8%;left:50%;transform:translateX(-50%);z-index:11;background:#150d27db;color:#fff4fc;border:1px solid #fe83da88;border-radius:20px;padding:7px 15px;font:600 13px system-ui;pointer-events:none;white-space:nowrap';
    document.body.appendChild(this.badge);
  }
  release() {
    if(!this.materials) return;
    this.giant?.dispose();
    this.shards?.dispose();
    this.shards=this.giant=null;
    this.badge.remove();
    this.materials.dispose();
    this.materials=this.uniforms=this.badge=null;
  }
  toggle() {
    if(!this.pocket.active) return;
    this.soft=!this.soft;
    this.onChange?.();
  }
  end() {
    const active=this.pocket.active;
    this.pocket.end();
    this.release();
    if(active) this.onChange?.();
  }
  begin(renderer,scene,camera,player) {
    if(!this.pocket.active) { this.release(); return; }
    const age=performance.now()/1000-this.pocket.started;
    if(age>=DURATION) return this.end();
    if(!this.materials) this.init(player,scene,camera);
    const label='✧ '+LEVELS[this.pocket.level-1]+'  ·  '+Math.ceil(DURATION-age)+' s   ·   9 '+(this.soft?'zesílit':'ztlumit')+'   ·   0 ukončit';
    if(this.badge.textContent!==label) this.badge.textContent=label;
    const u=this.uniforms;
    u.t.value=age;
    u.power.value=strength(age)*(this.soft ? .28 : 1);
    this.shards?.step(player,age,u.power.value,this.soft);
    if(this.pocket.level===3) {
      // Reorient only when hidden between appearances. The player can walk
      // around a stationary giant or turn away without dragging it along.
      const act=Math.floor(age/30), t=age%30;
      const opacity=THREE.MathUtils.smoothstep(t,1,6)*(1-THREE.MathUtils.smoothstep(t,25,29));
      if(this.giant && this.giant.act!==act) {
        this.giant.dispose();
        this.giant=null;
      }
      if(!this.giant && opacity>0) {
        setPole(camera,u.pole.value,.43+.14*act);
        this.giant=new Colossus(scene,this.world,player,u.pole.value,act);
      }
      if(this.giant) {
        this.giant.frame.visible=opacity>0;
        this.giant.step(t,opacity*u.power.value,this.soft,player);
      }
    }
    this.materials.begin(renderer,scene,camera);
  }
  finish() {
    this.materials?.finish();
  }
}

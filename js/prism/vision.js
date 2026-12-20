import * as THREE from 'three';
import { DURATION, strength } from './inventory.js';
import { VisionMaterials } from './materials.js';

export class Vision {
  constructor(pocket) {
    this.pocket=pocket;
    this.soft=matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  init(player) {
    const {x,z}=player.pos;
    const origin=new THREE.Vector3(Math.round(x/128)*128,player.y,Math.round(z/128)*128);
    this.uniforms={t:{value:0}, power:{value:0}, origin:{value:origin}};
    this.materials=new VisionMaterials(this.uniforms);
    this.badge=document.createElement('div');
    this.badge.style.cssText='position:fixed;bottom:8%;left:50%;transform:translateX(-50%);z-index:11;background:#150d27db;color:#fff4fc;border:1px solid #fe83da88;border-radius:20px;padding:7px 15px;font:600 13px system-ui;pointer-events:none;white-space:nowrap';
    document.body.appendChild(this.badge);
  }
  release() {
    if(!this.materials) return;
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
    if(!this.materials) this.init(player);
    const label='✧ LSD  ·  '+Math.ceil(DURATION-age)+' s   ·   9 '+(this.soft?'zesílit':'ztlumit')+'   ·   0 ukončit';
    if(this.badge.textContent!==label) this.badge.textContent=label;
    const u=this.uniforms;
    u.t.value=age;
    u.power.value=strength(age)*(this.soft ? .28 : 1);
    this.materials.begin(renderer,scene,camera);
  }
  finish() {
    this.materials?.finish();
  }
}

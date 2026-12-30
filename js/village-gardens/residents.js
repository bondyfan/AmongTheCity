import { Group, Matrix4, SkinnedMesh, Sphere, Vector3 } from 'three';
import { avatar, releaseHi, retainHi } from '../characters/avatars.js';
import { trimHG } from '../characters/hg-hair.js';
import { climate } from '../climate.js';
import { tod, worldT } from '../worldclock.js';
import { gardenRig } from './pose.js';
import { kerchief } from './kerchief.js';
import { tuckedShirt, wrapSkirt } from './skirt.js';
import { implement, looseEarth, vegetableBed } from './implements.js';
import { cultivate, stroll } from './motion.js';

const cast=['hg_jana','hg_alena','hg_daniela'];

function disposeProp(o) {
  o.geometry.dispose();
  o.material.map?.dispose();
  o.material.dispose();
}

export class Gardener {
  constructor(av,kind,height) {
    this.av=av;
    this.height=height;
    this.kind=kind;
    this.figure=new Group();
    this.rig=gardenRig(av,kind);
    this.length=[.824,1.115,1.16][kind];
    this.tool=implement(kind,this.length);
    if (kind) {
      this.earth=looseEarth(kind);
      this.figure.add(this.earth);
    }
    this.hat=kerchief(kind);
    const mesh=this.mesh=new SkinnedMesh(av.geometry,av.material);
    mesh.bindMode='detached';
    mesh.bind(this.rig.skeleton,new Matrix4());
    mesh.boundingSphere=new Sphere(new Vector3(0,.82,0),1.25);
    mesh.userData.shNear=true;
    mesh.castShadow=true;
    mesh.renderOrder=1;
    mesh.hgCut=kind ? trimHG : tuckedShirt;
    this.figure.add(mesh,this.hat,this.tool);
    if (!kind) {
      this.skirt=wrapSkirt(mesh,av.rig);
      this.figure.add(this.skirt);
    }
  }

  update(time,distance2) {
    const {av,mesh}=this;
    if (distance2>18*18 && time>=this.last && time-this.last<.08) return;
    this.last=time;
    const sharp=!!av.selectDetail && distance2<(this.sharp ? 14*14 : 10*10);
    if (sharp!==!!this.sharp) {
      this.sharp=sharp;
      if (sharp) retainHi(av);
      else releaseHi(av);
    }
    mesh.geometry=sharp ? av.selectDetail(distance2,mesh.geometry) : av.selectStreet?.(distance2) ?? av.geometry;
    if (this.kind) cultivate(this,time);
    else stroll(this,time);
    this.rig.finish(this.hat);
  }

  dispose() {
    this.figure.removeFromParent();
    this.hat.traverse(disposeProp);
    disposeProp(this.tool);
    if (this.skirt) disposeProp(this.skirt);
    if (this.earth) disposeProp(this.earth);
    this.rig.skeleton.dispose();
    if (this.sharp) releaseHi(this.av);
  }
}

function plant(stream,site) {
  const {x,y,z,nx,nz}=site;
  const group=new Group();
  group.position.set(x,y,z);
  group.rotation.y=Math.atan2(nx,nz);
  const height=(u,v)=>stream.world.terrain.heightAt(x+nz*u+nx*v,z-nx*u+nz*v)-y;
  const bed=vegetableBed(site,height);
  group.add(bed);
  stream.world.scene.add(group);
  // Keep grass blades off both the rows and the worn strip where
  // the gardener works. As for access paths this only masks the turf.
  const back=site.kind ? .87 : 1.15;
  const [a,b,c,d]=[[-1.09,-1.03],[1.09,-1.03],[1.09,back],[-1.09,back]]
    .map(([u,v])=>[x+nz*u+nx*v,height(u,v)+y,z-nx*u+nz*v]);
  const first=stream.contacts.triangle(a,b,c), last=stream.contacts.triangle(a,c,d);
  stream.revision++;
  return {site,group,height,dispose() {
    this.person?.dispose();
    group.removeFromParent();
    disposeProp(bed);
    first();
    last();
    stream.revision++;
  }};
}

// Keep the bed through the night. Only one copy of each neighbour may
// be in view, even when two adjacent houses drew the same occupation.
export class VillageGardens {
  sites=new Set();
  plots=new Map();
  closest=[null,null,null];

  drop(site) {
    this.sites.delete(site);
    this.clearBed(site);
  }

  clearBed(site) {
    const plot=this.plots.get(site);
    if (!plot) return;
    plot.dispose();
    this.plots.delete(site);
    if (this.closest[site.kind]===plot) this.closest[site.kind]=null;
  }

  update(stream,focus) {
    if (!this.sites.size) return;
    if (!(climate.cropDay>=152 && climate.cropDay<=243) || climate.bare || climate.snow>.01) {
      for (const site of this.plots.keys()) this.clearBed(site);
      return;
    }
    const hour=tod()*24;
    const active=hour>=7 && hour<20 && climate.rain<.18;
    this.closest.fill(null);
    for (const site of this.sites) {
      const {x,z,kind}=site;
      let plot=this.plots.get(site);
      if (!plot) {
        plot=plant(stream,site);
        this.plots.set(site,plot);
      }
      if (!active || !focus) continue;
      const d=(focus.x-x)**2+(focus.z-z)**2;
      if (d>(plot.person ? 52*52 : 45*45)) continue;
      plot.distance2=d;
      plot.rank=d*(plot.person ? .68 : 1);
      if (!this.closest[kind] || plot.rank<this.closest[kind].rank) this.closest[kind]=plot;
    }
    for (const plot of this.plots.values()) {
      const {kind,seed}=plot.site;
      if (this.closest[kind]!==plot) {
        plot.person?.dispose();
        plot.person=null;
        continue;
      }
      if (!plot.person) {
        const av=avatar(cast[kind]);
        if (!av) continue;
        plot.person=new Gardener(av,kind,plot.height);
        plot.group.add(plot.person.figure);
      }
      plot.person.update(worldT()+(seed%21000)*.001,plot.distance2);
    }
  }
}

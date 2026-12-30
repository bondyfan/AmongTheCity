import * as T from 'three';
import { furniture } from '../mcdonalds/materials.js';

// One indexed batch for rolls, loaves and the top layer in the crates.
// The same low-poly surface takes an oval cross section or curved ends.
export function foodBatch(site,layout,group,lighting) {
  const {r}=layout.room;
  const surface=new T.SphereGeometry(1,7,4);
  const template=surface.attributes.position;
  const pos=[],rgb=[],idx=[],color=new T.Color();
  function piece(b,y,a,w,h,d,hex,angle,bend=0) {
    const base=pos.length/3,cos=Math.cos(angle),sin=Math.sin(angle);
    color.setHex(hex);
    for(let i=0;i<template.count;i++) {
      const u=template.getX(i),v=template.getZ(i),t=template.getY(i);
      const x=u*w,z=v*d+bend*u*u;
      pos.push(r.u0+b+x*cos+z*sin,site.floor+.03+y+t*h,r.v1-a+z*cos-x*sin);
      const light=.84+.26*t+.075*v;
      rgb.push(color.r*light,color.g*light,color.b*light);
    }
    for(const i of surface.index.array) idx.push(base+i);
  }
  function finish() {
    surface.dispose();
    if(!idx.length) return ()=>{};
    const geo=new T.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geo.setAttribute('finish',new T.BufferAttribute(new Float32Array(pos.length/3),1));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,furniture(lighting.uniforms));
    mesh.name='Lidl • pečivo a ovoce';
    group.add(mesh);
    return ()=>{mesh.removeFromParent();geo.dispose();mesh.material.dispose();};
  }
  return {piece,finish};
}

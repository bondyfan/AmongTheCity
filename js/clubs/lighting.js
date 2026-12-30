import * as T from 'three';
import { bindField,indoorMaterial } from '../indoor-light/core.js';
import { indoorProfile,indoorProfiles } from '../indoor-light/profiles.js';
import { roomField,contact,pool } from '../indoor-light/field.js';
import { attachShow } from './hall-show.js';
import { hallLight } from './hall-light.js';
import { DUPLEX, STAIR } from './plan.js';
import { palette } from './palette.js';

export function clubMaterial(mat,p,plan,clock,root=mat) {
  const field=roomField(-p.width,-1,p.width,p.end);
  for(const b of plan?.blocks??[]) {
    if(b.y>.1 || b.kind==='stairs')continue;
    contact(field.paint,{u:b.u,v:b.v,w:b.w/2,d:b.d/2},0,b.h>1.8);
  }
  for(const b of plan?.bars??[]) {
    for(let i=-2;i<=2;i++)pool(field.paint,{u:b.u,v:b.v+i*.99,w:.12,d:.13});
    pool(field.paint,{u:b.u+b.sign*1.35,v:b.v,w:.2,d:b.d/2,power:.65});
  }
  for(const b of plan?.seats??[])pool(field.paint,{u:b.u-1.18*b.sign,v:b.v,w:.08,d:.1,power:.52});
  for(const lamp of plan?.lamps??[])pool(field.paint,lamp);
  const {left,right}=palette(p);
  const uniforms={
    ...bindField(field),clubTime:clock,
    clubPlan:{value:new T.Vector4(p.width,p.gate,p.stage,p.drop)},
    clubStairs:{value:new T.Vector2(STAIR.start,STAIR.end)},
    clubLeft:{value:new T.Vector3(...left)},clubRight:{value:new T.Vector3(...right)}
  };
  const show=!!plan?.floor||!!plan?.sharedStage;
  if(show)attachShow(root,mat,p,uniforms);
  const profile=p.local===DUPLEX.local && (plan?.i===1 || plan?.i===4) ? 'dx-upper' : show?'club-stage':'club';
  if(profile==='club-stage' && root!==mat)indoorProfile(root,'dance-person',uniforms);
  mat.addEventListener('dispose',()=>{
    uniforms.indoorAtlas.value.dispose();
    if(indoorProfiles.get(root)?.uniforms===uniforms)indoorProfiles.delete(root);
  });
  return indoorMaterial(mat,profile,uniforms,shader=>{
    const varying='varying vec3 clubP,clubN; varying float finish;\n';
    shader.vertexShader=varying+'attribute float surface;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n clubP=position; clubN=normal; finish=surface;');
    shader.fragmentShader=varying+'uniform vec2 clubTime;\n'+shader.fragmentShader;
    hallLight(shader,show);
  });
}

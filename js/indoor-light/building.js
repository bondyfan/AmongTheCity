import * as T from 'three';
import { polygonArea } from '../geo.js';
import { INTERIOR } from '../config.js';
import { indoorNight,indoorMaterial,roomMaterial,bindField } from './core.js';
import { roomField,contact,daylight } from './field.js';
import { retailGLSL,retailProfile } from './retail.js';

// Apartments, industrial buildings and places of worship keep their own
// finishes. New public premises inherit the light rig without a city list.
const separate=new Set(['house','flats','church','garage','industrial','parking']);
const surface={floor:1,ceil:2,wall:3,lin:3,prop:4,rail:4,stair:4};
const varying='varying vec3 roomPoint,roomRay; varying float roomFace;\n';
const fragment=/* glsl */`
  uniform sampler2D indoorAtlas;
  uniform vec4 roomSize;
  uniform float roomNight;
  uniform vec3 roomAtrium; // half width, half depth, roof soffit

  vec3 roomSurface(vec3 original,vec3 albedo) {
    vec2 p=roomPoint.xz;
    float level=clamp(floor((roomPoint.y+.04)/roomSize.z),0.,roomSize.w-1.);
    float lift=level<.5?${INTERIOR.groundLift}:0.;
    float h=roomPoint.y-level*roomSize.z-lift;
    vec2 uv=clamp(.5+.5*p/roomSize.xy,0.,1.);
    float row=.5*roomSize.w/float(textureSize(indoorAtlas,0).y);
    uv.y=(level+clamp(uv.y,row,1.-row))/roomSize.w;
    vec4 field=texture2D(indoorAtlas,uv);
    float day=1.-roomNight;
    float edge=field.r;
    float gain=indoorDim(roomNight);
    vec2 gridPoint=p-vec2(0.,roomSize.y);
    vec2 gap=roomAtrium.xy-abs(p);
    float rim=min(gap.x,gap.y);
    // Open galleries have no intervening slab. Fit recessed light panels
    // under the roof, with a warm continuous strip around the reveal.
    if(roomFace>5.5) {
      if(rim<-.5)return original;
      vec2 cell=abs(mod(p,vec2(4.4,3.8))-vec2(2.2,1.9));
      float rib=min(cell.x,cell.y);
      float trim=1.-smoothstep(.046,.10+fwidth(rib),rib);
      float cove=exp(-abs(rim-.6)*3.);
      vec3 panel=mix(lampTint*.52,vec3(.94,.97,1.)*1.35,day);
      return gain*(mix(panel,vec3(.13,.12,.10),trim)+1.62*lampTint*cove);
    }
    if(roomFace<1.5) {
      // The top of each slab is a floor. Its underside lights the storey below.
      vec4 bounds=vec4(-roomSize.x,roomSize.x,roomSize.z-lift-${INTERIOR.slabT},2.*roomSize.y);
      vec3 ray=normalize(roomRay);
      vec3 stone=stoneFloor(gridPoint,day,0.,ray,bounds,field);
      if(level<.5 && rim>0.) {
        vec2 arrival=indoorReflection(p,ray.xz,-ray.y,roomAtrium.z-lift);
        vec2 opening=roomAtrium.xy-abs(arrival);
        float sky=smoothstep(-1.,1.,min(opening.x,opening.y));
        vec3 atrium=stoneTint*lampTint*(.55+.33*day)+sky*lampTint*(.09+.085*day);
        stone=mix(stone,atrium*indoorContact(field),.59*smoothstep(0.,2.,rim));
      }
      return gain*stone;
    }
    if(roomFace<2.5) return gain*litCeiling(gridPoint,day,edge);
    vec3 bounced=albedo*indoorBounce(lampTint,vec4(edge,.48*indoorPool(gridPoint),field.b,0.),day);
    if(roomFace<3.5) bounced=mix(bounced,litWall(gridPoint,day,edge,h),.55);
    if(roomFace>4.5) return gain*litWall(gridPoint,day,edge,h)+.09*original;
    return gain*bounced*(1.-.41*edge*exp(-2.*max(h,0.)))+.18*original;
  }
`;

// One extra byte per instance. The exterior, roof and signage share the
// existing draw calls and must never receive the indoor finish.
export function buildingLighting(set,plan) {
  const mesh=set._solid??set._shell;
  if(!mesh || separate.has(plan.use) || !plan.storeys || !plan.fr)return null;
  const {fr,sH,storeys,y0}=plan;
  const atrium=storeys>1 && plan.floors[0].rooms.find(r=>r.kind==='atrium');
  const field=roomField(-fr.hu,-fr.hv,fr.hu,fr.hv,storeys,2);
  const uniforms={
    ...retailProfile(plan.use),...bindField(field),roomNight:indoorNight,
    roomFrame:{value:new T.Vector4(fr.cx,fr.cz,fr.ux,fr.uz)},
    roomSize:{value:new T.Vector4(fr.hu,fr.hv,sH,storeys)},
    roomBase:{value:y0},
    inward:{value:polygonArea(plan.ring)>0?1:-1},
    roomAtrium:{value:atrium?new T.Vector3(atrium.u1,atrium.v1,plan.top-y0-INTERIOR.slabT):new T.Vector3()}
  };
  if(mesh===set._solid)mesh.geometry=mesh.geometry.clone();
  const mask=new T.InstancedBufferAttribute(new Uint8Array(mesh.count),1);
  mask.setUsage(T.DynamicDrawUsage);
  mesh.geometry.setAttribute('aRoom',mask);
  const mat=roomMaterial(mesh.material);
  mesh.material=indoorMaterial(mat,'building',uniforms,shader=>{
    shader.vertexShader=varying+`
      attribute float aRoom;
      uniform vec4 roomFrame;
      uniform float roomBase,inward;
      vec3 roomCoords(vec3 p) {
        return vec3(dot(p.xz,roomFrame.zw),p.y,dot(p.xz,vec2(roomFrame.w,-roomFrame.z)));
      }
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 wp=(instanceMatrix*vec4(position,1.)).xyz;
      roomPoint=roomCoords(wp-vec3(roomFrame.x,roomBase,roomFrame.y));
      roomRay=roomCoords(wp-cameraPosition);
      roomFace=aRoom;
      if(aRoom==1.) {
        if(normal.y<-.9 && roomPoint.y>0.)roomFace=2.;
        else if(normal.y<.9)roomFace=0.;
      } else if((aRoom==2. || aRoom==6.) && normal.y>-.9)roomFace=0.;
      else if(aRoom==5. && normal.z*inward<.9)roomFace=0.;
    `);
    shader.fragmentShader=varying+retailGLSL+fragment+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(roomFace>.5)outgoingLight=roomSurface(outgoingLight,diffuseColor.rgb);
      #include <opaque_fragment>
    `);
  });
  return {
    stamp(i,p) {
      // Only a wall's inward normal and the roof's lower face may receive
      // light. Exclude thin mullions, trim and everything pinned to them.
      let face=0;
      if(atrium && p.kind==='roof' && Math.abs(p.y+p.hy-plan.top)<.01)face=6;
      else if(p.kind==='ext' && p.leaf==='ext' && p.hz===(INTERIOR.extT+INTERIOR.linT)/2)face=5;
      else if(!p.uv && !p.pin && p.leaf!=='ext')face=surface[p.kind]??0;
      mask.setX(i,face);
    },
    // The streamer already visits all surviving pieces in small batches.
    // Paint alongside it so the last frame only has to upload the texture.
    clear() { field.data.fill(0); },
    paint(p) {
      const window=p.kind==='glass';
      if(!window && p.kind!=='wall' && p.kind!=='prop' && p.kind!=='ext')return;
      const n=Math.floor((p.y-y0)/sH);
      if(n<0||n>=storeys||(!window && p.y-p.hy>plan.floors[n].y+.32))return;
      const x=p.x-fr.cx,z=p.z-fr.cz,dx=Math.cos(p.yaw),dz=-Math.sin(p.yaw);
      const box={u:x*fr.ux+z*fr.uz,v:x*fr.vx+z*fr.vz,w:p.hx,d:p.hz,
        du:dx*fr.ux+dz*fr.uz,dv:dx*fr.vx+dz*fr.vz};
      if(window)daylight(field.paint,box,n);
      else contact(field.paint,box,n,p.hy>.9);
    },
    refresh() {
      mask.needsUpdate=true;
      uniforms.indoorAtlas.value.needsUpdate=true;
    },
    dispose() {
      uniforms.indoorAtlas.value.dispose();
      mat.dispose();
      if(mesh===set._solid)mesh.geometry.dispose();
    }
  };
}

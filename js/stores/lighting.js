import * as T from 'three';
import { bindField,fieldGLSL,indoorMaterial,roomMaterial } from '../indoor-light/core.js';
import { contact,daylight,roomField } from '../indoor-light/field.js';
import { fittings,retailGLSL,retailProfile } from '../indoor-light/retail.js';
import { ceiling } from './mcdonalds/materials.js';
import { vehicleContacts } from './showlight.js';

// Shared by every store kind, even before a layout or staff have streamed in.
// Keep the field in footprint coordinates and the specular grid at the gate
// so cars and their reflections refer to the same point on the ceiling.
export function storeLighting(site,height,exposure) {
  const [u,v]=site.local(site.door.x,site.door.z);
  const ground=site.floor+.03;
  const field=roomField(-site.hu,-site.hv,site.hu,site.hv);
  const uniforms={
    ...bindField(field),...retailProfile(site.chain.kind),
    shopOrigin:{value:new T.Vector3(u,ground,v)},
    shopBounds:{value:new T.Vector4(-site.hu-u,site.hu-u,height-ground,v+site.hv)},
    shopSlope:{value:(site.hF-site.hB)/Math.max(1,2*site.hv)},
    shopExposure:exposure,shopPower:{value:1}
  };
  const arches=site.chain.id==='mcdonalds';
  const albert=site.chain.id==='albert';
  if(albert) {
    uniforms.restaurantGlassHeight=site.glassTop-ground;
    uniforms.lampTint.value.set(1,.943,.862);
    uniforms.stoneTint.value.set(.41,.389,.348);
  }
  if(site.chain.id==='lidl') {
    uniforms.restaurantGlassHeight=Math.min(site.glassTop,site.hF-site.chain.arch.bandH-.25)-ground;
    uniforms.lampTint.value.set(1,.97,.92);
    uniforms.stoneTint.value.set(.39,.375,.35);
  }
  if(arches || site.chain.kind==='fuel' || site.chain.id==='billa') uniforms.restaurantGlassHeight=site.glassTop-ground;
  const vehicles=site.chain.kind==='showroom';
  if(vehicles)uniforms.dealerCars={value:Array.from({length:5},()=>new T.Vector4(10000,10000,0,1))};

  function furnish(colliders=[]) {
    field.data.fill(0);
    for(const seg of site.segs) {
      const [x,z]=site.local(...seg.a),[a,b]=site.local(...seg.b);
      const box={u:(x+a)/2,v:(z+b)/2,w:seg.len/2,d:.17,du:(a-x)/seg.len,dv:(b-z)/seg.len};
      if(seg.kind!=='door')contact(field.paint,box);
      if(seg.kind!=='wall')daylight(field.paint,box);
    }
    for(const [a,b,c,d] of colliders) {
      contact(field.paint,{u:(a+b)/2,v:(c+d)/2,w:(b-a)/2,d:(d-c)/2},0,false);
    }
    uniforms.indoorAtlas.value.needsUpdate=true;
  }
  furnish();
  function material(type,finish) {
    const darkCeiling=(arches || albert) && type==='ceiling';
    const cars=vehicles && type==='stone';
    return indoorMaterial(new T.MeshBasicMaterial(),'store-'+type+(cars?'-cars':darkCeiling?'-restaurant':''),uniforms,shader=>{
      const points='varying vec3 shopPoint,shopEye;\n';
      shader.vertexShader=points+'uniform vec3 shopOrigin;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        shopPoint=position-shopOrigin;
        shopEye=(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);
      `);
      shader.fragmentShader=points+fieldGLSL+retailGLSL+(darkCeiling?ceiling:'')+(cars?vehicleContacts:'')+`
        uniform vec3 shopOrigin;
        uniform vec4 shopBounds;
        uniform float shopExposure,shopPower,shopSlope;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 gate=shopPoint.xz;
        vec4 field=indoorAt(gate+shopOrigin.xz);
        float day=smoothstep(.34,1.,shopExposure);
        float edge=exp(-max(.0,min(min(gate.x-shopBounds.x,shopBounds.y-gate.x),
                                  min(-gate.y,gate.y+shopBounds.w)))*2.);
        vec3 ray=normalize(shopEye);
        vec4 bounds=shopBounds;
        // Intersect the actual sloping soffit for pitched supermarket roofs.
        bounds.z=(bounds.z+shopSlope*(gate.y+shopOrigin.z))*max(.035,-ray.y)/max(.035,-ray.y-ray.z*shopSlope);
        outgoingLight=${finish}*shopExposure*shopPower;
        ${cars?'outgoingLight*=1.-contact(gate,ray);':''}
        #include <opaque_fragment>
      `);
    });
  }
  function fixture(source) {
    const mat=roomMaterial(source);
    // Keep the shared night dimmer but let each shop close independently.
    mat.emissive=source.emissive;
    return indoorMaterial(mat,'store-fitting',uniforms,shader=>{
      const point='varying vec3 shopPoint;\n';
      shader.vertexShader=point+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        shopPoint=(instanceMatrix*vec4(position,1.)).xyz;
      `);
      shader.fragmentShader=point+fieldGLSL+fittings+`
        uniform vec3 shopOrigin,lampTint;
        uniform float shopExposure,shopPower;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec4 field=indoorAt(shopPoint.xz);
        field.g=indoorPool(shopPoint.xz-shopOrigin.xz);
        vec3 light=indoorBounce(lampTint,field,smoothstep(.34,1.,shopExposure));
        float foot=exp(-3.*max(0.,shopPoint.y-shopOrigin.y))*field.r;
        outgoingLight*=mix(vec3(1.),light,.43)*shopPower*(1.-.52*foot);
        #include <opaque_fragment>
      `);
    });
  }
  const floorMat=material('stone','stoneFloor(gate,day,edge,ray,bounds,field)');
  if(vehicles)floorMat.userData.contacts=uniforms.dealerCars.value;
  const ceilMat=material('ceiling',arches?'restaurantCeiling(gate,day,edge)':'litCeiling(gate,day,edge)');
  const wallMat=material('wall','litWall(gate,day,edge,shopPoint.y)');
  const mats={floorMat,ceilMat,wallMat};
  return {
    mats,furnish,fixture,uniforms,
    setOpen(open) { uniforms.shopPower.value=open?1:.25; },
    dispose() {
      uniforms.indoorAtlas.value.dispose();
      for(const m of Object.values(mats))m.dispose();
    }
  };
}

import { indoorMaterial } from '../../../indoor-light/core.js';

// Polished diagonal stone on the pool side of the bar. The clipped corners
// leave room for the bottom stair, the rock edge and the end booth.
export function makeFloor({T,clock,root,nightCounter}) {
  const end=nightCounter.z+1.99;
  const length=-2.38-end;
  const geo=new T.PlaneGeometry(4.14,length);
  geo.rotateX(-Math.PI/2);
  const surface=new T.MeshBasicMaterial();
  indoorMaterial(surface,'brezuvky-parket',{clubClock:{value:clock},halfLength:{value:length/2}},shader=>{
    const vary='varying vec3 floorEye; varying vec2 floorUV;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      floorUV=position.xz;
      floorEye=-mvPosition.xyz * mat3(modelViewMatrix);`);
    shader.fragmentShader=vary+'uniform vec4 clubClock; uniform float halfLength;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=floorUV, margin=vec2(2.07,halfLength)-abs(p);
      float edge=min(min(margin.x,margin.y),.707*(margin.x+margin.y-.28));
      vec2 uv=vec2(p.x+p.y,p.x-p.y)*1.84;
      vec2 tile=floor(uv);
      vec2 seams=abs(fract(uv)-.5);
      float line=max(seams.x,seams.y);
      float grout=smoothstep(.486,.498,line);
      float veining=indoorGrain(uv*4.+indoorGrain(uv*1.6)*2.1);
      float textureK=.57+.48*veining+.24*indoorHash(tile);
      float scale=mix(.042,.134,mod(tile.x+tile.y,2.));
      vec3 stone=vec3(1.,.88,.84)*scale*textureK;
      stone=mix(stone,vec3(.118,.089,.073),grout);
      if(edge<.017)stone=vec3(.61,.36,.15);
      if(edge<0.)stone=vec3(.034,.026,.046);
      float t=clubClock.x;
      float bar=1.-smoothstep(-halfLength,halfLength,p.y);
      vec2 fromSpot=p-vec2(1.54*cos(t*.62),.97*sin(t*.71));
      vec3 light=vec3(.55,.41,.42)+vec3(2.42,.049,.043)*bar;
      light+=vec3(.94,.18,.13)*exp(-1.85*dot(fromSpot,fromSpot));
      vec3 eye=normalize(floorEye);
      vec2 mirrorP=indoorReflection(p,-eye.xz,eye.y,3.);
      vec2 offset=mirrorP-vec2(-1.,-halfLength-.91);
      float panel=exp(-dot(offset*offset,vec2(.21,1.24)));
      vec3 gloss=vec3(.39,.066,.032)*panel+vec3(.12,.14,.18)*pow(1.-eye.y,4.);
      outgoingLight=(stone*light+gloss*step(0.,edge)*textureK)*indoorDim(clubClock.y);
      #include <opaque_fragment>`);
  });
  const floor=new T.Mesh(geo,surface);
  floor.name='Parket u bazénu';
  floor.position.set(22.32,.0086,end+length/2);
  root.add(floor);
  return {dispose() {
    floor.removeFromParent();
    geo.dispose();
    surface.dispose();
  }};
}

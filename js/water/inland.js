import * as THREE from 'three';
import { sharedGLSL, waterUniforms } from './surface.js';

export function makeWaterMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Inland water', fog: true, side: THREE.DoubleSide, vertexColors: true,
    uniforms: waterUniforms(),
    vertexShader: /* glsl */`
      uniform float uTime;
      attribute float surf;
      varying vec3 vWorld, vFlow, vBank;
      #include <fog_pars_vertex>
      void main() {
        vec4 baseWorld = modelMatrix * vec4(position,1.);
        // geomcodec decodes a chunk with up to 60x model scale. Do ALL
        // displacement after decoding, in metres, never in packed units.
        vec4 p = baseWorld;
        vec2 flow = color.rg*2.-1.;
        if (length(flow)<.02) flow=vec2(0.);
        vFlow = vec3(flow,color.b);
        #ifdef USE_UV1
          vBank = vec3(uv1.x*32.,uv1.y,surf/255.);
        #else
          vBank = vec3(32.,0.,0.);
        #endif
        float a = baseWorld.x * 0.115 + baseWorld.z * 0.071 + uTime*.55;
        float b = baseWorld.x * -0.047 + baseWorld.z * 0.132 - uTime*.41;
        float scale = smoothstep(0.,5.,vBank.x)*mix(.25,1.,length(flow));
        p.y += scale*(sin(a) * 0.007 + sin(b) * 0.004);
        vWorld = p.xyz;
        vec4 mvPosition = viewMatrix*p;
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${sharedGLSL}
      varying vec3 vFlow, vBank;

      vec2 wavelet(vec2 p, vec2 k, float phase, float px) {
        float fade = 1.-smoothstep(1.3,3.14,px*length(k));
        return normalize(k)*cos(dot(p,k)-phase)*fade;
      }
      vec3 rippleNormal(vec2 p, float t, float pixel, float river, float gust, out float froth) {
        vec2 k1 = vec2(1.87, 0.83);
        vec2 k2 = vec2(3.43, -1.72);
        vec2 k3 = vec2(5.52, 4.24);
        float wake = vBank.y*river;
        vec2 eddy = vec2(-vFlow.y,vFlow.x)*wake*sin(dot(p,vec2(.72,.93))-t*1.65);
        vec2 speed = .53*vFlow.xy + eddy*.39;
        float bend = 5.*gust + eddy.x + eddy.y;
        vec2 longWave = wavelet(p,k1,t*2.7+bend,pixel)
                      + wavelet(p,k2,t*3.47-bend,pixel)*.72
                      + wavelet(p,k3,t*4.82+bend,pixel)*.46;
        // A broad wind sea and a finer, oblique capillary layer.
        vec4 moving = drift(p*.067-vec2(.027,.009)*t,speed*.067,t);
        vec2 slope = (moving.rg-.5)*.177;
        mat2 turn = mat2(.854,.52,-.52,.854);
        vec2 small = turn*p*.248 - vec2(.085,.028)*t;
        if (uQuality>.5) {
          slope += (drift(small,turn*speed*.248,t).rg-.5)*turn*.106;
        }
        float rough = mix(.49,1.,river) * (.44+1.05*gust) * uWind + wake*.92 + .67*vFlow.z;
        slope = (slope + longWave*.010)*rough + rainRings(p,t,pixel);
        froth = moving.b;
        return normalize(vec3(-slope.x,1.,-slope.y));
      }

      void main() {
        vec2 p = vWorld.xz;
        float pixel = max(.001,length(fwidth(p)));
        float river = smoothstep(.025,.24,length(vFlow.xy));
        float gust = smoothstep(.14,.84,grain(p*.0032-vec2(.005,.0018)*uTime));
        float froth;
        vec3 n = rippleNormal(p,uTime,pixel,river,gust,froth);
        vec3 contact = surfaceContact(p,froth);
        n = normalize(n + vec3(contact.x,0.,contact.y));
        vec3 eye = normalize(cameraPosition-vWorld);
        float facing = clamp(dot(n,eye),0.,1.);
        float day = 1.-uNight;
        float bank = vBank.x;
        float shade = vBank.z;
        // The survey measures the surface. Infer optical depth from the
        // uncut shoreline, including island holes. Keep the bed virtual.
        float depth = .06 + min(3.4,bank*mix(.24,.34,river));
        vec3 under = refract(-eye,n,.7502);
        float path = depth/max(.45,-under.y);
        vec2 bed = p+under.xz*path;
        float silt = grain(bed*.012);
        float sand = grain(bed*.36);
        vec3 bottom = mix(vec3(.045,.037,.021),vec3(.18,.134,.077),sand);
        vec3 body = vec3(0.048, 0.064, 0.043);
        vec3 colour = mix(vec3(.020,.044,.032),body,river)*(.72+.50*silt);
        colour = mix(colour,bottom,exp(-path*vec3(1.92,1.42,1.81)));
        colour *= 0.038 + 0.962 * day;
        colour *= (.78+.22*smoothstep(0.,3.2,bank))*(1.-.55*shade);
        vec3 mirror = reflection(vWorld,eye,n,1.);
        float fresnel = .024+.976*pow(1.-facing,5.);
        float spec = min(.91,fresnel+.066*day);
        colour = mix(colour,mirror,spec);
        colour += sparkle(n,eye,pixel)*(1.-shade*.94);
        // Churn below the surveyed weirs. In a wake only occasional crests break.
        float cover = smoothstep(.89-.92*vFlow.z,1.1-.84*vFlow.z,froth)
                    * smoothstep(.005,.33,vFlow.z);
        cover += river*vBank.y*.40*smoothstep(.57,.98,froth);
        cover += contact.z;
        colour = mix(colour,vec3(.82,.86,.84)*(.045+.91*day)*(1.-.57*shade),min(.96,cover));
        gl_FragColor = vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

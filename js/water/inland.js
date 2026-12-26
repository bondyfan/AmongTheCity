import * as THREE from 'three';
import { localGLSL } from './breakers.js';
import { brookGLSL } from './brook-glsl.js';
import { sharedGLSL, waterUniforms } from './surface.js';

export function makeWaterMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Inland water', fog: true, side: THREE.DoubleSide, vertexColors: true,
    uniforms: waterUniforms({uWetland:{value:null},uHasWetland:{value:0}}), defines:{INLAND:1},
    vertexShader: /* glsl */`
      uniform float uTime,uWind;
      ${localGLSL}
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
        // (1,1) lies outside the encoded unit disk of river velocities.
        if (color.r>.98 && color.g>.98) {
          flow = vec2(0.);
          vFlow = vec3(0.);
          vBank = vec3(5.,0.,-1.);
        }
        float a = baseWorld.x * 0.115 + baseWorld.z * 0.071 + uTime*.55;
        float b = baseWorld.x * -0.047 + baseWorld.z * 0.132 - uTime*.41;
        float scale = smoothstep(0.,5.,vBank.x)*mix(.25,1.,length(flow));
        p.y += scale*(sin(a) * 0.007 + sin(b) * 0.004);
        vec2 anchor=originXZ();
        vLocal=(mat3(modelMatrix)*position).xz+(modelMatrix[3].xz-anchor);
        if(uWakeBox.w>0.) {
          vec2 rel=vLocal-(uWakeBox.xy-anchor);
          float detail=1.-smoothstep(8.5,11.8,length(rel));
          if(detail>0.) {
            float wave=(texture2D(uWake,wakeUV(rel)).a*255.-128.)/512.;
            vec2 phase=windPhase(vLocal,uTime);
            p.y+=uWakeBox.w*detail*(wave+dot(sin(phase),vec2(.029,.018))*uWind);
          }
        }
        vWorld = p.xyz;
        vec4 mvPosition = viewMatrix*p;
        // Avoid cancellation of the camera and model translations at 96 km.
        mvPosition.xyz=(modelViewMatrix*vec4(position,1.)).xyz+viewMatrix[1].xyz*(p.y-baseWorld.y);
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${sharedGLSL}
      varying vec3 vFlow, vBank;
      uniform sampler2D uWetland;
      uniform float uHasWetland;
      ${brookGLSL}

      vec2 wavelet(vec2 p, vec2 k, float phase, float px) {
        float fade = 1.-smoothstep(1.3,3.14,px*length(k));
        return normalize(k)*cos(dot(p,k)+mod(dot(originXZ(),k),6.283185307)-phase)*fade;
      }
      vec3 rippleNormal(vec2 p, float t, float pixel, float river, float gust, float quay, out float froth) {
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
        vec4 moving = drift(p*.067+fract(originXZ()*.067)-vec2(.027,.009)*t,speed*.067,t);
        float margin = quay*(1.-smoothstep(.25,6.,vBank.x));
        vec2 slope = (moving.rg-.5)*(.177-.092*margin);
        mat2 turn = mat2(.854,.52,-.52,.854);
        vec2 small = turn*p*.248 + fract(turn*originXZ()*.248) - vec2(.085,.028)*t;
        if (uQuality>.5) {
          slope += (drift(small,turn*speed*.248,t).rg-.5)*turn*(.106+.05*margin);
        }
        float rough = mix(.49,1.,river) * (.44+1.05*gust) * uWind + wake*.92 + .67*vFlow.z;
        // Keep the longer wind waves across the current. Under the wall
        // the finer ripples take over, without an extra texture lookup.
        slope += longWave*(.013+.011*quay-.009*margin);
        vec2 crest=cos(windPhase(p,t));
        slope += (.48+.52*river)*(1.-smoothstep(.42,2.,pixel))*
          (vec2(.02117,.02639)*crest.x+vec2(-.0243,.00846)*crest.y);
        slope = slope*mix(rough,max(.7*uWind,rough*.88),quay) + rainRings(p,t,pixel);
        froth = moving.b;
        return normalize(vec3(-slope.x,1.,-slope.y));
      }

      void main() {
        vec2 p = vLocal;
        float pixel = max(.001,length(fwidth(p)));
        if (vBank.y>1.5) {
          gl_FragColor=vec4(brookColour(p,pixel),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          return;
        }
        float river = smoothstep(.025,.24,length(vFlow.xy));
        float gust = smoothstep(.14,.84,grain(p*.0032+fract(originXZ()*.0032)-vec2(.005,.0018)*uTime));
        float froth;
        vec2 delta = (vWorld.xz-vec2(-96325.,-6070.))/vec2(255.,212.);
        float quay = step(0.,vBank.z)*(1.-smoothstep(.55,1.,dot(delta,delta)));
        vec3 n = rippleNormal(p,uTime,pixel,river,gust,quay,froth);
        vec3 contact = surfaceContact(vWorld.xz,froth);
        n = normalize(n + vec3(contact.x,0.,contact.y));
        vec3 eye = normalize(vec3(cameraPosition.xz-originXZ()-p,cameraPosition.y-vWorld.y).xzy);
        float facing = clamp(dot(n,eye),0.,1.);
        float day = 1.-uNight;
        float bank = clamp(vBank.x,0.,32.);
        float shade = clamp(vBank.z,0.,1.);
        // The survey measures the surface. Infer optical depth from the
        // uncut shoreline, including island holes. Keep the bed virtual.
        float depth = .06 + min(3.4,bank*mix(.24,.34,river));
        vec3 under = refract(-eye,n,.7502);
        float path = depth/max(.45,-under.y);
        vec2 bed = p+under.xz*path;
        float silt = grain(bed*.012+fract(originXZ()*.012));
        float sand = grain(bed*.36+fract(originXZ()*.36));
        vec3 bottom = mix(vec3(.045,.037,.021),vec3(.18,.134,.077),sand);
        vec3 body = vec3(0.048, 0.064, 0.043);
        vec3 colour = mix(vec3(.020,.044,.032),body,river)*(.72+.50*silt);
        colour = mix(colour,bottom,exp(-path*vec3(1.92,1.42,1.81)));
        if (vBank.z < 0.) {
          // A submerged ceramic grid seen through the moving surface.
          // Fade before the joints become subpixel at helicopter distance.
          vec2 uv = fract(bed*3.);
          vec2 edge = min(uv,1.-uv);
          float joint = 1.-smoothstep(.006,.026+pixel,min(edge.x,edge.y));
          float caustic = pow(max(0.,1.-abs(n.x+n.z)*8.),3.);
          colour = mix(vec3(.035,.57,.72),vec3(.008,.22,.38),smoothstep(1.,3.,path));
          colour += vec3(.19,.21,.17)*(.56*joint+.38*caustic)*(1.-smoothstep(.02,.17,pixel));
        }
        colour *= 0.038 + 0.962 * day;
        colour *= (.78+.22*smoothstep(0.,3.2,bank))*(1.-.55*shade);
        vec3 mirror = reflection(vWorld,eye,normalize(mix(n,vec3(0.,1.,0.),.17*quay)),1.,quay);
        float foamShade = clamp(.83+.25*dot(n,uSun)+.18*(froth-.5),.55,1.08);
        colour += vec3(.034,.12,.105)*contact.z*day;
        float fresnel = .024+.976*pow(1.-facing,5.);
        float spec = min(.91,fresnel*(1.+.28*quay)+(.066+.052*quay)*day);
        // A ray starting inside the first stride can only see the sky.
        // Let the submerged stones show through instead of a bright seam.
        spec *= 1.-.91*quay*(1.-smoothstep(.28,1.6,bank));
        float rangeToEye=distance(cameraPosition.xz,vWorld.xz);
        if (uHasWetland>0. && rangeToEye<48. && vBank.z==0. && length(vFlow.xy)<.025) {
          vec2 cover=texture2D(uWetland,vWorld.xz/120.).rg;
          float stain=cover.r*(1.-smoothstep(34.,48.,rangeToEye));
          float grit=.66*sand+.34*grain((bed+n.xz*2.1)*3.25);
          vec3 sediment=mix(vec3(.102,.071,.029),vec3(.035,.058,.022),smoothstep(.35,4.,bank+grit-.5));
          colour=mix(colour,sediment*(.52+.88*grit)*(1.-.51*cover.g)*(.038+.962*day),stain);
          float ripple=clamp(-dot(n.xz,eye.xz)*2.1,-.052,.085);
          spec*=1.-stain*(.52-.36*spec+.19*cover.g);
          spec=clamp(spec+ripple*stain,.012,.92);
        }
        colour = mix(colour,mirror,spec);
        colour += sparkle(n,eye,pixel)*(1.-shade*.94);
        colour *= 1.-.52*quay*(1.-smoothstep(.12,1.95,bank));
        // Churn below the surveyed weirs. In a wake only occasional crests break.
        float cover = smoothstep(.89-.92*vFlow.z,1.1-.84*vFlow.z,froth)
                    * smoothstep(.005,.33,vFlow.z);
        cover += river*vBank.y*.40*smoothstep(.57,.98,froth);
        cover += contact.z;
        colour = mix(colour,vec3(.79,.88,.86)*foamShade*(.045+.91*day)*(1.-.57*shade),min(.96,cover));
        // A non-finite reflection can poison an entire bloom tile and then
        // feed back through history. Preserve the solar lobe (peak < 9).
        if(!all(lessThanEqual(abs(colour),vec3(12.))))
          colour=mix(body*(.038+.962*day),uSky,.22);
        gl_FragColor = vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

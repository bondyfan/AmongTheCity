import * as THREE from 'three';

// Reuse the game's resolved linear scene. One half-size copy, shared by
// ocean and fresh water, only if a water material made the render list.
// Positive view depth in alpha keeps the copy independent of the next
// camera's near/far planes. Never sample the current render attachment.
export class WaterHistory {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.eye = new THREE.Vector3();
    this.clip = new THREE.Matrix4();
    this.copy = new THREE.ShaderMaterial({
      name: 'Water reflection source', depthWrite: false, depthTest: false,
      uniforms: { frame: {value:null}, depth: {value:null}, planes: {value:new THREE.Vector2()} },
      vertexShader: `
        varying vec2 coord;
        void main() { coord = uv; gl_Position = vec4(position.xy,0.,1.); }`,
      fragmentShader: `
        varying vec2 coord;
        uniform sampler2D frame, depth;
        uniform vec2 planes;
        void main() {
          float z = texture2D(depth, coord).r;
          float d = planes.x * planes.y / mix(planes.y, planes.x, z);
          gl_FragColor = vec4(texture2D(frame, coord).rgb, min(60000., d));
        }`,
    });
  }

  capture(post, camera, water, sea) {
    if (!water?.userData.drawn && !sea?.userData.drawn) return;
    const source = post.rtScene, u = this.copy.uniforms;
    this.target.setSize(Math.max(1, Math.min(960, source.width >> 1)),
      Math.max(1, Math.min(540, source.height >> 1)));
    u.frame.value = source.texture;
    u.depth.value = source.depthTexture;
    u.planes.value.set(camera.near, camera.far);
    post._pass(this.copy, this.target);
    this.eye.copy(camera.position);
    this.clip.copy(camera.matrixWorldInverse).setPosition(0,0,0).premultiply(camera.projectionMatrix);
    this.bind(water);
    this.bind(sea);
  }

  bind(mat) {
    if (!mat?.userData.drawn) return;
    const u = mat.uniforms;
    u.uHistory.value = this.target.texture;
    u.uLastClip.value.copy(this.clip);
    u.uLastEye.value.copy(this.eye);
    mat.userData.drawn = false;
    mat.userData.fresh = true;
  }

  dispose() {
    this.target.dispose();
    this.copy.dispose();
  }
}

export const reflectionGLSL = /* glsl */`
  uniform sampler2D uHistory;
  uniform mat4 uLastClip;
  uniform vec3 uLastEye;
  uniform float uTrace;
  #ifdef ENVMAP_TYPE_CUBE_UV
    uniform sampler2D envMap;
  #endif
  #include <cube_uv_reflection_fragment>

  // Reproject from this surface point into the previous camera. Advance
  // geometrically along the reflected ray, then intersect its first depth
  // crossing. Discard foreground occluders, water itself and offscreen hits.
  vec3 reflectedScene(vec3 p, vec3 ray, vec3 sky) {
    if (uTrace < .5 || ray.y > .78) return sky;
    vec4 origin = uLastClip * vec4(p-uLastEye,1.);
    vec4 dir = uLastClip * vec4(ray,0.);
    if (origin.w < .1 || origin.w > 420. || dir.w < .08) return sky;
    float travel = 1.5 + .18*origin.w;
    float stride = uQuality > 1.5 ? 1.87 : 2.35;
    for (int i=0; i<9; ++i) {
      vec4 clip = origin + dir*travel;
      vec2 uv = clip.xy*(.5/clip.w)+.5;
      if (any(greaterThan(abs(uv-.5),vec2(.5)))) break;
      float d = texture2D(uHistory,uv).a;
      if (d < clip.w && d > origin.w + .15) {
        float hit = (d-origin.w)/dir.w;
        clip = origin + dir*hit;
        uv = clip.xy*(.5/clip.w)+.5;
        vec4 tap = texture2D(uHistory,uv);
        float err = abs(tap.a-d)/max(1.,d);
        float height = (p.y-uLastEye.y + hit*ray.y)*tap.a/d + (uLastEye.y-p.y);
        float visibility = smoothstep(.015,.18,height)*(1.-smoothstep(.06,.32,err));
        float rim = max(abs(uv.x-.5),abs(uv.y-.5));
        visibility *= 1.-smoothstep(.474,.5,rim);
        if (visibility > .04)
          return mix(sky, min(tap.rgb,vec3(3.5)), visibility*(1.-smoothstep(230.,420.,d)));
      }
      travel = travel*stride + 2.;
      if (travel > 650.) break;
    }
    return sky;
  }

  vec3 reflection(vec3 p, vec3 viewDir, vec3 n, float inland) {
    vec3 ray = reflect(-viewDir,n);
    ray.y = abs(ray.y)+.002;
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 sky = textureCubeUV(envMap,normalize(ray),.115+.09*uRain).rgb;
    #else
      vec3 sky = uSky;
    #endif
    sky *= 1. - inland*.56*(1.-smoothstep(.02,.19,ray.y));
    return reflectedScene(p,ray,sky);
  }
`;

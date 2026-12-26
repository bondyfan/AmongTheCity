// ---- The Indian Ocean round Mahé ----
// The Czech world has rivers and ponds, each a polygon sunk between its banks
// (js/water/inland.js). An island has the opposite problem: the
// water is everything that is NOT land, out to the horizon, and its colour is
// the whole postcard. Turquoise over the sand of the lagoon, the white line of
// the reef where the swell breaks, ink blue beyond it.
//
// So the sea is ONE surface at sea level that follows the camera, and its
// colour is read from the lagoon map scripts/mahe/ground.mjs bakes from the
// coastline and the reef: two bytes per 20 m, the depth in decimetres (land
// reads 0) and the reef crest. The terrain under it is the seabed the same
// script made, so where the map says shallow, the ground really is just under
// the surface, and the beach rises out of the water where the coast is.
//
// It is the same light model as the rivers (sun glint, fresnel against the
// sky, darkness from sky.nightK), fed by main.js from the same two numbers.
// One draw call, no per-frame allocation.

import * as THREE from 'three';
import { sharedGLSL, updateWater, waterUniforms } from '../water/surface.js';
import { dataUrl, region } from '../regions.js';
import { unpackBytes } from '../mapcodec.js';
import { marineLight } from './air.js';

const SIZE = 60000;          // m across: past the camera's far plane in every direction
const SNAP = 4, CELLS = 82; // 160 m of detail plus one outer row on each side

export class Sea {
  constructor(scene) {
    this.uniforms = waterUniforms({
      uMap: { value: null },
      uBox: { value: new THREE.Vector4(0, 0, 1, 1) },   // x0, z0, width, height (m)
      uHas: { value: 0 },
    });
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, fog: true,
      // the ocean runs to the horizon: it must not take part in the streamed
      // window's edge dissolve (js/heightfog.js), or past the built radius the
      // sea vanished and the far landscape's seabed showed through as land
      defines: { ATC_NO_EDGE: '', ...(region().id==='us-cape' ? { ATLANTIC: 1 } : {}) },
      // a hair toward the camera: the beach shelf is 30 cm under the surface,
      // which at a kilometre is inside one depth step without it
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: SEA_VERT, fragmentShader: SEA_FRAG,
    });
    mat.userData.flightSurface='ocean';
    if (region().id === 'mahe') mat.onBeforeCompile = marineLight;
    // A world-aligned 4 m grid out to 160 m. The outermost row covers
    // the rest of the ocean, where geometry has already faded to flat.
    const width = CELLS * SNAP;
    const geo = new THREE.PlaneGeometry(width, width, CELLS, CELLS);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (Math.abs(x) === width / 2) pos.setX(i, Math.sign(x)*SIZE/2);
      if (Math.abs(y) === width / 2) pos.setY(i, Math.sign(y)*SIZE/2);
    }
    this.waves = geo.rotateX(-Math.PI / 2);
    this.flat = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;      // let opaque land reject hidden fragments first
    this.mesh.name = 'sea';
    scene.add(this.mesh);
    this._load();
  }

  async _load() {
    try {
      const meta = await (await fetch(dataUrl('sea.json'))).json();
      const response = await fetch(dataUrl(meta.packed ? 'sea.atg' : 'sea.bin'));
      const buf = meta.packed ? (await unpackBytes(response)).buffer : await response.arrayBuffer();
      if (this.disposed) return;
      // two channels: depth in decimetres, and the reef crest (scripts/mahe/ground.mjs)
      const tex = new THREE.DataTexture(new Uint8Array(buf, 0, meta.w * meta.h * 2), meta.w, meta.h,
        THREE.RGFormat, THREE.UnsignedByteType);
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.uniforms.uMap.value = tex;
      this.uniforms.uBox.value.set(meta.x0 - meta.res / 2, meta.z0 - meta.res / 2, meta.w * meta.res, meta.h * meta.res);
      this.uniforms.uHas.value = 1;
    } catch (err) {
      // no lagoon map (the stand-in Mahé has none): open sea everywhere
      console.warn('[sea] lagoon map unavailable:', err.message);
    }
  }

  /** Per frame: follow the eye, and take the sky's sun and darkness. */
  update(time, eye, sky, fog, climate, preset) {
    updateWater(this.mesh.material, time, sky, fog, climate, preset);
    this.mesh.geometry = preset === 'low' ? this.flat : this.waves;
    this.mesh.position.set(Math.round(eye.x / SNAP) * SNAP, 0, Math.round(eye.z / SNAP) * SNAP);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.disposed = true;
    this.waves.dispose();
    this.flat.dispose();
    this.mesh.material.dispose();
    this.uniforms.uMap.value?.dispose();
  }
}

const lagoonGLSL = /* glsl */`
  uniform sampler2D uMap;
  uniform vec4 uBox;
  uniform float uHas;
  // Decimetres and reef coverage from the same coast as the terrain.
  vec2 lagoon(vec2 p) {
    vec2 uv = (p-uBox.xy)/uBox.zw;
    if (uHas<.5 || any(greaterThan(abs(uv-.5),vec2(.5)))) return vec2(36.,0.);
    return texture2D(uMap,uv).rg * vec2(25.5,1.);
  }
  vec2 swellPhase(vec2 p, float t) {
    return vec2(dot(p,vec2(-.121,-.078))-1.19*t,
                dot(p,vec2(-.084,-.217))-1.51*t);
  }
  float swellSize(float depth, float wind) {
    return (smoothstep(.2,2.,depth)*.16+smoothstep(2.,11.,depth)*.84)*wind;
  }
`;

const SEA_VERT = /* glsl */`
  uniform float uTime, uWind, uQuality;
  varying vec3 vWorld;
  ${lagoonGLSL}
  #include <fog_pars_vertex>
  void main() {
    vec4 world = modelMatrix * vec4(position,1.);
    float near = 1.-smoothstep(87.,150.,distance(world.xyz,cameraPosition));
    if (near>0. && uQuality>.5) {
      vec2 m = lagoon(world.xz);
      vec2 phase = swellPhase(world.xz,uTime);
      world.y += dot(sin(phase),vec2(.215,.096))*near*swellSize(m.x,uWind);
    }
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix*world;
    gl_Position = projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;

const SEA_FRAG = /* glsl */`
  ${sharedGLSL}
  ${lagoonGLSL}
  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;
    vec2 m = lagoon(p);
    float depth = m.x, reef = m.y;
    vec2 q = p-vec2(0.,-96000.);
    vec3 eye = normalize(cameraPosition-vWorld);
    float day = 1.-uNight;
    float pixel = max(.001,length(fwidth(q)));
    // Depth is constant along each contour. Advancing towards smaller
    // depths turns incoming crests into the local beach, even inside a bay.
    float variation = grain(q*.0041);
    float beach = (1.-smoothstep(.26,.94,depth))*(1.-smoothstep(.03,.46,reef));
    float phase = depth*20. + 2.23*t + 1.65*variation;
    float shoal = 1.-smoothstep(2.4,8.,depth);
    vec2 waves = swellPhase(p,t);
    // Long swell breaks up into sets. Far from the eye, lose the
    // regular train of parallel crests before it becomes a moiré pattern.
    float swellFade = smoothstep(105.,365.,length(cameraPosition-vWorld));
    waves += swellFade * 4.5 * (texture2D(uWaves,q*.00118+vec2(.004,.002)*t).ba-.5);
    vec2 slope = (cos(waves.x)*vec2(-.026,-.0168)+cos(waves.y)*vec2(-.008,-.0208))
      * swellSize(depth,uWind)*(1.-.53*swellFade)*(1.-smoothstep(2.,11.,pixel));
    mat2 turn = mat2(.69,-.724,.724,.69);
    vec2 warp = vec2(variation,grain(q*.0028+.37))-.5;
    vec4 chop = texture2D(uWaves,turn*q*.023+vec2(.044,.018)*t+warp*.032);
    vec4 fine = texture2D(uWaves,q*.137+vec2(.082,.043)*t);
    slope += ((chop.rg-.5)*turn*.254+(fine.rg-.5)*.167)*uWind
      * (1.-.41*shoal) * (.79+.47*variation);
    if (uQuality>.5) {
      slope += (texture2D(uWaves,turn*q*.41-vec2(.076,.03)*t).rg-.5)*turn*.094;
      slope += rainRings(q,t,pixel);
    }
    vec3 contact = surfaceContact(p,fine.b);
    vec3 n = normalize(vec3(-slope.x+contact.x,1.,-slope.y+contact.y));
    vec3 under = refract(-eye,n,.7502);
    float path = depth/max(.4,-under.y);
    vec2 bed = q + under.xz*path + 3.*warp;
    // A submerged sand and coral bed seen through the moving interface.
    // Red attenuates first. A second scattering term fades into blue offshore.
    float patches = grain(bed*.0065)*.69 + grain(turn*bed*.029)*.31;
    float coral = smoothstep(.47,.78,patches)*smoothstep(.5,1.3,depth);
    coral *= .54+.46*grain(bed*.071);
    vec3 bottom = mix(vec3(.55,.65,.489),vec3(.039,.145,.093),max(coral,reef*.87));
    if (uQuality>.5) {
      float light = grain(bed*.19+vec2(.012,.017)*t+chop.rg*.075);
      bottom *= .87+.35*smoothstep(.35,.52,light)*(1.-smoothstep(.53,.69,light));
    }
    vec3 deep = vec3(.002,.063,.197);
    vec3 volume = mix(deep,vec3(.003,.62,.62),exp(-vec3(.32,.154,.095)*path));
    vec3 col = mix(volume,bottom,exp(-vec3(1.48,.46,.39)*path));
    #ifdef ATLANTIC
      // Tea-coloured shallow marshes, grey-green surf and a blue shelf.
      vec3 shelf = mix(vec3(.045,.215,.228),vec3(.008,.045,.099),smoothstep(.6,19.,path));
      col = mix(vec3(.083,.138,.093),shelf,smoothstep(1.4,4.,depth));
    #endif
    col *= (.7+.44*patches+.95*slope.y) * (.022+.978*day) * (1.-.55*uCloud);
    float facing = clamp(dot(eye,n),0.,1.);
    float fresnel = .022+.978*pow(1.-facing,5.);
    vec3 mirror = reflection(vWorld,eye,n,0.);
    #ifdef ATLANTIC
      col = mix(col,mirror,min(.85,fresnel+.027));
    #else
      col = mix(col,mirror,min(.46,fresnel*.43+.015));
    #endif
    col += sparkle(n,eye,pixel);

    // Coral heads sit in relatively quiet water. Only the exposed rim
    // and the shoaling wave fronts break. White lace dissolves behind them.
    float lace = .45*fine.b+.32*chop.a+.23*grain(q*.019+vec2(t*.012,0.));
    float surf = 0.;
    if (reef>.001) {
      float edge = 1.-lagoon(p+vec2(24.,18.)).y;
      float crest = sin(waves.x+2.3*variation+chop.b)*.5+.5;
      surf = reef*(.08+.92*edge)*smoothstep(.23,.94,crest+.52*(lace-.4));
    }
    float wash = beach * smoothstep(.50,1.03,sin(phase+lace*.92)*.55+.53);
    float foam = smoothstep(.59,.91,lace*.81+wash*.59+surf*.77);
    foam *= clamp(2.*(beach + reef),0.,1.);
    #ifdef ATLANTIC
      // Only the open ocean has breaking waves, damp the distant white line.
      foam *= smoothstep(.01,.17,reef) * (1.-.73*swellFade);
      // From above resolve the coast between wet and dry cell centres.
      // At walking and boating distances the terrain defines the bank.
      if (depth < smoothstep(180.,420.,length(cameraPosition-vWorld))*(.18+.14*patches)) discard;
    #endif
    foam += contact.z;
    foam += smoothstep(.5,1.,chop.b)*smoothstep(1.04,1.7,uWind)*(1.-shoal)*.48;
    col = mix(col,vec3(.87,.94,.96)*(.027+.96*day)*(1.-.38*uCloud),min(.94,foam));
    if(depth<=.001) discard;
    #ifndef ATLANTIC
    float rim = (1.-smoothstep(.15,.55,depth)) * smoothstep(80.,290.,length(cameraPosition-vWorld));
    col=mix(col,vec3(1.,.951,.793)*(.02+.98*day),rim*.89);
    #endif
    gl_FragColor = vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

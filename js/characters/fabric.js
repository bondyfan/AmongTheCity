import { peopleLight } from '../peoplemat.js';
import * as THREE from 'three';
import { SLOT } from './skeletonmap.js';

// Two packed matrices shared by the default texture and purchased outfits.
// The Ultra material adds a third one for head and fabric motion.
export function garmentRows(av) {
  // Shared and crowd materials clone userData through JSON.
  const rows = Array(32).fill(0);
  const joint = (name, axis) => Math.abs(av.rig.worldP[3 * av.rig.slotBone[SLOT[name]] + axis]);
  rows[0] = joint('hips', 1);
  rows[1] = joint('neck', 1);
  rows[2] = joint('upperArmR', 0);
  rows[3] = joint('handR', 0);
  return rows;
}

// Cut the fabric in bind space. The surface keeps its original skin weights,
// creases, animation and shadows. Every combination shares a single program.
export function fabric(av, clothes) {
  const { tee, coat, legs } = clothes;
  const src = av.material;
  if ((!tee && !coat && !legs) || !av.geometry.attributes.feature) return null;
  const m = src.clone();
  const rows = garmentRows(av);
  const cut = new THREE.Vector4().fromArray(rows);
  const style = new THREE.Vector3(tee?.bit ?? 0, legs?.bit ?? 0, coat?.bit ?? 0);
  const color = (item) => new THREE.Color(item?.color ?? av.meta.skin);
  const dyes = { teeDye: color(tee), coatDye: color(coat), legDye: color(legs), complexion: color(null) };
  // WebGPU uses the same cut and linear colours as the fitting mirror.
  style.toArray(rows, 4);
  if (tee?.print) {
    rows[4] = { peak:5, arc:6, grid:7, tide:8 }[tee.print];
    // The alpha slot of the shirt dye flags a separate HG cloth surface.
    rows[19] = av.meta?.hg ? 1 : 0;
  }
  if (legs?.edition && legs.bit === 32) rows[5] = 33;
  Object.values(dyes).forEach((value,i) => value.toArray(rows, 16 + 4*i));
  m.userData.garment = rows;
  m.customProgramCacheKey = () => 'atc-fabric-1';
  m.onBeforeCompile = (sh) => {
    // The source may already carry the room lighting patch. This new
    // material gets its own patch when the renderer sees it.
    peopleLight(sh);
    sh.vertexShader = 'attribute float feature; varying float vFeature;\n' + sh.vertexShader;
    sh.fragmentShader = 'varying float vFeature;\n' + sh.fragmentShader;
    for (const [key, value] of Object.entries({ cut, style, ...dyes }))
      sh.uniforms[key] = { value };
    const common = 'uniform vec4 cut; uniform vec3 style; varying vec3 garmentP;\n';
    sh.vertexShader =
      common +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vFeature=feature;
      garmentP=position;
      float sleeve=abs(position.x);
      float waist=cut.x+.045;
      if(feature<.5 && position.y>waist && position.y<cut.y && sleeve<cut.w-.018){
        if(style.z>0.) {
          float loft=style.z>200. ? .022+.008*cos(position.y*68.) : .009;
          transformed += normal*loft*smoothstep(.0,.04,position.y-waist);
        } else if(style.x>0. && sleeve>cut.z+.09){
          transformed -= normal*.004;
        }
      }
      if(feature<.5 && sleeve<.31 && position.y<waist && position.y>.12) {
        if(style.y==16.) transformed += normal*.011;
        if(style.y==64. && position.y<cut.x*.69) transformed -= normal*.013;
      }`,
      );
    sh.fragmentShader =
      common +
      'uniform vec3 teeDye,coatDye,legDye,complexion;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      if(vFeature<.5){
        float x=abs(garmentP.x), z=garmentP.z;
        float y=(garmentP.y-cut.x)/(cut.y-cut.x), h=garmentP.y/cut.x;
        float sleeve=(x-cut.z)/(cut.w-cut.z);
        float fold=.76+.33*sqrt(dot(diffuseColor.rgb,vec3(.3,.55,.15)));
        vec3 dye=diffuseColor.rgb;
        bool cloth=false;
        if(y>.065 && y<1. && sleeve<.94 && (y<.88 || x>.064 || z<-.064)){
          if(style.x>0.) {
            cloth=true;
            dye=teeDye;
            if(style.x==1. && (sleeve>.25 || y<.10)) dye=vec3(.14,.20,.27);
            if(style.x==2. && fract(y*10.)<.47) dye=vec3(.87,.86,.75);
            if(style.x==4.) {
              if(sleeve>-.1 || abs(y-.75)<.023) dye=vec3(.105,.014,.025);
              vec2 uv=vec2(-garmentP.x,(y-.53)*.48);
              vec2 p=vec2(abs(uv.x+.04),abs(uv.y));
              bool zero=max(p.x/.028,p.y/.058)<1. && max(p.x/.018,p.y/.047)>1.;
              bool seven=abs(uv.x-.04)<.032 && p.y<.058 && (uv.y>.046 || abs(uv.x-.04-.41*uv.y)<.007);
              if(z<0. && (zero || seven)) dye=vec3(.95,.83,.62);
            }
            if(sleeve>.31) dye=complexion;
          }
          bool padded=style.z>200.;
          float gap=padded ? .003 : .032+.054*y;
          if(style.z>0. && (z>0. || x>gap)){
            cloth=true;
            dye=coatDye;
            if(padded) dye*=.91+.14*cos(garmentP.y*68.)-.32*smoothstep(.89,1.,-cos(garmentP.y*68.));
            else if(y>.71-.42*x) dye=vec3(.022,.052,.064);
            if(sleeve>.82 || y<.12 || (z<0. && x<gap+.012)) dye*=.32;
            if(z<0. && x<gap+.004) dye=vec3(.56,.52,.45);
            if(z<0. && x>.094 && x<.171 && abs(y-.10-x*1.25)<.014) dye*=.17;
          }
        } else if(x<.31 && y<=.065 && h>.139 && style.y>0.) {
          cloth=true;
          dye=legDye;
          if(style.y==8.) {
            dye*=.92+.19*cos(garmentP.x*39.+2.);
            if(abs(x-.182)<.003 || abs(h-.18)<.006) dye=vec3(.42,.28,.13);
          }
          if(style.y==16. && x>.128 && h>.58 && h<.79) dye*=h>.74 ? .51 : 1.22;
          if(style.y==32. && x>.157 && abs(z-.015)<.024 && abs(z-.015)>.006) dye=vec3(.86,.81,.74);
          if(style.y==64.) {
            if(h<.71) dye*=.57;
            if(h<.68) dye=complexion;
          }
          if(h>1.015) dye*=.42;
        }
        if(cloth) diffuseColor=vec4(dye*fold,1.);
      }`,
      );
  };
  return m;
}

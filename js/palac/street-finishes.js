import * as THREE from 'three';
import { climate } from '../climate.js';

// Expanded metal. A repeating diamond cell lets the street show through
// without putting thousands of individual wires into the bridge mesh.
export function grating(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d');
  ctx.strokeStyle='#fff';
  ctx.lineWidth=5;
  ctx.beginPath();
  ctx.moveTo(-2,-2);ctx.lineTo(34,34);
  ctx.moveTo(-2,34);ctx.lineTo(34,-2);
  ctx.stroke();
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  const material=new THREE.MeshLambertMaterial({map,vertexColors:true,transparent:true,
    depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  material.addEventListener('dispose',()=>map.dispose());
  return material;
}

// Lettering only. The glazing, sign brackets and the panels of the canopy
// remain independent geometry, including the view between the letters.
export function lettering(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d');
  const gradient=c.createLinearGradient(64,274,449,161);
  gradient.addColorStop(0,'#f14b43');
  gradient.addColorStop(.58,'#ff912a');
  gradient.addColorStop(1,'#ffcc47');
  function icon(){
    c.beginPath();
    c.moveTo(184,71);
    c.bezierCurveTo(226,8,296,19,335,81);
    c.lineTo(474,318);
    c.bezierCurveTo(521,407,422,477,343,424);
    c.bezierCurveTo(268,373,241,373,165,424);
    c.bezierCurveTo(83,477,-5,393,40,317);
    c.closePath();
  }
  icon();
  c.fillStyle=gradient;
  c.fill();
  c.translate(512,512);
  c.rotate(Math.PI);
  icon();
  c.lineWidth=34;
  c.strokeStyle='#20205d';
  c.stroke();
  c.setTransform(1,0,0,1,0,0);
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillStyle='#252566';
  c.font='900 179px Arial, sans-serif';
  c.fillText('Palác',768,136,499);
  c.fillStyle='#542530';
  c.beginPath();
  c.arc(640,384,121,0,Math.PI*2);
  c.fill();
  c.strokeStyle='#e2d5be';
  c.lineWidth=4;
  c.stroke();
  c.fillStyle='#ffffff';
  c.font='900 58px Arial, sans-serif';
  c.fillText('COSTA',640,364,203);
  c.font='bold 33px Arial, sans-serif';
  c.fillText('COFFEE',640,412);
  const stores=[
    ['INTERSPORT','#173b96'],['Baťa','#c4192b'],['ecco','#202023'],
    ['S E P H O R A','#22232a'],['H&M','#c51637'],['KFC','#ce2027']
  ];
  for(const [i,[name,colour]] of stores.entries()){
    c.fillStyle=colour;
    c.font=(i===1||i===4?'italic ':'')+'900 110px Arial, sans-serif';
    c.fillText(name,256+512*(i%2),580+128*Math.floor(i/2),497);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return new THREE.MeshBasicMaterial({map,vertexColors:true,alphaTest:.38,side:THREE.DoubleSide});
}

export function paving(){
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,side:THREE.DoubleSide});
  mat.onBeforeRender=()=>{mat.roughness=.82-.63*climate.wet;};
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 court;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncourt=vec2(position.x-171.,-position.z-10.4);');
    shader.fragmentShader='varying vec2 court;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=court*vec2(7.,8.);
      p.x+=.5*mod(floor(p.y),2.);
      vec2 edge=abs(fract(p)-.5);
      float aa=max(fwidth(court.x),fwidth(court.y));
      float joints=smoothstep(.435,.49,max(edge.x,edge.y));
      vec3 cell=fract(floor(p).xyx*vec3(.1031,.103,.0973));
      cell+=dot(cell,cell.yzx+33.33);
      float grain=fract((cell.x+cell.y)*cell.z);
      float stripe=abs(abs(court.y)-3.36);
      float trim=1.-smoothstep(.115,.13+aa,min(stripe,abs(court.x-2.85)));
      if(abs(court.y)>3.48||court.x>2.98)trim=0.;

      float shadow=(1.-smoothstep(1.7,3.8,court.x))*(1.-smoothstep(3.,4.7,court.y));
      diffuseColor.rgb*=mix(.72,1.48,trim)*(1.-shadow*.35)
        *(1.+(.32*(grain-.5)-.28*joints)*(1.-smoothstep(.023,.12,aa)));
    `);
  };
  return mat;
}

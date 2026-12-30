import * as T from 'three';
import { indoorProfile } from '../indoor-light/profiles.js';
import { DOG } from './plan.js';
import { finish } from './hall-light.js';
import { bills, type } from './hall-print.js';

const iron=0x241e22,gold=0xb58443,leaf=0x812031,wood=0x733828;
const {door,metal,mat,glass,bulb}=finish;
const sides=[-1,1],half=Math.PI/2;

export function cage({box,cyl},x,y,z) {
  // Wall rose, bent arm and a bulb protected by wire hoops.
  cyl(x,y+.13,z+.16,.17,.052,.17,iron,metal,half);
  cyl(x,y+.167,z+.077,.037,.19,.037,iron,metal,half);
  cyl(x,y+.143,z,.074,.096,.074,iron,metal);
  cyl(x,y+.1,z,.217,.037,.217,iron,metal);
  cyl(x,y-.025,z,.121,.214,.121,0xffd49c,bulb);
  for(const s of sides) {
    cyl(x,y-.024+s*.07,z,.203,.013,.203,iron,metal);
    cyl(x+s*.092,y-.023,z,.013,.24,.013,iron,metal);
    box(x+s*.037,y-.023,z-.087,.009,.246,.01,iron);
  }
  cyl(x,y-.153,z,.173,.027,.173,iron,metal);
}

export function portal(root,kit,rise,apron,p) {
  const {box,cyl}=kit,posters=[];
  const pitch=-Math.atan2(rise,apron);
  box(0,-rise/2-.078,-apron/2,2.78,.16,Math.hypot(apron,rise)+.04,0x524440,4,pitch);
  box(0,-.55*rise/apron+.012,-.55,2.36,.018,1.08,0x463132,mat,pitch);
  box(0,.014,-.018,2.46,.027,.063,gold,metal);
  for(const s of sides) {
    box(s*1.35,-rise/2+.011,-apron/2,.055,.032,Math.hypot(apron,rise),gold,metal,pitch);
    // Glazed street display cases set between the original brick pilasters.
    box(s*2.39,1.37,-.148,1.84,2.19,.062,iron,glass);
    for(const x of [1.47,2.05,2.74,3.31]) box(s*x,1.37,-.211,.035,2.19,.07,iron,metal);
    for(const h of [.26,1.86,2.46]) box(s*2.39,h,-.217,1.86,.049,.073,iron,metal);
    box(s*2.39,.212,-.202,1.96,.091,.29,iron,metal);
    cage(kit,s*2.38,2.14,-.38);
    posters.push([s>0?1:0,s*2.42,1.08,-.257,.89,1.36,-.078,.33],
      [s>0?2:1,2.91*s,1.41,-.264,.53,.78,.073,.43],
      [s>0?1:0,s*1.956,.688,-.271,.56,.67,.085,.38],
      [s>0?0:1,1.953*s,1.237,-.278,.724,.99,-s*.032,.69],
      [s>0?3:2,2.779*s,.737,-.285,.537,.74,.035,.68]);
    // Rebated door frame and fully open doors. The handles project into
    // the same solid leaf volume used by the walker.
    for(const x of [1.293,1.45]) box(s*x,1.26,-.175,.075,2.56,.36,iron,metal);
    box(s*1.364,1.26,-.191,.125,2.56,.24,iron);
    box(s*1.237,1.241,.574,.075,2.438,1.217,leaf,door);
    for(const h of [.14,1.13,2.37]) box(s*1.19,h,.571,.036,.099,1.215,leaf,door);
    for(const z of [.026,1.114]) {
      box(s*1.18,1.23,z,.041,2.4,.109,leaf,door);
      box(s*1.173,1.248,z+(z<.5?.061:-.061),.022,2.12,.012,0xb64c36,door);
    }
    for(const y of [.35,1.33,2.17]) {
      cyl(s*1.201,y,-.041,.039,.18,.039,gold,metal);
      box(s*1.184,y,.042,.022,.119,.149,gold,metal);
    }
    for(const h of [.866,1.404]) {
      cyl(s*1.143,h,1.071,.079,.025,.079,gold,metal,0,0,half);
      cyl(s*1.101,h,1.071,.032,.091,.032,gold,metal,0,0,half);
    }
    cyl(s*1.054,1.135,1.071,.034,.56,.034,gold,metal);
    box(s*1.145,.192,.564,.022,.307,1.158,gold,metal);
    for(const z of [.044,.574,1.087])for(const h of [.072,.319])
      cyl(s*1.13,h,z,.016,.009,.016,iron,metal,0,0,half);
  }
  if(p===DOG)bills(root,posters);
  else for(const s of sides)type(root,'LIVE',s*2.39,1.17,-.27,1.62,.65,.51);
  box(0,2.546,-.195,3.02,.16,.41,iron,metal);
  box(0,2.712,-.541,5.72,.24,1.43,iron,metal);
  for(let i=-3;i<=3;i++) box(i*.78,2.565,-.586,.055,.083,1.31,iron,metal);
  for(const z of [-1.23,-.83,-.44]) box(0,2.557,z,5.72,.072,.077,iron,metal);
  box(0,2.553,-1.272,5.68,.016,.018,gold,metal);
  box(0,3.627,-.46,5.63,1.39,.32,iron,metal);
  type(root,p.label.toLocaleUpperCase('cs'),0,3.61,-.63,5.36,1.31,.608);
  for(const y of [2.993,4.259]) box(0,y,-.63,5.51,.026,.027,gold,metal);
  for(const s of sides) box(s*2.74,3.63,-.63,.023,1.25,.027,gold,metal);
}

export function lobby(root,kit,table,p) {
  const {box,cyl}=kit;
  for(const s of sides) {
    box(1.534*s,1.235,4,.098,2.47,.461,iron,metal);
    box(1.592*s,1.236,3.794,.041,2.47,.079,gold,metal);
    box((p.width+1.526)*.5*s,.087,3.841,p.width-1.627,.174,.071,iron);
    cyl(s*1.721,3.293,3.817,.024,.529,.024,iron,metal);
    for(const h of [2.974,3.46]) box(s*1.721,h,3.829,.049,.028,.096,iron,metal);
    for(const y of [2.608,3.021]) {
      cyl(s*1.041,y,3.762,.026,.02,.026,gold,metal,half);
    }
    box(s*(p.width-.139),.091,2,.079,.18,4,iron);
    box(s*2.645,1.617,3.83,.953,1.32,.081,iron);
  }
  box(0,2.49,4,3.19,.102,.456,iron,metal);
  box(0,2.559,3.789,3.215,.024,.087,gold,metal);
  box(0,2.814,3.825,2.205,.481,.081,gold,metal);
  box(0,2.814,3.797,2.174,.449,.047,iron);
  type(root,'S Á L',0,2.82,3.759,2.11,.437,.786);
  // Exposed service run, repeated joists and recessed ceiling.
  box(0,3.673,2,p.width*2-.19,.182,3.85,iron);
  cyl(0,3.48,3.793,.036,p.width*2-.24,.036,iron,metal,0,0,half);
  for(let i=0;i<5;i++){
    box(0,3.504,.185+i*.887,p.width*2-.21,.183,.081,iron,metal);
    box(0,3.411,.185+i*.887,p.width*2-.21,.021,.141,iron,metal);
  }
  if(p===DOG)bills(root,[[2,1.99,1.575,3.756,.727,1.25,-.046,.76],[0,2.72,1.62,3.743,.768,1.19,.054,.5],
    [1,-2.62,1.72,3.736,.78,1.051,-.052,.5],[3,-1.963,1.875,3.73,.65,.959,.019,.78],
    [0,-1.896,1.071,3.719,.57,.621,-.046,.33]]);
  const {u,v}=table;
  cyl(u,.036,v,.488,.067,.488,iron,metal);
  cyl(u,.54,v,.07,1.057,.07,iron,metal);
  cyl(u,1.039,v,.651,.058,.651,wood,3);
  cyl(u,1.047,v,.658,.014,.658,gold,metal);
  cyl(u,1.13,v,.089,.129,.089,0xffca62,1);
  for(const s of sides) {
    cyl(u+.19*s,1.15,v+.04*s,.078,.164,.078,0xb65c0e);
    cyl(u+.19*s,1.234,v+.04*s,.081,.017,.081,0xffdfa0);
  }
}

// A rhythm of old load-bearing iron ribs, acoustic slats and footlights
// gives the side walls some depth even when the moving spots face away.
export function wings({box,cyl},H,p) {
  for(const s of sides) {
    for(let i=0;5.61+3*i<p.stage+1;i++){
      const z=5.61+3*i;
      box(s*(p.width-.173),H/2,z,.113,H,.188,iron,metal);
      for(const y of [.27,2.52,H-.46]) {
        box(s*(p.width-.237),y,z,.027,.207,.228,iron,metal);
        for(const v of [-1,1]) cyl(s*(p.width-.257),y,z+.077*v,.031,.023,.031,gold,metal,0,0,half);
      }
    }
    for(let z=11.61;z<p.stage-.8;z+=3) {
      box(s*(p.width-.145),1.12,z+1.5,.057,2.22,2.794,iron);
      for(let j=0;j<20;j++) box(s*(p.width-.192),1.09,z+.194+.137*j,.058,2.14,.083,wood,3);
      box(s*(p.width-.203),2.23,z+1.5,.141,.069,2.8,iron,metal);
      box(s*(p.width-.225),2.181,z+1.5,.032,.016,2.7,s>0?0xab2037:0x364fb9,1);
    }
    for(let i=0;i<5;i++) {
      const x=s*(.38+i*.42);
      cyl(x,4.212,p.end-1.806,.205,.28,.205,iron,metal,1.16);
      cyl(x,4.143,p.end-1.947,.164,.035,.164,i%2?0xa64615:s>0?0xff113c:0x375aff,1,1.16);
    }
  }
  box(0,4.39,p.end-1.79,4.72,.123,.114,iron,metal);
}

// Long soft shadows cast towards the entrance by the stage spots. The
// street shadow sampler can hit terrain below the raised floor instead.
export function castShadows(root,count) {
  const geo=new T.PlaneGeometry(1,1);
  geo.rotateX(-Math.PI/2);
  const material=new T.MeshBasicMaterial({color:0x100710,transparent:true,depthWrite:false});
  indoorProfile(material,'club-shadow');
  material.defines={USE_UV:1};
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 d=vUv-vec2(.5,.29);
      float body=exp(-dot(d*d,vec2(23.,5.)))*smoothstep(.0,.32,1.-vUv.y);
      float foot=exp(-dot(d*d,vec2(24.,89.)));
      diffuseColor.a*=min(.76,.39*body+.48*foot)*smoothstep(.0,.17,vUv.y);
      #include <opaque_fragment>`);
  };
  const batch=new T.InstancedMesh(geo,material,count),matrix=new T.Matrix4();
  batch.frustumCulled=false;
  batch.renderOrder=-1;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(batch);
  return {
    reset(){batch.count=0;batch.instanceMatrix.needsUpdate=true;},
    add(u,v,stage) {
      // The centre of the contact lobe is .21 of a plane from its centre.
      const length=stage?1.82:1.04;
      matrix.makeScale(1.13,1,length).setPosition(u,.009,v-.21*length);
      batch.setMatrixAt(batch.count++,matrix);
    },
    dispose(){root.remove(batch);batch.dispose();geo.dispose();material.dispose();}
  };
}

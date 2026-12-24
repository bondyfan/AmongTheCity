import { performer } from './costume.js';
import { pose } from './routine.js';

// The tiled dais, mast and foot plate are already part of basin.js.
export const pole={x:25.17,z:-1.151,y:.6385};

// Draw only contact shadows. Keep the actual tiles visible through the wash.
function footlights(T,act) {
  const feet=[new T.Vector3(),new T.Vector3()];
  const surface=new T.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x160817});
  surface.onBeforeCompile=shader=>{
    shader.uniforms.feet={value:feet};
    const vary='varying vec2 disc;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      disc=position.xz;`);
    shader.fragmentShader=vary+`
      uniform vec3 feet[2];
      float shade(vec3 f) {
        vec2 d=disc-f.xz;
        return (.25*exp(-16.*dot(d,d))+.57*exp(-110.*dot(d,d)))*exp(-6.*max(0.,f.y));
      }\n`+shader.fragmentShader.replace('#include <opaque_fragment>',`
      diffuseColor.a=min(.87,shade(feet[0])+shade(feet[1]));
      #include <opaque_fragment>`);
  };
  const geo=new T.CircleGeometry(1.17,32);
  geo.rotateX(-Math.PI/2);
  const mesh=new T.Mesh(geo,surface);
  mesh.position.y=.002;
  act.add(mesh);
  return {
    step({J,D}) {
      for(let i=0;i<2;i++) {
        feet[i].set(0,-D.ankleY,-.038);
        for(let b=J[i?'footR':'footL'];b!==act;b=b.parent) {
          b.updateMatrix();
          feet[i].applyMatrix4(b.matrix);
        }
      }
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      surface.dispose();
    }
  };
}

export function makeStage(k) {
  const {x,y,z}=pole;
  k.block(x,z,2.1,2.1,2.89,y);
  k.light(x,z,.87,.41,.38);
  const act=new k.T.Group();
  act.name='Moulin Rouge | Noční program';
  act.position.set(x,y,z);
  act.visible=false;
  k.root.add(act);
  const performers=[];
  let shadows;
  return {
    step(beats,active,second) {
      act.visible=active;
      if(!active)return;
      shadows??=footlights(k.T,act);
      const i=second?1:0;
      if(!performers[i]) {
        performers[i]=performer(k,i);
        act.add(performers[i].group);
      }
      if(performers[1-i])performers[1-i].group.visible=false;
      const actor=performers[i];
      actor.group.visible=true;
      pose(actor,beats,i);
      shadows.step(actor);
    },
    dispose() {
      act.removeFromParent();
      shadows?.dispose();
      for(const actor of performers)actor?.dispose();
    }
  };
}

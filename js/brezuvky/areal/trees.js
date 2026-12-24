import { SP, SPECIES, farTemplate, FAR_BOUND_PAD, treeMatrices, crownColor } from '../../treeshapes.js';
import { nearModel } from '../../treemodels.js';
import { TREE_U, farTreeMaterials, nearTreeMaterial, treeDepthMaterial } from '../../treeshader.js';
import { climate } from '../../climate.js';

// Use the same species, wind, seasonal colouring and distance transition as
// the terrain. These local trees have no separate street-level spray pass.
export function gardenTrees(T,root,k) {
  const trees=[];
  const add=(x,z,h,sp=SP.MAPLE)=>{
    const y=k.ground(x,z), species=SPECIES[sp];
    const ry=h*(1-species.b)/2, rx=ry*(species.a[0]+k.rand()*(species.a[1]-species.a[0]));
    const spec={sp,ry,rx,cy:h-ry,variant:0,light:(k.rand()-.5)*.043,
      yaw:6.28*k.rand(),lean:.02*k.rand(),leanDir:6.28*k.rand()};
    const matrix=new T.Matrix4();
    treeMatrices(spec,x,y-.08,z,matrix);
    trees.push({x,z,sp,matrix,color:crownColor(spec,new T.Color())});
    if(sp!==SP.SHRUB) k.solid(x,y+h*.32,z,2*rx*species.tau,h*.74,2*rx*species.tau);
  };
  for(const [x,z,h,sp] of [
    [3,-27,6],[2.5,-33,6.8,SP.BIRCH],[1.9,-46,7.3],[3.6,-49,9.3],[6,-53,8],
    [12.4,-23.53,7.6,SP.BIRCH],[19.9,-31,5.5],[18.9,-42,6.6],[21,-49,8],[21,-53,10],
    [2,-60,11,SP.SPRUCE],[8,-61,12,SP.SPRUCE],[13,-60,9,SP.SPRUCE],[18,-64,10,SP.SPRUCE],
    [-4,-71,9],[-3,-78,9],[-4,-91,8],[-4.8,-100,9],[2,-107,8],[13,-108,10],[22,-106,11],
    [101,10,13],[106,11,16,SP.BIRCH],[111,12,17],[117,11,15,SP.BIRCH],[122,11,16],
    [126,8,14],[128,2,14,SP.BIRCH],[130,-4,12],[131,-10,11],[130,-22,13],[119,-21,9],[106,-24,7]
  ]) add(x,z,h,sp);
  for(const [x,z,r] of [[4,-54,5],[0,-61,3.8],[20,-60,4],[22,-83,3],[-3,-98,3.5],
    [103,7.4,2.4],[123,-9,3],[119,-17,2],[125,3,3],[116,-23,2],
    [13.3,-23.5,1.3],[19.7,-29,.9],[3.4,-37,1.6],[3.3,-46,2],[18.8,-38,2]]) {
    for(let i=0;i<6;i++) add(x+(k.rand()-.5)*r,z+(k.rand()-.5)*r,.54+1.3*k.rand(),SP.SHRUB);
  }

  function mesh(geo,mat,depth,list,name) {
    const m=new T.InstancedMesh(geo,mat,list.length);
    m.name=name;
    m.customDepthMaterial=depth;
    m.castShadow=m.receiveShadow=true;
    list.forEach(({matrix,color},i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color);});
    m.computeBoundingSphere();
    m.boundingSphere.radius+=FAR_BOUND_PAD;
    root.add(m);
    return m;
  }
  const {crown,trunk}=farTreeMaterials();
  trunk.dispose();
  mesh(farTemplate(),crown,treeDepthMaterial('crown'),trees,'Březůvky / koruny');
  const near=[];
  function localPass(mat) {
    const patch=mat.onBeforeCompile;
    mat.onBeforeCompile=shader=>{
      patch(shader);
      shader.uniforms.uTreeSpray={value:new T.Vector2()};
    };
    return mat;
  }
  for(const sp of [SP.MAPLE,SP.BIRCH,SP.SPRUCE]) {
    const list=trees.filter(t=>t.sp===sp);
    const m=mesh(nearModel(sp,0),localPass(nearTreeMaterial()),localPass(treeDepthMaterial('near')),
      list,'Březůvky / '+SPECIES[sp].name);
    near.push({m,list,sp});
  }
  let bare=climate.bare;
  return player=>{
    const limit=TREE_U.uTreeNear.value.w+16;
    for(const {m,list,sp} of near) {
      if(bare!==climate.bare && sp!==SP.SPRUCE) {
        m.geometry.dispose();
        m.geometry=nearModel(sp,0);
      }
      m.visible=!player || list.some(t=>(t.x-player.x)**2+(t.z-player.z)**2<limit*limit);
    }
    bare=climate.bare;
  };
}

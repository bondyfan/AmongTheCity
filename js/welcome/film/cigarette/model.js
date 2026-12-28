import {
  BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group,
  LineCurve3, Mesh, MeshBasicMaterial, MeshStandardMaterial, TubeGeometry, Vector3,
} from 'three';

export function joint(parent, name, x=0, y=0, z=0) {
  const pivot = new Group();
  pivot.name = name;
  pivot.position.set(x,y,z);
  parent.add(pivot);
  return pivot;
}

// Work in millimetres near the point of contact. Bake each moving part
// into a single indexed mesh, including the stitches and nail beds.
export function model(mobile) {
  const resources = new Set();
  function own(object) {
    resources.add(object);
    return object;
  }
  const finish = (roughness, options) => own(new MeshStandardMaterial({
    vertexColors:true, roughness, ...options,
  }));
  const basic = options => own(new MeshBasicMaterial(options));
  function part(parent,name,material,build) {
    const points=[], colors=[], indices=[];
    const ink=new Color();
    function point(x,y,z,k) {
      points.push(x,y,z);
      colors.push(ink.r*k,ink.g*k,ink.b*k);
    }

    // Consecutive sections contain station, two radii, lateral offsets
    // and a lightness multiplier. The optional cut shapes a non-oval rim.
    function loft(axis,color,sections,sides=mobile ? 14 : 24,cut) {
      ink.setHex(color);
      const start=points.length/3;
      for (let i=0;i<sections.length;i++) {
        const [h,r,s=r,u=0,v=0,tone=1]=sections[i];
        for (let j=0;j<sides;j++) {
          const angle=2*Math.PI*j/sides;
          let a=r*Math.cos(angle), b=s*Math.sin(angle), k=tone, d=h;
          if (cut) [a,b,d,k]=cut(a,b,h,k,angle,i);
          if (axis==='z') point(u+a,v+b,d,k);
          if (axis==='y') point(u+a,d,v-b,k);
          if (axis==='x') point(d,u+a,v+b,k);
          if (!i) continue;
          const m=start+(i-1)*sides;
          const p=m+j, q=m+(j+1)%sides;
          indices.push(p,q,p+sides,q,q+sides,p+sides);
        }
      }
    }
    function thread(color,path,radius,sides=mobile ? 4 : 6) {
      const knots=path.map(p=>new Vector3(...p));
      const line=knots.length===2;
      const curve=line ? new LineCurve3(...knots) : new CatmullRomCurve3(knots);
      const shape=new TubeGeometry(curve,line ? 1 : knots.length*2,radius,sides);
      const first=points.length/3;
      ink.setHex(color);
      const p=shape.attributes.position;
      for (let i=0;i<p.count;i++) point(p.getX(i),p.getY(i),p.getZ(i),1);
      for (const index of shape.index.array) indices.push(first+index);
    }
    build(loft,thread);
    const geometry=own(new BufferGeometry());
    geometry.setAttribute('position',new Float32BufferAttribute(points,3));
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh=new Mesh(geometry,material);
    mesh.name=name;
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function dispose() {
    resources.forEach(asset=>asset.dispose());
    resources.clear();
  }
  return {mobile,part,finish,basic,own,dispose};
}

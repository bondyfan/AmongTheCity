import { BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';

// A small laminated card, readable as a licence from the pavement.
// The same print and geometry can be reused after a camera cut.
let geometry, material;
function card() {
  if (!material) {
    geometry=new BoxGeometry(.089,.056,.0016);
    const canvas=document.createElement('canvas');
    canvas.width=256;
    canvas.height=160;
    const g=canvas.getContext('2d');
    g.fillStyle='#ffe2e6'; g.fillRect(0,0,256,160);
    g.fillStyle='#284688'; g.fillRect(0,0,46,37);
    g.fillStyle='#fff'; g.font='bold 20px system-ui'; g.fillText('CZ',8,26);
    g.fillStyle='#4b4560'; g.fillText('ŘIDIČSKÝ PRŮKAZ',53,26,192);
    g.fillStyle='#9f99a4'; g.fillRect(9,47,63,82);
    g.fillStyle='#52495a'; g.beginPath(); g.arc(41,76,17,0,Math.PI*2); g.fill();
    g.fillRect(19,99,44,30);
    for(let i=0;i<6;i++) g.fillRect(85,51+i*15,112-(i%3)*16,5);
    const map=new CanvasTexture(canvas);
    map.colorSpace=SRGBColorSpace;
    material=new MeshStandardMaterial({map,roughness:.36});
  }
  return new Mesh(geometry,material);
}

export function licence(entry,check) {
  if (check?.show>.01) {
    const mesh=entry.licence ??= card();
    if (!mesh.parent) entry.root.add(mesh);
    // The driver's IK target is the point where the fingers close.
    const palm=entry.rig.arms[check.side<0 ? 0 : 1];
    mesh.position.copy(palm.position);
    mesh.position.y+=.031;
    mesh.position.x+=check.side*.015;
    mesh.rotation.set(-.37,check.side*1.36,-.09,'YXZ');
    mesh.visible=true;
  } else if (entry.licence) entry.licence.visible=false;
}

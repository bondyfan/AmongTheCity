import * as T from 'three';
import { print } from '../mcdonalds/materials.js';
import { strapPrice } from '../tie-downs.js';

const css = n => '#' + n.toString(16).padStart(6,'0');
const departments = {
  tools: ['02','NÁŘADÍ','Vrtačky a aku nářadí'],
  garden: ['03','ZAHRADA','Květiny a pěstování'],
  timber: ['04','DŘEVO','Prkna a hranoly'],
  masonry: ['05','STAVBA','Cihly a tvárnice'],
  paint: ['06','BARVY','Laky a lazury'],
};

export function boards(site, layout, group, lighting) {
  const { desk, display, rows, room: { r } } = layout;
  const brand = site.chain.sign, fl = site.floor + .03;
  const labels = {
    ...departments,
    straps: ['01','UPÍNACÍ POPRUHY','Přeprava nákladu'],
    till: ['K','POKLADNA','Samoobslužná platba'],
    exit: ['↑','VÝCHOD','Děkujeme za nákup'],
    offer: ['', 'SADA POPRUHŮ', strapPrice() ? strapPrice() + ' Kč' : 'ZDARMA'],
    brand: ['', site.shopName, 'Dům  /  dílna  /  zahrada'],
    pack: ['', 'POPRUHY S RÁČNOU', '2 ks   /   5 m'],
    screen: ['', 'UPÍNACÍ POPRUHY', strapPrice() ? strapPrice() + ' Kč' : 'ZDARMA'],
  };
  const names = Object.keys(labels);
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256*names.length;
  const g = cv.getContext('2d');
  g.textBaseline = 'middle';
  names.forEach((key, i) => {
    const [num, title, sub] = labels[key];
    const y = i*256, sale = key === 'offer' || key === 'screen', exit = key === 'exit';
    const bg = exit ? '#006d49' : sale ? '#ffda42' : key === 'brand' ? css(brand.bg) : '#162e42';
    const text = sale ? '#181f2a' : key === 'brand' ? css(brand.fg) : '#ffffff';
    g.fillStyle = bg; g.fillRect(0,y,1024,256);
    if (num) {
      g.fillStyle = key==='straps' ? '#ffd233' : '#f6f7f4'; g.fillRect(18,y+18,200,220);
      g.fillStyle = bg; g.font = '900 135px Arial'; g.textAlign = 'center';
      g.fillText(num,118,y+136,185);
    }
    const x = num ? 250 : 512;
    g.textAlign = num ? 'left' : 'center';
    g.fillStyle = text;
    g.font = '900 '+(sale?56:102)+'px Arial'; g.fillText(title,x,y+(sale?55:99),num?736:940);
    g.font = 'bold '+(sale?133:51)+'px Arial'; g.fillText(sub,x,y+(sale?168:189),num?730:930);
  });
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const pos = [], uv = [], norm = [], idx = [];
  function panel(key,x,y,a,w,h,side=1) {
    const v = names.indexOf(key), base = pos.length/3;
    for (const [i,j] of [[0,0],[1,0],[1,1],[0,1]]) {
      pos.push(r.u0+x+side*(i-.5)*w,fl+y+(j-.5)*h,r.v1-a);
      uv.push(i,1-(v+.99-.98*j)/names.length);
      norm.push(0,0,side);
    }
    idx.push(base,base+1,base+2,base,base+2,base+3);
  }
  for (const row of rows) {
    if (!row.first) continue;
    panel(row.dept,row.b,3.54,row.a-row.d/2-.048,3.34,.835);
  }
  for (const side of [-1,1]) {
    panel('till',desk.b,2.77,desk.a-side*.067,2.92,.73,side);
    panel('straps',display.b,3,display.a-side*.1,3.6,.9,side);
    panel('offer',display.b,1.58,display.a-side*.61,.86,.325,side);
  }
  panel('exit',layout.middle,3.15,.85,3.1,.775,-1);
  panel('brand',layout.middle,3.15,.71,3.1,.775);
  panel('brand',desk.b,.58,desk.a+.58,1.98,.5,-1);
  panel('brand',desk.b,.58,desk.a-.58,1.98,.5);
  panel('screen',desk.b+.76,1.5,desk.a+.069,.61,.37,-1);
  for (const y of [.24,.92,1.6]) for (let i=-2; i<=2; i++)
    panel('pack',display.b+.46*i,y+.536,display.a-.252,.422,.112);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  const mesh = new T.Mesh(geo,print(tex,lighting.uniforms));
  mesh.name = 'Hobby · orientační tabule';
  group.add(mesh);
  return () => { mesh.removeFromParent(); geo.dispose(); mesh.material.dispose(); tex.dispose(); };
}

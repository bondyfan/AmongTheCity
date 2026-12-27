import { artwork } from '../map-props/billboard/posters.js';
import { campaigns } from './campaigns.js';

// One sheet shared by every bus. Leave a gutter on every side for mipmaps.
// Pixel coordinates start at the upper left. Short panels use the tail art.
export const WIDTH = 1536, ROW = 160;
export const HEIGHT = campaigns.length * ROW + 96;
export const widePrint = i => [8, i*ROW+10, 1060, 140];
export const smallPrint = i => [1084, i*ROW+8, 356, 144];
export const digitPrint = d => [d*56+4, HEIGHT-86, 46, 74];
export const fleetMark = [580, HEIGHT-88, 600, 80];

function paint(ctx, layer) {
  ctx.fillStyle = '#' + layer.color.toString(16).padStart(6,'0');
  ctx.beginPath();
  for (const {x,y} of layer.ring) ctx.lineTo(x,y);
  ctx.closePath();
  ctx.fill();
  for (const child of layer.children) paint(ctx, child);
}

function panel(ctx, area, draw) {
  const [x,y,w,h] = area;
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();
  ctx.rect(0,0,w,h);
  ctx.clip();
  draw(w,h);
  ctx.restore();
}

function headline(ctx, text, x, y, maxWidth, px, color, italic=false) {
  ctx.fillStyle = color;
  ctx.font = (italic ? 'italic ' : '') + '900 '+px+'px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text,x,y,maxWidth);
}

// Re-use the original vector illustrations, including cut-outs and highlights.
// Place the type afresh. Letterforms keep their height on the long flank.
export function busSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  campaigns.forEach((c,i) => {
    const master = artwork(c.billboard);
    panel(g,smallPrint(i), (w,h) => {
      if (c.short) return c.short(g,w,h,paint);
      g.scale(w/510,h/240);
      paint(g, master);
    });
    panel(g,widePrint(i), (w,h) => {
      if (c.wide) return c.wide(g,w,h,paint);
      const [x,y,a,b] = c.crop;
      g.fillStyle = '#'+master.color.toString(16).padStart(6,'0');
      g.fillRect(0,0,w,h);
      const icon = at => panel(g,[at,0,144,h], () => {
        g.scale(144/a,h/b);
        g.translate(-x,-y);
        paint(g,master);
      });
      const flip = i%2;
      icon(flip ? w-149 : 5);
      const start = flip ? 0 : 150;
      // The centre of the printed panel meets a maintenance joint.
      const mid = w/2;
      headline(g,c.title,(mid+start)/2,77,mid-start-38,102,c.ink,flip);
      const end = flip ? w-150 : w;
      headline(g,c.line,(mid+end)/2,74,end-mid-50,83,c.accent);
      g.fillStyle = c.accent;
      for (let j=0;j<3;j++) {
        const at = flip ? 8+j*10 : w-12-j*10;
        g.fillRect(at,14,5,h-28);
      }
    });
  });
  const enamel = '#edece7';
  g.fillStyle = enamel;
  g.fillRect(0,HEIGHT-96,WIDTH,96);
  for (let d=0; d<10; d++) panel(g,digitPrint(d), (w,h) =>
    headline(g,String(d),w/2,h*.54,w,82,'#1c2831'));
  panel(g,fleetMark, (w,h) => {
    headline(g,'PARDUBICE',w/2,h*.54,w,94,'#b21e2a');
  });
  return canvas;
}

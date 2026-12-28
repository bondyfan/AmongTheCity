import {createCanvas,loadImage} from '@napi-rs/canvas';
import {readFileSync,writeFileSync} from 'node:fs';

const scene=await loadImage(readFileSync(new URL('../../public/assets/loading/pardubice.webp',import.meta.url)));
const c=createCanvas(1152,648),g=c.getContext('2d');
g.drawImage(scene,0,0,1152,648);
const shade=g.createLinearGradient(0,250,0,645);
shade.addColorStop(0,'#0b101a00');shade.addColorStop(1,'#0b101afd');
g.fillStyle=shade;g.fillRect(0,0,1152,648);
g.fillStyle='#fffcf4';g.font='900 60px "Segoe UI", sans-serif';
g.fillText('AMONG THE CITY',51,528);
g.font='600 21px "Segoe UI", sans-serif';g.fillStyle='#ffa36a';
g.fillText('P A R D U B I C E    /    H L A V N Í   N Á D R A Ž Í',55,569);
writeFileSync('welcome.jpg',c.toBuffer('image/jpeg',94));
const banner=createCanvas(328,628),b=banner.getContext('2d');
b.drawImage(scene,1140,0,490,941,0,0,328,628);
const gradient=b.createLinearGradient(0,360,0,628);
gradient.addColorStop(0,'#080d1800');gradient.addColorStop(1,'#080d18');
b.fillStyle=gradient;b.fillRect(0,360,328,268);
b.font='900 50px "Segoe UI", sans-serif';
b.fillStyle='#fff9f0';b.fillText('AMONG',29,511);
b.fillStyle='#ff9952';b.fillText('THE CITY',28,562,271);
// Uncompressed Windows DIB for the native wizard, bottom scan line first.
const {width,height}=banner;
const bmp=Buffer.alloc(54+width*height*3);
bmp.write('BM');bmp.writeUInt32LE(bmp.length,2);
bmp.writeUInt32LE(54,10);bmp.writeUInt32LE(40,14);
bmp.writeUInt32LE(width,18);bmp.writeUInt32LE(height,22);
bmp.writeUInt16LE(1,26);bmp.writeUInt16LE(24,28);
const bytes=b.getImageData(0,0,width,height).data;
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=4*(y*width+x),offset=54+3*((height-1-y)*width+x);
  bmp[offset]=bytes[i+2];bmp[offset+1]=bytes[i+1];bmp[offset+2]=bytes[i];
}
writeFileSync('setup-art.bmp',bmp);
const icon=await loadImage(readFileSync(new URL('../../public/icons/city-512.png',import.meta.url)));
const tile=createCanvas(256,256);
tile.getContext('2d').drawImage(icon,0,0,256,256);
writeFileSync('app-icon.png',tile.toBuffer('image/png'));

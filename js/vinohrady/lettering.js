// Hand-lettered facades and booths. Keep strokes in their owner's batch
// so a whole row of stalls costs no additional textures or draw calls.
import { K } from '../landmarkskit.js';

const letters={
  H:'0008/0464/6068', T:'0868/3830', U:'080110506168', 2:'0718586765100060',
  A:'003860/1353', C:'6758180701105061', D:'00084867614000',
  E:'60000868/0454', I:'3038/1050/1858', J:'18686150100102',
  K:'0008/0368/2460', L:'080060', M:'0008346860', N:'00086068',
  O:'100107185867615010', P:'00085867655404', R:'00085867655404/3460',
  S:'675818070514546361501001', V:'083068', Y:'083468/3430', Z:'08680060',
};
const spring=['KRASLICE','MED','POMLÁZKY','KERAMIKA','PERNÍK','VEJCE'];
const winter=['PERNÍK','SVAŘÁK','KERAMIKA','MED','DÁRKY','SVÍČKY'];

export function board(F,index,advent) {
  const name=(advent?winter:spring)[index%6];
  inscription(F,name,1.486,2.36,.23,.021);
}

export function inscription(F,name,v,baseline,pitch,scale) {
  const k=F.k, start=-(name.length-1)*pitch/2;
  k.set(0xffedc3,K.metal).gl=.18;
  for(let i=0;i<name.length;i++) {
    if(name[i]===' ')continue;
    const [base,accent]=name[i].normalize('NFD');
    const paths=letters[base].split('/');
    if(accent==='\u030a')paths.push([2,10,3,11,4,10,3,9,2,10]);
    else if(accent)paths.push(accent==='\u030c'?[1,11,3,9,5,11]:[3,9,5,11]);
    for(const run of paths) {
      for(let j=2;j<run.length;j+=2) {
        const a=+run[j-2], b=+run[j-1], c=+run[j], d=+run[j+1];
        const unit=.57/Math.hypot(c-a,d-b), x=unit*(d-b), y=unit*(a-c);
        const p=(u,h)=>F.P(start+i*pitch+(u-3)*scale,v,baseline+h*scale);
        k.quad(p(a-x,b-y),p(c-x,d-y),p(c+x,d+y),p(a+x,b+y),F.nx,0,F.nz);
      }
    }
  }
}

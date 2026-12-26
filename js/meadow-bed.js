// Pale aerial pixels can look like paving through the sparse ring,
// especially where the hay has just been cut. Record only the accepted
// meadow and field roots. The second buffer stays live during a refill.
const SIZE=256, PERIOD=400; // 12 repeats in the 4800 m ground wrap
let current=null, generation=0;
export class MeadowBed {
  constructor(cells) {
    this.previous=new Uint8Array(cells);
    this.next=new Uint8Array(cells);
    this.pixels=new Uint8Array(SIZE*SIZE*4);
    this.scratch=new Uint8Array(this.pixels.length);
    this.version=0;
  }
  begin() {
    this.next.fill(0);
    this.scratch.fill(0);
    this.planted=false;
  }
  add(cell,x,z,tone) {
    this.next[cell]=tone;
    this.planted=true;
    const u=Math.floor(x*(SIZE/PERIOD)-.5),v=Math.floor(z*(SIZE/PERIOD)-.5);
    // Cover the four closest texel centres. Visit roots in world order so
    // that overlapping samples stay identical when the camera moves.
    for(let j=v;j<=v+1;j++) for(let i=u;i<=u+1;i++) {
      const k=4*((i&255)+SIZE*(j&255));
      this.scratch[k]=255;
      this.scratch[k+1]=tone;
    }
  }
  publish(x,z) {
    const old=this.previous, pixels=this.pixels;
    this.previous=this.next;
    this.next=old;
    this.pixels=this.scratch;
    this.scratch=pixels;
    this.x=x;this.z=z;
    this.version=++generation;
    current=this.planted ? this : null;
  }
  dispose() {
    if(current===this) current=null;
  }
}

// Keep the overlay inside the published ring even across a teleport.
export function hasMeadowBed(eye) {
  return !!current && (eye.x-current.x)**2+(eye.z-current.z)**2<45**2;
}

export function uploadMeadowBed(textures) {
  const bed=current;
  if (!bed || textures.bedVersion===bed.version) return;
  textures.device.queue.writeTexture({texture:textures.terrain,origin:[0,0,textures.bedLayer]},
    bed.pixels,{bytesPerRow:SIZE*4},[SIZE,SIZE]);
  textures.bedVersion=bed.version;
}

export const meadowGround=/* wgsl */ `
    if (item.glow.w<0. && distance<104.) {
      let roots=textureSampleLevel(paving,repeatSampler,w/400.,i32(textureNumLayers(paving))-2,0.).rg;
      let cover=smoothstep(.35,.9,roots.r)*(1.-smoothstep(74.,104.,distance))
        *(1.-smoothstep(.0,.32,frame.weather.x));
      let mottle=noise(w*.38);
      let dry=smoothstep(.24,.73,roots.g+.21*(mottle-.5));
      let sod=mix(vec3f(.047,.101,.013),vec3f(.142,.153,.028),dry)*grassTint();
      base=mix(base,sod*(.7+.61*mottle),.92*cover);
      rough=mix(rough,.88,cover);
    }
`;

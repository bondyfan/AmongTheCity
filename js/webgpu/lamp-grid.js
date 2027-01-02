// The streamed lamp set is stable between pole / shop revisions. Keep all
// its pools in world cells, independent of flight height and of the 24 moving
// lights. Each cell has a variable-length range so plazas cannot overflow.
export const lampsMax=2048, cells=104, metres=10, radius=30;
const shopRadius=10;
const records=lampsMax*8;
const ranges=cells*cells+1;
const span=Math.ceil(2*radius/metres)+1;
const words=records+ranges+lampsMax*span*span;
const cell=x=>Math.floor(x/metres)+cells/2;

export function hasLamps(pools) {
  return pools?._on>.002 && pools.pools.visible && pools.count>0 && !!pools.pools.instanceColor;
}

export class LampGrid {
  constructor(device) {
    this.buffer=device.createBuffer({label:'Street lamp cells',size:words*4,
      usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  }

  update(device,pools) {
    if (!hasLamps(pools)) return;
    const {heads,glows,count}=pools, {instanceColor:c,instanceMatrix:m}=pools.pools;
    if (this.source===heads && this.revision===heads.version && this.color===c &&
        this.tint===c.version && this.matrix===m.version && this.count===count &&
        this.glowCount===glows.count && this.cx===pools._bx && this.cz===pools._bz) return;
    const data=this.data ??= new Float32Array(words);
    const starts=new Uint32Array(data.buffer,records*4,ranges);
    const indices=new Uint32Array(data.buffer,(records+ranges)*4);
    const slots=this.slots ??= new Uint32Array(ranges);
    starts.fill(0);
    const cx=pools._bx,cz=pools._bz;
    const assign=(i,write)=>{
      const x=data[8*i],z=data[8*i+2];
      const reach=i>=glows.count ? shopRadius : radius;
      const xmax=Math.min(cells-1,cell(x+reach)), zmax=Math.min(cells-1,cell(z+reach));
      // Distance to the nearest point of each cell, ignoring height.
      // Keep boundary cells and a small margin for float32 positions.
      for (let b=Math.max(0,cell(z-reach));b<=zmax;b++) {
        const dz=Math.max(0,Math.abs((b-cells/2+.5)*metres-z)-metres/2);
        for (let a=Math.max(0,cell(x-reach));a<=xmax;a++) {
          const dx=Math.max(0,Math.abs((a-cells/2+.5)*metres-x)-metres/2);
          if (dx*dx+dz*dz>reach*reach+.1) continue;
          const k=b*cells+a;
          if (write) indices[slots[k]++]=i;
          else starts[k+1]++;
        }
      }
    };
    const n=Math.min(count,lampsMax);
    for(let i=0;i<n;i++) {
      const k=i*8, y=heads.getY(i);
      data[k]=heads.getX(i)-cx;
      data[k+1]=y;
      data[k+2]=heads.getZ(i)-cz;
      const height=Math.max(1,y-m.array[i*16+13]);
      const shop=i>=glows.count;
      // Historic lanterns have enlarged, dimmed projected quads in LightPools.
      // Undo that scale only for the point source, retaining its glass colour.
      const gas=!shop && glows.instanceColor?.getX(i)>2;
      const power=shop ? 5.2 : gas ? 14/.086 : Math.min(68,Math.max(9,height*height*.88));
      data[k+3]=shop ? shopRadius*shopRadius : radius*radius;
      data[k+4]=c.getX(i)*power;
      data[k+5]=c.getY(i)*power*(gas ? .92 : .80);
      data[k+6]=c.getZ(i)*power*(gas ? .94 : .63);
      data[k+7]=gas ? 1 : 0;
      assign(i,false);
    }
    for(let j=1;j<ranges;j++) starts[j]+=starts[j-1];
    slots.set(starts);
    for(let i=0;i<n;i++) assign(i,true);
    device.queue.writeBuffer(this.buffer,0,data.subarray(0,records+ranges+starts[ranges-1]));
    Object.assign(this,{source:heads,revision:heads.version,color:c,tint:c.version,matrix:m.version,count,
      glowCount:glows.count,cx,cz});
  }
}

export const lampGrid = /* wgsl */ `
struct StreetSource { head:vec4f, energy:vec4f }
struct StreetCells {
  lamps:array<StreetSource,${lampsMax}>,
  starts:array<u32,${ranges}>,
  indices:array<u32>,
}
@group(0) @binding(3) var<storage,read> streetCells:StreetCells;
fn streetRange(p:vec3f) -> vec2u {
  let cell=vec2i(floor((p.xz-frame.district.xy)/${metres}.))+${cells/2};
  if (any(cell<vec2i(0)) || any(cell>=vec2i(${cells}))) { return vec2u(0); }
  let k=cell.y*${cells}+cell.x;
  return vec2u(streetCells.starts[k],streetCells.starts[k+1]);
}
`;

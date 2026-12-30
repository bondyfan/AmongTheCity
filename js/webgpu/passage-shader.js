import { CEILING } from '../station-layout.js';

// Floor, skirting, ceiling and tiles share one station-local light map.
// Store the narrow lens image separately from its diffuse footprint.
export const passageSurfaces=/* wgsl */`
fn passageSurface(v:Varying,slot:u32,n:vec3f,eye:vec3f,aa:f32) -> vec3f {
  let info=bones[slot];
  let p=dxLocal(vec2f(info[1].x,-info[1].y),v.position-info[0].xyz);
  let ray=dxLocal(vec2f(info[1].x,-info[1].y),reflect(-eye,n));
  let norm=dxLocal(vec2f(info[1].x,-info[1].y),n);
  let uv=(p.xz-info[2].xy)*info[2].zw;
  let fieldAt=textureSampleLevel(emission,texSampler,uv,0.);
  let grid=items[v.index].glow.xyz;
  let st=select(vec2f(select(p.z,p.x,abs(norm.z)>.65),p.y),p.xz,abs(norm.y)>.65);
  let grain=(noise(st*67.)-.5)*(1.-smoothstep(.007,.04,aa));
  var base=v.tint.rgb*grid.z*(1.+.069*grain);
  if(grid.x>.0) {
    let q=st/grid.xy;
    let edge=min(fract(q),1.-fract(q))*grid.xy;
    let line=1.-smoothstep(.0008,.003+aa,min(edge.x,edge.y));
    let visibility=1.-smoothstep(.015,.083,aa);
    base*=1.+visibility*(.108*(hash(floor(q))-.5)-.38*line);
  }
  let glow=fieldAt.g*(.24+.84*smoothstep(.03,${CEILING},p.y));
  let lamp=vec3f(1.,.959,.887);
  let light=vec3f(.235,.26,.304)+lamp*(.21+.53*glow+.17*norm.y);
  let seam=1.-.52*fieldAt.r*exp(-max(0.,p.y)*3.9);
  var rgb=base*light*seam;
  if(norm.y>.7 && ray.y>.04) {
    let hit=p.xz+ray.xz*((${CEILING}-.11-p.y)/ray.y);
    let at=(hit-info[2].xy)*info[2].zw;
    let image=textureSampleLevel(emission,texSampler,at,0.).b;
    let visible=step(.0,min(min(at.x,at.y),1.-max(at.x,at.y)));
    let fresnel=pow(1.-ray.y,3.);
    rgb+=lamp*seam*image*visible*(.033+.097*fresnel)*(.87+.25*grain);
  }
  return rgb;
}
`;

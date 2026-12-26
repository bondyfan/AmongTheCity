import { ATLAS_N, ATLAS_M, BAYS, CELL_OF, FAMILIES, HOUSE_BLANK } from '../typologycells.js';

const [col,row]=CELL_OF.house.mid[0];
const first=col+row*ATLAS_N, house=FAMILIES.house;

// The same household byte on the shell and on a four-bay wall. Keep the
// sash on the breakable pane's axes. Only the cloth moves behind the glass.
export const houseGlass = /* wgsl */ `
fn housePane(uv:vec2f,behind:vec2f,fw:vec2f,tag:f32,sash:vec3f,reflection:vec3f,lamp:vec3f) -> vec4f {
  let aa=clamp(.5*fw,vec2f(.002),vec2f(.22));
  let edge=min(uv,1.-uv);
  let border=1.-smoothstep(vec2f(.043,.034)-aa,vec2f(.043,.034)+aa,edge);
  let bars=1.-smoothstep(vec2f(.024,.017)-aa,vec2f(.024,.017)+aa,abs(uv-vec2f(.5,.68)));
  let wood=max(max(border.x,border.y),max(bars.x,bars.y));
  let cloth=floor(tag/16.)%4.;
  let linen=select(select(vec3f(.43,.32,.215),vec3f(.19,.265,.265),cloth>.5),
    select(vec3f(.56,.526,.445),vec3f(.315,.161,.096),cloth>2.5),cloth>1.5);
  let drop=tag%16.;
  let hem=1.-min(.94,max(0.,drop-1.)*.083);
  let cover=smoothstep(hem-aa.y,hem+aa.y,behind.y)*step(1.5,drop);
  let slat=cos(behind.y*163.)*(1.-smoothstep(.013,.041,fw.y));
  let side=min(behind.x,1.-behind.x);
  let sweep=.082+.045*cloth+.09*behind.y;
  let curtain=(1.-smoothstep(sweep-aa.x,sweep+aa.x,side))*step(.5,cloth);
  let pleat=cos(behind.x*83.+2.*behind.y)*(1.-smoothstep(.021,.069,fw.x));
  let net=step(128.,tag)*smoothstep(.24-aa.y,.24+aa.y,behind.y);
  let folds=max(.84*curtain,.51*net);
  let room=mix(vec3f(.008,.015,.022),linen*(.57+.17*pleat),folds);
  let textile=mix(room,linen*(.82+.14*slat),cover);
  let day=1.-frame.ambient.w;
  let occlusion=.42+.58*smoothstep(.03,.16,min(edge.x,edge.y));
  let head=.49+.51*smoothstep(.01,.26,1.-uv.y);
  let glass=(textile*day+reflection)*occlusion+lamp*(.63+.37*uv.y)*(1.-.49*cover-.27*folds);
  let frameLight=sash*(.08+.54*day)*(.68+.32*smoothstep(.001,.036,min(edge.x,edge.y)));
  return vec4f(mix(glass,frameLight,wood)*head,max(wood,max(folds,cover)));
}

// A negative sub-texel row also marks panel loggias. Restrict decoding
// to the eight house cells, never to the pin, stores or residential slabs.
fn houseRun(uv:vec2f,lv:f32) -> i32 {
  let cell=i32(uv.x*${ATLAS_N}.)+${ATLAS_N}*i32((1.-uv.y)*${ATLAS_M}.);
  if (cell<${first} || cell>=${first+house.mid+house.ground}) { return 0; }
  let blank=vec4i(${HOUSE_BLANK.map(row=>row.indexOf(1)).join(',')});
  if (i32(uv.x*${ATLAS_N*BAYS}.)%${BAYS}==blank[(cell-${first})%${house.mid}]) { return 0; }
  return clamp(124-i32(round(lv*65535.))%256,0,120);
}
`;

export const distantHouse = /* wgsl */ `
      if (distance<340.) {
        let run=houseRun(v.uv,v.params.z);
        if (run>0) {
          let grid=vec2f(${ATLAS_N*BAYS}.,${ATLAS_M}.);
          let p=v.uv*grid;
          let span=vec2f(${house.frac},${house.band[1]-house.band[0]});
          let uv=(fract(p)-vec2f(${(1-house.frac)/2},${house.band[0]}))/span;
          // Replace the entire opening, including the old atlas bars whose
          // alpha is zero. Keep the lamp on its original room and schedule.
          let fw=pixel*grid/span;
          let aa=clamp(.5*fw,vec2f(.002),vec2f(.25));
          let mask=smoothstep(-aa,aa,min(uv,1.-uv));
          let weight=mask.x*mask.y*(1.-smoothstep(215.,340.,distance));
          if (weight>0.) {
            let fabric=textureLoad(windows,vec2i(size.x-${BAYS}+i32(p.x)%${BAYS},run),0);
            let sky=frame.haze.rgb*.048*(1.-night);
            let color=housePane(uv,uv,fw,round(fabric.a*255.),fabric.rgb,sky,roomLight);
            base*=1.-weight;
            emitted+=(color.rgb-roomLight*tex.a)*weight;
            paneWeight*=1.-weight;
          }
        }
      }
`;

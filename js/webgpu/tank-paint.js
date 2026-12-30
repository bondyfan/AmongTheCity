// Fixed in each part's own coordinates, so the pattern follows traverse,
// elevation and recoil. Only exposed painted plates receive camouflage.
// Other vehicle surfaces use the existing paint and decal paths.
export const tankPaint = /* wgsl */ `
    if (item.more.z<= -2. && rough>.6 && distance<68.) {
      let axes=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
      let p=(v.position-item.model[3].xyz)*axes;
      let bodyPlate=item.more.z== -2.;
      let level=select(1.62+p.y,p.y,bodyPlate);
      let st=vec2f(p.z+.68*p.x+.17*p.y,p.y-.47*p.x+.22*p.z)+item.more.z*3.48;
      let patchwork=noise(st*1.52);
      let swirl=noise(st.yx*3.32+patchwork);
      let fade=1.-smoothstep(41.,68.,distance);
      if (metal>.09 && rough>.7 && item.more.z!= -4.) {
        let field=patchwork+.325*swirl+.086*(noise(st*18.)-.5);
        let brown=smoothstep(.764,.806,field);
        let dark=1.-smoothstep(.471,.508,field);
        let woodland=mix(vec3f(1.),vec3f(.88,.647,.689),brown);
        base*=mix(vec3f(1.),mix(woodland,vec3f(.33,.352,.383),dark),fade);
      }
      if (distance<27.) {
        let nearFade=1.-smoothstep(14.,27.,distance);
        let grit=noise(st*51.);
        let run=noise(vec2f(st.x*30.,p.y*3.7));
        let grain=noise(st*127.);
        base*=1.+nearFade*(.26*(grit-.5)+.19*(grain-.5)+.17*(run-.5));
        let dirt=1.-smoothstep(.18,1.39,level+.35*(swirl-.5)+.31*(grit-.5));
        let specks=smoothstep(.65,.94,grain+.25*(run-.5));
        base=mix(base,vec3f(.144,.112,.073)*(.45+.78*grit),nearFade*dirt*(.32+.49*specks));
        rough=clamp(rough+nearFade*(.16*(grit-.5)+.08*dirt),.46,.98);
      }
    }
`;

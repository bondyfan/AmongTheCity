// The encoded height follows the local water field even on a sloping
// reach. Let damp silt break through the snow, with a reflective film
// confined to the lowest grains, never on a quay or a dirt road.
export const bankLight=/* wgsl */`
    if (layer==4 && abs(streetUV.x-.953125)<.00015 && distance<112.) {
      let height=streetUV.y-.22;
      let silt=noise(w*2.7);
      let gravel=noise(w*16.5);
      let grit=mix(.5,gravel,1.-smoothstep(.017,.077,footprint));
      let reach=1.-smoothstep(68.,112.,distance);
      let line=height+.12*(silt-.5)+.063*(grit-.5);
      let damp=(1.-smoothstep(.028,.21,line))*reach;
      let clay=mix(vec3f(.046,.032,.018),vec3f(.077,.085,.027),silt);
      let sediment=clay*(.53+.9*grit+.18*noise(w*.63));
      base=mix(base,sediment,damp*(.69+.31*frame.weather.x));
      film=(1.-smoothstep(-.012,.077,line))*.81*reach;
      n=normalize(mix(n,vec3f(0.,1.,0.),film*.93));
      rough=mix(rough,.21,film);
    }
`;

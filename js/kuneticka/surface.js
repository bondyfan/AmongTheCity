import { region } from '../regions.js';

// The grass yields to weathered stone on the steeper aprons underneath the
// walls. The quarry itself is a separate jointed surface in the landmark mesh.
export const summitGround=region().czech ? /* wgsl */ `
  if (all(abs(site-vec2f(4030.,-5390.))<vec2f(192.,111.))) {
    let edge=vec2f(192.,111.)-abs(site-vec2f(4030.,-5390.));
    let amount=smoothstep(0.,24.,min(edge.x,edge.y))*(1.-frame.weather.x);
    let st=site+vec2f(.26,.64)*(frame.eye.y+v.position.y);
    let flecks=.56*noise(st*.24)+.34*noise(st*1.77)+.25*noise(st*5.2);
    let ledge=smoothstep(.23,.66,1.-n.y+.58*(flecks-.34));
    let turf=mix(base,vec3f(.126,.112,.067),.43*flecks);
    let tone=mix(turf,vec3f(.132,.12,.099),ledge);
    base=mix(base,tone*(.35+flecks*1.03),amount);
  }
` : '';

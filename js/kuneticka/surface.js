import { region } from '../regions.js';

// The eastern rampart and the grass below the palace are still prominent
// beyond the ordinary turf pass. Only the surveyed ground uses this layer.
// Roads, the courtyard paving and the quarry have their own geometry.
export const summitGround=region().czech ? /* wgsl */ `
  if (all(abs(site-vec2f(4030.,-5390.))<vec2f(192.,111.)) && distance<520.) {
    let edge=vec2f(192.,111.)-abs(site-vec2f(4030.,-5390.));
    let local=site-vec2f(4091.,-5367.);
    let apron=smoothstep(-5.,9.,max(local.x,local.y));
    let amount=smoothstep(0.,24.,min(edge.x,edge.y))*apron
      *(1.-smoothstep(325.,520.,distance))*(1.-smoothstep(0.,.6,frame.weather.x));
    if (amount>0.) {
      // The bank falls to the east and south. Project across that fall,
      // keeping the fine layer in plan so the two scales never stretch together.
      let tilt=vec2f(-.37,-.29);
      let st=local+tilt*(frame.eye.y+v.position.y-300.);
      let sx=dx+tilt*dpx.y;
      let sy=dy+tilt*dpy.y;
      let turn=mat2x2f(.8,.6,-.6,.8);
      let a=textureSampleGrad(paving,groundSampler,local/6.,0,dx/6.,dy/6.);
      let b=textureSampleGrad(paving,groundSampler,turn*st/14.,1,turn*sx/14.,turn*sy/14.);
      let tuft=textureSampleGrad(normals,groundSampler,turn*st/14.,1,turn*sx/14.,turn*sy/14.);
      let grain=clamp(.5+2.35*(a.g-.46)+1.9*(b.g-.49),.04,.97);
      let clump=noise(local*.79);
      let dry=smoothstep(.19,.87,.53*noise(local*.087)+.24*noise(st*.28)+.23*clump+.23*(grain-.5));
      let grass=mix(vec3f(.032,.119,.012),vec3f(.154,.204,.044),dry);
      let straw=grass*mix(grassTint(),vec3f(1.),.54*frame.season.z);
      let face=smoothstep(.28,.58,1.-n.y+.23*(clump-.5)+.22*(grain-.5));
      let rock=mix(vec3f(.054,.049,.036),vec3f(.225,.207,.158),grain);
      let sod=straw*(.42+.97*grain+.25*clump);
      let weight=amount*mix(.48,.92,smoothstep(24.,108.,distance));
      base=mix(base,mix(sod,rock,face),weight);
      let relief=(tuft.xy*2.-1.)*turn;
      n=normalize(n+vec3f(relief.x,0.,relief.y)*weight*.55);
    }
  }
` : '';

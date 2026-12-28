// Fixed guest start shared by the browser reference and the native test.
export function station(){
  localStorage.setItem('atc-uid','station-test');
  sessionStorage.setItem('atc-tab','reference');
  const choice={mode:'single',freeroam:true,name:'Test'};
  localStorage.setItem('atc-look-free','1-m06-m06');
  localStorage.setItem('atc-settings',JSON.stringify({preset:'high',graphicsApi:'webgpu',resScale:1,
    season:'summer',weather:'clear',volume:0.45,chatBubbles:false,mouseLook:false,v:2}));
  sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),from:'cz',to:'cz',
    pose:{x:-31,z:-166.8,heading:-1.96},carry:{devPlace:'Pardubice',live:{name:choice.name,choice}}}));
}

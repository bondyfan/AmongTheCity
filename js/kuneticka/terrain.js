import { crest } from './survey.js';

// The 20 m samples round off the south and west quarry faces. Feather only
// the edge of the survey into the local road-conformed tile.
export function summit(x,z,h) {
  const edge=Math.min(x-3820,4220-x,z+5520,-5280-z);
  if (edge<=0) return h;
  const t=Math.min(1,edge/20);
  return h+(crest(x,z)-h)*t*t*(3-2*t);
}

// Bridge the gaps in the bare-earth returns under the roofs and gate tunnels.
// Grade along the mapped road centre, including the eastern hairpin. Keep
// the ditch between the northern approach and the inner curtain wall.
const terrace=(pts,base,fall=6)=>({pts,closed:true,base,mode:'set',prof:[[-24,0,1],[0,0,1],[fall,0,0]]});
const lane=(pts,base,w)=>({pts,base,mode:'set',prof:[[-w-4,0,0],[-w,0,1],[w,0,1],[w+4,0,0]]});
export const grades=[
  terrace([[3971,-5406],[3993,-5407],[4018,-5393],[4014,-5376],[3983,-5384],[3969,-5391]],310.4),
  terrace([[4018,-5399],[4042,-5395],[4053,-5394],[4050,-5366],[4017,-5375]],311.7),
  terrace([[4050,-5393],[4092,-5393],[4092,-5370],[4084,-5365],[4062,-5363],[4051,-5365]],312.3,7),
  lane([[3880,-5502],[3893,-5503],[3954,-5487],[4014,-5478],[4051,-5472],[4090,-5467],
    [4128,-5466],[4143,-5459],[4153,-5451],[4160,-5440],[4160,-5433],[4157,-5424],
    [4148,-5417],[4139,-5416],[4101,-5424],[4083,-5425],[4041,-5424.5],[4017,-5421],[4011,-5421],
    [3999.7,-5414.6],[3997.6,-5412],[3994.5,-5401]],
    [267,269,275,280,282,284,286.5,288.6,290,291.7,292.4,293.2,294.2,295,300,302,306,308,308.5,309,309.2,310.4],3.1),
  lane([[3994.5,-5401],[3995,-5396],[3998,-5393],[4008,-5388],[4024,-5381],[4051,-5379.4],[4063,-5379]],
    [310.4,310.4,310.4,310.8,311.7,312.1,312.3],3.6),
];

// These paths end at the mouths of the gates. The ordinary leveller lifts
// their ends toward the adjacent ramparts, leaving a step inside each vault.
// Read the graded surface at the same stations used to build the road ribbon.
export function approachGrade(way,profile,terrain) {
  const {gx,gz}=profile;
  if (!gx || !gz || way.br) return profile;
  const [x,z]=way.p[0];
  const hairpin=way.t==='service' && Math.hypot(x-4143.5,z+5459.1)<1;
  const court=way.t==='footway' && way.p.every(([x,z])=>x>3990 && x<4064 && z> -5423 && z< -5376);
  if (!hairpin && !court) return profile;
  const y=Float32Array.from(gx,(x,i)=>terrain.heightAt(x,gz[i]));
  return {...profile,y};
}

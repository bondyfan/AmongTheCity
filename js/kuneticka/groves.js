// Ortho-derived belts. The old quarry is exposed, the apron underneath
// is wooded and the orchard on the north side has much smaller crowns.
// Use the game's tree pipeline so trunks, culling and seasons agree.
export function clearSummit(x,z) {
  if(x<3860||x>4192||z< -5485||z> -5300) return false;
  return (x>3955 && x<4105 && z> -5436 && z< -5358) ||
    (x>4104 && x<4168 && z> -5462 && z< -5315) ||
    (x>3910 && x<3956 && z> -5446 && z< -5396);
}

function belt(x,z) {
  if (x<3760||x>4280||z< -5680||z> -5190||clearSummit(x,z)) return;
  if (z< -5518 && x>3850 && (z< -5568||x>4115)) return 1;
  if(x>3935 && x<4100 && z> -5361 && z< -5310) {
    if(z> -5326 || x<3970 && z> -5356) return 2;
    if(x>4036 && z> -5347) return 4;
    return 3;
  }
  if(x>3960 && x<4111 && z> -5485 && z< -5468) return 1;
  if (x<3961 && z> -5502 && z< -5232 && x>3780) return 2;
  if (x>4158 && z> -5500 && z< -5294 && x<4240) return 2;
  if (z> -5333 && z< -5236-(x-3990)*.13 && x<4220) return 2;

  if (x>3935 && x<4127 && z> -5500 && z< -5482) return 1;
}

export function groves(trees,x0,z0,x1,z1,seedOf,rnd) {
  if(x1<3760||x0>4280||z1< -5680||z0> -5190) return;
  // The courtyard, gateway and hairpin have individual trees amid the open
  // grass. Keep the centreline clear for traffic and the last flight of steps.
  for(const [x,z,h] of [[4005,-5377,9],[4025,-5376,7],[4054,-5373,8],[4055,-5386,8],
    [4042,-5433,12],[4024,-5437,13],[3985,-5420,10],[4116,-5414,6],[4129,-5403,7],
    [4101,-5389,3.9],[4098,-5362,5],[4122,-5353,6],[4130,-5399,7],[4154,-5455,10]]) {
    if(x>=x0 && x<x1 && z>=z0 && z<z1)
      trees.push({x,z,seed:seedOf(71401,x,z),th:h,park:true});
  }
  const n=trees.length;
  for(let i=Math.floor(x0/7);i*7<x1;i++) for(let j=Math.floor(z0/7);j*7<z1;j++) {
    const seed=seedOf(71401,i,j);
    const x=(i+.1+.8*rnd(seed,1))*7,z=(j+.1+.8*rnd(seed,2))*7;
    if(x<x0||x>=x1||z<z0||z>=z1) continue;
    const type=belt(x,z);
    if(!type || rnd(seed,3)>(type===1 ? .69 : type===2 ? .95 : .82)) continue;
    let duplicate=false;
    for(let m=0;m<n;m++) if((trees[m].x-x)**2+(trees[m].z-z)**2<25) {duplicate=true;break;}
    if(duplicate) continue;
    const h=(type===1 ? 7 : type===2 ? 12 : type===4 ? 8 : 3.6)+rnd(seed,5)*(type===2 ? 10 : 4);
    trees.push({x,z,seed,h,forest:true,wild:true});
    if(type===3 && rnd(seed,7)>.49) {
      const px=x-.8-rnd(seed,8)*2.5,pz=z+rnd(seed,9)*2;
      if(px>=x0 && pz<z1 && belt(px,pz)===3)
        trees.push({x:px,z:pz,seed:seedOf(71402,i,j),h:h*.64,forest:true,wild:true});
    }
  }
}

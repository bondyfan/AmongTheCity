import * as T from 'three';
const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos;
const V=(...a)=>new T.Vector3(...a);
export function makeLunaTail(parent,{group,rgb,clamp,sm,mesh}) {
  const root = group(parent);
  root.name = 'Luna tail';
  let seed = 139107;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const mix = (a,b,f) => a+(b-a)*f;
  const steps = 64;
  const row = () => Array.from({length:steps+1}, () => V());
  const curve = points => new T.CatmullRomCurve3(points.map(p => V(...p))).getSpacedPoints(steps);
  const loose = curve([[0,0,0],[4,3,0],[10,5,1],[17,4,3.8],[22,-3,7],
                       [23,-16,11],[20,-29,13],[16,-36,16]]);
  const raised = curve([[0,0,0],[4,3,0],[5,9,0],[2,16,0],[-8,22,0],
                        [-17,21,0],[-26,18,0],[-38,14,0]]);
  const rest = row(), spine = row(), axis = row(), up = row(), side = row();
  const a = V(), b = V(), delta = V();
  let lastBend = -1;
  function shape(bend) {
    // Interpolate directions instead of positions. Swing sideways through the
    // change of pose so opposing tangents cannot collapse the brush.
    for (let i=1;i<=steps;i++) {
      a.subVectors(loose[i],loose[i-1]);
      b.subVectors(raised[i],raised[i-1]);
      const len = mix(a.length(),b.length(),bend);
      a.normalize(); b.normalize();
      const arc = Math.sqrt(Math.max(0,(1-a.dot(b))*.5));
      delta.copy(a).lerp(b,bend);
      delta.z += 4*bend*(1-bend)*arc;
      rest[i].copy(rest[i-1]).addScaledVector(delta.normalize(),len);
    }
    lastBend = bend;
  }

  // Each vertex stores its cross section and a local normal. All layers and
  // the clasp share one indexed geometry, including the outer guard hairs.
  const layout = [], colors = [], indices = [];
  function vertex(u,angle,r,tilt,color,twist=0) {
    const id = colors.length/3, s = Math.min(steps,u*steps), k = Math.min(steps-1,Math.floor(s));
    layout.push(k,s-k,r*cos(angle),r*sin(angle),
                cos(angle+twist)*cos(tilt),sin(angle+twist)*cos(tilt),sin(tilt));
    colors.push(color.r,color.g,color.b);
    return id;
  }
  const tau = 2*pi;
  function join(i,j,k,l) { indices.push(i,j,k, k,j,l); }
  function shell(rows,count,sample) {
    let prev;
    for (let i=0;i<rows;i++) {
      const first = colors.length/3;
      for (let j=0;j<count;j++) {
        sample(i,tau*j/count);
        const next = (j+1)%count;
        if (i) join(prev+j,prev+next,first+j,first+next);
      }
      prev = first;
    }
  }
  const brass = rgb('#d89e59'), leather = rgb('#392734'), bevel = rgb('#ffdc94');
  const clasp = [[0,.68,leather],[.055,.94,leather],[.059,1.05,brass],
    [.063,1.08,bevel],[.068,1.05,brass],[.071,.97,leather],[.089,1.05,leather],
    [.092,1.18,brass],[.096,1.21,bevel],[.1,1.14,brass],[.103,.94,leather]];
  shell(clasp.length,24,(i,ang) => {
    const [u,r,col] = clasp[i];
    vertex(u,ang,r,0,col);
  });

  // Soft, broken bands with a darker collar, warm silver mantle and sable end.
  const profile = [[.088,1.21],[.117,2.64],[.18,4.02],[.285,4.74],[.43,4.93],
    [.61,5.08],[.76,4.86],[.86,4.25],[.936,3.08],[.98,1.64],[1,0]];
  function radius(u) {
    let i=1;
    while (i<profile.length-1 && u>profile[i][0]) i++;
    const [x,y]=profile[i-1], [xx,yy]=profile[i];
    return mix(y,yy,clamp((u-x)/(xx-x)));
  }
  const charcoal = rgb('#372c30'), taupe = rgb('#80695b');
  const silver = rgb('#c7bcab'), cream = rgb('#f2e3cb');
  function coat(u,ang,lightness,frost) {
    const w = u+.012*sin(3*ang+u*12)+.007*cos(7*ang-9*u);
    const mantle = sm((w-.16)/.19)*(1-sm((w-.8)/.16));
    const band = .5+.5*cos(31*w-1.6+.32*sin(ang*4));
    const c = charcoal.clone().lerp(taupe,.08+mantle*(.57+.36*band));
    c.lerp(silver,mantle*(.07+.53*band+.09*cos(ang*2+w*8)));
    return c.lerp(cream,frost).multiplyScalar(lightness);
  }
  shell(54,32,(i,ang) => {
    const u = mix(.088,.998,i/53);
    vertex(u,ang,radius(u)*(.77+.017*sin(ang*9+u*11)),.06,
           coat(u,ang,.74+.1*rand(),0));
  });

  // Fold each lock along a raised ridge. Stagger the roots, split the flow
  // around the spine and comb increasingly fine wisps over the undercoat.
  function layer(count,width,length,reach,variation) {
    for (let i=0;i<count;i++) {
      const begin = .077+.875*(i+rand())/count;
      const ang = i*2.39996323+.16*rand();
      const end = Math.min(.999-.026*rand(),begin+length*(.69+.55*rand()));
      const sweep = (.5-rand())*.36+.09*sin(ang*3+begin*13);
      const curl = .09*(rand()-.5);
      const size = width*(.6+.77*rand())/Math.max(3,radius(begin));
      const height = reach+variation*rand();
      const plume = .026*rand()*sm((end-.81)/.13);
      const light = .81+.34*rand();
      const pale = rand()**5;
      const tint = coat(mix(begin,end,.46),ang,light,.04+pale*.48);
      let prev;
      for (let j=0;j<3;j++) {
        const f = j===0 ? 0 : j===1 ? .49 : .79;
        const u = mix(begin,end,f), center = ang+sweep*f+curl*sin(pi*f);
        const half = size*(j===0 ? .8 : j===1 ? 1 : .53);
        const r = radius(u-plume*f*f)*mix(.704,height,1-(1-f)**2);
        const col = tint.clone().multiplyScalar(j===0 ? .6 : j===1 ? .91 : 1.02);
        const p = vertex(u,center-half,r*.97,.04,col,-.18);
        vertex(u,center,r*1.012,.11,col.clone().multiplyScalar(1.09),.02);
        vertex(u,center+half,r*.97,.07,col,.21);
        if (j) {
          join(prev,prev+1,p,p+1);
          join(prev+1,prev+2,p+1,p+2);
        }
        prev = p;
      }
      const tip = vertex(end,ang+sweep,radius(end-plume)*height,.28,
        tint.lerp(cream,pale*.54).multiplyScalar(.86+.16*rand()));
      indices.push(prev,prev+1,tip,prev+1,prev+2,tip);
    }
  }
  layer(420,.84,.105,.845,.087);
  layer(720,.355,.079,.907,.113);
  layer(970,.105,.067,.952,.141);

  const geom = new T.BufferGeometry();
  const coords = new Float32Array(layout);
  function dynamic(name) {
    const attr = new T.BufferAttribute(new Float32Array(colors.length),3);
    attr.setUsage(T.DynamicDrawUsage);
    geom.setAttribute(name,attr);
    return attr;
  }
  const pos = dynamic('position'), norm = dynamic('normal');
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geom.setIndex(indices);
  geom.boundingSphere = new T.Sphere(V(),72);
  const mat = new T.ShaderMaterial({
    side:T.DoubleSide, vertexColors:true,
    vertexShader:`
      varying vec3 fur, n, view;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        view=-p.xyz; n=normalMatrix*normal; fur=color;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 fur, n, view;
      void main(){
        vec3 N=normalize(n), V=normalize(view);
        float diffuse=dot(N,normalize(vec3(-.38,.8,.54)));
        float rim=1.-abs(dot(N,V));
        float light=.27*smoothstep(-.7,.4,diffuse)+.53*smoothstep(-.22,-.09,diffuse)
                    +.2*smoothstep(.37,.79,diffuse);
        vec3 c=mix(fur*vec3(.59,.53,.65),fur,light);
        c+=vec3(.1,.085,.066)*smoothstep(.59,.71,diffuse);
        float back=dot(N,normalize(vec3(.4,.72,-.78)));
        c=mix(c,vec3(1.,.79,.61),.22*smoothstep(.52,.68,back)+.21*rim*rim);
        gl_FragColor=vec4(c,1.);
      }`
  });
  mesh(root,geom,mat).name = 'Sable brush';

  function pose(t=0,bend=0,motion=0,phase=0) {
    bend = clamp(bend); motion = clamp(motion);
    if (bend!==lastBend) shape(bend);
    for (let i=0;i<=steps;i++) {
      const u=i/steps, d=sm((u-.11)/.89);
      const lag=phase-2.7*u;
      const p=spine[i].copy(rest[i]);
      p.z += d*(1-.48*bend)*(1.56*sin((tau/5.3)*t-3*u)+.43*sin((2*tau/5.3)*t-4*u)+motion*2.65*sin(lag));
      p.y += d*(.51*sin((2*tau/5.3)*t-3.1*u)+motion*.88*cos(lag+.36));
      p.x += d*(1-bend)*(.78*cos((tau/5.3)*t-2.7*u)+motion*.88*sin(lag));
    }
    for (let i=0;i<=steps;i++) {
      const dir=axis[i].subVectors(spine[Math.min(i+1,steps)],spine[Math.max(0,i-1)]).normalize();
      if (!i) side[i].set(0,0,1);
      else side[i].copy(side[i-1]);
      up[i].crossVectors(side[i],dir).normalize();
      side[i].crossVectors(dir,up[i]);
    }
    const p=pos.array, n=norm.array;
    for (let j=0,v=0;j<coords.length;j+=7,v+=3) {
      const k=coords[j], f=coords[j+1], y=coords[j+2], z=coords[j+3];
      const ny=coords[j+4], nz=coords[j+5], nx=coords[j+6];
      const c=spine[k], cc=spine[k+1], h=up[k], hh=up[k+1];
      const s=side[k], ss=side[k+1], d=axis[k], dd=axis[k+1];
      const hx=mix(h.x,hh.x,f),hy=mix(h.y,hh.y,f),hz=mix(h.z,hh.z,f);
      const sx=mix(s.x,ss.x,f),sy=mix(s.y,ss.y,f),sz=mix(s.z,ss.z,f);
      p[v]   = mix(c.x,cc.x,f)+hx*y+sx*z;
      p[v+1] = mix(c.y,cc.y,f)+hy*y+sy*z;
      p[v+2] = mix(c.z,cc.z,f)+hz*y+sz*z;
      n[v]   = mix(d.x,dd.x,f)*nx+hx*ny+sx*nz;
      n[v+1] = mix(d.y,dd.y,f)*nx+hy*ny+sy*nz;
      n[v+2] = mix(d.z,dd.z,f)*nx+hz*ny+sz*nz;
    }
    pos.needsUpdate = norm.needsUpdate = true;
  }
  pose();
  return {root,pose};
}

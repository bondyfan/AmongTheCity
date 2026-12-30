// Bind-space masks follow animation. Only the near face uses the extra
// texture tap, with the current sky, sunlight and local lights as inputs.
export const portraitLight=/* wgsl */ `
    if (kind==GARMENT && v.finish.w>10. && distance<14.) {
      let y=v.finish.z;
      let x=abs(v.params.x);
      let reach=1.-smoothstep(6.,14.,distance);
      let sky=(frame.ambient.rgb+.45*frame.bounce.rgb+.32*frame.sunlight.rgb+pool.diffuse)*.31831;
      let light=clamp(.72*sky+.28*lit,vec3f(.012),vec3f(1.13));
      let energy=clamp(dot(light,vec3f(.3,.55,.15)),.01,1.);
      if (v.finish.w>11.5) {
        // Keep the eye colour in the HG atlas. The cornea and its small
        // highlight share the original iris UVs on both sides.
        let q=(v.finish.xy-vec2f(.4375,.125))*vec2f(select(2048.,-2048.,v.params.x<0.),1024.);
        let radius=length(q);
        let edge=1.-.39*smoothstep(20.,26.,radius)*(1.-smoothstep(26.,33.,radius));
        let white=smoothstep(24.,32.,radius);
        let lid=mix(.13,1.,smoothstep(-15.,10.,q.y))*(1.-.65*smoothstep(35.,69.,radius));
        let iris=mix(vec3f(.005,.004,.003),tex.rgb*vec3f(1.23,1.14,1.07),smoothstep(8.,13.,radius));
        let rim=.046*smoothstep(11.,20.,radius)*(1.-smoothstep(21.,28.,radius))*smoothstep(-4.,11.,q.y);
        let sclera=tex.rgb*vec3f(1.22,1.22,1.31)+vec3f(.042);
        let spot=1.-smoothstep(.2,4.4,length(q-vec2f(15.,-6.)));
        let glint=(q-vec2f(17.,-6.))*vec2f(.132,.088);
        let film=vec3f(.98,1.,1.05)*(.32*spot+.135*exp(-dot(glint,glint)));
        let wet=mix(iris+rim,sclera,white)*lid*edge;
        rgb=mix(rgb,(wet+film)*(light+.23*energy),reach*.96);
      } else if (v.params.w>.5) {
        let mask=smoothstep(-.142,-.105,y)*(1.-smoothstep(.053,.108,y))*
          (1.-smoothstep(.063,.093,x))*smoothstep(.017,.068,-v.params.z);
        let face=vec2f(x,y);
        let orbit=1.-smoothstep(.004,.033,length((face-vec2f(.033,-.006))*vec2f(.77,1.)));
        let cheek=1.-smoothstep(.008,.045,length((face-vec2f(.042,-.030))*vec2f(.83,1.)));
        let lip=1.-smoothstep(.006,.019,length((face-vec2f(0.,-.069))*vec2f(.52,1.)));
        let nose=(1.-smoothstep(.011,.026,x))*smoothstep(-.06,-.041,y)*(1.-smoothstep(-.031,.003,y));
        let throat=1.-smoothstep(-.136,-.096,y);
        let right=normalize(vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x));
        let up=normalize(vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y));
        let viewN=vec3f(dot(n,right),dot(n,up),dot(n,eye));
        let key=clamp(dot(viewN,vec3f(-.47,.54,.71)),0.,1.);
        let form=.78+.30*key+.07*viewN.z-.23*throat;
        let fill=mix(light*form,lit,.24+.12*nose);
        let soft=textureSampleLevel(albedo,texSampler,v.uv,1.65).rgb;
        let pigment=mix(tex.rgb,soft,.38-.24*lip)*mix(vec3f(1.),v.tint.rgb,.39-.16*orbit);
        let tint=vec3f(1.,.992,1.014)+cheek*vec3f(.046,.001,.005)+lip*vec3f(.04,.088,.11);
        let diffuse=pigment*tint*(1.09+.18*orbit+.10*cheek)*fill;
        let rayWorld=reflect(-eye,n);
        let ray=vec3f(dot(rayWorld,right),dot(rayWorld,up),dot(rayWorld,normalize(cross(right,up))));
        let u=-.728*ray.x-.686*ray.z;
        let vStrip=ray.y-.162;
        let strip=exp(-14.5*u*u-8.*vStrip*vStrip)*smoothstep(.15,.83,dot(ray,vec3f(.686,0.,-.728)));
        let zone=smoothstep(.018,.049,-v.params.x)*(1.-smoothstep(.068,.081,-v.params.x));
        let rise=(y+.023)/.010;
        let window=.41*zone*strip*exp(-rise*rise)*smoothstep(.06,.27,viewN.z);
        let roll=pow(max(0.,dot(viewN,vec3f(.68,.24,.693))),33.);
        let gleam=pow(max(0.,dot(viewN,vec3f(-.28,.34,.898))),47.);
        let shine=(window+.080*roll*cheek+.017*gleam+.028*lip*gleam)*vec3f(.91,1.,1.13);
        rgb=mix(rgb,diffuse+shine*energy,.88*mask*reach);
      }
      if (v.finish.x< -.99 && x<.084 && abs(v.finish.y-.016)<.041) {
        // Two independent meshes meet here. Use one sample and soften the
        // discontinuity in their normals, keeping the gradient under the jaw.
        let collar=v.finish.y;
        let source=vec2f(192.,374.)/vec2f(2048.,1024.);
        var uv=source*item.uv.xy+item.uv.zw+source.yx*item.more.xy;
        if (item.more.z>0.) { uv.y=1.-uv.y; }
        let skin=textureSampleLevel(albedo,texSampler,uv,0.).rgb;
        let band=smoothstep(-.025,.008,collar)*(1.-smoothstep(.031,.057,collar));
        let cover=band*(1.-smoothstep(.057,.084,x))*reach;
        let form=.90-.21*smoothstep(-.014,.042,collar)-.09*smoothstep(.04,.081,x);
        rgb=mix(rgb,skin*form*(sky*.89+lit*.11),cover);
      }
    }
`;

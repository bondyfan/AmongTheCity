// The two face atlases have a separate eye island below the portrait.
// Close the skin around it, leaving the iris at its original depth.
export const expression = `
  if (seamFace.x>0. && feature>.5 && feature<1.5 && uv.y<.37) {
    vec3 face = vec3(abs(position.x),position.y-seamFace.x,position.z-seamFace.y);
    float front = 1.-smoothstep(.005,.046,face.z);
    float lids = (1.-smoothstep(.012,.022,abs(face.x-.032))) *
      (1.-smoothstep(.006,.016,abs(face.y))) * front;
    float shut = seamFace.z * lids;
    transformed.y -= (face.y+.002)*shut*.97;
    transformed.z -= shut*.003;
    float smile = (1.-smoothstep(.009,.032,length(vec2(face.x-.027,face.y+.065))))*front;
    transformed.y += smile * seamStrength * (seamCut.x>.5 ? .0038 : .0016);
    if (seamCut.x>.5 && seamCut.y>.5) {
      // Slightly fuller cheeks and a narrower chin on the second visitor.
      transformed.x *= 1.+seamStrength*front*(.07*exp(-800.*face.y*face.y)
        -.115*smoothstep(.04,.081,-face.y));
    }
  }
  if (feature<.5 && seamFace.w>.5) {
    float panel = 1.-smoothstep(.139,.19,abs(position.x));
    float waist = smoothstep(.926,.985,position.y)*(1.-smoothstep(1.09,1.31,position.y));
    float gather = sin(74.*position.y+12.*position.x+1.6*sin(28.*position.x));
    float blade = smoothstep(1.10,1.26,position.y)*(1.-smoothstep(1.33,1.45,position.y));
    transformed += normal*seamStrength*panel*(waist*(.005+.003*gather)
      +blade*smoothstep(.013,.083,position.z)*(.005+.005*cos(55.*position.x)));
  }
`;

export const portrait = `
    if (seamFace.x>0.) {
      vec3 h = vec3(x,y-seamFace.x,z-seamFace.y);
      float orb = smoothstep(.47,.52,clothUV.y) * (1.-smoothstep(.018,.028,abs(h.x-.032))) *
        (1.-smoothstep(.017,.029,abs(h.y))) * (1.-smoothstep(.01,.029,h.z));
      float skinMask = (1.-hair)*(1.-orb) * smoothstep(.011,.096,dyed.r-dyed.b);
      float cheek = 1.-smoothstep(.008,.041,length((h-vec3(.047,-.029,.006))*vec3(1.,.89,.77)));
      float brow = 1.-smoothstep(.003,.026,length(h.xy-vec2(.033,.006)));
      float ear = smoothstep(.069,.084,h.x)*smoothstep(.042,.10,h.z);
      float lip = 1.-smoothstep(.003,.013,length((h.xy-vec2(.001,-.065))*vec2(.43,1.)));
      float warm = .36*cheek + .49*ear + .29*lip;
      float pore = fract(52.982*fract(dot(floor(clothUV*vec2(863.,771.)),vec2(.06711,.00584))))-.5;
      float detail = 1.-smoothstep(.0008,.0023,pixel);
      dyed *= 1.+skinMask*(warm*vec3(.205,-.132,-.104) + .064*detail*pore);
      rough = mix(rough,.57+.083*pore*detail+.082*ear,skinMask);
      relief += .000105*pore*skinMask*detail;
      // The upper lid shades the sclera. Let the existing light rig
      // catch the smooth cornea and play a softer highlight across skin.
      dyed *= 1.-.37*orb*smoothstep(-.004,.003,h.y);
      rough = mix(rough,.19,orb);
      dyed *= 1.-.09*brow*skinMask;
    }
`;

export const shirt = `
    if (seamFace.w>.5) {
      // Back yoke, centre pleat, rolled cuffs and the oblique folds
      // radiating from a hand planted at the belt.
      float back = panel*smoothstep(.015,.085,z);
      float yoke = seamLine(y-1.382+.087*x,.0032,.56*pixel);
      float tuck = seamLine(x-.019-.012*(1.38-y),.004,.008)
        *smoothstep(1.15,1.29,y)*(1.-smoothstep(1.37,1.388,y));
      float pulling = seamLine(y-1.15+.48*x,.067,.135)*smoothstep(.045,.15,x);
      float crease = sin(109.*y+42.*x+1.3*sin(38.*x)+z*22.);
      float hem = seamLine(y-.913-.01*cos(19.*x),.005,pixel*.73)*panel;
      float cuff = seamLine(x-.397+.46*(y-1.23),.019,.025)*(1.-skin);
      float wrinkle = crease*pulling*back+sin(134.*y-91.*x)*cuff;
      float gather = (1.-skin)*(.092*wrinkle-.15*hem-.138*back*(yoke+.63*tuck));
      relief += .0018*wrinkle+.00062*(hem+back*(yoke+tuck));
      float thread = .014*cos(clothUV.x*1850.)+.01*sin(clothUV.y*1490.);
      dyed *= 1.+gather+thread*(1.-smoothstep(.001,.0035,pixel))*back;
    }
`;

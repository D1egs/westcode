// The OllieCode wallpaper shader (from the original app), one fragment shader with twenty-two scenes.
export const FRAG = `
precision mediump float;
uniform vec2 uRes; uniform float uT; uniform vec2 uM; uniform float uMA;
uniform vec3 uA; uniform vec3 uB; uniform vec3 uBg; uniform float uI; uniform int uMode; uniform float uLight;

float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<3;i++){v+=a*noise(p);p=r*p*2.02;a*=.5;}return v*1.0714;}

vec3 env(vec3 r){
  float top=smoothstep(.2,1.,r.y);
  float band=exp(-pow((r.y-.55)*7.,2.))*.9;
  float side=pow(max(0.,r.x),6.)*.7;
  vec3 c=uBg*1.4+vec3(.02);
  c+=vec3(1.)*band*(.6+.4*sin(r.x*3.+uT*.2));
  c+=uA*top*.5+uB*side+uA*pow(max(0.,-r.y),3.)*.35;
  return c;
}

vec3 sweep(vec2 p){
  float t=uT*.05; vec3 c=uBg*.6;
  for(int i=0;i<3;i++){
    float fi=float(i);
    float x=p.x*.9-p.y*(.55+.1*fi)+.35*sin(p.y*1.4+t*2.+fi*2.3)+.15*fbm(p*.8+t+fi)-.25+fi*.42;
    float edge=smoothstep(.0,.55,x)*exp(-x*x*(1.6+fi));
    float sheen=exp(-pow((x-.06)*9.,2.))*.35;
    c+=mix(vec3(.55),uA*.6+.25,.25)*(edge*.22+sheen)*(1.-fi*.25);
  }
  return c+uA*.03*exp(-length(p-uM)*2.)*uMA;
}

vec3 chrome(vec2 p){
  p*=.75; float t=uT*.12;
  vec2 q=vec2(fbm(p+t),fbm(p+vec2(5.2,1.3)-t));
  vec2 w=p+2.2*q+uM*.25*uMA;
  float h=fbm(w); float e=.015;
  vec3 n=normalize(vec3(-(fbm(w+vec2(e,0.))-h),-(fbm(w+vec2(0.,e))-h),e*1.4));
  vec3 c=env(reflect(vec3(0.,0.,-1.),n))*.85;
  vec3 iri=.5+.5*cos(6.2831*(h*1.6+vec3(0.,.33,.67))+t*2.);
  c=mix(c,c*mix(uA,iri,.35)*1.6,.45);
  return c*(.55+.6*h);
}

vec3 silk(vec2 p){
  float t=uT*.08; vec3 c=uBg;
  for(int i=0;i<4;i++){
    float fi=float(i);
    float y=p.y+.25*sin(p.x*1.3+t*3.+fi*1.7)+.12*sin(p.x*3.1-t*2.+fi)+fbm(p*1.2+t+fi)*.18-.16*fi+.24;
    float band=exp(-y*y*90.)*.7+exp(-y*y*7.)*.14;
    c+=mix(uA,uB,.5+.5*sin(fi*1.9+p.x+t))*band*(.6+.4*sin(p.x*8.+t*6.+fi));
  }
  return c+uA*.08*exp(-length(p-uM)*2.)*uMA;
}

vec3 caustic(vec2 p){
  vec2 q=mod((p*.9+uM*.08*uMA)*6.2831,6.2831)-250.; float t=uT*.35;
  vec2 i=q; float c=1.;
  for(int n=0;n<4;n++){
    float tt=t*(1.-(3.5/float(n+1)));
    i=q+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
    c+=1./length(vec2(q.x/(sin(i.x+tt)/.005),q.y/(cos(i.y+tt)/.005)));
  }
  c/=4.; c=1.17-pow(c,1.4); float v=clamp(pow(abs(c),8.),0.,1.);
  return mix(uBg,uB*.35,.5-p.y*.4)+mix(uA,vec3(1.),.4)*v*.55;
}

vec3 ink(vec2 p){
  float t=uT*.05;
  vec2 q=vec2(fbm(p*1.2+t),fbm(p*1.2+vec2(3.1,7.7)-t));
  vec2 r=vec2(fbm(p+3.*q+vec2(1.7,9.2)+t*2.),fbm(p+3.*q+vec2(8.3,2.8)));
  float f=fbm(p+2.5*r+uM*.3*uMA);
  vec3 c=mix(uBg,uB*.55,clamp(f*f*2.,0.,1.));
  c=mix(c,uA*.9,clamp(length(q)*.55,0.,1.)*f);
  c+=pow(h21(floor(p*260.)),400.)*.6;
  return c*(.7+f*.6);
}

// Aura: soft colour fields drifting past each other
vec3 mesh(vec2 p){
  float t=uT*.07; vec3 c=uBg;
  for(int i=0;i<5;i++){
    float fi=float(i);
    vec2 ci=vec2(sin(t*(.7+fi*.13)+fi*2.4)*.7,cos(t*(.6+fi*.11)+fi*1.7)*.38);
    vec3 col=mix(uA,uB,fract(fi*.37));
    c+=col*.32*exp(-dot(p-ci,p-ci)*(2.2+fi*.4));
  }
  c+=uA*.08*exp(-dot(p-uM,p-uM)*4.)*uMA;
  return c;
}

// Dunes: layered ridges catching a low light
vec3 dunes(vec2 p){
  float t=uT*.03; vec3 c=uBg+uA*.06*smoothstep(-.2,.6,p.y);
  for(int i=0;i<5;i++){
    float fi=float(i);
    float y=.16*sin(p.x*(1.2+fi*.35)+fi*1.9+t*(1.+fi*.2))+.06*fbm(vec2(p.x*2.+fi*7.,t))+.28-fi*.17;
    float d=y-p.y;
    vec3 shade=mix(uBg*1.2,mix(uB,uA,fi/4.)*.32,.55+fi*.08);
    float rim=exp(-max(d,0.)*28.)*.45;
    c=mix(c,shade+uA*rim*(1.-fi*.12),smoothstep(-.004,.004,d));
  }
  return c;
}

// Horizon: a calm perspective grid under a glowing sky
vec3 horizon(vec2 p){
  float t=uT*.25; vec3 c=uBg;
  float hz=-.08;
  c+=mix(uB,uA,.5)*.22*exp(-abs(p.y-hz)*5.);
  float sun=length(p-vec2(0.,hz+.12));
  c+=uA*.35*smoothstep(.2,.17,sun)*step(hz,p.y)*(.6+.4*step(.5,fract(p.y*40.-t*.4)));
  if(p.y<hz){
    float z=.25/(hz-p.y);
    vec2 g=vec2(p.x*z,z+t);
    vec2 l=abs(fract(g)-.5);
    float line=smoothstep(.06*z,.0,min(l.x,l.y)*1.);
    c+=uA*line*.5*exp(-z*.18);
  }
  return c;
}

// Starfield: depth layers drifting toward you
vec3 stars(vec2 p){
  vec3 c=uBg+uB*.05*fbm(p*1.5+uT*.01);
  for(int i=0;i<3;i++){
    float fi=float(i);
    float s=6.+fi*7.;
    vec2 q=(p+uM*.03*uMA*(fi+1.))*s+vec2(uT*.04*(fi+1.),fi*9.);
    vec2 id=floor(q); vec2 f=fract(q)-.5;
    float r=h21(id+fi*13.);
    vec2 off=vec2(h21(id*1.7),h21(id*2.3))-.5;
    float d=length(f-off*.6);
    float tw=.6+.4*sin(uT*(1.+r*3.)+r*40.);
    c+=mix(vec3(1.),uA,r)*smoothstep(.05*(1.-fi*.2),.0,d)*step(.72,r)*tw*(1.2-fi*.3);
  }
  return c;
}

// Prism: beams of light splitting into colour
vec3 prism(vec2 p){
  float t=uT*.04; vec3 c=uBg;
  float a=atan(p.y+.6,p.x)+t;
  float l=length(p+vec2(0.,.6));
  for(int i=0;i<3;i++){
    float fi=float(i);
    float b=pow(abs(sin(a*3.+fi*.06+sin(t*2.)*.3)),60.);
    vec3 ch=fi==0.?uA:fi==1.?uB:mix(uA,uB,.5)+.15;
    c+=mix(ch,uA,.5)*b*.45*exp(-l*.9);
  }
  c+=uA*.12*exp(-l*2.2);
  return c;
}


// ---- WestCode additions ----
vec3 aurora(vec2 p){
  float t=uT*.06; vec3 c=uBg;
  for(int i=0;i<3;i++){ float fi=float(i);
    float y=p.y-.1-fi*.12-.18*fbm(vec2(p.x*1.4+fi*3.,t+fi));
    float curtain=exp(-y*y*30.)*smoothstep(-.1,.4,-y+.3);
    float rays=.6+.4*noise(vec2(p.x*24.+fi*5.,t*4.));
    c+=mix(uA,uB,fi/2.)*curtain*rays*.5; }
  c+=pow(h21(floor(p*200.)),300.)*.5*step(0.,p.y);
  return c;
}
vec3 plasma(vec2 p){
  float t=uT*.3;
  float v=sin(p.x*4.+t)+sin(p.y*5.-t*.8)+sin((p.x+p.y)*3.+t*1.3)+sin(length(p-uM*.5*uMA)*7.-t*1.7);
  return mix(uBg,mix(uA,uB,.5+.5*sin(v*1.4)),.32+.18*sin(v*2.));
}
vec3 waves(vec2 p){
  float t=uT*.15; vec3 c=uBg;
  for(int i=0;i<6;i++){ float fi=float(i);
    float y=p.y+.35-fi*.13+.05*sin(p.x*(2.+fi*.4)+t*(1.+fi*.3)+fi);
    c+=mix(uA,uB,fi/5.)*(exp(-y*y*2500.)*.7+exp(-y*y*60.)*.05); }
  return c;
}
vec3 synth(vec2 p){
  float t=uT*.3; vec3 c=mix(uBg,uB*.35,smoothstep(-.1,.5,p.y));
  float hz=-.05;
  vec2 sp=p-vec2(0.,hz+.2); float sun=length(sp);
  float stripes=step(.0,sin((p.y-hz)*80.-t*2.))+step(.3,p.y-hz);
  c=mix(c,mix(uA,uB,clamp((p.y-hz)*3.,0.,1.)),smoothstep(.24,.235,sun)*min(stripes,1.)*step(hz,p.y));
  if(p.y<hz){ float z=.2/(hz-p.y); vec2 g=vec2(p.x*z,z+t);
    vec2 l=abs(fract(g)-.5); c=mix(uBg*.6,c,.2)+uA*smoothstep(.05*z,0.,min(l.x,l.y))*.8*exp(-z*.12); }
  return c;
}
vec3 topo(vec2 p){
  float h=fbm(p*1.6+uT*.015+uM*.15*uMA);
  float lines=abs(fract(h*14.)-.5);
  float l=smoothstep(.06,.0,lines);
  float major=smoothstep(.04,.0,abs(fract(h*14./5.)-.5)*5.);
  return uBg+mix(uA,uB,h)*(l*.18+major*.18);
}
vec3 voronoi(vec2 p){
  p*=4.; vec2 i=floor(p),f=fract(p); float d1=8.,d2=8.; float id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y));
    vec2 o=vec2(h21(i+g),h21(i+g+17.)); o=.5+.4*sin(uT*.4+6.2831*o);
    float d=length(g+o-f); if(d<d1){d2=d1;d1=d;id=h21(i+g+3.);} else if(d<d2)d2=d; }
  float edge=smoothstep(.06,.0,d2-d1);
  return uBg+mix(uA,uB,id)*(.08+.1*(1.-d1))+uA*edge*.35;
}
vec3 clouds(vec2 p){
  float t=uT*.02;
  float f=fbm(p*1.3+vec2(t,0.))*.6+fbm(p*2.7-vec2(t*1.5,0.))*.4;
  vec3 sky=mix(uBg,uB*.3,smoothstep(-.5,.6,p.y));
  return mix(sky,mix(uA,vec3(1.),.5)*.55,smoothstep(.45,.85,f));
}
vec3 warp(vec2 p){
  vec3 c=uBg; float t=uT*.5;
  float a=atan(p.y,p.x); float r=length(p);
  for(int i=0;i<3;i++){ float fi=float(i);
    float seg=floor(a*40./6.2831+fi*.5); float sd=h21(vec2(seg,fi));
    float z=fract(sd*7.+t*(.3+sd*.4)+fi*.3);
    float streak=smoothstep(.02,.0,abs(r-z*1.2))*step(.6,sd);
    c+=mix(vec3(1.),uA,sd)*streak*z*1.5; }
  return c+uA*.1*exp(-r*4.);
}
vec3 liquid(vec2 p){
  float t=uT*.08;
  vec2 q=p+.4*vec2(sin(p.y*2.+t*3.),cos(p.x*2.-t*2.));
  q+=.25*vec2(sin(q.y*3.-t),cos(q.x*3.+t))+uM*.2*uMA;
  float k=.5+.5*sin(q.x*2.+q.y*2.);
  return mix(uBg,mix(uA,uB,k),.25+.2*sin(q.x*3.+t));
}
vec3 sunset(vec2 p){
  float t=uT*.02; vec3 c=mix(uA*.55,uB*.25+uBg,smoothstep(-.1,.5,p.y));
  c+=uA*.6*exp(-length(p-vec2(.15,-.02))*5.);
  for(int i=0;i<3;i++){ float fi=float(i);
    float base=-.12-fi*.12;
    float mesa=base+.12*step(.0,sin(p.x*(1.5+fi)+fi*2.+t))*smoothstep(.0,.05,abs(fract(p.x*(.8+fi*.3)+fi)-.5)-.15)+.02*fbm(vec2(p.x*5.,fi));
    c=mix(c,uBg*(.9-fi*.2)+uB*.08,step(p.y,mesa)); }
  return c;
}
vec3 canyon(vec2 p){
  float t=uT*.02; vec3 c=uBg+uA*.08*smoothstep(-.3,.5,p.y);
  for(int i=0;i<4;i++){ float fi=float(i);
    float y=.25-fi*.16+.12*fbm(vec2(p.x*1.5+fi*4.+t*(fi+1.),fi));
    float layer=step(p.y,y);
    vec3 col=mix(uA,uB,fi/3.)*(.35-fi*.06)+uBg*.5;
    float strata=.9+.1*sin(p.y*90.+fbm(p*3.)*6.);
    c=mix(c,col*strata,layer); }
  return c;
}

vec3 embers(vec2 p){ vec3 c=uBg;
  for(int i=0;i<3;i++){ float fi=float(i);
    vec2 q=p*(4.+fi*3.); q.y-=uT*(.3+fi*.2);
    vec2 id=floor(q), f=fract(q)-.5; float r=h21(id+fi*17.);
    float d=length(f-vec2((r-.5)*.5*sin(uT+r*6.),0.));
    c+=mix(uA,uB,r)*smoothstep(.12*r,0.,d)*(.5+.5*sin(uT*2.+r*9.))*.8*uI; }
  return c; }
vec3 moire(vec2 p){ float a=sin(length(p-uM*.5*uMA-vec2(.15,0.))*70.-uT*2.);
  float b=sin(length(p+uM*.5*uMA+vec2(.15,0.))*70.+uT*2.);
  return mix(uBg,mix(uA,uB,.5+.5*b),(a*b*.5+.5)*.3*uI); }
vec3 dustwind(vec2 p){ float y=p.y*18.; float s=noise(vec2(p.x*3.-uT*1.5,y));
  float streak=smoothstep(.7,1.,s)*exp(-abs(fract(y)-.5)*8.);
  return uBg+(uA*streak*.5+uB*.08*fbm(p*2.+uT*.1))*uI; }
vec3 lissajous(vec2 p){ float d=1e3;
  for(int i=0;i<40;i++){ float t=float(i)*.16+uT*.3;
    d=min(d,length(p-vec2(sin(t*2.+uT*.2),sin(t*3.))*.45)); }
  return uBg+mix(uA,uB,.5+.5*sin(uT))*smoothstep(.025,.0,d)*1.2*uI; }
vec3 rain(vec2 p){
  vec3 c=uBg; vec2 q=p*vec2(28.,1.);
  float col=floor(q.x); float r=h21(vec2(col,3.));
  float y=fract(p.y*.6+uT*(.15+r*.25)+r);
  float trail=pow(y,6.)*step(.35,r);
  float glyph=step(.5,h21(vec2(col,floor(p.y*40.)+floor(uT*6.*r))));
  c+=uA*trail*glyph*.7+vec3(.8,1.,.8)*smoothstep(.97,1.,y)*step(.35,r)*.4;
  return c;
}

vec3 matrix(vec2 p){ vec2 g=vec2(46.,26.); vec2 q=p*g; float col=floor(q.x);
  float r=h21(vec2(col,7.)); float sp=.35+r*.9; float head=fract(-uT*sp*.25+r*9.);
  float row=fract(q.y/g.y+.5); float d=mod(head-row+1.,1.);
  vec2 c=fract(q); vec2 cell=floor(q);
  float flick=floor(uT*(1.5+r*5.));
  float bit=step(.45,h21(floor(c*vec2(4.,6.))+cell*3.1+flick*step(d,.12)));
  float on=bit*step(.12,c.x)*step(c.x,.88)*step(.08,c.y)*step(c.y,.92);
  float trail=pow(max(1.-d*1.6,0.),2.5);
  return uBg+uA*on*trail*1.1+vec3(.75,1.,.8)*on*step(d,.018)*.9; }
vec3 contour(vec2 p){ vec2 m=uM*vec2(uRes.x/uRes.y,1.)*.5;
  float h=fbm(p*1.8+uT*.02)+.45*exp(-dot(p-m,p-m)*7.)*uMA;
  float k=h*16.; float l=abs(fract(k)-.5)*9.;
  float line=(1.-clamp(l,0.,1.))*(.35+.65*step(.8,fract(k/5.)));
  return uBg+mix(uA,uB,h)*line*.75; }
vec3 galaxy(vec2 p){ float a=atan(p.y,p.x),r=length(p);
  float arm=pow(.5+.5*cos(a*2.-log(r+.02)*5.+uT*.08),3.);
  vec3 c=uBg+mix(uA,uB,clamp(r*1.6,0.,1.))*arm*exp(-r*2.4)*1.3+uA*exp(-r*14.)*.8;
  float s=h21(floor(p*180.)); c+=vec3(step(.996,s))*(.5+.5*sin(uT*2.+s*40.));
  return c; }
vec3 fireflies(vec2 p){ vec3 c=uBg; for(int i=0;i<28;i++){ float f=float(i);
  vec2 q=(vec2(h21(vec2(f,1.)),h21(vec2(f,2.)))-.5)*vec2(1.8,1.)+.12*vec2(sin(uT*.3+f),cos(uT*.37+f*1.7));
  float g=.0012/dot(p-q,p-q); c+=mix(uA,uB,h21(vec2(f,3.)))*g*(.55+.45*sin(uT*1.4+f*3.)); } return c; }
vec3 neon(vec2 p){ float y=p.y+.12; vec3 c=uBg+uB*exp(-abs(y)*10.)*.35;
  if(y<0.){ float z=.35/(-y); vec2 g=vec2(p.x*z,z+uT*.7); vec2 f=abs(fract(g)-.5);
    float l=1.-smoothstep(0.,.045*z,min(f.x,f.y)*1.);
    c+=mix(uA,uB,.5+.5*sin(uT*.2))*l*exp(-z*.12)*.9; }
  else { float s=length(p-vec2(0.,.12)); c+=uA*smoothstep(.26,.25,s)*step(.0,sin((p.y-.12)*60.)+.6)*.8; }
  return c; }
vec3 blobs(vec2 p){ float s=0.; for(int i=0;i<6;i++){ float f=float(i);
  vec2 c=.38*vec2(sin(uT*.17+f*2.1),cos(uT*.21+f*1.3))*vec2(1.5,1.); s+=.045/dot(p-c,p-c); }
  float e=smoothstep(1.2,1.5,s); return mix(uBg,mix(uB,uA,smoothstep(1.5,7.,s)),e*.85)+uA*smoothstep(1.,1.2,s)*(1.-e)*.25; }
vec3 curtains(vec2 p){ float x=p.x*2.5+fbm(vec2(p.x*1.5,uT*.07))*2.;
  float band=smoothstep(-.3,.3,p.y)*exp(-abs(p.y-.15-.12*sin(x+uT*.1))*3.5);
  float rays=.55+.45*fbm(vec2(p.x*22.,uT*.25));
  return uBg+mix(uA,uB,fbm(vec2(x,uT*.05)))*band*rays*1.2; }

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  vec3 c;
  if(uMode==5) c=sweep(p);
  else if(uMode==1) c=chrome(p); else if(uMode==2) c=silk(p);
  else if(uMode==3) c=caustic(p); else if(uMode==4) c=ink(p);
  else if(uMode==6) c=mesh(p); else if(uMode==7) c=dunes(p);
  else if(uMode==8) c=horizon(p); else if(uMode==9) c=stars(p);
  else if(uMode==11) c=aurora(p); else if(uMode==12) c=plasma(p);
  else if(uMode==13) c=waves(p); else if(uMode==14) c=synth(p);
  else if(uMode==15) c=topo(p); else if(uMode==16) c=voronoi(p);
  else if(uMode==17) c=clouds(p); else if(uMode==18) c=warp(p);
  else if(uMode==19) c=liquid(p); else if(uMode==20) c=sunset(p);
  else if(uMode==21) c=canyon(p); else if(uMode==22) c=rain(p); else if(uMode==23) c=embers(p); else if(uMode==24) c=moire(p); else if(uMode==25) c=dustwind(p); else if(uMode==26) c=lissajous(p); else if(uMode==27) c=matrix(p); else if(uMode==28) c=contour(p); else if(uMode==29) c=galaxy(p); else if(uMode==30) c=fireflies(p); else if(uMode==31) c=neon(p); else if(uMode==32) c=blobs(p); else if(uMode==33) c=curtains(p);
  else c=prism(p);
  c=mix(uBg,c,uI);
  if(uLight>.5){
    // light themes: the scene becomes soft colour on paper instead of light on black
    vec3 add=max(c-uBg,0.);
    float k=clamp(dot(add,vec3(.5)),0.,1.);
    vec3 hue=add/max(max(add.r,max(add.g,add.b)),.001);
    c=mix(uBg,uBg*mix(vec3(1.),hue,.32),clamp(k*1.6,0.,1.));
  } else {
    c*=1.-.35*pow(length(uv-.5)*1.25,2.2);
  }
  c+=(h21(gl_FragCoord.xy+uT)-.5)/255.;
  gl_FragColor=vec4(c,1.);
}
`;

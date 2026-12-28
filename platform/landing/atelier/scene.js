/* 3D-коктейль. Чотири проходи: фон з назвою → лід, цедра, бульбашки → напій → скло.
   Кожен наступний шар заломлює попередній, тому крізь скло видно літери й бар. */
import * as T from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = t => t * t * (3 - 2 * t);

/* Поглинання світла: чим більше число, тим менше цього кольору проходить крізь напій */
const DRINK = { amber: [.13, .98, 3.3], wine: [.11, 2.95, 3.7], green: [1.15, .34, 2.7], blue: [1.55, 2.1, .22], black: [1.5, 2.7, 3.9] };
const BASE = [.1, .62, 2.3];
const H = 2.15, Y0 = .33, YMAX = 1.72, RI = .885;

const COMMON = /* glsl */`
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform vec3 uCam;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
float box(float x,float c,float w,float s){return smoothstep(w+s,w-s,abs(x-c));}
/* студійне світло: два софтбокси, смуга зверху, теплі лампи за баром */
vec3 env(vec3 d){
 float a=atan(d.x,d.z);
 vec3 c=vec3(.014,.009,.009)+vec3(.05,.02,.012)*smoothstep(-.2,.9,d.y);
 c+=vec3(1.,.96,.92)*3.2*box(a,-1.2,.17,.035)*box(d.y,.12,.62,.06);
 c+=vec3(1.,.86,.74)*1.7*box(a,1.42,.06,.02)*box(d.y,.1,.66,.05);
 c+=vec3(1.,.93,.86)*1.5*box(d.y,.88,.05,.03);
 c+=vec3(1.,.55,.26)*1.1*box(abs(a),2.55,.13,.05)*box(d.y,.2,.2,.07);
 return c;}
`;
const VERT = /* glsl */`
varying vec3 vN,vP,vVN,vL; varying vec2 vUv;
void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vL=position;vUv=uv;vN=normalize(mat3(modelMatrix)*normal);vVN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*viewMatrix*w;}`;

/* поверхня обертання; f(θ,y) зменшує радіус там, де грані */
const lathe = (pts, seg, cut) => {
 const pos = [], uv = [], idx = [], n = pts.length;
 for (let i = 0; i <= seg; i++) for (let j = 0; j < n; j++) {
  const a = i / seg * Math.PI * 2, [r0, y, c] = pts[j], r = r0 - (c && cut ? cut(a, y) * c : 0);
  pos.push(Math.sin(a) * r, y, Math.cos(a) * r); uv.push(i / seg, j / (n - 1));
 }
 for (let i = 0; i < seg; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1); }
 const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
 /* зшити нормалі на шві */
 const N = g.attributes.normal; for (let j = 0; j < n; j++) { const k = seg * n + j, x = N.getX(j) + N.getX(k), y = N.getY(j) + N.getY(k), z = N.getZ(j) + N.getZ(k), l = Math.hypot(x, y, z) || 1; N.setXYZ(j, x / l, y / l, z / l); N.setXYZ(k, x / l, y / l, z / l); }
 return g;
};
const tri = x => 1 - Math.abs((x - Math.floor(x)) * 2 - 1);
const cut = (a, y) => { const u = a / (Math.PI * 2) * 13, v = (y - .16) * 2.05, f = Math.min(clamp((y - .12) / .08), clamp((1.2 - y) / .1)); return .058 * f * Math.max(tri(u + v), tri(u - v)) ** 2.4; };
const glassGeo = () => {
 const p = [[0, .03, 0], [.6, .03, 0], [.86, .02, 0], [.925, .05, 0]];
 for (let i = 0; i <= 74; i++) { const y = .09 + i / 74 * 1.16; p.push([.945 + y * .034, y, 1]); }
 p.push([1.0, 1.6, 0], [1.012, 2.0, 0], [1.012, 2.1, 0], [1.0, 2.14, 0], [.975, 2.15, 0], [.95, 2.14, 0], [.938, 2.1, 0], [.925, 1.5, 0], [.895, .5, 0], [.86, .37, 0], [.7, .325, 0], [0, .32, 0]);
 return lathe(p, 312, cut);
};
/* спіраль цедри */
const peelGeo = () => {
 const S = 110, W = 12, pos = [], uv = [], idx = [], cv = new T.CatmullRomCurve3([[.02, 1.28, .52], [.26, 1.72, .60], [.56, 2.18, .62], [.93, 2.52, .52], [1.27, 2.44, .38], [1.36, 2.12, .34], [1.16, 1.90, .42]].map(q => new T.Vector3(...q)), false, 'centripetal');
 for (let i = 0; i <= S; i++) { const t = i / S, c = cv.getPointAt(t), d = cv.getTangentAt(t), n0 = new T.Vector3(.25, .1, 1).cross(d).normalize(), w0 = d.clone().cross(n0).normalize(), a = -.95 + t * 2.5, wd = .43 * Math.pow(Math.sin(Math.PI * clamp(t * .97 + .015)), .28) * (1 + .05 * Math.sin(t * 23));
  const wv = w0.clone().multiplyScalar(Math.cos(a)).addScaledVector(n0, Math.sin(a)), nn = n0.clone().multiplyScalar(Math.cos(a)).addScaledVector(w0, -Math.sin(a));
  for (let j = 0; j <= W; j++) { const k = j / W - .5, q = c.clone().addScaledVector(wv, k * wd).addScaledVector(nn, .32 * k * k * wd * 2); pos.push(q.x, q.y, q.z); uv.push(t * 5, j / W); } }
 for (let i = 0; i < S; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
 const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
};

export function createBar(canvas, { still = false, lost } = {}) {
 canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; cancelAnimationFrame(raf); lost?.(); });
 const R = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
 R.autoClear = false; R.outputColorSpace = T.LinearSRGBColorSpace;
 const cam = new T.PerspectiveCamera(24, 1, .1, 60), quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.PlaneGeometry(2, 2);
 const G = { uRes: { value: new T.Vector2() }, uTime: { value: 0 }, uCam: { value: cam.position } };
 const mat = (frag, u = {}, o = {}, vert = VERT) => new T.ShaderMaterial({ uniforms: { ...G, ...u }, vertexShader: vert, fragmentShader: COMMON + frag, ...o });
 const rt = () => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
 const A = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false }), B = rt(), C = rt(), D = rt();
 D.texture.generateMipmaps = true; D.texture.minFilter = T.LinearMipmapLinearFilter;

 /* ---- фон ---- */
 const txt = document.createElement('canvas'), tx = new T.CanvasTexture(txt); tx.colorSpace = T.NoColorSpace; tx.generateMipmaps = false; tx.minFilter = T.LinearFilter;
 const bok = new T.TextureLoader().load('atelier/img/bokeh.webp'); bok.colorSpace = T.NoColorSpace;
 const bgU = { uTxt: { value: tx }, uBok: { value: bok }, uTxtY: { value: 0 }, uTxtA: { value: 0 }, uPar: { value: new T.Vector2() }, uGlow: { value: new T.Color() }, uAt: { value: new T.Vector2(.5, .5) }, uLit: { value: 1 }, uHor: { value: .2 } };
 const QV = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
 const bg = new T.Mesh(quad, mat(/* glsl */`varying vec2 vUv;uniform sampler2D uTxt,uBok;uniform float uTxtY,uTxtA,uLit,uHor;uniform vec2 uPar,uAt;uniform vec3 uGlow;
 void main(){float asp=uRes.x/uRes.y;vec2 p=vUv-.5;vec2 q=asp>2.?vec2(p.x,p.y*2./asp):vec2(p.x*asp/2.,p.y);
  vec3 b=pow(texture2D(uBok,q*.78+vec2(.44,.60)+uPar*.012).rgb,vec3(2.2));
  float hor=smoothstep(uHor-.02,uHor+.3,vUv.y);
  b=mix(vec3(dot(b,vec3(.33))),b,1.5)*vec3(1.,.74,.56);vec3 c=max(b,0.)*.088*hor*uLit+vec3(.0040,.0026,.0028);
  vec2 d=(vUv-uAt)*vec2(asp,1.);c+=uGlow*uGlow*.055*exp(-dot(d,d)*4.2);
  vec2 tu=vUv-vec2(0.,uTxtY)+uPar*vec2(.006,.004);float t=tu.y>0.&&tu.y<1.?texture2D(uTxt,tu).a:0.;
  vec3 ink=vec3(.93,.885,.85)*(.60+.40*smoothstep(.0,.9,1.-abs(vUv.x-uAt.x)*1.4));
  c=mix(c,ink,t*uTxtA);gl_FragColor=vec4(c,1.);}`, bgU, { depthTest: false, depthWrite: false }, QV)); bg.frustumCulled = false;
 const blitU = { uTex: { value: null } }, blit = new T.Mesh(quad, mat('varying vec2 vUv;uniform sampler2D uTex;void main(){gl_FragColor=vec4(texture2D(uTex,vUv).rgb,1.);}', blitU, { depthTest: false, depthWrite: false }, QV));

 /* ---- предмети ---- */
 const root = new T.Group(), gG = glassGeo();
 const sigma = { value: new T.Vector3() }, sigma2 = { value: new T.Vector3() }, levelY = { value: Y0 }, tilt = { value: new T.Vector2() }, haze = { value: 0 }, layer = { value: 0 }, wave = { value: 0 };
 const back = new T.Mesh(gG, mat(/* glsl */`varying vec3 vN,vP,vL;void main(){vec3 V=normalize(uCam-vP),N=-normalize(vN);float f=pow(1.-max(dot(N,V),0.),3.);vec3 e=env(reflect(-V,N));gl_FragColor=vec4(e*(.05+.5*f)+vec3(.05,.045,.045)*f,1.);}`, {}, { side: T.BackSide, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));

 const ICE = /* glsl */`varying vec3 vN,vP,vVN,vL;uniform sampler2D uTex;uniform float uA;
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);
  float n1=noise(vL.xy*3.1+vL.z*2.),n2=noise(vL.yz*3.4-vL.x*2.);N=normalize(N+.16*(vec3(n1,n2,n1*n2*2.)-.5));
  vec2 uv=gl_FragCoord.xy/uRes;vec3 vn=normalize(vVN+.2*(vec3(n1,n2,0.)-.5));float nv=max(dot(N,V),0.),f=.03+.97*pow(1.-nv,4.);
  vec3 c=texture2D(uTex,uv-vn.xy*.085).rgb;
  float edge=smoothstep(.40,.515,max(max(min(abs(vL.x),abs(vL.y)),min(abs(vL.y),abs(vL.z))),min(abs(vL.x),abs(vL.z))));
  float crack=pow(1.-abs(fbm(vL.xy*2.6+vL.z*3.)*2.-1.),14.)*smoothstep(.55,.0,length(vL));
  float core=smoothstep(.62,.0,length(vL*vec3(1.,.8,1.)))*fbm(vL.xz*5.+vL.y*4.);
  c=c*.90+env(reflect(-V,N))*(f*.85+.05)+vec3(.70,.66,.64)*(edge*.30+crack*.42+core*.20+.02);
  c+=env(refract(-V,N,.76))*.10;
  gl_FragColor=vec4(c,uA);}`;
 const iceU = { uTex: { value: A.texture }, uA: { value: 1 } }, ice = new T.Mesh(new RoundedBoxGeometry(1.02, 1.02, 1.02, 6, .085), mat(ICE, iceU, { transparent: true }));

 const peel = new T.Mesh(peelGeo(), mat(/* glsl */`varying vec3 vN,vP;varying vec2 vUv;
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);bool out_=gl_FrontFacing;if(dot(N,V)<0.)N=-N;
  vec2 q=vUv*vec2(9.,14.);vec2 g=fract(q+vec2(floor(q.y)*.5,0.))-.5;float pore=smoothstep(.36,.05,length(g+.18*(noise(q*1.7)-.5)));
  vec3 al=out_?mix(vec3(.93,.27,.015),vec3(.98,.42,.04),noise(vUv*4.)):mix(vec3(.95,.74,.42),vec3(.98,.86,.62),noise(vUv*7.));
  if(out_)N=normalize(N+vec3(g*pore*.7,0.));
  float d=max(dot(N,normalize(vec3(-.75,.75,.7))),0.),r=max(dot(N,normalize(vec3(.9,.35,-.25))),0.);
  float ed=smoothstep(.0,.09,vUv.y)*smoothstep(1.,.91,vUv.y);
  vec3 c=al*(.055+.85*d+.35*r)*mix(1.25,1.,ed);if(out_)c*=1.-.32*pore;
  c+=env(reflect(-V,N))*(out_?.10:.02);gl_FragColor=vec4(c,1.);}`, {}, { side: T.DoubleSide }));

 /* бульбашки */
 const NB = 150, bp = new Float32Array(NB * 3), bs = new Float32Array(NB * 2);
 for (let i = 0; i < NB; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * .8; bp.set([Math.cos(a) * r, Math.random(), Math.sin(a) * r], i * 3); bs.set([.35 + Math.random(), Math.random()], i * 2); }
 const bg0 = new T.BufferGeometry(); bg0.setAttribute('position', new T.BufferAttribute(bp, 3)); bg0.setAttribute('s', new T.BufferAttribute(bs, 2));
 const bubU = { uK: { value: 0 }, uLevel: levelY, uPx: { value: 1 } };
 const bub = new T.Points(bg0, mat('varying float vK;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;if(r>1.)discard;float ring=smoothstep(.55,.92,r)*smoothstep(1.,.93,r);float s=smoothstep(.26,.0,length(p-vec2(-.17,-.17)));gl_FragColor=vec4(vec3(1.,.93,.9)*(ring*.75+s*1.5+.06)*vK,1.);}', bubU, { blending: T.AdditiveBlending, transparent: true, depthWrite: false },
  `attribute vec2 s;uniform float uTime,uK,uLevel,uPx;varying float vK;void main(){float t=fract(position.y+uTime*(.10+.16*s.x));vec3 p=vec3(position.x+.03*sin(uTime*2.+s.y*20.+t*9.),mix(${Y0.toFixed(2)},uLevel,t),position.z);vK=step(s.y,uK)*smoothstep(0.,.08,t)*smoothstep(1.,.96,t);vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=uPx*(.018+.030*s.x*(.5+t*.6))/-v.z;}`));
 bub.frustumCulled = false;

 /* напій: бокова поверхня і дзеркало */
 const LV = /* glsl */`uniform float uLevel,uTime,uWave;uniform vec2 uTilt;varying vec3 vN,vP,vVN,vL;varying float vH;
 float lift(vec2 p){float r=length(p);return dot(uTilt,p)+uWave*(.035*sin(r*13.-uTime*9.)*(1.-r*.5)+.018*sin(p.x*9.+uTime*7.));}
 void main(){vec3 p=position;vH=p.y;float top=uLevel+lift(p.xz);p.y=mix(${Y0.toFixed(2)},top,p.y);
  vec3 n=normal;if(normal.y>.5){float e=.02;n=normalize(vec3(-(lift(p.xz+vec2(e,0.))-lift(p.xz-vec2(e,0.)))/(2.*e),1.,-(lift(p.xz+vec2(0.,e))-lift(p.xz-vec2(0.,e)))/(2.*e)));}
  vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vL=p;vN=normalize(mat3(modelMatrix)*n);vVN=normalize(normalMatrix*n);gl_Position=projectionMatrix*viewMatrix*w;}`;
 const liqU = { uTex: { value: B.texture }, uSig: sigma, uSig2: sigma2, uLevel: levelY, uTilt: tilt, uHaze: haze, uLayer: layer, uWave: wave };
 const LQ = /* glsl */`varying vec3 vN,vP,vVN,vL;varying float vH;uniform sampler2D uTex;uniform vec3 uSig,uSig2;uniform float uHaze,uLayer,uWave;
 vec3 sig(float h){float n=fbm(vec2(atan(vL.x,vL.z)*2.2,vL.y*2.6-uTime*.22));float k=clamp(uLayer*1.7-.35+(h-.5)*.9*(1.-uLayer)+(n-.5)*1.1*(1.-abs(uLayer*2.-1.)),0.,1.);return mix(uSig,uSig2,k);}`;
 const side = new T.Mesh(new T.CylinderGeometry(RI, RI - .012, 1, 128, 1, true).translate(0, .5, 0), mat(LQ + /* glsl */`
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);float nv=clamp(dot(N,V),0.,1.);vec2 uv=gl_FragCoord.xy/uRes;
  float sw=fbm(vec2(atan(vL.x,vL.z)*3.,vL.y*3.2-uTime*.35))-.5;
  vec3 bk=texture2D(uTex,uv-vec2(vVN.x*.052+sw*.012,sw*.010)).rgb;
  float path=nv*1.55+.10,h=clamp((vL.y-${Y0.toFixed(2)})/1.4,0.,1.);
  /* світло з-за барної стійки: гаряча пляма внизу і праворуч */
  float hot=exp(-pow((h-.02)*2.6,2.))*(.22+.95*smoothstep(-.6,.75,vVN.x))+.035+.34*pow(1.-nv,2.4)+.20*exp(-pow((vVN.x-.5)*3.4,2.));
  vec3 s=sig(vH),T_=exp(-s*path);
  vec3 bs=vec3(dot(bk,vec3(.34)));vec3 c=mix(bk,bs,.6)*(T_*2.2+exp(-s*.85)*.95)+vec3(1.,.80,.64)*hot*(1.+sw*1.1)*T_*.60;
  vec3 milk=mix(exp(-s*.42),vec3(.9,.8,.72),.22)*(.12+.42*hot);c=mix(c,milk,uHaze*.86);
  c+=env(reflect(-V,N))*(.02+.35*pow(1.-nv,4.));
  c+=exp(-s*.6)*smoothstep(.965,1.,vH)*.36;
  gl_FragColor=vec4(c,1.);}`, liqU, {}, LV));
 const disc = (() => { const p = [], n = [], idx = [], Rn = 26, S = 96; for (let i = 0; i <= Rn; i++) for (let j = 0; j <= S; j++) { const r = i / Rn * RI, a = j / S * 6.28319; p.push(Math.sin(a) * r, 1, Math.cos(a) * r); n.push(0, 1, 0); } for (let i = 0; i < Rn; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setIndex(idx); return g; })();
 const top = new T.Mesh(disc, mat(LQ + /* glsl */`
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);vec2 rp=vec2(noise(vL.xz*7.+uTime*.5),noise(vL.zx*7.-uTime*.45))-.5;N=normalize(N+vec3(rp.x,0.,rp.y)*(.05+.22*uWave));
  float nv=clamp(dot(N,V),0.,1.),r=length(vL.xz)/${RI.toFixed(3)};vec2 uv=gl_FragCoord.xy/uRes;
  vec3 bk=texture2D(uTex,uv-vec2(N.x,-N.z*.4)*.05).rgb;vec3 s=sig(1.),T_=exp(-s*.62);
  vec3 c=mix(bk,vec3(dot(bk,vec3(.34))),.5)*T_*2.2+vec3(1.,.8,.64)*T_*(.07+.20*smoothstep(.75,1.,r));
  c=mix(c,mix(exp(-s*.42),vec3(.9,.8,.72),.22)*.34,uHaze*.8);
  c+=env(reflect(-V,N))*(.03+.55*pow(1.-nv,5.));c+=exp(-s*.5)*smoothstep(.955,.995,r)*.5;
  gl_FragColor=vec4(c,1.);}`, liqU, { side: T.DoubleSide }, LV));
 side.frustumCulled = top.frustumCulled = false;

 /* струмінь */
 const flowU = { uFlow: { value: 0 }, uLevel: levelY, uSig: sigma, uSig2: sigma2, uMixK: layer };
 const jet = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 24, 90, true).translate(0, .5, 0), mat(/* glsl */`varying vec3 vN,vP;varying float vT;uniform vec3 uSig,uSig2;uniform float uMixK,uFlow;
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);float nv=max(dot(N,V),0.);vec3 s=mix(uSig,uSig2,smoothstep(.0,.25,uMixK));
  vec3 c=exp(-s*(nv*.55+.08))*(.30+.55*pow(1.-nv,1.4))+env(reflect(-V,N))*.55;gl_FragColor=vec4(c,smoothstep(0.,.25,uFlow));}`, flowU, { transparent: true },
  `uniform float uTime,uLevel,uFlow;varying vec3 vN,vP;varying float vT;void main(){vT=position.y;float y=mix(uLevel-.04,6.2,position.y);float r=(.030+.038*pow(position.y,.7))*(.55+.45*uFlow)*(1.+.13*sin(y*7.+uTime*21.)+.09*sin(y*17.+uTime*34.));r*=1.+1.7*exp(-(y-uLevel+.04)*16.);
  vec3 p=vec3(position.x*r-.30+.012*sin(y*3.+uTime*9.),y,position.z*r+.46);vN=normalize(vec3(normal.x,0.,normal.z));vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`)); jet.frustumCulled = false;

 /* стійка: відбиття і кольорова каустика */
 const flU = { uTex: { value: C.texture }, uBase: { value: .2 }, uGlow: bgU.uGlow, uFull: { value: 0 }, uC: { value: new T.Vector2() }, uS: { value: 1 } };
 const floor = new T.Mesh(new T.PlaneGeometry(26, 14).rotateX(-Math.PI / 2), mat(/* glsl */`varying vec3 vP;uniform sampler2D uTex;uniform float uBase,uFull,uS;uniform vec3 uGlow;uniform vec2 uC;
 void main(){vec2 uv=gl_FragCoord.xy/uRes,q=(vP.xz-uC)/uS;float d=max(uBase-uv.y,0.);vec2 m=vec2(uv.x+(noise(vP.xz*vec2(2.,9.))-.5)*.0016*(1.+d*14.),uBase+d*1.12);
  float bl=.002+d*.05;vec3 r=(texture2D(uTex,m).rgb*2.+texture2D(uTex,m+vec2(bl,0.)).rgb+texture2D(uTex,m-vec2(bl,0.)).rgb+texture2D(uTex,m+vec2(0.,bl)).rgb)/5.;
  float R=length(q-vec2(.35,.55)),rr=length(q);
  float ca=pow(1.-abs(fbm(q*2.1+vec2(uTime*.06,0.))*2.-1.),4.);
  vec3 c=r*.34*exp(-d*9.)*smoothstep(0.,.012,d);
  c+=uGlow*uFull*(exp(-R*R*.9)*(.20+.95*ca)+.42*exp(-pow((rr-1.02)*7.,2.)))*.22;
  c*=smoothstep(.93,1.05,rr);
  gl_FragColor=vec4(c,1.);}`, flU, { blending: T.AdditiveBlending, transparent: true, depthWrite: false }));

 /* скло спереду */
 const glass = new T.Mesh(gG, mat(/* glsl */`varying vec3 vN,vP,vVN,vL;uniform sampler2D uTex;
 void main(){vec3 V=normalize(uCam-vP),N=normalize(vN);float nv=clamp(dot(N,V),0.,1.),f=.035+.965*pow(1.-nv,5.);vec2 uv=gl_FragCoord.xy/uRes;
  float base=smoothstep(.36,.10,vL.y),inner=step(length(vL.xz),.94)*step(.36,vL.y);
  float k=mix(.016,.030,pow(1.-nv,2.))+base*.022;k=mix(k,.006,inner);
  vec2 o=vVN.xy*k*vec2(1.,1.)-vec2(0.,base*.030);float asp=uRes.x/uRes.y;o.x*=1.6/max(asp,.75);
  vec3 c=vec3(texture2D(uTex,uv-o*.975).r,texture2D(uTex,uv-o).g,texture2D(uTex,uv-o*1.03).b);
  c*=mix(1.,.30,smoothstep(.42,.0,nv)*(1.-inner));
  float rim=smoothstep(2.09,2.15,vL.y);
  c+=env(reflect(-V,N))*(f*.95+.020+rim*.10);
  c+=vec3(1.,.95,.92)*pow(max(dot(reflect(-V,N),normalize(vec3(-.8,.75,.55))),0.),90.)*1.6*(1.-inner);
  gl_FragColor=vec4(c,1.);}`, { uTex: { value: C.texture } }));

 /* фінальний прохід: світіння, тон, зерно */
 const postU = { uTex: { value: D.texture }, uFade: { value: 1 } };
 const post = new T.Mesh(quad, mat(/* glsl */`varying vec2 vUv;uniform sampler2D uTex;uniform float uFade;
 vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 void main(){vec3 c=texture2D(uTex,vUv).rgb;vec3 b=textureLod(uTex,vUv,3.).rgb*.45+textureLod(uTex,vUv,4.6).rgb*.35+textureLod(uTex,vUv,6.).rgb*.2;
  c+=max(b-.22,0.)*.30;c*=1.06;vec2 p=vUv-.5;c*=1.-dot(p,p)*.55;c=pow(aces(c),vec3(1./2.2));
  c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.022;gl_FragColor=vec4(mix(vec3(.043,.031,.033),c,uFade),1.);}`, postU, { depthTest: false, depthWrite: false }, QV));

 const only = (...m) => { const s = new T.Scene(); m.forEach(x => s.add(x)); return s; };
 /* предмети стоять у спільній групі, тому перед кожним проходом вмикаємо лише потрібні */
 const world = new T.Scene(); world.add(root, floor); root.add(back, ice, peel, bub, side, top, jet, glass);
 [back, jet, ice, peel, bub, side, top, floor, glass].forEach((m, i) => { m.renderOrder = i; });
 const items = [back, ice, peel, bub, side, top, jet, glass, floor], sBg = only(bg), sBlit = only(blit), sPost = only(post);
 const pass = (target, tex, list) => { R.setRenderTarget(target); R.clear(); if (tex) { blitU.uTex.value = tex; R.render(sBlit, quadCam); } items.forEach(m => m.visible = list.includes(m)); if (list.length) R.render(world, cam); };

 /* ---- стан ---- */
 const goal = { level: 0, ice: 1, mix: 1, haze: 0, bub: .2, peel: 1, x: 0, y: 0, s: 1, rot: 0, text: 1, textY: 0, zoom: 0, lit: 1 }, cur = { ...goal, level: 0, peel: 0, ice: 1 };
 let w = 0, h = 0, px = 0, py = 0, sx = 0, sy = 0, tv = [0, 0], flow = 0, wob = 0, last = 0, gapX = 0, name = '', tone = 'wine', running = false, raf = 0, qual = 1, slow = 0, seen = 0;
 const paint = () => {
  const d = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * d), HH = Math.round(h * d); txt.width = W; txt.height = HH;
  const c = txt.getContext('2d'), narrow = w / h < .95, words = narrow ? name.split(/\s+/) : [name]; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = '100px Oranienbaum'; const m = t => c.measureText(t).width; gapX = 0;
  if (narrow) { /* телефон: слова над і під бокалом */
   const fs = Math.min(W * .92 / Math.max(...words.map(m)) * 100, HH * .2), ys = words.length === 2 ? [.135, .545] : words.map((_, i) => .2 + i * fs / HH); c.font = `${fs}px Oranienbaum`;
   words.forEach((x, i) => c.fillText(x, W / 2, HH * ys[i] + (i ? 0 : fs * .32)));
  } else { /* широкий екран: бокал стоїть у проміжку між словами й торкається крайніх літер */
   const p = name.split(/\s+/), two = p.length === 2, gap = two ? goal.s * 1.02 / 2.253 * HH * .80 : 0, tot = two ? m(p[0]) + m(p[1]) : m(name), fs = Math.min((W * .925 - gap) / tot * 100, HH * .5); c.font = `${fs}px Oranienbaum`; const y = HH * .585;
   if (two) { const a = m(p[0]), b = m(p[1]), x0 = (W - a - b - gap) / 2; c.textAlign = 'left'; c.fillText(p[0], x0, y); c.fillText(p[1], x0 + a + gap, y); gapX = (x0 + a + gap / 2) / W * 2 - 1; } else c.fillText(name, W / 2, y);
  }
  tx.dispose(); tx.needsUpdate = true;
 };
 const size = () => {
  w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight; const d = Math.min(devicePixelRatio || 1, w < 800 ? 1.6 : 1.75) * qual; R.setPixelRatio(d); R.setSize(w, h, false);
  const W = Math.round(w * d), HH = Math.round(h * d); [A, B, C, D].forEach(t => t.setSize(W, HH)); G.uRes.value.set(W, HH); cam.aspect = w / h; cam.updateProjectionMatrix(); bubU.uPx.value = HH / (2 * Math.tan(cam.fov * Math.PI / 360)); if (name) paint();
 };
 const v = new T.Vector3();
 const frame = now => {
  const t = now / 1000, dt = Math.min(.05, last ? t - last : .016); last = t; G.uTime.value = still ? 3 : t;
  const k = still ? 1 : 1 - Math.exp(-dt * 5.2), k2 = still ? 1 : 1 - Math.exp(-dt * 3.0), old = cur.level;
  for (const n in goal) if (n !== 'level' && n !== 'textY') cur[n] = lerp(cur[n], goal[n], n === 'peel' || n === 'ice' || n === 'mix' ? k2 : k);
  cur.textY = goal.textY;
  const dl = goal.level - cur.level; cur.level += still ? dl : clamp(dl * (1 - Math.exp(-dt * 2.6)), -dt * 1.5, dt * .42);
  const up = (cur.level - old) / dt; flow = lerp(flow, still ? 0 : clamp(up * 5.5) * (goal.level - cur.level > .012 ? 1 : 0), 1 - Math.exp(-dt * 9));
  /* хлюпання: пружина, яку штовхають миша, прокрутка і струмінь */
  sx = lerp(sx, px, k); sy = lerp(sy, py, k); wob = Math.max(wob * Math.exp(-dt * 1.3), flow * .75);
  const T_ = tilt.value, ax = -T_.x * 62 - tv[0] * 2.3, az = -T_.y * 62 - tv[1] * 2.3; tv[0] += ax * dt; tv[1] += az * dt; T_.x = clamp(T_.x + tv[0] * dt, -.22, .22); T_.y = clamp(T_.y + tv[1] * dt, -.22, .22); wave.value = still ? 0 : wob;
  cam.position.set(sx * .55, 2.35 + sy * .28, lerp(10.6, 8.6, cur.zoom)); cam.lookAt(sx * .1, 1.02, 0);
  const hh = Math.tan(cam.fov * Math.PI / 360) * 10.6, hw = hh * cam.aspect;
  root.position.set(cur.x * hw, cur.y * hh, 0); root.scale.setScalar(cur.s); root.rotation.y = cur.rot + sx * .35 + (still ? 0 : Math.sin(t * .25) * .06); cam.updateMatrixWorld(); root.updateMatrixWorld();
  const L = cur.level; levelY.value = lerp(Y0 + .004, YMAX, L); side.on = top.on = L > .012;
  const fx = DRINK[tone]; sigma.value.set(...BASE); sigma2.value.set(...fx); layer.value = cur.mix; haze.value = cur.haze; bubU.uK.value = cur.bub * clamp(L * 3); flowU.uFlow.value = flow;
  const ie = ease(clamp(cur.ice)); ice.position.set(.03, Math.max(Y0 + .53, levelY.value - .30) + (1 - ie) * 4.6, -.04); ice.rotation.set(.12 + (1 - ie) * 1.6 + T_.y * .8, .62 + Math.sin(t * .3) * .05, .07 - T_.x * .8 + (1 - ie) * .9);
  const pe = ease(clamp(cur.peel)); peel.position.set((1 - pe) * .9, (1 - pe) * 3.8, 0); peel.rotation.z = (1 - pe) * 1.1 + T_.x * .15; iceU.uA.value = 1;
  bgU.uTxtA.value = cur.text; bgU.uTxtY.value = cur.textY; bgU.uPar.value.set(sx, -sy); bgU.uLit.value = cur.lit;
  const gl = fx.map(s => Math.exp(-s * .55)), am = BASE.map(s => Math.exp(-s * .55)); bgU.uGlow.value.setRGB(...gl.map((g, i) => lerp(am[i], g, cur.mix) * clamp(L * 1.4)));
  v.set(0, 1, 0).applyMatrix4(root.matrixWorld).project(cam); bgU.uAt.value.set(v.x * .5 + .5, v.y * .5 + .5);
  v.set(0, 0, .97).applyMatrix4(root.matrixWorld).project(cam); flU.uBase.value = v.y * .5 + .5; bgU.uHor.value = v.y * .5 + .52; flU.uFull.value = clamp(L * 1.5); flU.uC.value.set(root.position.x, 0); flU.uS.value = cur.s; floor.position.y = root.position.y;
  R.setRenderTarget(A); R.render(sBg, quadCam);
  const inside = [ie > .001 && ice, pe > .001 && peel, flow > .01 && jet].filter(Boolean), liq = side.on ? [side, top] : [];
  pass(B, A.texture, [back, ...inside, ...(L > .05 ? [bub] : [])]);
  iceU.uTex.value = A.texture; pass(C, B.texture, [...(ie > .001 ? [ice] : []), ...(pe > .001 ? [peel] : []), ...liq]);
  pass(D, C.texture, [floor, glass, ...(pe > .001 ? [peel] : [])]);
  R.setRenderTarget(null); R.render(sPost, quadCam);
 };
 /* якщо відеокарта не встигає, зменшуємо роздільність сцени, а не плавність */
 const loop = n => { if (!running) return; const gap = last ? n - last * 1000 : 0; if (gap && gap < 400) { seen++; slow += gap; if (seen === 45) { if (slow / seen > 24 && qual > .5) { qual *= .78; size(); } seen = slow = 0; } } frame(n); raf = requestAnimationFrame(loop); };
 size(); addEventListener('resize', () => { if (canvas.clientWidth === w && canvas.clientHeight === h) return; size(); if (!running || still) frame(performance.now()); });
 return {
  goal, cur, get gapX() { return gapX; },
  set: o => { Object.assign(goal, o); if (still) frame(performance.now()); },
  snap: o => Object.assign(cur, o),
  name: n => { name = n; paint(); if (still) frame(performance.now()); },
  tone: n => { tone = DRINK[n] ? n : 'wine'; if (still) frame(performance.now()); },
  push: (x, z) => { tv[0] += x; tv[1] += z; wob = Math.min(1, wob + Math.abs(x) * .25 + Math.abs(z) * .25); },
  pointer: (x, y) => { const d = x - px; px = x; py = y; tv[0] += clamp(d * 1.5, -.5, .5); },
  play: on => { if (still) { if (on) frame(performance.now()); return; } if (on === running) return; running = on; last = 0; if (on) raf = requestAnimationFrame(loop); else cancelAnimationFrame(raf); },
  hold: on => { if (on === still) return; still = on; if (on) { running = false; cancelAnimationFrame(raf); frame(performance.now()); } },
  frame, size
 };
}

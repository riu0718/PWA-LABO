// 小林モデル(フェーズフィールド法)による結晶成長。WebGL2 のみ、依存なし
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D S;uniform ivec2 N;out vec4 o;
vec4 at(ivec2 p){return texelFetch(S,clamp(p,ivec2(0),N-1),0);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
// r: 固相率φ  g: 無次元温度(0=過冷却, 1=0℃)  b: 結晶の向き(0=未定)  a: 凍った瞬間の温度
const STEP = HEAD + `
uniform float K,seed;
const float dx=.03,dt=2e-4,tau=3e-4,eps=.01,delta=.04;
vec2 flux(vec2 g,mat2 r){
  float l=dot(g,g);if(l<1e-10)return eps*eps*g;
  vec2 n=r*(g/sqrt(l));
  vec2 c=vec2(n.x*(n.x*n.x-3.*n.y*n.y),n.y*(3.*n.x*n.x-n.y*n.y));
  float e=eps*(1.+delta*(c.x*c.x-c.y*c.y)),d=-eps*delta*12.*c.x*c.y;
  return vec2(e*e*g.x-e*d*g.y,e*e*g.y+e*d*g.x);
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec4 c=at(p),e=at(p+ivec2(1,0)),w=at(p-ivec2(1,0)),n=at(p+ivec2(0,1)),s=at(p-ivec2(0,1));
  float ne=at(p+ivec2(1,1)).r,nw=at(p+ivec2(-1,1)).r,se=at(p+ivec2(1,-1)).r,sw=at(p+ivec2(-1,-1)).r;
  float b=c.b;
  if(b==0.){vec4 m=vec4(e.r>.001?e.b:0.,w.r>.001?w.b:0.,n.r>.001?n.b:0.,s.r>.001?s.b:0.);b=max(max(m.x,m.y),max(m.z,m.w));}
  float t=b*1.0471976;mat2 r=mat2(cos(t),-sin(t),sin(t),cos(t));
  vec2 fe=flux(vec2(e.r-c.r,(n.r+ne-s.r-se)*.25)/dx,r);
  vec2 fw=flux(vec2(c.r-w.r,(n.r+nw-s.r-sw)*.25)/dx,r);
  vec2 fn=flux(vec2((e.r+ne-w.r-nw)*.25,n.r-c.r)/dx,r);
  vec2 fs=flux(vec2((e.r+se-w.r-sw)*.25,c.r-s.r)/dx,r);
  float m=.9/3.14159265*atan(10.*(1.-c.g));
  float q=c.r*(1.-c.r);
  float dp=dt/tau*((fe.x-fw.x+fn.y-fs.y)/dx+q*(c.r-.5+m+.02*(hash(vec2(p)+seed)-.5)));
  float phi=clamp(c.r+dp,0.,1.);
  float T=c.g+dt*(e.g+w.g+n.g+s.g-4.*c.g)/(dx*dx)+K*(phi-c.r);
  o=vec4(phi,T,b,(c.r<.5&&phi>=.5)?max(T,.001):c.a);
}`;
const SEED = HEAD + `
uniform vec3 P;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=at(p);
  if(distance(vec2(p),P.xy)<3.5&&o.r<.5)o=vec4(1.,o.g,P.z,.4);}`;
const PROBE = HEAD + `
void main(){ivec2 p=ivec2(gl_FragCoord.xy*vec2(N)/16.);vec4 c=at(p);o=vec4(c.r,clamp(c.g,0.,1.),0.,1.);}`;
const SHOW = HEAD + `
uniform vec2 R,tilt;uniform float time;uniform vec4 ring;
vec4 smp(vec2 u){vec2 f=u*vec2(N)-.5;ivec2 i=ivec2(floor(f));f=fract(f);
  return mix(mix(at(i),at(i+ivec2(1,0)),f.x),mix(at(i+ivec2(0,1)),at(i+1),f.x),f.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float height(vec2 u){vec4 s=smp(u);return s.r*(1.25-.75*s.a);}
void main(){
  vec2 u=gl_FragCoord.xy/R,px=1./vec2(N);
  float asp=R.y/R.x;vec2 v=vec2(u.x,u.y*asp);
  vec2 rv=v-vec2(ring.x,ring.y*asp);float d=length(rv);
  float wave=ring.z<2.?sin((d-ring.z*.9)*70.)*exp(-abs(d-ring.z*.9)*16.)*exp(-ring.z*2.5)*ring.w:0.;
  vec2 wn=vec2(noise(v*3.+time*.06),noise(v*3.-time*.05+9.))-.5+rv/max(d,.01)*wave*.6;
  // 水: 奥の暗がりに、上からの光がゆらぐ
  vec2 L=vec2(.35,asp*.72)+tilt*.35;
  float glow=exp(-dot(v+wn*.16-L,v+wn*.16-L)*1.5);
  float ca=1.-abs(noise(v*5.+wn*2.+tilt*.5)*2.-1.);
  vec3 water=mix(vec3(.010,.050,.072),vec3(.045,.235,.285),glow)+vec3(.06,.15,.16)*pow(ca,7.)*glow;
  // 氷: 固相率と凍結時温度から凹凸を作って光を当てる
  vec4 s=smp(u);float h=height(u);
  vec2 g=vec2(height(u+vec2(px.x,0))-height(u-vec2(px.x,0)),height(u+vec2(0,px.y))-height(u-vec2(0,px.y)));
  vec3 nn=normalize(vec3(-g*1.7,1.));
  vec3 l=normalize(vec3(-.45+tilt.x,.6+tilt.y,.75));
  float dif=max(dot(nn,l),0.),sp=pow(max(dot(nn,normalize(l+vec3(0,0,1))),0.),40.);
  float spine=clamp(1.15-s.a,0.,1.);
  vec3 ice=mix(vec3(.20,.47,.54),vec3(.90,.97,.98),clamp(spine*1.25+(dif-.75)*1.3,0.,1.));
  ice+=sp*.28*(.4+glow)+.06*sin(s.b*5.+vec3(0.,1.,2.));
  float a=smoothstep(.15,.75,s.r)*(.58+.38*spine);
  vec3 col=mix(water,ice*(.82+.35*glow),a);
  col+=(hash(gl_FragCoord.xy)-.5)/255.;
  o=vec4(col,1);
}`;
const MELT = HEAD + `
uniform float K;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=at(p);
  float edge=min(min(at(p+ivec2(1,0)).r,at(p-ivec2(1,0)).r),min(at(p+ivec2(0,1)).r,at(p-ivec2(0,1)).r));
  c.r=max(0.,c.r-K*(.25+2.2*(1.-edge)+c.a*.8));o=c;}`;

export class Ice {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    const f32 = gl.getExtension('EXT_color_buffer_float');
    if (!f32 && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float');
    this.fmt = f32 ? [gl.RGBA32F, gl.FLOAT] : [gl.RGBA16F, gl.HALF_FLOAT];
    this.canvas = canvas;
    this.prog = Object.fromEntries(Object.entries({ STEP, SEED, PROBE, SHOW, MELT }).map(([k, s]) => [k, this.#program(s)]));
    gl.bindVertexArray(gl.createVertexArray());
    this.probe = this.#target(16, 16, gl.RGBA8, gl.UNSIGNED_BYTE);
    this.px = new Uint8Array(1024);
    this.resize();
  }
  #program(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
    }
    gl.linkProgram(p);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  #target(w, h, fmt, type) {
    const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, type, null);
    for (const k of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.NEAREST);
    for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer');
    return { tex, fb };
  }
  /** 画面の向きが変わると格子を作り直す(氷は消える)。作り直したら true */
  resize() {
    const c = this.canvas, d = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.max(1, Math.round(c.clientWidth * d)); c.height = Math.max(1, Math.round(c.clientHeight * d));
    const k = Math.sqrt(96000 / (c.width * c.height)), w = Math.round(c.width * k), h = Math.round(c.height * k);
    if (this.N && Math.abs(w - this.N[0]) < 12 && Math.abs(h - this.N[1]) < 24) return false;
    this.buf?.forEach(b => { this.gl.deleteTexture(b.tex); this.gl.deleteFramebuffer(b.fb); });
    this.N = [w, h];
    this.buf = [0, 1].map(() => this.#target(w, h, ...this.fmt));
    this.clear();
    return true;
  }
  clear() {
    const gl = this.gl; gl.clearColor(0, 0, 0, 0);
    for (const b of this.buf) { gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  #draw({ p, u }, target, w, h) {
    const gl = this.gl;
    gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, this.buf[0].tex);
    gl.uniform2i(u.N, ...this.N);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h);
    return u;
  }
  #pass(prog, set) {
    set(this.#draw(prog, this.buf[1].fb, ...this.N));
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    this.buf.reverse();
  }
  /** x, y は左下原点の 0..1 */
  nucleate(x, y) {
    this.#pass(this.prog.SEED, u => this.gl.uniform3f(u.P, x * this.N[0], y * this.N[1], 0.05 + Math.random() * 0.95));
  }
  step(n, latent) {
    for (let i = 0; i < n; i++) this.#pass(this.prog.STEP, u => {
      this.gl.uniform1f(u.K, latent); this.gl.uniform1f(u.seed, Math.random() * 500);
    });
  }
  melt(amount) { this.#pass(this.prog.MELT, u => this.gl.uniform1f(u.K, amount)); }
  /** 256点の標本から、固相率と無次元温度の平均を返す */
  measure() {
    const gl = this.gl;
    this.#draw(this.prog.PROBE, this.probe.fb, 16, 16);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
    let solid = 0, heat = 0;
    for (let i = 0; i < 1024; i += 4) { solid += this.px[i]; heat += this.px[i + 1]; }
    return { solid: solid / 65280, heat: heat / 65280 };
  }
  render(time, tilt, ring) {
    const gl = this.gl, c = this.canvas, u = this.#draw(this.prog.SHOW, null, c.width, c.height);
    gl.uniform2f(u.R, c.width, c.height); gl.uniform2f(u.tilt, ...tilt);
    gl.uniform1f(u.time, time); gl.uniform4f(u.ring, ...ring);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// 計算した液面を WebGL2 で描く。濡れた所はつやを出し、固まった所は乾いた粉の質感にする
import { friction } from './physics.js';
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D S;uniform ivec2 N;uniform vec2 R;uniform float time;out vec4 o;
vec2 at(ivec2 p){return texelFetch(S,clamp(p,ivec2(0),N-1),0).rg;}
vec4 w4(float t){float s=1.-t;return vec4(s*s*s,3.*t*t*t-6.*t*t+4.,3.*s*s*s-6.*s*s+4.,t*t*t)/6.;}
vec4 d4(float t){float s=1.-t;return vec4(-s*s,3.*t*t-4.*t,-3.*s*s+4.*s,t*t)*.5;}
// 高さと、その傾き(1マスあたり)を16点から一度に求める
vec3 surf(vec2 u){vec2 f=u*vec2(N)-.5;ivec2 i=ivec2(floor(f));f=fract(f);
  vec4 a=w4(f.x),b=w4(f.y),da=d4(f.x),db=d4(f.y);vec3 r=vec3(0);
  for(int y=0;y<4;y++)for(int x=0;x<4;x++)r+=at(i+ivec2(x-1,y-1)).x*vec3(a[x]*b[y],da[x]*b[y],a[x]*db[y]);
  return r;}
float solid(vec2 u){vec2 f=u*vec2(N)-.5;ivec2 i=ivec2(floor(f));f=fract(f);
  return mix(mix(at(i).y,at(i+ivec2(1,0)).y,f.x),mix(at(i+ivec2(0,1)).y,at(i+1).y,f.x),f.y);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i).x,h2(i+vec2(1,0)).x,f.x),mix(h2(i+vec2(0,1)).x,h2(i+1.).x,f.x),f.y);}
// ひび: ボロノイ図の境界までの距離
float crack(vec2 p){p+=(vec2(noise(p*2.3),noise(p*2.3+7.))-.5)*.5;
  vec2 n=floor(p),f=fract(p),mr,mg;float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h2(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
  md=8.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h2(n+g)-f;
    if(dot(mr-r,mr-r)>1e-5)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}
  return md;}
float box(vec2 p,vec2 c,vec2 b,float s){vec2 d=abs(p-c)-b;return smoothstep(s,-s,max(d.x,d.y));}
void main(){
  vec2 u=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R;float asp=R.y/R.x;vec2 v=vec2(u.x,u.y*asp);
  vec2 warp=vec2(noise(v*11.),noise(v*11.+40.))+.5*vec2(noise(v*27.),noise(v*27.+40.))-.75;
  vec3 sf=surf(u);float h=sf.x,jam=smoothstep(.12,.85,solid(u+warp*.085*vec2(1.,1./asp)));
  vec2 g=sf.yz*float(N.x)*.085;
  vec2 lazy=vec2(noise(v*2.6+time*.05),noise(v*2.6-time*.04+5.))-.5;
  float ck=jam>.01?crack(v*10.):1.;
  float line=smoothstep(.04,.0,ck)*smoothstep(.75,1.15,jam+.45*noise(v*8.));
  vec2 grain=(vec2(noise(v*150.),noise(v*150.+31.))-.5)*jam;
  vec3 n=normalize(vec3(-g-grain*.14-lazy*.10*(1.-jam),1.));
  vec3 l=normalize(vec3(-.5,-.75,.9));
  float dif=max(dot(n,l),0.)/l.z;
  vec3 wet=mix(vec3(.62,.07,.15),vec3(.90,.25,.30),clamp(dif*.75-.08,0.,1.));
  vec3 dry=mix(vec3(.64,.27,.29),vec3(.96,.70,.67),clamp(dif*.85-.10,0.,1.));
  vec3 col=mix(wet,dry,jam);
  col*=mix(1.,.62,smoothstep(0.,-1.,h));
  col*=1.-.45*line;
  // つや: 窓の映り込み。固まると消える
  vec3 gn=normalize(vec3(-g-lazy*.10,1.));
  vec2 r=reflect(vec3(0,0,-1),gn).xy+(v-vec2(.5,asp*.5))*.55;
  float win=box(r,vec2(-.26,-.25),vec2(.032,.06),.012)+box(r,vec2(-.18,-.25),vec2(.032,.06),.012);
  float rim=pow(1.-gn.z,2.)*.8;
  col+=(win*.30+rim*.35+.10*smoothstep(.9,-.9,r.y))*pow(1.-jam,3.)*vec3(1.,.94,.92);
  o=vec4(pow(col,vec3(.96))+(h2(gl_FragCoord.xy).x-.5)/255.,1);
}`;

export class View {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas;
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
    }
    gl.linkProgram(p); gl.useProgram(p);
    this.u = Object.fromEntries(['N', 'R', 'time'].map(k => [k, gl.getUniformLocation(p, k)]));
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.NEAREST);
    for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE);
    this.scale = Math.min(devicePixelRatio || 1, 2);
    this.resize();
  }
  resize() {
    const c = this.canvas;
    c.width = Math.max(1, Math.round(c.clientWidth * this.scale)); c.height = Math.max(1, Math.round(c.clientHeight * this.scale));
  }
  /** 端末が遅いときに解像度を下げる */
  coarser() { if (this.scale > 0.75) { this.scale = Math.max(0.75, this.scale - 0.5); this.resize(); } }
  render(fluid, time) {
    const { gl, canvas, u } = this, { w, ht, h, s } = fluid;
    if (this.data?.length !== w * ht * 2) this.data = new Float32Array(w * ht * 2);
    for (let k = 0; k < h.length; k++) { this.data[2 * k] = h[k]; this.data[2 * k + 1] = friction(s[k]) * fluid.dryness; }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, w, ht, 0, gl.RG, gl.FLOAT, this.data);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2i(u.N, w, ht); gl.uniform2f(u.R, canvas.width, canvas.height); gl.uniform1f(u.time, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

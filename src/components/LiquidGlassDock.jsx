import React, { useCallback, useEffect, useRef, useState } from 'react';
import './LiquidGlassDock.css';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const tabs = [
  { id: 'map', label: 'マップ' },
  { id: 'encyclopedia', label: '図鑑' },
  { id: 'rewards', label: '特典' },
  { id: 'ranking', label: 'ランキング' },
  { id: 'mypage', label: 'マイページ' },
];

function DockIcon({ id }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const paths = {
    map: <><path d="m3.5 6 5-2 7 2 5-2v14l-5 2-7-2-5 2z" /><path d="M8.5 4v14M15.5 6v14" /></>,
    encyclopedia: <><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21z" /><path d="M4 4.5v16.5M8 6h8M8 10h8" /></>,
    rewards: <><path d="M5 8h14l-1 13H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2M3 4l2 2m16-2-2 2" /></>,
    ranking: <><path d="M4 20V11h4v9M10 20V5h4v15M16 20V8h4v12" /><path d="m4 7 5-3 4 2 6-4" /></>,
    mypage: <><circle cx="12" cy="8" r="3.5" /><path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></>,
  };
  return <svg className="liquid-dock-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" style={common}>{paths[id]}</svg>;
}

const FULLSCREEN_VS = `#version 300 es
const vec2 POS[3] = vec2[3](vec2(-1.0,-1.0),vec2(3.0,-1.0),vec2(-1.0,3.0));
out vec2 v_uv;
void main(){ vec2 p=POS[gl_VertexID]; v_uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }
`;

const fsSrc = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 outColor;
uniform sampler2D u_tex; uniform vec2 u_res; uniform vec2 u_center; uniform vec2 u_halfSize;
uniform float u_vel; uniform float u_scale;
float sdRoundedBox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+vec2(r);return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec2 gradCapsule(vec2 p,float halfLen){vec2 q=p;q.x-=clamp(q.x,-halfLen,halfLen);float len=length(q);return len>1e-4?q/len:vec2(0.,1.);}
vec3 sampleScene(vec2 uv){vec3 base=texture(u_tex,uv).rgb;vec2 px=uv*u_res;vec2 d=(px-u_center)/vec2(u_halfSize.x*1.6,u_halfSize.y*2.);float glow=exp(-dot(d,d)*1.45);vec3 skyCol=vec3(.494,.800,.886);float lum=dot(base,vec3(.299,.587,.114));return mix(base,mix(base,skyCol,.22),glow*smoothstep(.15,.85,lum));}
void main(){vec2 px=v_uv*u_res;vec2 p=px-u_center;float r=min(u_halfSize.x,u_halfSize.y);float halfLen=max(0.,u_halfSize.x-r);float d=sdRoundedBox(p,u_halfSize,r);vec3 bg=sampleScene(v_uv);vec4 texel=texture(u_tex,v_uv);
float speedBoost=clamp(abs(u_vel),0.,1.);vec2 shadowShift=vec2(2.5,-10.-speedBoost*4.5)*u_scale;float dShadow=sdRoundedBox(p-shadowShift,u_halfSize*vec2(.97,.95),r*.95);float softShadow=1.-smoothstep(-5.*u_scale,(26.+speedBoost*10.)*u_scale,dShadow);float contactShadow=1.-smoothstep(-2.*u_scale,9.*u_scale,dShadow+3.*u_scale);float shadowAlpha=softShadow*.18+contactShadow*.08;vec3 shadowedBg=mix(bg,bg*vec3(.88,.85,.80),shadowAlpha);
float aa=1.15*u_scale;float inside=1.-smoothstep(-aa,aa,d);if(inside<=.001){vec3 paper=vec3(.988,.980,.961);float iconMask=smoothstep(.012,.075,length(texel.rgb-paper));vec3 outside=mix(shadowedBg,vec3(.353,.325,.290),iconMask);outColor=vec4(outside,1.);return;}vec2 grad=gradCapsule(p,halfLen);float bezelW=r*.42;float edgeT=clamp(1.+d/bezelW,0.,1.);
float rimProfile=pow(edgeT,2.05);vec2 rimRefract=-grad*rimProfile*(13.5*u_scale)/u_res;vec2 coreMag=-p*.035/u_res;vec2 baseDisp=rimRefract+coreMag;
vec2 uvR=clamp(v_uv+baseDisp*1.03,.001,.999);vec2 uvG=clamp(v_uv+baseDisp*1.,.001,.999);vec2 uvB=clamp(v_uv+baseDisp*.97,.001,.999);vec3 refracted;refracted.r=sampleScene(uvR).r;refracted.g=sampleScene(uvG).g;refracted.b=sampleScene(uvB).b;
float lowerRim=pow(edgeT,2.4)*max(0.,-grad.y);vec3 glass=refracted+vec3(.494,.800,.886)*lowerRim*.12;vec2 normP=p/max(u_halfSize,vec2(1.));float topSheen=smoothstep(.82,-.55,normP.x*.45-normP.y*.95)*(1.-edgeT*.42);glass=mix(glass,vec3(1.),topSheen*.24);
float rimBand=pow(edgeT,3.3);vec2 dirA=normalize(vec2(-.62,.78));vec2 dirB=normalize(vec2(.62,-.78));float fresnelA=pow(max(0.,dot(grad,dirA)),1.5)*rimBand;float fresnelB=pow(max(0.,dot(grad,dirB)),1.9)*rimBand;glass=mix(glass,vec3(.99,.995,1.),clamp(fresnelA*.44,0.,1.));glass+=vec3(.494,.800,.886)*fresnelB*.42;
float strokeBand=smoothstep(.91,.99,edgeT);float lightBias=clamp(dot(grad,dirA)*.5+.5,0.,1.);vec3 contourCol=mix(vec3(.74,.71,.67),vec3(1.),lightBias);glass=mix(glass,contourCol,strokeBand*.56);outColor=vec4(mix(shadowedBg,clamp(glass,0.,1.),inside),inside+shadowAlpha*(1.-inside));}
`;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function smootherstep(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
function springQuint(t, overshoot = 0.065) { t = clamp(t, 0, 1); const s = smootherstep(t); const bump = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2) * overshoot * (1 - t); return s + bump; }
function dampFactor(k, dt) { return 1 - Math.exp(-k * Math.min(dt, 0.05)); }

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source); gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); return null; }
  return shader;
}

function LiquidGlassDock({ activeTab, setActiveTab }) {
  const { t } = useTranslation();
  const rootRef = useRef(null); const canvasRef = useRef(null); const glState = useRef(null);
  const pointerX = useRef(null); const raf = useRef(0); const [webglReady, setWebglReady] = useState(false);

  const renderTexture = useCallback(() => {
    const root = rootRef.current; const state = glState.current;
    if (!root || !state) return;
    const { gl, canvas, texture } = state; const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr); const height = Math.round(rect.height * dpr);
    canvas.width = width; canvas.height = height; gl.viewport(0, 0, width, height);
    const source = document.createElement('canvas'); source.width = width; source.height = height;
    const ctx = source.getContext('2d');
    ctx.fillStyle = '#FCFAF5'; ctx.fillRect(0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, texture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    state.width = width; state.height = height; state.dpr = dpr;
    state.halfSize = [width / tabs.length * .42, height * .42];
  }, [activeTab]);

  useEffect(() => {
    const canvas = canvasRef.current; const gl = canvas?.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return undefined;
    const vs = compile(gl, gl.VERTEX_SHADER, FULLSCREEN_VS); const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return undefined;
    const program = gl.createProgram(); gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
    const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR));
    gl.useProgram(program); gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
    glState.current = { gl, canvas, texture, program, started: performance.now(), x: null, velocity: 0, target: 0, springStart: null, springFrom: 0 };
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      renderTexture();
      setWebglReady(true);
    });
    const frame = (now) => {
      const s = glState.current; if (!s) return;
      const rect = rootRef.current.getBoundingClientRect(); const w = s.width; const h = s.height;
      const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeTab));
      const selectedX = (activeIndex + .5) * w / tabs.length;
      if (pointerX.current !== null) { s.x = pointerX.current * s.dpr; s.springStart = null; }
      else if (s.x === null) s.x = selectedX;
      else {
        if (s.springStart === null && Math.abs(s.x - selectedX) > 1) { s.springStart = now; s.springFrom = s.x; }
        if (s.springStart !== null) {
          const t = clamp((now - s.springStart) / 520, 0, 1); const next = s.springFrom + (selectedX - s.springFrom) * springQuint(t);
          s.velocity = (next - s.x) / Math.max(1, now - s.lastTime || 16) * 16; s.x += (next - s.x) * dampFactor(18, 1 / 60);
          if (t >= 1) { s.x = selectedX; s.velocity = 0; s.springStart = null; }
        } else { s.x += (selectedX - s.x) * dampFactor(18, 1 / 60); s.velocity *= .86; }
      }
      s.lastTime = now; gl.useProgram(s.program); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.texture);
      gl.uniform2f(gl.getUniformLocation(s.program, 'u_res'), w, h);
      gl.uniform2f(gl.getUniformLocation(s.program, 'u_center'), s.x, h / 2);
      gl.uniform2f(gl.getUniformLocation(s.program, 'u_halfSize'), ...s.halfSize);
      gl.uniform1f(gl.getUniformLocation(s.program, 'u_vel'), s.velocity / Math.max(w, 1));
      gl.uniform1f(gl.getUniformLocation(s.program, 'u_scale'), s.dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Keep the glass animation alive only while the pointer or spring is moving.
      if (pointerX.current !== null || s.springStart !== null) raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
    const resize = () => renderTexture(); window.addEventListener('resize', resize);
    document.fonts?.ready?.then(renderTexture);
    return () => { cancelled = true; window.removeEventListener('resize', resize); cancelAnimationFrame(raf.current); glState.current = null; };
  }, [activeTab, renderTexture]);

  useEffect(() => { renderTexture(); }, [activeTab, renderTexture]);
  const onPointerDown = (event) => { event.currentTarget.setPointerCapture?.(event.pointerId); pointerX.current = event.clientX - event.currentTarget.getBoundingClientRect().left; };
  const onPointerMove = (event) => { if (event.buttons || event.pointerType === 'touch') pointerX.current = event.clientX - event.currentTarget.getBoundingClientRect().left; };
  const onPointerUp = () => { pointerX.current = null; };

  return <nav ref={rootRef} className={`bottom-tab-bar liquid-glass-dock${webglReady ? ' has-webgl' : ''}`} aria-label={t('メインナビゲーション')} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
    <canvas ref={canvasRef} className="liquid-dock-canvas" aria-hidden="true" />
    {tabs.map((tab) => <button key={tab.id} type="button" className={`bottom-tab liquid-dock-tab${activeTab === tab.id ? ' is-active' : ''}`} aria-current={activeTab === tab.id ? 'page' : undefined} aria-label={t(tab.label)} onClick={() => setActiveTab(tab.id)}>
      <DockIcon id={tab.id} />
    </button>)}
  </nav>;
}

export default LiquidGlassDock;

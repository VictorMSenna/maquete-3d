import * as THREE from "three";
import { solNoInstante, mesmaFace, chaveUnidade } from "./interior-sol.js";
import { capacidade } from "./capacidade.js";
const ROTULO = "Imagem ilustrativa: projeto criado sem nenhuma foto ou vídeo";
const LUX_W = 683, EFICACIA_SOL = 105;
function dniLux0(el) {
  if (el <= 0.5) return 0;
  const am = 1 / Math.max(Math.sin(el * Math.PI / 180), 0.02);
  return 1353 * 0.7 ** am ** 0.678 * EFICACIA_SOL;
}
// TOUR2 08/11 (VER8 §5 item 2: 7.8-8.4 luma step 06:01 -> 06:02 at the entrada; 8.3 measured here): dniLux0 jumps from 0 to ~900 lux the
// minute the sun passes 0.5 deg (air mass clamped at 50), so the direct term, the solind pair and the white key switch on in one step
// (ref r0 +41 %, -0.53 EV). The direct sun now fades in with a smoothstep between DNI_RAMPA[0] and [1] deg; above [1] nothing changes
// Measured (arrival view of each point, primavera, 1920x1080, largest 1-min step 05:50-06:40): no ramp entrada 8.28 (06:01->06:02),
// estar 9.0, cozinha 8.76, suite 7.14; [0.5,4] 3.64 / 4.12 / 4.28 / 3.11; [0.5,5] 2.97 / 3.85 / 4.07 / 2.95; [0.5,6] 2.52 / 3.71 / 3.88 /
// 2.68 (jantar 2.6, varanda 0.3 in every case); sunset unchanged (3.3 at 17:46). ?dnirampa=a,b overrides it for A/B measurements.
const DNI_RAMPA = (() => { const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("dnirampa") : null, v = q ? q.split(",").map(Number) : null; return v && v.length === 2 && v.every(Number.isFinite) && v[1] > v[0] ? v : [0.5, 6]; })();
function dniLux(el) {
  const d = dniLux0(el);
  if (el >= DNI_RAMPA[1]) return d;
  const t = Math.min(1, Math.max(0, (el - DNI_RAMPA[0]) / (DNI_RAMPA[1] - DNI_RAMPA[0])));
  return d * t * t * (3 - 2 * t);
}
function dhiLux0(el) {
  if (el <= -6) return 3;
  if (el <= 0) return 3 + (el + 6) / 6 * 400;
  return 400 + 16e3 * Math.sin(el * Math.PI / 180) ** 0.6;
}
// MORADIA-CONSERTO (per-minute scan 18:1x: 7-14 luma pops at 05:59-06:01 and 17:59): sin(el)^0.6 has an infinite slope at the
// horizon (400 -> 1,800 lux in the first degree, x2 per minute of the slider); between -2 and +4 deg the sky term is now
// log-linear (~ +10 % per minute), the same curve outside that band
function dhiLux(el) {
  if (el <= -2 || el >= 4) return dhiLux0(el);
  const a = Math.log(dhiLux0(-2)), b = Math.log(dhiLux0(4));
  return Math.exp(a + (b - a) * (el + 2) / 6);
}
const mix3 = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
function corCeu(el) {
  return el > 10 ? [1, 1, 1] : el > -2 ? mix3([1.05, 0.9, 0.85], [1, 1, 1], (el + 2) / 12) : [0.35, 0.45, 0.9];
}
function corSol(el) {
  // 05/12 (owner: 'parece que o sol e um LED branco'): the direct sun is warm all day (about 4,700 K high, 2,800 K at the horizon); was 0.97/0.92 = neutral white
  return el > 30 ? [1, 0.88, 0.72] : mix3([1, 0.58, 0.3], [1, 0.88, 0.72], Math.max(0, el) / 30);
}
const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D t[7];
uniform vec3 g[7];
uniform float esc[7];
uniform float gama;
uniform float ombro;
uniform float contr;
uniform float altoK;
uniform float altoP;
uniform float altoS;
uniform float solAltoK;
uniform float solAltoP;
uniform float texSol;
uniform float desfranja;
uniform float ehCeu[7];
uniform float gFundo;
uniform float fundoCap;
uniform float fundoSat;
uniform vec3 fundoTinta;
uniform float noiteK;
uniform float joelho[7];
uniform float joelho2[7];
uniform float gamaL[7];
uniform float y2[7];
uniform float ymax[7];
uniform float pvLin;
uniform vec2 tTam[7];
uniform float loIdx[7];
uniform float semRefl;
uniform float ehLuz[7];
#ifdef COM_LO
uniform sampler2D tL0; uniform sampler2D tL1; uniform sampler2D tL2;
#ifdef COM_LO4
uniform sampler2D tL3;
vec3 loTex(float k, vec2 uv){ return k < 0.5 ? texture2D(tL0, uv).rgb : (k < 1.5 ? texture2D(tL1, uv).rgb : (k < 2.5 ? texture2D(tL2, uv).rgb : texture2D(tL3, uv).rgb)); }
#else
vec3 loTex(float k, vec2 uv){ return k < 0.5 ? texture2D(tL0, uv).rgb : (k < 1.5 ? texture2D(tL1, uv).rgb : texture2D(tL2, uv).rgb); }
#endif
#endif
vec3 decod(vec3 v, float kn, float kn2, float yb, float ym, float gL){
  v = max(v, vec3(0.0)); // 16/10 CEU-PRETO: pow() of a negative code is NaN on ANGLE/D3D (black pixel) - never feed it one
  if (kn <= 0.0) return pow(v, vec3(gama));
  vec3 baixo = pow(min(v / kn, 1.0), vec3(gL)); // per-layer gamma (lamps 3.0: more codes for dark surfaces)
  vec3 meio = exp(clamp(v - kn, 0.0, kn2 - kn) / (kn2 - kn) * log(yb));
  vec3 alto = yb * exp(max(v - kn2, 0.0) / (1.0 - kn2) * log(ym / yb));
  return mix(mix(baixo, meio, step(kn, v)), alto, step(kn2, v));
}
// 23/11 (VER-POSD 9a: thin lilac/blue rim around lamps in the 1/4 preview): the GPU's bilinear filter mixes knee CODES (log per channel)
// between a bright texel and a dark one; magnified 4x, that mix is a 1-2 px rim of the wrong hue. While a preview is drawn (pvLin), a knee
// layer is read at its 4 texel centres, each decoded to linear light, then mixed - the filter in light, not in code.
// VER-POSD 10a: lamp layers only (ehLuz); the sky/sun layers filtered in light spread a bright window over the wood in daylight.
vec3 bilinDec(sampler2D tx, vec2 uv, vec2 ts, float kn, float kn2, float yb, float ym, float gL){
  vec2 q = uv * ts - 0.5; vec2 f = fract(q); vec2 b = (floor(q) + 0.5) / ts; vec2 dx = vec2(1.0 / ts.x, 0.0), dy = vec2(0.0, 1.0 / ts.y);
  vec3 a = decod(texture2D(tx, b).rgb, kn, kn2, yb, ym, gL), c = decod(texture2D(tx, b + dx).rgb, kn, kn2, yb, ym, gL);
  vec3 d = decod(texture2D(tx, b + dy).rgb, kn, kn2, yb, ym, gL), e = decod(texture2D(tx, b + dx + dy).rgb, kn, kn2, yb, ym, gL);
  return mix(mix(a, c, f.x), mix(d, e, f.x), f.y);
}
uniform vec3 wb;
uniform vec3 wbSol;
uniform float expo;
uniform float dbR;
uniform float dbT;
float hDb(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 deband(sampler2D tx, vec2 uv, vec3 c){
  float a = hDb(uv * 4096.0) * 6.2831853, r = dbR * (0.5 + 0.5 * hDb(uv * 2048.0 + 7.1));
  vec2 o = vec2(cos(a), sin(a)) * r, p = vec2(-o.y, o.x);
  vec3 s1 = texture2D(tx, uv + o).rgb, s2 = texture2D(tx, uv - o).rgb, s3 = texture2D(tx, uv + p).rgb, s4 = texture2D(tx, uv - p).rgb;
  vec3 d = max(max(abs(s1 - c), abs(s2 - c)), max(abs(s3 - c), abs(s4 - c)));
  vec3 m = max((c + s1 + s2 + s3 + s4) * 0.2 + (hDb(uv * 3071.0 + 3.3) - 0.5) / 255.0, vec3(0.0));
  return mix(m, c, step(dbT, max(d.r, max(d.g, d.b))));
}
uniform float modoLum;
uniform vec2 refUv; uniform vec2 refSpan;   // 28/10 white reference (modoLum 2/3)
uniform sampler2D tLoc;
uniform float sLoc;
uniform float lG;
uniform sampler2D tFora;
uniform float usaFora;
uniform float pufeGanho;
uniform vec3 pufeAlb;
uniform float pufeAmb;
uniform vec3 corLuz;
uniform float ambSala;
uniform float pufeNoite;
uniform vec3 pufeCor;
uniform float pufeLumP;
uniform float fatorFora;
uniform float fatorVar;
uniform vec2 evLado;
uniform vec3 brilhoPiso;
uniform float srgb;
uniform float veuFora; uniform float usaVoile; uniform float voileK; uniform float emenda;
uniform vec3 veuTopo;
uniform vec3 veuHoriz;
uniform sampler2D tAlb;
uniform sampler2D tNor;
uniform float nInt;
uniform float usaVis;
uniform vec3 gDir;
uniform vec3 solDir;
uniform float satSol;
uniform float meioMin;
uniform vec2 visTam;
#ifndef USA_AC
uniform sampler2D tVis;
uniform sampler2D tVis2;
float acesaT(sampler2D tx, vec2 uv){
  vec3 c = floor(texture2D(tx, uv).rgb * 255.0 + 0.5);
  float a = c.r * 16.0 + floor(c.g / 16.0);
  float b = mod(c.g, 16.0) * 256.0 + c.b;
  if (a + b < 0.5) return 0.0;
  return clamp((meioMin - a) / 4.0 + 0.5, 0.0, 1.0) * clamp((b - meioMin) / 4.0 + 0.5, 0.0, 1.0);
}
float acesa(vec2 uv){
  if (nInt < 0.5) return acesaT(tVis, uv);
  float v = acesaT(tVis, vec2(uv.x, 0.5 + uv.y * 0.5));
  if (nInt > 1.5) v += acesaT(tVis, vec2(uv.x, uv.y * 0.5));
  if (nInt > 2.5) v += acesaT(tVis2, vec2(uv.x, 0.5 + uv.y * 0.5));
  if (nInt > 3.5) v += acesaT(tVis2, vec2(uv.x, uv.y * 0.5));
  return min(v, 1.0);
}
float av(vec2 q){ return acesa(q); }
#else
uniform sampler2D tAc;
float av(vec2 q){ return texture2D(tAc, q).r; }
#endif
uniform float raioVis;
uniform float pesoN;
float visSol(vec2 uv){
  vec2 d = 1.0 / visTam; vec2 t = uv * visTam; vec2 c0 = (floor(t) + 0.5) * d; vec2 fr = t - (floor(t) + 0.5);
  vec3 n0 = texture2D(tNor, uv).rgb * 2.0 - 1.0;
  float sup2 = (raioVis + 0.5) * (raioVis + 0.5);
  float s = 0.0, w = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    if (float(i * i) > raioVis * raioVis || float(j * j) > raioVis * raioVis) continue;
    vec2 o = vec2(float(i), float(j)) - fr;
    float k = max(0.0, 1.0 - dot(o, o) / sup2); k *= k;
    if (k <= 0.0) continue;
    vec2 q = c0 + vec2(float(i), float(j)) * d;
    vec3 n = texture2D(tNor, q).rgb * 2.0 - 1.0;
    float wq = mix(1.0, smoothstep(0.35, 0.8, dot(n, n0)), pesoN) * k; // fabric/rug bump normals still count as the same surface
    s += av(q) * wq; w += wq;
  }
  return w > 1e-4 ? s / w : av(c0);
}
vec3 neutral(vec3 c){
  const float start = 0.76; const float desat = 0.15;
  float x = min(c.r, min(c.g, c.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float d = 1.0 - start;
  float np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  float gg = 1.0 - 1.0 / (desat * (peak - np) + 1.0);
  return mix(c, np * vec3(1.0), gg);
}
// 07/12 (owner: 'rebarbas nas divisorias dos vidros e nas cadeiras sobre a cidade'): on a window-edge texel (0 < fora < 1) the render holds the
// object AND our own outside (sky layer) mixed by coverage; once the city is laid over it, that bright outside stays as a pale rim around every
// rattan bar, railing and frame. The outside radiance next to the texel (mean of the fully-outside texels within 2 px, all layers) is taken
// out by coverage before the tone curve, so the edge holds only the object and the city comes in once (google-vista compoeJanela). ?desfranja=0 = before.
vec3 somaEm(vec2 q){
  vec3 r = vec3(0.0);
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => `if (g[${i}].r + g[${i}].g + g[${i}].b > 0.0 && ehLuz[${i}] < 0.5) r += g[${i}] * esc[${i}] * decod(texture2D(t[${i}], q).rgb, joelho[${i}], joelho2[${i}], y2[${i}], ymax[${i}], gamaL[${i}]);`).join("\n  ")}
  return r;
}
void main(){
  vec2 vUvR = modoLum > 1.5 ? refUv + (vUv - 0.5) * refSpan : vUv;   // 28/10: modoLum 2/3 = the white-reference window, linear RGB
  vec3 s = vec3(0.0), sF = vec3(0.0), sDir = vec3(0.0);
  float foR = semRefl > 0.5 && usaFora > 0.5 ? texture2D(tFora, vUvR).r : 0.0; // ITEM 12
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => `if (g[${i}].r + g[${i}].g + g[${i}].b > 0.0) { vec3 c${i} = texture2D(t[${i}], vUvR).rgb; if (joelho[${i}] <= 0.0 && dbT > 0.0) c${i} = deband(t[${i}], vUvR, c${i});
#ifdef COM_LO
  if (loIdx[${i}] > -0.5) { vec3 lo${i} = loTex(loIdx[${i}], vUvR); c${i} = c${i} * (4080.0 / 4095.0) + lo${i} * (15.0 / 4095.0); }
#endif
  vec3 d${i} = pvLin > 0.5 && joelho[${i}] > 0.0 && ehLuz[${i}] > 0.5 ? bilinDec(t[${i}], vUvR, tTam[${i}], joelho[${i}], joelho2[${i}], y2[${i}], ymax[${i}], gamaL[${i}]) : decod(c${i}, joelho[${i}], joelho2[${i}], y2[${i}], ymax[${i}], gamaL[${i}]);
  s += g[${i}] * esc[${i}] * d${i} * (1.0 - ehLuz[${i}] * foR); if (ehCeu[${i}] > 0.5) sF += esc[${i}] * d${i}; }`).join("\n  ")}
  if (desfranja > 0.0 && usaFora > 0.5 && modoLum < 0.5) {
    float fE = texture2D(tFora, vUvR).r;
    if (fE > 0.01 && fE < 0.99) {
      vec2 px = tTam[0].x > 2.0 ? 1.0 / tTam[0] : vec2(1.0 / 4096.0, 1.0 / 2048.0); vec3 S = vec3(0.0); float W = 0.0;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec2 q = vUvR + vec2(float(i), float(j)) * px;
        if (texture2D(tFora, q).r > 0.98) { S += somaEm(q); W += 1.0; }
      }
      if (W > 0.0) { float k = fE * desfranja; s = max(s - k * S / W, vec3(0.0)) / max(1.0 - k, 0.25); }
    }
  }
  if (emenda > 0.0) {   // 08/12: the balcony's day layers do not meet at the panorama wrap (yaw 180, 2-3 % step = thin vertical line on the ceiling of the rooms). The two edge columns look at the same surface, so their ratio is pure error: each side takes half of it, fading over ~14 deg
    float dx = vUvR.x < 0.5 ? vUvR.x : vUvR.x - 1.0, f = emenda * (1.0 - smoothstep(0.0, 0.04, abs(dx)));
    if (f > 0.0) {
      vec3 A = vec3(1e-6), B = vec3(1e-6), C = vec3(1e-6); float perto = 1.0 - smoothstep(4.0, 5.0, abs(dx) * 4096.0);   // the last 4 columns of each side carry an error of their own (denoiser border): they are levelled one by one
      for (int j = -4; j <= 4; j++) {
        float y = vUvR.y + float(j) * 3.0 / 2048.0; A += somaEm(vec2(5.5 / 4096.0, y)); B += somaEm(vec2(1.0 - 5.5 / 4096.0, y));
        if (perto > 0.0) C += somaEm(vec2(vUvR.x, y));
      }
      vec3 r = clamp(sqrt(B / A), vec3(0.92), vec3(1.087)), lado = pow(dx >= 0.0 ? r : 1.0 / r, vec3(f));
      s *= perto > 0.0 ? mix(lado, mix(vec3(1.0), clamp(sqrt(A * B) / C, vec3(0.9), vec3(1.11)), emenda), perto) : lado;
    }
  }
  if (usaVis > 0.5) {
    vec3 alb = pow(texture2D(tAlb, vUvR).rgb, vec3(2.2));
    vec3 n = normalize(texture2D(tNor, vUvR).rgb * 2.0 - 1.0);
    alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, satSol);   // 09/11: sunlit colour is not pure albedo (sheen and gloss wash it)
    sDir = gDir * alb * max(dot(n, solDir), 0.0) * visSol(vUvR) * wbSol;   // 07/12: the direct sun keeps its own warmth (wbSol = balance without the sun / global balance)
    s += sDir;
  }
  float fSol = dot(sDir, vec3(0.2126, 0.7152, 0.0722)) / max(dot(s, vec3(0.2126, 0.7152, 0.0722)), 1e-6);   // share of the pixel lit by the direct sun
  vec3 x = s * wb * expo;
  vec2 foP = usaFora > 0.5 ? texture2D(tFora, vUvR).rg : vec2(0.0);
  float fo = foP.x, fm = fo; float liso = 0.0; if (usaVoile > 0.5) { fm = min(fo + max(foP.y * 2.0 - 1.0, 0.0) * voileK, 1.0); liso = foP.y < 0.48 ? min(foP.y * 2.125, 1.0) : 0.0; foP.y = 0.0; }   // 08/12: fora G (MORADIA has no pouf): 0..120 = flat floor, rug or top seen from above (brilhoPiso acts only there); 128..255 = sheer curtain with the street behind it: by day the Google city shows through the fabric, our own sky stood there
  if (foP.y > 0.0 && modoLum < 0.5 && pufeCor.r > 0.0) {
    float a = foP.y, r = a < 0.999 ? exp(texture2D(tFora, vUvR).b * 6.9078) : 1.0, D = a + (1.0 - a) * r;
    float lp = dot(x, vec3(0.2126, 0.7152, 0.0722));
    vec3 xp = pufeCor * corLuz * (lp / (pufeLumP * D)); // the pouf in the new colour under this texel's light
    float ks = clamp(1.5 * ambSala, 0.08, mix(0.45, 0.16, clamp((pufeNoite - 1.0) / 0.6, 0.0, 1.0))), lq = dot(xp, vec3(0.2126, 0.7152, 0.0722));
    if (lq > ks) xp *= (a < 0.999 ? ks : ks + 0.25 * ks * (lq - ks) / (lq - ks + 0.25 * ks)) / lq;
    x = x * ((1.0 - a) * r / D) + xp * a;
  } else if (foP.y > 0.0 && modoLum < 0.5) {
    float lp = dot(x, vec3(0.2126, 0.7152, 0.0722));
    vec3 sh = mix(vec3(lp), x, 0.5) * pufeGanho; // its own shading, as if the albedo were ~pufeGanho x lighter (less violet)
    sh /= 1.0 + dot(sh, vec3(0.2126, 0.7152, 0.0722)) / 0.12; // soft cap: the lit lower front seen from the balcony went white
    vec3 xp = sh + pufeAlb * corLuz * ambSala * expo * pufeAmb * pufeNoite;
    x = mix(x, xp, foP.y);
  }
  if (modoLum > 1.5) { vec3 lv = clamp((log2(max(x, vec3(1e-6))) + 16.0) / 20.0, 0.0, 1.0) * 255.0; gl_FragColor = modoLum > 2.5 ? vec4(fract(lv), 1.0) : vec4(floor(lv) / 255.0, 1.0); return; }   // 28/10: linear RGB, 16 bits per channel over 2 passes
  if (modoLum > 0.5) { float l0 = max(dot(x, vec3(0.2126, 0.7152, 0.0722)), 1e-6); float v = clamp((log2(l0) + 16.0) / 20.0, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(v) / 255.0, 1.0 - fo, fract(v), 1.0); return; } // 08/10: 16 bits (R hi + B lo) - 8 bits made rings on smooth walls
  if (usaFora > 0.5) x *= mix(1.0, fatorFora, fo); // v4: window exposed on its own
  if (usaFora > 0.5 && fatorVar != 1.0 && foP.y <= 0.0) x *= mix(1.0, fatorVar, texture2D(tFora, vUvR).b * (1.0 - fo)); // 08/12: the balcony seen from inside keeps its own exposure (the room's one was 3.5-5.7x higher and turned its floor white)
  if (evLado.x != 0.0) x *= exp2(evLado.x * smoothstep(0.35, 0.85, 0.5 + 0.5 * cos((vUvR.x - 0.5) * 6.28318530718 - evLado.y)) * (1.0 - fo)); // 08/12: a point between a bright room and a dark hall (entrada): the bright side sits lower, with a wide soft passage
  if (brilhoPiso.x > 0.0 && usaVis > 0.5 && liso > 0.0) {   // 08/12: polished floor and tops under the window: the sheen of the sky read as a blue-white sheet. There the LIGHT (pixel / albedo) above brilhoPiso.y is pressed and goes back to the colour of the material; the albedo (veins, grain) stays whole. Where = mask by object, 16 rays per pixel (mascara_geo.py): choosing by the pixel's normal speckled the upholstery (VER-POSD 24a)
    float cima = fo < 0.98 ? liso : 0.0, lb = dot(x, vec3(0.2126, 0.7152, 0.0722));   // a window-edge texel already holds only the object here (desfranja)
    if (cima > 0.0) {
      vec3 ab = pow(texture2D(tAlb, vUvR).rgb, vec3(2.2)); float la = dot(ab, vec3(0.2126, 0.7152, 0.0722)), pr = 1.0 - smoothstep(0.01, 0.06, la), lc = max(la, mix(0.12, 0.05, pr)), E = lb / lc;   // pr = black glass (TV, cooktop): the reflection goes down and keeps its own colour
      if (E > brilhoPiso.y) { float e = 1.0 - brilhoPiso.y / E, l2 = lc * brilhoPiso.y * pow(E / brilhoPiso.y, 1.0 - brilhoPiso.x); x = mix(x, mix(x / lb, ab / max(la, 1e-4), brilhoPiso.z * e * (1.0 - pr)) * l2, cima); }
    }
  }
  if (sLoc > 0.0) { vec4 q = texture2D(tLoc, vUvR); float r = exp2(clamp((lG - ((q.r + q.b / 255.0) * 20.0 - 16.0)) * sLoc, -1.5, 1.5)); x *= mix(1.0, r, smoothstep(0.05, 0.3, q.g) * (1.0 - fo)); }
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  if (gFundo > 0.0 && fo < 1.0) {   // 09/11 night floor: the room's dim form, drawn apart from the lamps' white balance, capped, and it gives way where a lamp already lights the pixel
    float lS = dot(sF, vec3(0.2126, 0.7152, 0.0722)), lf = lS * gFundo * expo;
    lf = lf / (1.0 + lf / fundoCap);
    vec3 F = lf * mix(vec3(1.0), sF / max(lS, 1e-6), fundoSat) * fundoTinta;
    x += F * exp(-0.4 * l / max(lf, 1e-6)) * (1.0 - fo);   // 0.4 < 1: the total never falls as l grows, whatever the tint
    l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  }
  if (noiteK > 0.0 && fo < 1.0 && l > 0.35) {   // a surface lit by warm lamps is never bluer than the lamp: a lamp shade that reached the top of its layer code is neutral there and the white balance turned it blue
    vec3 q = vec3(x.r, min(x.g, x.r * 0.86), min(x.b, x.r * 0.62));
    x = mix(x, q, smoothstep(0.35, 1.2, l) * noiteK * (1.0 - fo));
    l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  }
  if (contr != 1.0) { x *= pow(max(l, 1e-6) / 0.18, contr - 1.0); l = dot(x, vec3(0.2126, 0.7152, 0.0722)); }   // 09/11: contrast about 18 % grey (the key is solved through it)
  float aK = altoK * mix(1.0, solAltoK, fSol), aP = mix(altoP, solAltoP, fSol);   // where the sun lights the pixel the knee comes lower and the curve flatter: floor and fabric in the sun keep their texture instead of reading white
  // 07/12 (owner: 'olha o chao dessa varanda', sunlit stone read as a flat cream patch): the highlight curve compressed albedo and light together,
  // so a 2x stone pattern in the sun came out 1.2x. Where the sun lights the pixel the curve now acts on the LIGHT (pixel / its albedo) and the
  // albedo is put back after it: the floor keeps its pattern, the patch is as bright as before on average. ?texsol=0 = before.
  float la = 1.0;
  if (usaVis > 0.5 && texSol > 0.0 && fSol > 0.0) { vec3 a0 = pow(texture2D(tAlb, vUvR).rgb, vec3(2.2)); la = mix(1.0, clamp(dot(a0, vec3(0.2126, 0.7152, 0.0722)) / 0.45, 0.15, 2.2), texSol * fSol); }
  float lE = l / la;
  if (aK > 0.0 && aP < 1.0 && lE > aK) { float u = log(lE / aK), u2 = u * aP + (1.0 - aP) * altoS * (1.0 - exp(-u / altoS)), l2 = aK * exp(u2) * la; x *= l2 / l; l = l2; }   // 09/11: power-law highlight curve with a C1 knee: the shoulder below tops out at 1 + ombro, so without this a lamp at 2 and at 30 read the same flat white
  x *= (1.0 + 1.0 / ombro) / (1.0 + l / ombro);   // soft highlight roll-off; 08/10 review: white bed blown in daylight -> stronger shoulder (1.1)
  vec3 o = neutral(x);
  { float m_ = max(o.r, max(o.g, o.b)); float t_ = smoothstep(0.85, 1.0, m_); o = o + (m_ * mix(vec3(1.0), vec3(1.0, 0.93, 0.8), noiteK * (1.0 - fo)) - o) * t_; }   // 28/10 N10: a clipping highlight goes neutral, not blue-cyan
  if (veuFora > 0.5 && fm > 0.0) o = mix(o, mix(veuHoriz, veuTopo, smoothstep(0.5, 0.78, vUvR.y)), fm); // 21/10 SACADA-GOOGLE-JA
  if (srgb > 0.5) o = mix(o * 12.92, 1.055 * pow(max(o, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, o));
  gl_FragColor = vec4(o, 1.0);
}`;
// 23/11 (VER-POSD 8a FAIL, LED pink/yellow with a blue rim in the 21:00 preview): a 12-bit light layer keeps joelho2 0.95 only thanks to its
// -lo file; its 8-bit preview is coded with its own knees (montador monta_tour_v1.previa_joelhos, same rule): joelho 0.66, joelho2 so both
// log segments have the same step. null = the layer's own knees.
function previaJoelhos(c) {
  if (!c || c.bits !== 12 || !c.joelho || !(c.ymax > c.y2) || !(c.y2 > 1)) return null;
  const kn = 0.66;
  return [kn, kn + (1 - kn) * Math.log(c.y2) / Math.log(c.ymax)];
}
const INFO = { tamanhos: /* @__PURE__ */ new Set(), decodificador: null };
async function carregaTextura(url, max, dados = false, manterImagem = false, inteira = false) {
  if (inteira) max = 0;
  const blob = await (await fetch(url)).blob();
  let img = null, flipY = false;
  if (dados && max && max < 4096) {
    try {
      const ini = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      const k = ini.width > max ? max / ini.width : 1, w = Math.round(ini.width * k), h = Math.round(ini.height * k);
      if (ini.close) ini.close();
      img = await createImageBitmap(blob, { imageOrientation: "flipY", colorSpaceConversion: "none", premultiplyAlpha: "none", resizeWidth: w, resizeHeight: h, resizeQuality: "pixelated" });
      INFO.decodificador = "createImageBitmap";
    } catch (e) {
      img = null;
    }
  }
  if (dados) max = 0;
  try {
    if (!img) {
      img = await createImageBitmap(blob, { imageOrientation: "flipY", colorSpaceConversion: "none", premultiplyAlpha: "none" });
      INFO.decodificador = "createImageBitmap";
    }
  } catch (e) {
    const el = new Image();
    el.src = URL.createObjectURL(blob);
    await el.decode();
    img = el;
    flipY = true;
    INFO.decodificador = "img.decode";
  }
  let fonte = img;
  if (max && img.width > max) {
    const c = document.createElement("canvas");
    c.width = max;
    c.height = max / 2;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    if (flipY) {
      g.translate(0, c.height);
      g.scale(1, -1);
      flipY = false;
    }
    g.drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    fonte = c;
  }
  INFO.tamanhos.add(`${fonte.width}x${fonte.height}`);
  const tx = new THREE.Texture(fonte);
  tx.flipY = flipY;
  tx.colorSpace = THREE.NoColorSpace;
  tx.generateMipmaps = !!manterImagem;
  tx.minFilter = manterImagem ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tx.magFilter = THREE.LinearFilter;
  tx.anisotropy = manterImagem ? 4 : 1;
  tx.needsUpdate = true;
  if (dados) {
    tx.generateMipmaps = false;
    tx.minFilter = tx.magFilter = THREE.NearestFilter;
    tx.anisotropy = 1;
  }
  tx.userData.w = fonte.width;
  tx.userData.h = fonte.height;
  if (!manterImagem) tx.onUpdate = () => {
    const im = tx.image;
    if (im && im.width) {
      tx.image = { width: im.width, height: im.height };
      if (typeof im.close === "function") im.close();
    }
    tx.onUpdate = null;
  };
  return tx;
}
function mediaVis(tab, minutos) {
  if (!tab) return null;
  const ks = Object.keys(tab).map((k) => [+k.slice(0, 2) * 60 + +k.slice(3, 5), tab[k]]).sort((x, y) => x[0] - y[0]);
  if (!ks.length) return null;
  if (minutos <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (minutos <= ks[i][0]) {
    const f = (minutos - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0]);
    return ks[i - 1][1].map((x, j) => x + (ks[i][1][j] - x) * f);
  }
  return ks[ks.length - 1][1];
}
const PRETO = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
PRETO.needsUpdate = true;
const BRILHO_PISO = [0.6, 0.4, 0.9];   // [pressure, level where it starts, return to the material colour]
const VEU = { fora: { value: 0 }, voile: { value: 0 }, topo: { value: new THREE.Vector3(0.12, 0.27, 0.6) }, horiz: { value: new THREE.Vector3(0.55, 0.66, 0.8) } };
const smooth_ = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function ceuDoSol(el) {
  const e = Number.isFinite(el) ? el : -20;
  const dia = smooth_(-2, 10, e), crep = smooth_(-8, 0, e) * (1 - smooth_(4, 14, e));
  const L = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  let topo = L([8e-3, 0.012, 0.03], [0.12, 0.27, 0.6], dia), horiz = L([0.02, 0.025, 0.05], [0.55, 0.66, 0.8], dia);
  topo = L(topo, [0.16, 0.2, 0.42], crep * 0.5);
  horiz = L(horiz, [0.85, 0.6, 0.42], crep * 0.45);
  return { topo, horiz };
}
const FRAG_AC = `precision highp float;
varying vec2 vUv;
uniform sampler2D tVis;
uniform sampler2D tVis2;
uniform float nInt;
uniform float meioMin;
` + FRAG.slice(FRAG.indexOf("float acesaT("), FRAG.indexOf("float av(", FRAG.indexOf("float acesaT("))) + "void main(){ gl_FragColor = vec4(acesa(vUv), 0.0, 0.0, 1.0); }";
const AC = /* @__PURE__ */ new WeakMap();
function prepassoAcesa(r, U) {
  let a = AC.get(r);
  if (!a) {
    const gl = r.getContext(), f16 = r.capabilities.isWebGL2 && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG_AC,
      depthTest: false,
      depthWrite: false,
      uniforms: { tVis: { value: PRETO }, tVis2: { value: PRETO }, nInt: { value: 0 }, meioMin: { value: 0 } }
    });
    const cena = new THREE.Scene();
    cena.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    a = { mat, cena, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), rt: null, tipo: f16 ? THREE.HalfFloatType : THREE.UnsignedByteType, ok: r.capabilities.isWebGL2 };
    AC.set(r, a);
  }
  if (!a.ok) return null;
  const w = Math.round(U.visTam.value.x), h = Math.round(U.visTam.value.y);
  if (!a.rt || a.rt.width !== w || a.rt.height !== h) {
    if (a.rt) a.rt.dispose();
    a.rt = new THREE.WebGLRenderTarget(w, h, { type: a.tipo, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  }
  const V = a.mat.uniforms;
  V.tVis.value = U.tVis.value;
  V.tVis2.value = U.tVis2.value;
  V.nInt.value = U.nInt.value;
  V.meioMin.value = U.meioMin.value;
  const ant = r.getRenderTarget();
  r.setRenderTarget(a.rt);
  r.render(a.cena, a.cam);
  r.setRenderTarget(ant);
  return a.rt.texture;
}
class MisturaPonto {
  constructor(renderer, ponto, base, { larguraMax = 4096, SOL, unidade = null, finalRender = null, luzes = [], pufe = {}, cena = {} } = {}) {
    this.luzesOrdem = luzes;
    this.cfg = cena || {};   // MORADIA-CONSERTO 26/10: rbNoite, wbNoite, deband, solInterino, ceuMinLux, corCeuNoite ('cfg': this.cena is the THREE.Scene below)
    this.rbNoite = this.cfg.rbNoite || 1.25;
    // 23/11: 1/4 previews of every layer (manifest cena.previas, montador gera_previas): a cold view is drawn with them first and refined to the
    // full files as they arrive (the first view of a room took 30-44 s on a phone). ?previa=0 turns it off.
    this.previa = this.cfg.previas && new URLSearchParams(location.search).get("previa") !== "0" ? this.cfg.previas : null;
    this.prontas = new Set();
    {   // 09/11 VISOR-LUZ: look parameters (manifest 'cena' / point 'ref_branca'; the URL overrides are for A/B sheets only)
      const Q = new URLSearchParams(location.search), num = (k, m, d) => { const v = parseFloat(Q.get(k)); return Number.isFinite(v) ? v : Number.isFinite(m) ? m : d; };
      const cor = (k) => { const v = (Q.get(k) || "").split(",").map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : null; };
      this.ombroDia = num("ombro", this.cfg.ombroDia, OMBRO_DIA);
      this.ombroNoite = num("ombronoite", this.cfg.ombroNoite, OMBRO_NOITE);
      this.contrDia = num("contraste", ponto.contrasteDia ?? this.cfg.contrasteDia, CONTR_DIA);
      this.contrNoite = num("contrastenoite", this.cfg.contrasteNoite, CONTR_NOITE);
      this.fundoNoite = num("fundonoite", this.cfg.noiteFundo, FUNDO_NOITE);
      this.fundoSat = num("fundosat", this.cfg.noiteFundoSat, FUNDO_SAT);
      this.fundoMult = num("fundocap", this.cfg.noiteFundoCap, FUNDO_CAP);
      { const v = (Q.get("fundotinta") || "").split(",").map(Number); this.fundoTinta = v.length === 3 && v.every(Number.isFinite) ? v : Array.isArray(this.cfg.noiteFundoTinta) && this.cfg.noiteFundoTinta.length === 3 ? this.cfg.noiteFundoTinta : FUNDO_TINTA; }
      {
        const tri = (k, m, d) => { const v = (Q.get(k) || "").split(",").map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : Array.isArray(m) && m.length === 3 ? m : d; };
        this.altoDia = tri("altodia", this.cfg.altoDia, ALTO_DIA);   // [knee, power, knee width in log units]
        this.altoNoite = tri("altonoite", this.cfg.altoNoite, ALTO_NOITE);
      }
      this.solMax = num("solmax", this.cfg.solDiretoMax, SOL_MAX);
      this.satSol = num("satsol", this.cfg.solDiretoSat, SAT_SOL);
      this.solAltoK = num("soltk", this.cfg.solAltoJoelho, SOL_ALTO_K);   // knee of the highlight curve where the sun is the light, as a share of the day knee
      this.solAltoP = num("soltp", this.cfg.solAltoPot, SOL_ALTO_P);
      this.texSol = num("texsol", this.cfg.texSol, 0);   // 07/12: sun highlight curve on the light, albedo kept (see the shader). OFF: measured live, no visible change on the sunlit balcony floor
      this.desfranja = num("desfranja", this.cfg.desfranja, 0);   // 07/12: window-edge rim removal (see somaEm). OFF: VER 15a cord rule, entrada 12:00 x715 39 -> 19 rows (pendant cords fade, same as the 04/12 try)
      this.RB = ponto.ref_branca ? { ...ponto.ref_branca } : null;
      if (this.RB) for (const [k, q, c] of [["alvo_noite", "alvonoite", "alvoNoite"], ["alvo_dia", "alvodia", "alvoDia"]]) {   // scene-wide target (cena.alvoDia / alvoNoite) over the point's, URL over both
        const m = this.cfg[c], v = cor(q) || (Array.isArray(m) && m.length === 3 ? m : null);
        if (v) this.RB[k] = v;
      }
      {   // day exposure offset (EV) over every point's own day cut: with a firmer day highlight curve the key can sit a little lower and the light floor by the glass keeps its texture
        const dEV = num("diaev", ponto.diaEV ?? this.cfg.diaEV, DIA_EV);
        if (this.RB && dEV) { const a = this.RB.ajuste_ev || {}; this.RB.ajuste_ev = { ...a, dia: (a.dia || 0) + dEV }; }
      }
      this.wbSemSol = Q.has("wbsemsol") ? Q.get("wbsemsol") !== "0" : this.cfg.wbSemSol !== false;   // 07/12: day white balance without the sun (?wbsemsol=0 = before)
      TARDE.ev = num("tardeev", this.cfg.tardeEV, TARDE.ev); TARDE.wb = num("tardewb", this.cfg.tardeWB, TARDE.wb);
      WB_SEM_SOL.k = num("wbsolk", this.cfg.wbSemSolK, WB_SEM_SOL.k); WB_SEM_SOL.sol = num("wbsolsol", this.cfg.wbSemSolSol, WB_SEM_SOL.sol);
      this.refPresa = Q.get("refpresa") !== "0";   // ?refpresa=0 = the rule of before 09/11 (exposure follows the lamps that are on), A/B only
    }
    this.wbNoite = Number.isFinite(this.cfg.wbNoite) ? this.cfg.wbNoite : 0.15;
    this.r = renderer;
    this.p = ponto;
    this.base = base;
    this.max = larguraMax;
    this.SOL = SOL;
    this.unidade = unidade;
    this.finalRender = finalRender;
    this.cache = /* @__PURE__ */ new Map();
    const w = Math.min(larguraMax, ponto.largura || 4096);
    const gl = renderer.getContext();
    const half = renderer.capabilities.isWebGL2 && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.rt = new THREE.WebGLRenderTarget(w, w / 2, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
    this.rt.texture.colorSpace = half ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
    INFO.rtFloat = !!half;
    INFO.webgl = renderer.capabilities.isWebGL2 ? 2 : 1;
    INFO.maxTex = renderer.capabilities.maxTextureSize;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      defines: renderer.capabilities.isWebGL2 ? { USA_AC: "" } : {},
      uniforms: {
        t: { value: Array(7).fill(PRETO) },
        g: { value: Array.from({ length: 7 }, () => new THREE.Vector3()) },
        esc: { value: Array(7).fill(1) },
        gama: { value: 2.2 },
        ombro: { value: this.ombroDia },
        contr: { value: 1 },
        altoK: { value: 0 },
        altoP: { value: 1 },
        altoS: { value: 0.3 },
        solAltoK: { value: this.solAltoK },
        solAltoP: { value: this.solAltoP },
        texSol: { value: this.texSol },
        desfranja: { value: this.desfranja },
        ehCeu: { value: Array(7).fill(0) },
        gFundo: { value: 0 },
        fundoCap: { value: 1 },
        fundoSat: { value: this.fundoSat },
        fundoTinta: { value: new THREE.Vector3(...this.fundoTinta) },
        noiteK: { value: 0 },
        joelho: { value: Array(7).fill(0) },
        joelho2: { value: Array(7).fill(0.95) },
        gamaL: { value: Array(7).fill(2.2) },
        y2: { value: Array(7).fill(2) },
        ymax: { value: Array(7).fill(4) },
        pvLin: { value: 0 },
        tTam: { value: Array.from({ length: 7 }, () => new THREE.Vector2(1, 1)) },
        wb: { value: new THREE.Vector3(1, 1, 1) },
        wbSol: { value: new THREE.Vector3(1, 1, 1) },
        expo: { value: 1 },
        srgb: { value: 0 },
        tFora: { value: PRETO },
        usaFora: { value: 0 },
        pufeGanho: { value: +new URLSearchParams(location.search).get("pufe") || pufe.ganho || 0 },
        pufeAmb: { value: Number.isFinite(parseFloat(new URLSearchParams(location.search).get("pufeA"))) ? parseFloat(new URLSearchParams(location.search).get("pufeA")) : pufe.amb ?? 0 },
        pufeAlb: { value: new THREE.Vector3(...pufe.albedo || [0, 0, 0]) },
        corLuz: { value: new THREE.Vector3(1, 1, 1) },
        ambSala: { value: 0 },
        pufeNoite: { value: 1 },
        pufeCor: { value: new THREE.Vector3(...pufe.cor || [0, 0, 0]) },
        pufeLumP: { value: +new URLSearchParams(location.search).get("pufeL") || pufe.lumAntigo || 1 },
        /* pufeAlb = sRGB (46, 50, 64) linear */
        fatorFora: { value: 1 },
        fatorVar: { value: 1 },
        evLado: { value: new THREE.Vector2(0, 0) },
        brilhoPiso: { value: new THREE.Vector3(0, 0.2, 0.8) },
        modoLum: { value: 0 },
        refUv: { value: new THREE.Vector2(0.5, 0.5) },
        refSpan: { value: new THREE.Vector2(48 / 2048, 48 / 1024) },
        tLoc: { value: PRETO },
        sLoc: { value: 0 },
        lG: { value: 0 },
        dbR: { value: 14 / w },
        loIdx: { value: Array(7).fill(-1) },
        semRefl: { value: 0 },
        ehLuz: { value: Array(7).fill(0) },
        tL0: { value: PRETO },
        tL1: { value: PRETO },
        tL2: { value: PRETO },
        tL3: { value: PRETO },
        dbT: { value: (new URLSearchParams(location.search).get("deband") === "0" || (cena && cena.deband === 0 && new URLSearchParams(location.search).get("deband") !== "1") ? 0 : 3) / 255 },
        veuFora: VEU.fora,
        usaVoile: { value: 0 },
        emenda: { value: 0 },
        voileK: VEU.voile,
        veuTopo: VEU.topo,
        veuHoriz: VEU.horiz,
        tAlb: { value: PRETO },
        tNor: { value: PRETO },
        tVis: { value: PRETO },
        tVis2: { value: PRETO },
        nInt: { value: 0 },
        usaVis: { value: 0 },
        gDir: { value: new THREE.Vector3() },
        solDir: { value: new THREE.Vector3(0, 0, 1) },
        satSol: { value: this.satSol },
        tAc: { value: PRETO },
        meioMin: { value: 0 },
        visTam: { value: new THREE.Vector2(1, 1) },
        raioVis: { value: Number.isFinite(parseFloat(new URLSearchParams(location.search).get("visr"))) ? parseFloat(new URLSearchParams(location.search).get("visr")) : capacidade().nivel === "topo" ? 2 : 1 },
        pesoN: { value: new URLSearchParams(location.search).get("visn") === "0" ? 0 : 1 }
      }
    });
    this.comLo = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= 16 && new URLSearchParams(location.search).get("lo12") !== "0";
    // TOUR2 08/11 (VER8 §2.1): the MORADIA points carry 4 lamps and only 3 low-nibble slots existed, so the weakest lamp was drawn in
    // 8 bits although its -lo file was downloaded. Measured on the entrada/estar/jantar: that lamp (varanda) is the ONLY light on the
    // balcony seen through the glass, 8-bit step 6-7 % of the value there (p50), max error 0.23-0.35 of the pixel = the Upper's error 3
    // (rings). 4th slot tL3 when the main shader has a sampler free: on WebGL2 tVis/tVis2 now live only in the acesa pre-pass (USA_AC), so
    // t[7] + tL0..3 + tLoc + tFora + tAlb + tNor + tAc = 16; WebGL1 keeps 3 unless the device has >= 17 units. ?lo4=0 forces 3 (A/B).
    const nUnid = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
    this.nLo = !this.comLo ? 0 : (renderer.capabilities.isWebGL2 || nUnid >= 17) && new URLSearchParams(location.search).get("lo4") !== "0" ? 4 : 3;
    if (this.comLo) {
      this.mat.defines = { ...this.mat.defines || {}, COM_LO: "", ...this.nLo >= 4 ? { COM_LO4: "" } : {} };
      this.mat.needsUpdate = true;
    }
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.cena = new THREE.Scene();
    this.cena.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mapa = (w2, h) => {
      const t = new THREE.WebGLRenderTarget(w2, h, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false });
      t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
      t.texture.wrapS = THREE.RepeatWrapping;
      t.texture.colorSpace = THREE.NoColorSpace;
      return t;
    };
    this.rtLum = mapa(512, 256);
    this.rtLoc = mapa(64, 32);
    this.bufLoc = new Uint8Array(64 * 32 * 4);
    this.matBorra = new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false, uniforms: { tL: { value: this.rtLum.texture } }, fragmentShader: `
precision highp float; varying vec2 vUv; uniform sampler2D tL;
void main(){
  float s = 0.0, w = 0.0, wt = 0.0;
  for (int j = -4; j <= 4; j++) for (int i = -4; i <= 4; i++) {
    float k = exp(-float(i * i + j * j) / 8.0);
    vec4 c = texture2D(tL, vUv + vec2(float(i) * 0.0139, float(j) * 0.0278));
    s += ((c.r + c.b / 255.0) * 20.0 - 16.0) * c.g * k; w += c.g * k; wt += k;
  }
  float v = clamp(w > 1e-3 ? (s / w + 16.0) / 20.0 : 0.5, 0.0, 1.0) * 255.0;
  gl_FragColor = vec4(floor(v) / 255.0, w / wt, fract(v), 1.0);
}` });
    this.cenaBorra = new THREE.Scene();
    this.cenaBorra.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.matBorra));
  }
  textura(rel, dados = false, inteira = false) {
    if (!rel) return Promise.resolve(null);
    if (!this.cache.has(rel)) {
      const pr = carregaTextura(this.base + rel, this.max, dados, /(^|\/)fora[^/]*$/.test(rel), inteira);
      this.cache.set(rel, pr);
      pr.then((t) => { if (t && this.cache.get(rel) === pr) this.prontas.add(rel); }, () => {});
    }
    const v = this.cache.get(rel);
    this.cache.delete(rel);
    this.cache.set(rel, v);
    if (this.cache.size > 16) for (const k of [...this.cache.keys()]) {   // 16 layers, oldest first; a layer of the state in use is skipped, never evicted (20/11)
      if (this.cache.size <= 16) break;
      if (this.emUso && this.emUso.has(k)) continue;
      const p = this.cache.get(k);
      this.cache.delete(k);
      this.prontas.delete(k);
      p.then((t) => t && t.dispose());
    }
    return v;
  }
  soltarCamadas() {
    return this._naFila(() => {
      for (const p of this.cache.values()) p.then((t) => t && t.dispose());
      this.cache.clear();
      this.prontas.clear();
    });
  }
  esquecerCamadas() {
    return this._naFila(() => {
      this.cache.clear();
      this.prontas.clear();
      this._chaveLoc = null;
    });
  }
  _naFila(fn) {
    const vez = (this._fila || Promise.resolve()).then(fn);
    this._fila = vez.catch(() => {
    });
    return vez;
  }
  atualizar(estado) {
    return this._naFila(() => this._atualizar(estado));
  }
  static estadoDe(estado, luzes) {
    return { estacao: estado.estacao, minutos: estado.minutos, reflexo: estado.reflexo !== false, ganhoLuz: Number.isFinite(estado.ganhoLuz) ? estado.ganhoLuz : 1, luzes: Object.fromEntries(luzes.map((k) => [k, !!(estado.luzes && estado.luzes[k])])) };
  }
  fatorSolUnidade(estacao, minutos) {
    const u = this.unidade, S = this.SOL;
    if (!u || !S || !S.finais || u.final == null || this.finalRender == null) return 1;
    const mesma = mesmaFace(S, u, this.finalRender);
    if (mesma == null) return 1;
    if (!mesma) return 0;
    return this.cvAgora(estacao, minutos);
  }
  cvAgora(estacao, minutos) {
    const u = this.unidade, S = this.SOL;
    if (!u || !S) return 0;
    const ku = S.unidades ? chaveUnidade(S, u) : null;
    const d = ku != null && S.unidades[ku] && S.unidades[ku].est && S.unidades[ku].est[estacao];
    const e = S.estacoes && S.estacoes[estacao];
    if (!d || !e || !d.cv) return 0;
    const passo = S.meta && S.meta.passo_min || 15;
    const [h, m] = e.inicio.split(":").map(Number);
    const x = (minutos - (h * 60 + m)) / passo - 0.5, k0 = Math.floor(x), w = x - k0;
    const v = (k) => k >= 0 && k < d.cv.length && d.cv[k] === "1" ? 1 : 0;
    return v(k0) * (1 - w) + v(k0 + 1) * w;
  }
  outraFace() {
    const u = this.unidade, S = this.SOL;
    if (!u || !S || !S.finais || this.finalRender == null) return false;
    return mesmaFace(S, u, this.finalRender) === false;
  }
  plano({ estacao, minutos, luzes, ganhoLuz }) {
    const s = solNoInstante(this.SOL, estacao, minutos);
    const fSol = this.fatorSolUnidade(estacao, minutos);
    const C = this.p.camadas;
    const el = Number.isFinite(s.el) ? s.el : -12;
    const cn = this.cfg.corCeuNoite, cc = cn && el < 10 ? mix3(cn, corCeu(el), Math.max(0, Math.min(1, (el + 2) / 12))) : corCeu(el), cs = corSol(el);
    const lista = [];
    // MORADIA-CONSERTO (D3/D4): the sky term never drops below the city glow (ceuMinLux), so a night with every lamp off is dim, never black
    // 26/10 (review item 16): the open balcony gets more city glow than the rooms (ceuMinLuxPonto), so lamps-off 23:00 reads as a dark night,
    // not black; indoors stays at ceuMinLux (raising it there moved the leather hue 23 -> 12 deg, rule 28)
    // 09/11: with the night floor (noiteFundo) on, the balcony no longer gets its own larger sky term: under the lamps' white balance that term painted the whole balcony blue
    const cml = this.fundoNoite <= 0 && this.cfg.ceuMinLuxPonto && this.p && this.cfg.ceuMinLuxPonto[this.p.id] != null ? this.cfg.ceuMinLuxPonto[this.p.id] : this.cfg.ceuMinLux || 0;
    if (C.ceu) lista.push({ c: C.ceu, g: cc.map((x) => x * Math.max(dhiLux(el), cml) / LUX_W), gRef: cc.map((x) => x * dhiLux(el) / LUX_W), ceu: cc, lux: Math.max(dhiLux(el), cml) });
    const v4 = !!(C.solvis && C.solvis[estacao] && C.albedo && C.normal && C.solind && C.solind[estacao]);
    let dir = null;
    if (v4 && fSol > 0 && dniLux(el) > 0) {   // 19/11: no direct term (and no albedo/normal/solvis textures held) with the sun down
      const k = this.p.solvis_k || C.solvis_k || 1;
      const gd = cs.map((x) => x * dniLux(el) * k * fSol / LUX_W);
      const md = mediaVis((this.p.solvis_media || C.solvis_media || {})[estacao], minutos);
      dir = { vis: C.solvis[estacao], g: gd, media: md, el, az: s.az };
    }
    const sol = (v4 ? C.solind : C.sol) && (v4 ? C.solind : C.sol)[estacao] || {};
    const gs = dniLux(el) / LUX_W * fSol;
    const horas = Object.keys(sol).map((k) => +k.slice(0, 2) * 60 + +k.slice(3, 5)).sort((x, y) => x - y);
    const ant = horas.filter((m) => m <= minutos).pop(), pos = horas.find((m) => m > minutos);
    const nome = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const SI = !v4 && this.cfg.solInterino;
    if (SI && gs > 0 && horas.length) {
      // MORADIA-CONSERTO interim sun (B5/D2): ONE morning render, weighted by a smooth curve (smootherstep in, out) made exponential in
      // light (k = ln(1 + sun/sky)) so the auto exposure sees a steady change: no 07:00 pop, no 11:30 cut. The shadow does not move.
      const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };
      const s0 = Math.min(ss(SI.sobe[0], SI.sobe[1], minutos), 1 - ss(SI.desce[0], SI.desce[1], minutos)), k = SI.k || 2.2;
      const w = s0 > 0 ? (Math.exp(k * s0) - 1) / (Math.exp(k) - 1) : 0;
      if (w > 0) lista.push({ c: sol[nome(horas[0])], g: cs.map((x) => x * gs * w), sol: true });
    } else if (gs > 0 && (ant !== void 0 || pos !== void 0)) {
      const entre = ant !== void 0 && pos !== void 0 && pos - ant <= (v4 ? 150 : 120);
      const fa = entre ? (pos - minutos) / (pos - ant) : ant !== void 0 ? Math.max(0, 1 - (minutos - ant) / 60) : 0;
      const fb = entre ? 1 - fa : pos !== void 0 ? Math.max(0, 1 - (pos - minutos) / 60) : 0;
      if (fa > 0) lista.push({ c: sol[nome(ant)], g: cs.map((x) => x * gs * fa), sol: true });
      if (fb > 0) lista.push({ c: sol[nome(pos)], g: cs.map((x) => x * gs * fb), sol: true });
    }
    const gl = Number.isFinite(ganhoLuz) ? ganhoLuz : 1;   // MORADIA-CONSERTO D4: automatic lamps fade in by sun elevation
    // 09/11 VISOR-LUZ: every entry carries gRef, its gain in the REFERENCE state of this hour = the automatic state (natural light of the
    // hour without the city-glow floor + every night lamp of the point at the automatic gain of the hour, rampaLuz). Exposure, white
    // balance and everything derived from the means below are solved for the reference, never for the lamps that happen to be on, so
    // a lamp switched on can only add light and a lamp switched off can only remove it. A reference lamp that is off stays in the list
    // with g = 0 (the shader skips it) because its texture is needed to measure the reference (with its -lo file, so the measurement
    // is the same 12-bit one whether the lamp is on or off).
    const rampa = this.refPresa ? this.rampaLuz(el) : 0, deNoite = this.cfg.luzesNoite || this.luzesOrdem;
    for (const k of this.luzesOrdem) if (C[k]) {
      const gk = luzes && luzes[k] && gl > 0 ? gl : 0, rk = !this.refPresa ? gk : deNoite.includes(k) ? rampa : 0;
      if (gk > 0 || rk > 0) lista.push({ c: C[k], g: [gk, gk, gk], gRef: [rk, rk, rk], luz: true });
    }
    if (!this.refPresa) for (const it of lista) it.gRef = it.g;
    const gR = (it) => it.gRef || it.g;
    const media = [0, 0, 0];
    for (const it of lista) for (let i = 0; i < 3; i++) media[i] += gR(it)[i] * it.c.media[i];
    let mDentro = null, mFora = null, mDia = null, mVar = null;
    if (lista.length && lista.every((it) => it.c.media_dentro && it.c.media_fora)) {
      mDentro = [0, 0, 0];
      mFora = [0, 0, 0];
      mDia = [0, 0, 0];
      for (const it of lista) for (let i = 0; i < 3; i++) {
        mDentro[i] += gR(it)[i] * it.c.media_dentro[i];
        mFora[i] += gR(it)[i] * it.c.media_fora[i];
        if (!it.luz) mDia[i] += gR(it)[i] * it.c.media_dentro[i];
      }
      const P = this.p, md = (P.solvis_media_dentro || {})[estacao], mf = (P.solvis_media_fora || {})[estacao];
      if (dir && md && mf) {
        const a = mediaVis(md, minutos), b = mediaVis(mf, minutos);
        for (let i = 0; i < 3; i++) {
          mDentro[i] += dir.g[i] * a[i];
          mFora[i] += dir.g[i] * b[i];
          mDia[i] += dir.g[i] * a[i];
        }
      }
    }
    if (lista.length && lista.every((it) => it.c.media_area)) {   // mean light of the balcony area (fora.webp B) at this hour, lamps in the reference state
      mVar = [0, 0, 0];
      for (const it of lista) for (let i = 0; i < 3; i++) mVar[i] += gR(it)[i] * it.c.media_area[i];
      const mv = (this.p.solvis_media_area || {})[estacao];
      if (dir && mv) { const a = mediaVis(mv, minutos); for (let i = 0; i < 3; i++) mVar[i] += dir.g[i] * a[i]; }
    }
    if (dir && dir.media) for (let i = 0; i < 3; i++) media[i] += dir.g[i] * dir.media[i];
    return { lista: lista.slice(0, 7), media, mDentro, mFora, mVar, mDia, sol: s, dir, minutos, fSol };
  }
  rampaLuz(el) {   // the automatic lamp gain at this sun elevation: the same curve as the tour's own automatic lamps (cena.luzRampa)
    const R = this.cfg.luzRampa;
    if (!Array.isArray(R)) return el < -2 ? 1 : 0;
    const t = Math.min(1, Math.max(0, (R[0] - el) / (R[0] - R[1])));
    return t * t * (3 - 2 * t);
  }
  async _atualizar(estado) {
    if (this.liberado) return null;
    const usado = MisturaPonto.estadoDe(estado, this.luzesOrdem);
    const pl = this.plano(estado);
    const C = this.p.camadas;
    const visArq = pl.dir ? [].concat(pl.dir.vis.arq) : [];
    // 20/11 (VER-POSD 5a rodada): the WHOLE set this state needs is marked in use before the first request, so the LRU below can never
    // evict a texture of the current state (before, the sun maps, the -lo complements and 'fora' were requested first and marked after: at
    // dusk a set of 14-16 with a cap of 12 evicted and re-downloaded the same files in a loop)
    this.emUso = new Set(pl.lista.map((it) => it.c.arq));
    if (pl.dir) for (const a of [C.albedo.arq, C.normal.arq, ...visArq]) this.emUso.add(a);
    if (this.comLo) for (const it of pl.lista) if (it.c.lo) this.emUso.add(it.c.lo);
    if (C.fora) this.emUso.add(C.fora.arq);
    // 23/11 previews: when any full layer of this state is not decoded yet, draw it with the 1/4 previews now and fetch the full files after
    // them (not in parallel: the previews must not wait behind 30 MB); aoRefinar redraws with the full set.
    const dirArqs = pl.dir ? [C.albedo.arq, C.normal.arq, ...visArq] : [];
    const cheios = [...dirArqs, ...pl.lista.map((it) => it.c.arq)];
    const pv = (a) => a.replace(/\.webp$/, this.previa);
    const usaPrevia = !!this.previa && cheios.some((a) => !this.prontas.has(a) && !(this.baixados && this.baixados.has(a)));   // 25/11: a file already fetched in the background (tour360 adiantar) is decoded straight away
    if (usaPrevia) for (const a of cheios) this.emUso.add(pv(a));
    const qual = (a) => usaPrevia ? pv(a) : a;
    const tDir = pl.dir ? await Promise.all(dirArqs.map((a, i) => this.textura(qual(a), i >= 2))) : null;
    if (pl.dir) for (const a of [C.albedo.arq, C.normal.arq, ...visArq]) this.emUso.add(a);
    const liga = (it) => it.g[0] + it.g[1] + it.g[2] > 0;   // a reference lamp that is off is measured (12 bits, like when it is on) but never drawn
    for (const it of pl.lista) if (it.c.lo && this.comLo) this.emUso.add(it.c.lo);
    const tx = await Promise.all(pl.lista.map((it) => this.textura(qual(it.c.arq), false, !!it.c.joelho)));
    if (usaPrevia) Promise.all([...dirArqs.map((a, i) => this.textura(a, i >= 2)), ...pl.lista.map((it) => this.textura(it.c.arq, false, !!it.c.joelho))]).then(() => {
      if (this.aoRefinar && !this.liberado) this.aoRefinar();
    }).catch(() => {
    });
    const loP = pl.lista.map((it) => it.c.lo && this.comLo && !usaPrevia ? this.textura(it.c.lo, false, true) : null);
    const txLo = await Promise.all(loP.map((p) => p ? Promise.race([p, Promise.resolve(void 0)]) : null));
    if (this.liberado) return null;
    if (txLo.some((t) => t === void 0)) Promise.all(loP).then(() => {
      if (this.aoRefinar) this.aoRefinar();
    }).catch(() => {
    });
    const U = this.mat.uniforms;
    U.semRefl.value = estado.reflexo === false ? 1 : 0;
    U.pvLin.value = usaPrevia ? 1 : 0;   // 23/11: knee layers filtered in linear light while the previews are on screen (bilinDec)
    U.usaVis.value = tDir && tDir.every(Boolean) ? 1 : 0;
    if (U.usaVis.value) {
      U.tAlb.value = tDir[0];
      U.tNor.value = tDir[1];
      U.tVis.value = tDir[2];
      U.tVis2.value = tDir[3] || PRETO;
      const empilhado = Array.isArray(pl.dir.vis.arq);
      U.nInt.value = empilhado ? Math.min(pl.dir.vis.intervalos || 2 * visArq.length, 2 * visArq.length) : 0;
      U.visTam.value.set(tDir[2].userData.w, empilhado ? tDir[2].userData.h / 2 : tDir[2].userData.h);
      U.gDir.value.set(...pl.dir.g);
      U.meioMin.value = pl.minutos * 2;
      const a = pl.dir.az * Math.PI / 180, e = Math.max(pl.dir.el, 0) * Math.PI / 180;
      const enu = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
      const M = this.p.enu_para_normal || this.manifestoMat || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      U.solDir.value.set(M[0] * enu[0] + M[1] * enu[1] + M[2] * enu[2], M[3] * enu[0] + M[4] * enu[1] + M[5] * enu[2], M[6] * enu[0] + M[7] * enu[1] + M[8] * enu[2]).normalize();
    }
    U.tL0.value = U.tL1.value = U.tL2.value = U.tL3.value = PRETO;
    const pesoLo = pl.lista.map((it, i) => {
      if (!it || !txLo[i]) return -1;
      const md = it.c.media_dentro || it.c.media || [1, 1, 1];
      return 0.2126 * it.g[0] * md[0] + 0.7152 * it.g[1] * md[1] + 0.0722 * it.g[2] * md[2];
    });
    const ordemLo = pesoLo.map((w, i) => [w, i]).filter((x) => x[0] >= 0).sort((p, q) => q[0] - p[0]).slice(0, this.nLo || 3).map((x) => x[1]);
    if (!U.usaVis.value) U.tAlb.value = U.tNor.value = U.tVis.value = U.tVis2.value = PRETO;
    for (let i = 0; i < 7; i++) {
      const it = pl.lista[i];
      U.t.value[i] = it && tx[i] || PRETO;
      if (it && tx[i] && tx[i].userData.w) U.tTam.value[i].set(tx[i].userData.w, tx[i].userData.h);
      U.loIdx.value[i] = -1;
      if (it && txLo[i]) {
        const k = ordemLo.indexOf(i);
        if (k >= 0) {
          U["tL" + k].value = txLo[i];
          U.loIdx.value[i] = k;
        }
      }
      U.g.value[i].set(...it ? it.g : [0, 0, 0]);
      U.esc.value[i] = it ? it.c.escala : 1;
      U.ehLuz.value[i] = it && it.luz ? 1 : 0;
      U.ehCeu.value[i] = it && it.ceu ? 1 : 0;
      const pj = usaPrevia && it ? previaJoelhos(it.c) : null;   // 23/11: 12-bit layer drawn from its 8-bit preview = the preview's own knees
      U.joelho.value[i] = pj ? pj[0] : it && it.c.joelho || 0;
      U.joelho2.value[i] = pj ? pj[1] : it && it.c.joelho2 || 0.95;
      U.y2.value[i] = it && it.c.y2 || 2;
      U.ymax.value[i] = it && it.c.ymax || 4;
      U.gamaL.value[i] = it && it.c.gama || 2.2;
    }
    const lum = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    const m = pl.mDentro || pl.media, y = lum(m);
    const el = Number.isFinite(pl.sol.el) ? pl.sol.el : -12;
    {
      const cv = ceuDoSol(el);
      VEU.topo.value.set(...cv.topo);
      VEU.horiz.value.set(...cv.horiz);
    }
    const tDia = Math.min(1, Math.max(0, (el + 2) / 10)), kDia = tDia * tDia * (3 - 2 * tDia);
    { const q = new URLSearchParams(location.search).get("voile"), v = q !== null && q !== "" ? +q : this.p.voile || 0; U.usaVoile.value = this.p.voile ? 1 : 0; const tV = Math.min(1, Math.max(0, (el + 2) / 3)); VEU.voile.value = this.p.voile ? v * tV * tV * (3 - 2 * tV) : 0; }   // whole until sunset (sun at 1 deg), gone at -2 deg: by night the lit fabric hides the street
    const balanco = (mm, WB, noite) => {
      const yb = lum(mm);
      const w = mm.map((x) => yb > 0 ? (yb / Math.max(x, 1e-9)) ** WB : 1);
      if (noite) {
        const c = [mm[0] * w[0], mm[1] * w[1], mm[2] * w[2]];
        const rb = c[0] / Math.max(c[2], 1e-9);
        if (rb > this.rbNoite) {
          const k = Math.sqrt(rb / this.rbNoite);
          w[0] /= k;
          w[2] *= k;
          c[0] /= k;
          c[2] *= k;
        }
        const alvoG = Math.sqrt(c[0] * c[2]);
        if (c[1] > 0) w[1] *= alvoG / c[1];
        const yy = 0.2126 * mm[0] * w[0] + 0.7152 * mm[1] * w[1] + 0.0722 * mm[2] * w[2];
        if (yy > 0) {
          const n = yb / yy;
          for (let i = 0; i < 3; i++) w[i] *= n;
        }
      }
      return w;
    };
    const mLuz = this.refLuz || C.cozinha && (C.cozinha.media_dentro || C.cozinha.media) || null;
    let mDiaW = pl.mDia;
    if (!mDiaW) {
      mDiaW = [0, 0, 0];
      for (const it of pl.lista) if (!it.luz) for (let i = 0; i < 3; i++) mDiaW[i] += (it.gRef || it.g)[i] * it.c.media[i];
      if (pl.dir && pl.dir.media) for (let i = 0; i < 3; i++) mDiaW[i] += pl.dir.g[i] * pl.dir.media[i];
    }
    const wN = mLuz ? balanco(mLuz, this.wbNoite, true) : balanco(m, this.wbNoite, true);
    const wD = lum(mDiaW) > 0 ? balanco(mDiaW, 0.6, false) : balanco(m, 0.6, false);
    U.wb.value.set(...wN.map((x, i) => x + (wD[i] - x) * kDia));
    {
      const c = m.map((x, i) => x * U.wb.value.getComponent(i)), yc = lum(c);
      if (yc > 0) U.corLuz.value.set(c[0] / yc, c[1] / yc, c[2] / yc);
    }
    const yDia = C.ceu ? (0.2126 * C.ceu.media[0] + 0.7152 * C.ceu.media[1] + 0.0722 * C.ceu.media[2]) * dhiLux(15) / LUX_W : 0;
    const eNoite = y > 0 ? Math.min(ALVO / y, 4.5) : 1;
    const yD = pl.mDia ? lum(pl.mDia) : y;
    const AD = ALVO * 0.45;
    const eDia = Math.min(yD > 0 ? yDia > yD ? AD / Math.sqrt(yD * yDia) : AD / yD : 1, +new URLSearchParams(location.search).get("etop") || 1.6);
    U.expo.value = Math.min(eNoite + (eDia - eNoite) * kDia, 8);
    const tFora = C.fora ? await this.textura(C.fora.arq) : null;
    if (this.liberado) return null;
    if (tFora) this.emUso.add(C.fora.arq);
    U.usaFora.value = tFora ? 1 : 0;
    if (!tFora) U.tFora.value = PRETO;
    if (tFora) {
      U.tFora.value = tFora;
      const yF = pl.mFora ? lum(pl.mFora) : 0;
      const alvoFora = 0.55;
      const eFora = yF > 0 ? Math.min(U.expo.value, alvoFora / yF) : U.expo.value;
      U.fatorFora.value = 1 + (eFora / U.expo.value - 1) * kDia;
      const yV = pl.mVar ? lum(pl.mVar) : 0, ar = this.p.area, qV = new URLSearchParams(location.search).get("alvovar"), alvoVar = qV !== null && qV !== "" ? +qV : ar ? ar.alvo : 0;
      U.fatorVar.value = ar && yV > 0 && alvoVar > 0 ? 1 + (Math.min(ar.max, Math.max(ar.min, alvoVar / (yV * U.expo.value))) - 1) * kDia : 1;   // the other side of the balcony door at its own exposure
      { const l = this.p.evLado; U.evLado.value.set(l ? l.ev * kDia : 0, l ? l.yaw * Math.PI / 180 : 0); }
      { const v = (new URLSearchParams(location.search).get("brilho") || "").split(",").map(Number), b = v.length === 3 && v.every(Number.isFinite) ? v : BRILHO_PISO; U.brilhoPiso.value.set(b[0] * kDia, b[1], b[2]); }
    }
    const K = U.expo.value;
    {
      const c = m.map((x, i) => x * U.wb.value.getComponent(i));
      U.ambSala.value = Math.max(lum(c) * K, ALVO * (1 - kDia));
      const NN = +new URLSearchParams(location.search).get("pufeN") || this.pufeNoiteCena || 1;
      U.pufeNoite.value = NN + (1 - NN) * kDia;
    }
    for (let i = 0; i < 7; i++) U.esc.value[i] *= K;
    U.gDir.value.multiplyScalar(K);
    U.expo.value = 1;
    if (U.usaVis.value && this.mat.defines.USA_AC !== void 0) {
      const tac = prepassoAcesa(this.r, U);
      if (tac) U.tAc.value = tac;
    }
    let refUsado = null, noiteUsada = null, solUsado = null;
    const RB = this.RB;
    U.wbSol.value.set(1, 1, 1);   // only the white-reference rule below sets the direct sun's own balance
    U.noiteK.value = 1 - kDia;
    U.emenda.value = this.p.emenda && !/[?&]emenda=0/.test(location.search) ? kDia : 0;
    U.ombro.value = this.ombroNoite ** (1 - kDia) * this.ombroDia ** kDia;   // 09/11: the night holds its highlights with its own shoulder
    U.contr.value = this.contrNoite + (this.contrDia - this.contrNoite) * kDia;
    for (const [i, u] of [[0, "altoK"], [1, "altoP"], [2, "altoS"]]) U[u].value = this.altoNoite[i] + (this.altoDia[i] - this.altoNoite[i]) * kDia;
    U.gFundo.value = 0;   // never part of a measurement
    TELA_ALTO.k = U.altoK.value; TELA_ALTO.p = U.altoP.value; TELA_ALTO.s = U.altoS.value;
    if (RB && !new URLSearchParams(location.search).has("semref")) {   // 28/10: white-reference rule (see regraRef); 09/11: measured in the REFERENCE state
      const gRef = pl.lista.map((it) => it.gRef || it.g);
      // 09/11 direct sun: the sun computed here (albedo x n.L x visibility) arrives 30-70 times stronger than the room's own light
      // (white key), so everything it touches left the display range as a flat white patch. Its strength at normal incidence on a white
      // surface is held to solMax times the room's light WITHOUT it (smooth saturation, continuous through sunrise and sunset).
      if (U.usaVis.value && this.solMax > 0) {
        const rA = this.medeRef(RB, gRef, 0), eD = lumJ(U.gDir.value.toArray()) * 0.8;
        if (rA && eD > 0) {
          const rho = eD / lumJ(rA), k = this.solMax * (1 - Math.exp(-rho / this.solMax)) / rho;
          U.gDir.value.multiplyScalar(k);
          solUsado = { razao: rho, ganho: k };
        }
      }
      const rK = this.medeRef(RB, gRef, 1);
      // 07/12 (owner: 'o sol parece um LED branco'): the day white balance is solved on the white key WITHOUT the sun (sky + lamps), so it no
      // longer turns the warm sun back to white; exposure is still solved on the full key (sun included).
      const rW = rK && this.wbSemSol && kDia > 0 && pl.lista.some((it) => it.sol) ? this.medeRef(RB, gRef.map((g, i) => pl.lista[i] && pl.lista[i].sol ? [0, 0, 0] : g), 0) : null;
      if (rK) {
        const r0 = rK.map((v) => v / K), sol = regraRef(r0, kDia, U.ombro.value, RB, U.contr.value, rW ? rW.map((v) => v / K) : null, solBaixo(pl.sol)), f = sol.ex / K;
        // 09/11 night floor: with every lamp off the room shows only a dim, nearly colourless form. The first version lifted the SKY layer
        // itself about 70x under the lamps' white balance (blue x 2.4): where the window feeds that layer (floor by the balcony, table, ceiling)
        // it came out as a blue-white glow and a lilac ceiling, even with the lamps on. Now it is a separate term in the shader: luminance of the
        // sky layer, own tint and saturation (fundoSat, fundoTinta), capped at fundoMult x the level of the white key, and it fades per pixel
        // where the lamps already light it (x + F e^(-l/lf): luminance never falls as l grows). It reads 'fundoNoite' on the white key.
        const iC = pl.lista.findIndex((it) => it.ceu);
        if (iC >= 0 && this.fundoNoite > 0 && kDia < 1) {
          if (this._chaveCeu === void 0) { const q = this.medeRef(RB, pl.lista.map((it, i) => i === iC ? [1, 1, 1] : [0, 0, 0]), 0); this._chaveCeu = q ? q.map((v) => v / K) : null; }
          const kc = this._chaveCeu;
          if (kc) {
            const lD = exPara([1, 1, 1], [1, 1, 1], this.fundoNoite, U.ombro.value, U.contr.value), cap = this.fundoMult * lD, cru = lD / Math.max(1 - lD / cap, 1e-3);
            U.fundoCap.value = cap;
            U.gFundo.value = cru / (lumJ(kc) * sol.ex) * (1 - kDia);
            noiteUsada = { gFundo: U.gFundo.value, cap, ceuLux: pl.lista[iC].lux };
          }
        }
        U.wb.value.set(...sol.wb);
        U.wbSol.value.set(...sol.wbSol);
        for (let i = 0; i < 7; i++) U.esc.value[i] *= f;
        U.gDir.value.multiplyScalar(f);
        refUsado = { r0, wb: sol.wb, ev: Math.log2(sol.ex), leitura: sol.leitura, kDia, ombro: U.ombro.value, contr: U.contr.value };
      }
    }
    const qs = new URLSearchParams(location.search).get("sloc"), sDia = refUsado ? 0 : qs !== null && qs !== "" ? +qs : 0.6;   // 28/10: no local key on top of the white-reference rule
    U.sLoc.value = 0;
    if (sDia > 0) {
      U.modoLum.value = 1;
      this.r.setRenderTarget(this.rtLum);
      this.r.render(this.cena, this.cam);
      U.modoLum.value = 0;
      this.r.setRenderTarget(this.rtLoc);
      this.r.render(this.cenaBorra, this.cam);
      const chaveDe = (b) => {
        let sl2 = 0, sw2 = 0;
        for (let j = 0; j < 32; j++) {
          const ca = Math.cos(((j + 0.5) / 32 - 0.5) * Math.PI);
          for (let i = 0; i < 64; i++) {
            const k = (j * 64 + i) * 4, w = b[k + 1] / 255 * ca;
            sl2 += ((b[k] + b[k + 2] / 255) / 255 * 20 - 16) * w;
            sw2 += w;
          }
        }
        return [sl2, sw2];
      };
      let sl, sw;
      const ant = this._anterior;
      this._anterior = usado;
      const seq = this._seq = (this._seq || 0) + 1;
      const dMin = ant ? Math.abs(ant.minutos - usado.minutos) : 1e9, passo = Math.min(dMin, 1440 - dMin);
      const continuo = !!ant && ant.estacao === usado.estacao && JSON.stringify(ant.luzes) === JSON.stringify(usado.luzes) && passo <= 60;
      if (!this.sincrono && this._chaveLoc && performance.now() - this._chaveLoc.t < 1500 && continuo && this.r.readRenderTargetPixelsAsync) {   // D11: MORADIA reads it now (no late pump)
        [sl, sw] = this._chaveLoc.v;
        if (this._lendo) this._reler = true;
        else {
          this._lendo = true;
          this._reler = false;
          const b = new Uint8Array(64 * 32 * 4), chaveUsada = sw > 0 ? sl / sw : 0;
          this.r.readRenderTargetPixelsAsync(this.rtLoc, 0, 0, 64, 32, b).then(() => {
            const v = chaveDe(b);
            if (!this._chaveLoc || this._chaveLoc.seq <= seq) this._chaveLoc = { v, t: performance.now(), seq };
            if ((this._reler || Math.abs((v[1] > 0 ? v[0] / v[1] : 0) - chaveUsada) > 0.1) && this.aoRefinar) setTimeout(() => this.aoRefinar && this.aoRefinar(), 120);
          }).catch(() => {
            this._chaveLoc = null;
            if (this._reler && this.aoRefinar) setTimeout(() => this.aoRefinar && this.aoRefinar(), 120);
          }).finally(() => {
            this._lendo = false;
            this._reler = false;
          });
        }
      } else {
        this.r.readRenderTargetPixels(this.rtLoc, 0, 0, 64, 32, this.bufLoc);
        [sl, sw] = chaveDe(this.bufLoc);
        this._chaveLoc = { v: [sl, sw], t: performance.now(), seq };
      }
      U.lG.value = sw > 0 ? sl / sw : 0;
      U.tLoc.value = this.rtLoc.texture;
      U.sLoc.value = sDia * (0.4 + 0.6 * kDia);
      const kq = new URLSearchParams(location.search).get("chave"), T = kq ? +kq : -4.3;
      if (sw > 0) U.expo.value = 2 ** (Math.max(-1, Math.min(2, (T - U.lG.value) * 1)) * kDia);
    }
    this.r.setRenderTarget(this.rt);
    this.r.render(this.cena, this.cam);
    this.r.setRenderTarget(null);
    this.ultimo = {
      ...pl,
      expo: K * U.expo.value,
      ref: refUsado,
      noite: noiteUsada,
      solDireto: solUsado,
      lG: U.lG.value + Math.log2(U.expo.value),
      estado: usado,
      veu: U.veuFora.value,
      nLo: this.nLo,
      bits12: pl.lista.map((it, i) => U.loIdx.value[i] >= 0 ? it.c.arq : null).filter(Boolean),
      bits8: pl.lista.map((it, i) => it.c.lo && liga(it) && U.loIdx.value[i] < 0 ? it.c.arq : null).filter(Boolean)
    };
    return this.rt.texture;
  }
  medeRef(RB, gs = null, kDir = 1) {   // 09/11: 'gs' = per-entry gains to measure with (the reference state), 'kDir' 0 = without the direct sun. 28/10: linear RGB of the composite (two 64x32 passes, 16 bits/channel, log2 -16..+4). v2 'chave': whole panorama,
    // white-albedo cells of the manifest mask (bottom row first), brightest 5 % dropped, median per channel = the point's white key
    const U = this.mat.uniforms, wb0 = U.wb.value.clone(), ex0 = U.expo.value, chave = RB.modo === "chave";
    const g0 = U.g.value.map((v) => v.clone()), d0 = U.gDir.value.clone();
    if (gs) for (let i = 0; i < 7; i++) U.g.value[i].set(...gs[i] || [0, 0, 0]);
    U.gDir.value.multiplyScalar(kDir);
    const ws0 = U.wbSol.value.clone(); U.wbSol.value.set(1, 1, 1);   // the reference is measured without the sun's own warmth
    U.wb.value.set(1, 1, 1); U.expo.value = 1; U.refUv.value.set(chave ? 0.5 : RB.uv[0], chave ? 0.5 : RB.uv[1]);
    if (chave) U.refSpan.value.set(1, 1); else if (RB.span) U.refSpan.value.set(RB.span[0], RB.span[1]);
    const hi = new Uint8Array(64 * 32 * 4), lo = new Uint8Array(64 * 32 * 4);
    U.modoLum.value = 2; this.r.setRenderTarget(this.rtLoc); this.r.render(this.cena, this.cam); this.r.readRenderTargetPixels(this.rtLoc, 0, 0, 64, 32, hi);
    U.modoLum.value = 3; this.r.render(this.cena, this.cam); this.r.readRenderTargetPixels(this.rtLoc, 0, 0, 64, 32, lo);
    U.modoLum.value = 0; this.r.setRenderTarget(null); U.wb.value.copy(wb0); U.expo.value = ex0; U.wbSol.value.copy(ws0);
    for (let i = 0; i < 7; i++) U.g.value[i].copy(g0[i]);
    U.gDir.value.copy(d0);
    const px = (k) => [0, 1, 2].map((c) => 2 ** ((hi[k * 4 + c] + lo[k * 4 + c] / 255) / 255 * 20 - 16));
    if (chave) {
      if (!this._mascara) { const b = atob(RB.mascara); this._mascara = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) this._mascara[i] = b.charCodeAt(i); }
      let am = [];
      for (let k = 0; k < 64 * 32; k++) if (this._mascara[k >> 3] & (128 >> (k & 7))) am.push(px(k));
      if (am.length < 20) return null;
      am.sort((a, b) => lumJ(a) - lumJ(b)); am = am.slice(0, Math.max(1, Math.floor(am.length * 0.95)));
      const med = (c) => { const v = am.map((q) => q[c]).sort((a, b) => a - b), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
      const r = [med(0), med(1), med(2)]; return lumJ(r) > 1e-5 ? r : null;
    }
    const soma = [0, 0, 0];
    for (let k = 0; k < 64 * 32; k++) { const q = px(k); for (let c = 0; c < 3; c++) soma[c] += q[c]; }
    const r = soma.map((v) => v / (64 * 32));
    return lumJ(r) > 1e-5 ? r : null;
  }
  liberar() {
    this.liberado = true;
    this.rt.dispose();
    this.mat.dispose();
    this.rtLum.dispose();
    this.rtLoc.dispose();
    this.matBorra.dispose();
    for (const p of this.cache.values()) p.then((t) => t && t.dispose());
  }
}
// 28/10/2026 (re-audit 2 L1/L3, Fabrica-3D codigo/fase3/expoe_previas.py): WHITE-REFERENCE rule per point and mode. The point's manifest
// entry 'ref_branca' {uv, span} marks a plain white wall (the QA crop of material 'parede'). The composite there is measured LINEAR
// (wb = 1, expo = 1) and the white balance + exposure are solved so that, through this viewer's own display chain (shoulder, PBR-neutral,
// sRGB), the wall reads: DAY 205/255 with a partial (0.6) white balance; NIGHT the suite's approved white (175, 135, 97). Twilight blends
// the two (geometric, by kDia). '?semref' turns it off (old auto exposure). The previews (expoe_previas.py) use the same rule.
const REF_DIA = 205, REF_NOITE = [175, 135, 97];
// 09/11 VISOR-LUZ defaults (manifest cena.ombroNoite / noiteFundo / solDiretoMax / solDiretoSat override them)
// 18/11: FUNDO_NOITE 44 -> 0. The 09/11 floor lifted the all-off night to a uniform grey (0.40-0.47 of the lit room, a third of
// midday), which reads as an overcast afternoon. At 0 the all-off room keeps only the night sky through the glass (ceuMinLux
// floor per point): dark, furniture as silhouettes against the window, the same behaviour as the Upper tour. The montador's
// --confere refuses a template or manifest with a positive night floor.
const OMBRO_DIA = 0.65, OMBRO_NOITE = 0.8, FUNDO_NOITE = 0, FUNDO_SAT = 0.1, FUNDO_CAP = 2.5, FUNDO_TINTA = [1.02, 1.0, 0.97], SOL_MAX = 6, SOL_ALTO_K = 0.45, SOL_ALTO_P = 0.3, DIA_EV = -0.8, SAT_SOL = 1, CONTR_DIA = 1.2, CONTR_NOITE = 1;
// highlight curve [knee, power, knee width]: above the knee the scene ratio r becomes r^power
// 05/12 (owner, live with the Google city: 'tudo esbranquicado'): a lower day key (DIA_EV -0.38) and a softer highlight curve (knee 0.28, power 0.33;
// was 0.18 / 0.22) than the 09/11 look. The 1st try (contrast 1.35, knee 0.6 / power 0.6) failed the blown-light gate in 45 of 144 day views
// and crushed the darks (VER-POSD 19a): contrast stays at 1.09, measured with the gate's rule on 4 points x 2 hours (max 0.09 % blown, darks ~ 18a).
// 07/12 (owner: 'tudo esbranquicado', 'nao quero luz estourada'), measured live with the Google city on 9 views: DIA_EV -0.38 -> -0.9 with the day white
// balance solved without the sun: near-white area (min RGB >= 215) dining 3.5 % -> 0.8 %, living 3.3 % -> 0.5 %; -1.3 darkened the rooms seen from the balcony (mean 33).
// 07/12 VER-POSD 21a FAIL: DIA_EV -0.9 crushed the suite closet shadow (luma -22..-43 %). Back to -0.38 and the highlights pressed harder instead
// (knee 0.28 -> 0.22, power 0.33 -> 0.25): live with Google the near-white area is as low or lower (living y90 2.83 % -> 0.60 %), shadows keep the 18a detail.
const WB_SEM_SOL = { k: 0, sol: 1 };   // defaults = 849de4f (the owner decides: k 1 = warm sun + cream shade, k 0 = neutral sun + blue shade; VER-POSD 22a)
//    // 07/12: global day balance share solved without the sun (1 = d014e42, 0 = before; ?wbsolk=) and the direct sun's own share (?wbsolsol=)
const ALTO_DIA = [0.22, 0.25, 0.3], ALTO_NOITE = [0.15, 0.35, 0.3], TELA_ALTO = { k: 0, p: 1, s: 0.3 };
const lumJ = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
function neutralJ(c) {
  const st = 0.76, ds = 0.15; let x = Math.min(c[0], c[1], c[2]); const off = x < 0.08 ? x - 6.25 * x * x : 0.04; c = c.map((v) => v - off);
  const pk = Math.max(c[0], c[1], c[2]); if (pk < st) return c;
  const d = 1 - st, np = 1 - d * d / (pk + d - st); c = c.map((v) => v * np / pk); const gg = 1 - 1 / (ds * (pk - np) + 1);
  return c.map((v) => v * (1 - gg) + np * gg);
}
function telaJ(x, ombro, contr = 1) {
  if (contr !== 1) { const l0 = lumJ(x), kc = (Math.max(l0, 1e-6) / 0.18) ** (contr - 1); x = x.map((v) => v * kc); }
  if (TELA_ALTO.k > 0 && TELA_ALTO.p < 1) { const lA = lumJ(x); if (lA > TELA_ALTO.k) { const T = TELA_ALTO, u = Math.log(lA / T.k), kA = T.k * Math.exp(u * T.p + (1 - T.p) * T.s * (1 - Math.exp(-u / T.s))) / lA; x = x.map((v) => v * kA); } }
  const l = lumJ(x), k = (1 + 1 / ombro) / (1 + l / ombro); let o = neutralJ(x.map((v) => v * k));
  { const m = Math.max(o[0], o[1], o[2]); let t = Math.min(1, Math.max(0, (m - 0.85) / 0.15)); t = t * t * (3 - 2 * t); o = o.map((v) => v + (m - v) * t); }
  return o.map((v) => { v = Math.max(v, 0); return Math.min(255, (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255); });
}
function exPara(r, wb, alvoL, ombro, contr = 1) {
  let lo = -12, hi = 12;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, v = lumJ(telaJ(r.map((c, k) => c * wb[k] * 2 ** m), ombro, contr)); if (v < alvoL) lo = m; else hi = m; }
  return 2 ** ((lo + hi) / 2);
}
// 08/12 (owner: 'tudo branco' at 09:00, 12:00 and 17:15 alike): the white-reference rule gave every hour the same bright white. With a low sun the room
// is exposed lower and the balance corrects less, so the late light stays late and warm. 0 above 24 degrees, 1 at 4 degrees or less.
const TARDE = { ev: -0.8, wb: 0.3 };
function solBaixo(s) { const e = s && Number.isFinite(s.el) ? s.el : 90, u = Math.min(1, Math.max(0, (24 - e) / 20)); return u * u * (3 - 2 * u); }
function regraRef(r, kDia, ombro, RB = {}, contr = 1, rWB = null, baixo = 0) {   // v2 28/10 (re-audit 3 G1): targets + per-mode EV cut from the manifest (expoe_previas.py)
  const ALD = RB.alvo_dia ? lumJ(RB.alvo_dia) : REF_DIA, ALN = RB.alvo_noite || REF_NOITE, AJ = RB.ajuste_ev || {};
  const Y = lumJ(r);
  // 07/12 VER-POSD 22a: the day balance solved fully without the sun took the blue out of the shadows (navy clothes in the suite closet went
  // neutral black, white walls cream in the shade). The global balance is a geometric blend (weight WB_SEM_SOL.k, default 0 = as before) and the
  // DIRECT SUN alone gets the rest (wbSol = without-the-sun balance / global balance, day only): shadows as before, the sun patch warm.
  const wbDe = (q) => { const Yq = lumJ(q); let w = q.map((c) => (Yq / Math.max(c, 1e-9)) ** (0.6 + (TARDE.wb - 0.6) * baixo)); const n = lumJ(w); return w.map((x) => x / n); };
  const wF = wbDe(r), wS = rWB && lumJ(rWB) > 1e-9 ? wbDe(rWB) : wF;
  let wbD = wF.map((x, k) => x ** (1 - WB_SEM_SOL.k) * wS[k] ** WB_SEM_SOL.k); const nD = lumJ(wbD); wbD = wbD.map((w) => w / nD);
  const exD = exPara(r, wbD, ALD, ombro, contr);
  let wbN = [1, 1, 1], exN = 1;
  for (let it = 0; it < 8; it++) {
    exN = exPara(r, wbN, lumJ(ALN), ombro, contr); const cur = telaJ(r.map((c, k) => c * wbN[k] * exN), ombro, contr);
    wbN = wbN.map((w, k) => w * (Math.max(ALN[k], 1) / Math.max(cur[k], 1)) ** 2.2); const n = lumJ(wbN); wbN = wbN.map((w) => w / n);
  }
  exN = exPara(r, wbN, lumJ(ALN), ombro, contr);
  const aj = (AJ.noite || 0) * (1 - kDia) + ((AJ.dia || 0) + TARDE.ev * baixo) * kDia;   // cross-point clamp, measured offline (no point > +1 EV over P2)
  const wb = wbN.map((w, k) => w ** (1 - kDia) * wbD[k] ** kDia), ex = exN ** (1 - kDia) * exD ** kDia * 2 ** aj;
  const wbSolR = wS.map((x, k) => (x / Math.max(wbD[k], 1e-9)) ** (kDia * WB_SEM_SOL.sol)); const nS = lumJ(wbSolR);
  return { wb, ex, wbSol: wbSolR.map((x) => x / nS), leitura: telaJ(r.map((c, k) => c * wb[k] * ex), ombro, contr).map(Math.round) };
}
let ALVO = 0.3;
function definirAlvo(x) {
  ALVO = x;
}
export {
  ALVO,
  INFO,
  MisturaPonto,
  ROTULO,
  VEU,
  ceuDoSol,
  definirAlvo,
  dhiLux,
  dniLux
};

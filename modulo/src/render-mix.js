import * as THREE from "three";
import { solNoInstante, mesmaFace, chaveUnidade } from "./interior-sol.js";
import { capacidade } from "./capacidade.js";
const ROTULO = "Imagem ilustrativa fiel ao apartamento — render a partir de fotos e medidas";
const LUX_W = 683, EFICACIA_SOL = 105;
const DIA_PREVER = [9 * 60, 12 * 60];   // SITES-054b: solind hours decoded ahead at night (b2 drag 21:00 -> 11:00 needs 1100 + 1200)
function dniLux(el) {
  if (el <= 0.5) return 0;
  const am = 1 / Math.max(Math.sin(el * Math.PI / 180), 0.02);
  return 1353 * 0.7 ** am ** 0.678 * EFICACIA_SOL;
}
function dhiLux(el) {
  if (el <= -6) return 3;
  if (el <= 0) return 3 + (el + 6) / 6 * 400;
  const k = el >= 6 ? 1 : el / 6 * (el / 6) * (3 - el / 3);
  return 400 + 16e3 * Math.sin(el * Math.PI / 180) ** 0.6 * k;
}
function pesoLuzNoite(el) {
  const e = Number.isFinite(el) ? el : -12, t = Math.min(1, Math.max(0, (e + 8) / 10));
  return 1 - t * t * (3 - 2 * t);
}
const FADE = 250, LRU_MAX = 24;
const QS = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams("");
const SOL_ESPERA = QS.get("solespera") === "1";
const MEIA = QS.get("solmeia") !== "0";
const mix3 = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
function corCeu(el) {
  return el > 10 ? [1, 1, 1] : el > -2 ? mix3([1.05, 0.9, 0.85], [1, 1, 1], (el + 2) / 12) : [0.35, 0.45, 0.9];
}
function corSol(el) {
  return el > 20 ? [1, 0.97, 0.92] : mix3([1, 0.62, 0.36], [1, 0.97, 0.92], Math.max(0, el) / 20);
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
uniform float altoK;
uniform float altoP;
uniform float altoS;
uniform float joelho[7];
uniform float joelho2[7];
uniform float gamaL[7];
uniform float y2[7];
uniform float ymax[7];
uniform float loIdx[7];
uniform float semRefl;
uniform float ehLuz[7];
#ifdef COM_LO
uniform sampler2D tL0; uniform sampler2D tL1; uniform sampler2D tL2;
#endif
vec3 decod(vec3 v, float kn, float kn2, float yb, float ym, float gL){
  v = max(v, vec3(0.0)); // 16/10 CEU-PRETO: pow() of a negative code is NaN on ANGLE/D3D (black pixel) - never feed it one
  if (kn <= 0.0) return pow(v, vec3(gama));
  vec3 baixo = pow(min(v / kn, 1.0), vec3(gL)); // per-layer gamma (lamps 3.0: more codes for dark surfaces)
  vec3 meio = exp(clamp(v - kn, 0.0, kn2 - kn) / (kn2 - kn) * log(yb));
  vec3 alto = yb * exp(max(v - kn2, 0.0) / (1.0 - kn2) * log(ym / yb));
  return mix(mix(baixo, meio, step(kn, v)), alto, step(kn2, v));
}
uniform vec3 wb;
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
uniform sampler2D tLoc;
uniform float sLoc;
uniform float lG;
uniform float usaChave;
uniform float chaveT;
uniform float kDiaC;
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
uniform float camaFator;
uniform float pufeModelo;
uniform float pufeMatiz;
uniform float corrimao;
uniform float fatorFora;
uniform float srgb;
uniform float veuFora;
uniform vec3 veuTopo;
uniform vec3 veuHoriz;
uniform sampler2D tAlb;
uniform sampler2D tNor;
uniform sampler2D tVis;
uniform sampler2D tVis2;
uniform float nInt;
uniform float usaVis;
uniform vec3 gDir;
uniform vec3 solDir;
uniform float meioMin;
uniform vec2 visTam;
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
#ifdef USA_AC
uniform sampler2D tAc;
float av(vec2 q){ return texture2D(tAc, q).r; }
#else
float av(vec2 q){ return acesa(q); }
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
void main(){
  vec3 s = vec3(0.0);
  float ex = expo, lGk = lG;
  if (usaChave > 0.5) { vec4 kc = texture2D(tLoc, vec2(0.5 / 64.0, 32.5 / 33.0)); if (kc.g > 0.5) { lGk = (kc.r + kc.b / 255.0) * 20.0 - 16.0; ex = expo * exp2(clamp(chaveT - lGk, -1.0, 2.0) * kDiaC); } }
  float foR = semRefl > 0.5 && usaFora > 0.5 ? texture2D(tFora, vUv).r : 0.0; // ITEM 12
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => `if (g[${i}].r + g[${i}].g + g[${i}].b > 0.0) { vec3 c${i} = texture2D(t[${i}], vUv).rgb; if (joelho[${i}] <= 0.0 && dbT > 0.0) c${i} = deband(t[${i}], vUv, c${i});
#ifdef COM_LO
  if (loIdx[${i}] > -0.5) { vec3 lo${i} = loIdx[${i}] < 0.5 ? texture2D(tL0, vUv).rgb : (loIdx[${i}] < 1.5 ? texture2D(tL1, vUv).rgb : texture2D(tL2, vUv).rgb); c${i} = c${i} * (4080.0 / 4095.0) + lo${i} * (15.0 / 4095.0); }
#endif
  s += g[${i}] * esc[${i}] * decod(c${i}, joelho[${i}], joelho2[${i}], y2[${i}], ymax[${i}], gamaL[${i}]) * (1.0 - ehLuz[${i}] * foR); }`).join("\n  ")}
  if (usaVis > 0.5) {
    vec3 alb = pow(texture2D(tAlb, vUv).rgb, vec3(2.2));
    vec3 n = normalize(texture2D(tNor, vUv).rgb * 2.0 - 1.0);
    s += gDir * alb * max(dot(n, solDir), 0.0) * visSol(vUv);
  }
  vec3 x = s * wb * ex;
  vec2 foP = usaFora > 0.5 ? texture2D(tFora, vUv).rg : vec2(0.0);
  float fo = foP.x;
  if (foP.y > 0.0 && modoLum < 0.5 && pufeCor.r > 0.0) {
    float lp = dot(x, vec3(0.2126, 0.7152, 0.0722));
    vec3 xp = pufeCor * corLuz * (lp / pufeLumP);
    float noite = clamp((pufeNoite - 1.0) / 0.6, 0.0, 1.0), lado = 1.0 - step(0.5, texture2D(tFora, vUv).b);
    float ks = clamp(1.5 * ambSala, 0.08, mix(0.45, 0.16, noite)) * mix(1.0, 0.45, lado * noite);
    float lq = dot(xp, vec3(0.2126, 0.7152, 0.0722));
    if (lq > ks) xp *= (ks + 0.35 * ks * (lq - ks) / (lq - ks + 0.35 * ks)) / lq;
    vec3 xm = pufeCor * corLuz * ambSala * 0.35 * mix(1.0, 0.6, lado);
    xp = mix(xp, xm, noite * pufeModelo);
    if (foP.y < 0.999) { float lm = dot(xm, vec3(0.2126, 0.7152, 0.0722)) * mix(5.0, 1.6, noite), lx = dot(xp, vec3(0.2126, 0.7152, 0.0722)); if (lx > lm) xp *= lm / lx; }
    float gP = foP.y * foP.y;
    x = mix(x, xp, gP);
  } else if (foP.y > 0.0 && modoLum < 0.5) {
    float lp = dot(x, vec3(0.2126, 0.7152, 0.0722));
    vec3 sh = mix(vec3(lp), x, 0.5) * pufeGanho; // its own shading, as if the albedo were ~pufeGanho x lighter (less violet)
    sh /= 1.0 + dot(sh, vec3(0.2126, 0.7152, 0.0722)) / 0.12; // soft cap: the lit lower front seen from the balcony went white
    vec3 xp = sh + pufeAlb * corLuz * ambSala * ex * pufeAmb * pufeNoite;
    { float lx = dot(xp, vec3(0.2126, 0.7152, 0.0722)); vec3 hue = pufeAlb / max(dot(pufeAlb, vec3(0.2126, 0.7152, 0.0722)), 1e-4); xp = mix(xp, lx * hue, pufeMatiz); }
    x = mix(x, xp, foP.y);
  }
  else if (camaFator < 0.999 && usaFora > 0.5 && modoLum < 0.5) { float cb = texture2D(tFora, vUv).b; x *= mix(1.0, camaFator, cb * (1.0 - clamp((pufeNoite - 1.0) / 0.6, 0.0, 1.0))); } // by day only: at night the spots already model the pillows
  else if (corrimao > 0.5 && usaFora > 0.5 && modoLum < 0.5) { float cr = texture2D(tFora, vUv).b; if (cr > 0.0) x = mix(x, dot(x, vec3(0.2126, 0.7152, 0.0722)) * 0.85 * corLuz, cr); }
  if (modoLum > 0.5) { float l0 = max(dot(x, vec3(0.2126, 0.7152, 0.0722)), 1e-6); float v = clamp((log2(l0) + 16.0) / 20.0, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(v) / 255.0, 1.0 - fo, fract(v), 1.0); return; } // 08/10: 16 bits (R hi + B lo) - 8 bits made rings on smooth walls
  if (usaFora > 0.5) x *= mix(1.0, fatorFora, fo); // v4: window exposed on its own
  if (sLoc > 0.0) { vec4 q = texture2D(tLoc, usaChave > 0.5 ? vec2(vUv.x, min(vUv.y * 32.0, 31.5) / 33.0) : vUv); float r = exp2(clamp((lGk - ((q.r + q.b / 255.0) * 20.0 - 16.0)) * sLoc, -1.5, 1.5)); x *= mix(1.0, r, smoothstep(0.05, 0.3, q.g) * (1.0 - fo)); }
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  if (altoK > 0.0 && altoP < 1.0 && l > altoK) { float u = log(l / altoK), u2 = u * altoP + (1.0 - altoP) * altoS * (1.0 - exp(-u / altoS)), l2 = altoK * exp(u2); x *= l2 / l; l = l2; }   // 03/12 (owner: no blown light anywhere, ever): MORADIA's highlight curve, a power law above a C1 knee: the sunlit white bed keeps its shading
  x *= (1.0 + 1.0 / ombro) / (1.0 + l / ombro);   // soft highlight roll-off; 08/10 Victor: white bed blown in daylight -> stronger shoulder (1.1)
  vec3 o = neutral(x);
  if (veuFora > 0.5 && fo > 0.0) o = mix(o, mix(veuHoriz, veuTopo, smoothstep(0.5, 0.78, vUv.y)), fo); // 21/10 SACADA-GOOGLE-JA
  if (srgb > 0.5) o = mix(o * 12.92, 1.055 * pow(max(o, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, o));
  gl_FragColor = vec4(o, 1.0);
}`;
const INFO = { tamanhos: /* @__PURE__ */ new Set(), decodificador: null };
const MASCARA = QS.get("mascara") !== "0";
function mascaraRegular(fonte) {
  try {
    const W = fonte.width, H = fonte.height, c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(fonte, 0, 0);
    const im = g.getImageData(0, 0, W, H), d = im.data, b = new Uint8Array(W * H), h = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) b[i] = d[i * 4] > 32 ? 1 : 0;
    for (let y = 0; y < H; y++) {
      const o = y * W;
      for (let x = 0; x < W; x++) h[o + x] = b[o + (x ? x - 1 : W - 1)] + b[o + x] + b[o + (x < W - 1 ? x + 1 : 0)];
    }
    for (let y = 0; y < H; y++) {
      const o = y * W, a = (y ? y - 1 : 0) * W, z = (y < H - 1 ? y + 1 : y) * W;
      for (let x = 0; x < W; x++) d[(o + x) * 4] = Math.round((h[a + x] + h[o + x] + h[z + x]) * 255 / 9);
    }
    g.putImageData(im, 0, 0);
    if (fonte.close) fonte.close();
    return c;
  } catch (e) {
    return fonte;
  }
}
async function carregaTextura(url, max, dados = false, manterImagem = false, inteira = false, reduzida = false) {
  if (inteira) max = 0;
  const blob = await (await fetch(url)).blob();
  let img = null, flipY = false;
  if (reduzida && max && !dados) {
    try {
      img = await createImageBitmap(blob, { imageOrientation: "flipY", colorSpaceConversion: "none", premultiplyAlpha: "none", resizeWidth: max, resizeHeight: max / 2, resizeQuality: "high" });
      INFO.decodificador = "createImageBitmap";
    } catch (e) {
      img = null;
    }
  }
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
  if (manterImagem && MASCARA) fonte = mascaraRegular(fonte);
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
const MEDIAS = /* @__PURE__ */ new WeakMap();
function mediaVis(tab, minutos) {
  if (!tab) return null;
  let ks = MEDIAS.get(tab);
  if (!ks) {
    ks = Object.keys(tab).map((k) => [+k.slice(0, 2) * 60 + +k.slice(3, 5), tab[k]]).sort((x, y) => x[0] - y[0]);
    MEDIAS.set(tab, ks);
  }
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
const VEU = { fora: { value: 0 }, topo: { value: new THREE.Vector3(0.12, 0.27, 0.6) }, horiz: { value: new THREE.Vector3(0.55, 0.66, 0.8) } };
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
` + FRAG.slice(FRAG.indexOf("float acesaT("), FRAG.indexOf("#ifdef USA_AC", FRAG.indexOf("float acesaT("))) + "void main(){ gl_FragColor = vec4(acesa(vUv), 0.0, 0.0, 1.0); }";
const AC = /* @__PURE__ */ new WeakMap();
const BORDA = QS.get("borda") === "1";
const FRAG_BORDA = `precision highp float;
varying vec2 vUv;
uniform sampler2D tP;
uniform sampler2D tF;
uniform vec2 px;
float R(vec2 o){ return texture2D(tF, vUv + o * px).r; }
void main(){
  vec4 c = texture2D(tP, vUv);
  if (R(vec2(0.0)) < 0.996) {
    float a = R(vec2(1.0, 0.0)), b = R(vec2(-1.0, 0.0)), e = R(vec2(0.0, 1.0)), d = R(vec2(0.0, -1.0));
    float a2 = R(vec2(2.0, 0.0)), b2 = R(vec2(-2.0, 0.0)), e2 = R(vec2(0.0, 2.0)), d2 = R(vec2(0.0, -2.0));
    if (max(max(max(a, b), max(e, d)), max(max(a2, b2), max(e2, d2))) > 0.5) {
      vec2 g = vec2(a + 2.0 * a2 - b - 2.0 * b2, e + 2.0 * e2 - d - 2.0 * d2);
      if (dot(g, g) > 1e-4) {
        vec2 q = vUv - normalize(g) * 4.0 * px;
        vec4 f = texture2D(tP, q);
        vec3 L = vec3(0.2126, 0.7152, 0.0722);
        if (texture2D(tF, q).r < 0.02 && dot(f.rgb, L) < dot(c.rgb, L)) c = f;
      }
    }
  }
  gl_FragColor = c;
}`;
const BRUTO = /* @__PURE__ */ new WeakMap();
function passoBorda(r, alvo, tF) {
  let b = BRUTO.get(r);
  if (!b) {
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_BORDA, depthTest: false, depthWrite: false, uniforms: { tP: { value: PRETO }, tF: { value: PRETO }, px: { value: new THREE.Vector2(1, 1) } } });
    const cena = new THREE.Scene();
    cena.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    b = { mat, cena, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), rts: /* @__PURE__ */ new Map() };
    BRUTO.set(r, b);
  }
  const k = `${alvo.width}x${alvo.height}x${alvo.texture.type}x${alvo.texture.colorSpace}`;
  let rt = b.rts.get(k);
  if (!rt) {
    rt = new THREE.WebGLRenderTarget(alvo.width, alvo.height, { type: alvo.texture.type, depthBuffer: false, generateMipmaps: false });
    rt.texture.colorSpace = alvo.texture.colorSpace;
    b.rts.set(k, rt);
  }
  return { rt, aplica: () => {
    const U = b.mat.uniforms;
    U.tP.value = rt.texture;
    U.tF.value = tF;
    U.px.value.set(1 / (tF.userData.w || 4096), 1 / (tF.userData.h || 2048));
    r.setRenderTarget(alvo);
    r.render(b.cena, b.cam);
  } };
}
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
  constructor(renderer, ponto, base, { larguraMax = 4096, SOL, unidade = null, finalRender = null, luzes = [], pufe = {}, cama = {}, corrimao = {} } = {}) {
    this.luzesOrdem = luzes;
    this.r = renderer;
    this.p = ponto;
    this.base = base;
    this.max = larguraMax;
    this.SOL = SOL;
    this.unidade = unidade;
    this.finalRender = finalRender;
    this.cache = /* @__PURE__ */ new Map();
    const qi = +QS.get("solindmax");
    this.maxInd = Math.min(larguraMax, qi > 0 ? qi : 2048);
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
        ombro: { value: +new URLSearchParams(location.search).get("ombro") || 1.1 },
        altoK: { value: 0 },
        altoP: { value: 1 },
        altoS: { value: 0.3 },
        joelho: { value: Array(7).fill(0) },
        joelho2: { value: Array(7).fill(0.95) },
        gamaL: { value: Array(7).fill(2.2) },
        y2: { value: Array(7).fill(2) },
        ymax: { value: Array(7).fill(4) },
        wb: { value: new THREE.Vector3(1, 1, 1) },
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
        pufeModelo: { value: (pufe.modeloNoite || []).includes(ponto.id) ? 1 : 0 }, pufeMatiz: { value: Number.isFinite(parseFloat(new URLSearchParams(location.search).get('pufeM'))) ? parseFloat(new URLSearchParams(location.search).get('pufeM')) : (pufe.matiz ?? 0) },
        corrimao: { value: new URLSearchParams(location.search).get("corrimao") !== "0" && (corrimao.pontos || []).includes(ponto.id) ? 1 : 0 },
        /* ?corrimao=0 = before (tests) */
        camaFator: { value: +new URLSearchParams(location.search).get("cama") || cama.fator || 1 },
        /* pufeAlb = sRGB (46, 50, 64) linear */
        fatorFora: { value: 1 },
        modoLum: { value: 0 },
        tLoc: { value: PRETO },
        sLoc: { value: 0 },
        lG: { value: 0 },
        usaChave: { value: 0 },
        chaveT: { value: -4.3 },
        kDiaC: { value: 0 },
        dbR: { value: 14 / w },
        loIdx: { value: Array(7).fill(-1) },
        semRefl: { value: 0 },
        ehLuz: { value: Array(7).fill(0) },
        tL0: { value: PRETO },
        tL1: { value: PRETO },
        tL2: { value: PRETO },
        dbT: { value: (new URLSearchParams(location.search).get("deband") === "0" ? 0 : 3) / 255 },
        veuFora: VEU.fora,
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
        tAc: { value: PRETO },
        meioMin: { value: 0 },
        visTam: { value: new THREE.Vector2(1, 1) },
        raioVis: { value: Number.isFinite(parseFloat(new URLSearchParams(location.search).get("visr"))) ? parseFloat(new URLSearchParams(location.search).get("visr")) : capacidade().nivel === "topo" ? 2 : 1 },
        pesoN: { value: new URLSearchParams(location.search).get("visn") === "0" ? 0 : 1 }
      }
    });
    this.comLo = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= 16 && new URLSearchParams(location.search).get("lo12") !== "0";
    if (this.comLo) {
      this.mat.defines = { ...this.mat.defines || {}, COM_LO: "" };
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
    this.chaveGPU = renderer.capabilities.isWebGL2 && !!renderer.readRenderTargetPixelsAsync && QS.get("chavegpu") !== "0";
    if (this.chaveGPU) {
      this.rtLoc2 = mapa(64, 33);
      this.matChave = new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false, uniforms: { tL: { value: this.rtLoc.texture } }, fragmentShader: `
precision highp float; varying vec2 vUv; uniform sampler2D tL;
void main(){
  float row = floor(vUv.y * 33.0);
  if (row < 31.5) { gl_FragColor = texture2D(tL, vec2(vUv.x, (row + 0.5) / 32.0)); return; }
  float sl = 0.0, sw = 0.0;
  for (int j = 0; j < 32; j++) { float ca = cos(((float(j) + 0.5) / 32.0 - 0.5) * 3.14159265358979);
    for (int i = 0; i < 64; i++) { vec4 c = texture2D(tL, (vec2(float(i), float(j)) + 0.5) / vec2(64.0, 32.0)); float w = c.g * ca; sl += ((c.r + c.b / 255.0) * 20.0 - 16.0) * w; sw += w; } }
  float v = clamp(((sw > 0.0 ? sl / sw : 0.0) + 16.0) / 20.0, 0.0, 1.0) * 255.0;
  gl_FragColor = vec4(floor(v) / 255.0, sw > 0.0 ? 1.0 : 0.0, fract(v), 1.0);
}` });
      this.cenaChave = new THREE.Scene();
      this.cenaChave.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.matChave));
    }
  }
  textura(rel, dados = false, inteira = false, max = this.max) {
    if (!rel) return Promise.resolve(null);
    if (!this.cache.has(rel)) {
      const v2 = carregaTextura(this.base + rel, max, dados, /(^|\/)fora[^/]*$/.test(rel), inteira, max < this.max);
      v2.then(
        (t) => {
          v2.tx = t;
          v2.em = performance.now();
          if (t && !this.liberado) {
            try {
              this.r.initTexture(t);
            } catch (e) {
            }
          }
        },
        () => {
          if (this.cache.get(rel) === v2) this.cache.delete(rel);
        }
      );
      this.cache.set(rel, v2);
    }
    const v = this.cache.get(rel);
    this.cache.delete(rel);
    this.cache.set(rel, v);
    while (this.cache.size > LRU_MAX) {
      const [k, p] = this.cache.entries().next().value;
      if (this.emUso && this.emUso.has(k)) break;
      this.cache.delete(k);
      p.then((t) => t && t.dispose());
    }
    return v;
  }
  pronta(rel) {
    const v = rel && this.cache.get(rel);
    return v && v.tx ? v : null;
  }
  solNaEstacao(estacao) {
    const u = this.unidade, S = this.SOL;
    if (!u || !S || !S.finais || u.final == null || this.finalRender == null) return true;
    const mesma = mesmaFace(S, u, this.finalRender);
    if (mesma == null) return true;
    if (!mesma) return false;
    const ku = S.unidades ? chaveUnidade(S, u) : null;
    const d = ku != null && S.unidades[ku] && S.unidades[ku].est && S.unidades[ku].est[estacao];
    return !!(d && d.cv && d.cv.includes("1"));
  }
  _prever(estado) {
    if (this.liberado) return;
    const C = this.p.camadas, est = estado.estacao, m = estado.minutos;
    const v4 = !!(C.solvis && C.solvis[est] && C.albedo && C.normal && C.solind && C.solind[est]);
    const sol = (v4 ? C.solind : C.sol) && (v4 ? C.solind : C.sol)[est] || {};
    const horas = Object.keys(sol).map((k) => [+k.slice(0, 2) * 60 + +k.slice(3, 5), sol[k]]).sort((x, y) => x[0] - y[0]);
    let el = -12;
    try {
      const s = solNoInstante(this.SOL, est, m);
      if (Number.isFinite(s.el)) el = s.el;
    } catch (e) {
    }
    if (this.solNaEstacao(est)) {
      const i = horas.findIndex((h) => h[0] > m), j0 = i < 0 ? horas.length - 1 : i - 1;
      for (let j = j0; j <= j0 + 3; j++) if (j >= 0 && j < horas.length && horas[j][1].arq) this.textura(horas[j][1].arq, false, false, v4 ? this.maxInd : this.max);
      if (v4) {
        this.textura(C.albedo.arq);
        this.textura(C.normal.arq);
        for (const a of [].concat(C.solvis[est].arq)) this.textura(a, true);
      }
    }
    if (el < 10) {
      // SITES-054b (02/11): at night the lamp layers the frame needs first, then the season's DAY layers (a drag back into the day must
      // not wait on the network: b2 opens at 21:00 now), and only then the refinement 'lo' layers (the 21:00 frame does not need them)
      for (const k of this.luzesNoite || []) if (C[k] && C[k].arq) this.textura(C[k].arq, false, !!C[k].joelho);
      if (!this._diaP || this._diaEst !== est) {   // the 'lo' layers are REQUESTED only after the day layers are decoded (no shared bandwidth)
        this._diaEst = est; this._diaOk = false;
        this._diaP = this.preverDia(est).then(() => { if (this._diaEst === est) { this._diaOk = true; if (this.aoRefinar) this.aoRefinar(); } }, () => { this._diaOk = true; });
      }
      if (this._diaOk) for (const k of this.luzesNoite || []) if (C[k] && C[k].lo && this.comLo) this.textura(C[k].lo, false, true);
    }
  }
  // SITES-054b: decode (never paint) the season's day layers - solind DIA_PREVER hours + albedo, normal, solvis. Promise = all decoded.
  preverDia(est) {
    const C = this.p.camadas;
    if (this.liberado || !(C.solvis && C.solvis[est] && C.albedo && C.normal && C.solind && C.solind[est]) || !this.solNaEstacao(est)) return Promise.resolve([]);
    const ps = [this.textura(C.albedo.arq), this.textura(C.normal.arq), ...[].concat(C.solvis[est].arq).map((a) => this.textura(a, true))];
    for (const k of Object.keys(C.solind[est])) {
      const mm = +k.slice(0, 2) * 60 + +k.slice(3, 5);
      if (mm >= DIA_PREVER[0] && mm <= DIA_PREVER[1] && C.solind[est][k].arq) ps.push(this.textura(C.solind[est][k].arq, false, false, this.maxInd));
    }
    return Promise.all(ps);
  }
  rtMeia() {
    if (!this._rtMeia) {
      const w = this.rt.width / 2;
      this._rtMeia = new THREE.WebGLRenderTarget(w, w / 2, { type: this.rt.texture.type, depthBuffer: false, generateMipmaps: false });
      this._rtMeia.texture.colorSpace = this.rt.texture.colorSpace;
    }
    return this._rtMeia;
  }
  soltarCamadas() {
    return this._naFila(() => {
      for (const p of this.cache.values()) p.then((t) => t && t.dispose());
      this.cache.clear();
    });
  }
  esquecerCamadas() {
    return this._naFila(() => {
      this.cache.clear();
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
    return { estacao: estado.estacao, minutos: estado.minutos, reflexo: estado.reflexo !== false, luzes: Object.fromEntries(luzes.map((k) => [k, !!(estado.luzes && estado.luzes[k])])) };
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
  plano({ estacao, minutos, luzes, luzesAuto }, disp = null) {
    const s = solNoInstante(this.SOL, estacao, minutos);
    const fSol = this.fatorSolUnidade(estacao, minutos);
    const C = this.p.camadas;
    const el = Number.isFinite(s.el) ? s.el : -12;
    const cc = corCeu(el), cs = corSol(el);
    const lista = [];
    if (C.ceu) lista.push({ c: C.ceu, g: cc.map((x) => x * dhiLux(el) / LUX_W) });
    const v4 = !!(C.solvis && C.solvis[estacao] && C.albedo && C.normal && C.solind && C.solind[estacao]);
    let dir = null;
    if (v4 && fSol > 0) {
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
    if (gs > 0 && (ant !== void 0 || pos !== void 0)) {
      const entre = ant !== void 0 && pos !== void 0 && pos - ant <= (v4 ? 150 : 120);
      const fa = entre ? (pos - minutos) / (pos - ant) : ant !== void 0 ? Math.max(0, 1 - (minutos - ant) / 60) : 0;
      const fb = entre ? 1 - fa : pos !== void 0 ? Math.max(0, 1 - (pos - minutos) / 60) : 0;
      if (fa > 0) lista.push({ c: sol[nome(ant)], g: cs.map((x) => x * gs * fa), hora: ant, f: fa, ind: v4 });
      if (fb > 0) lista.push({ c: sol[nome(pos)], g: cs.map((x) => x * gs * fb), hora: pos, f: fb, ind: v4 });
    }
    const wAuto = pesoLuzNoite(el);
    for (const k of this.luzesOrdem) {
      if (!C[k]) continue;
      const w = luzesAuto && (this.luzesNoite || []).includes(k) ? wAuto : luzes && luzes[k] ? 1 : 0;
      if (w > 0) lista.push({ c: C[k], g: [w, w, w], luz: true });
    }
    let parcial = false;
    if (disp) {
      if (dir) {
        const a = Math.min(...[C.albedo.arq, C.normal.arq, ...[].concat(dir.vis.arq)].map(disp));
        if (a < 1) parcial = true;
        dir = a > 0 ? { ...dir, g: dir.g.map((x) => x * a) } : null;
      }
      const ind = lista.filter((it) => it.hora !== void 0);
      if (ind.length) {
        const tot = ind.reduce((t, it) => t + it.f, 0), tem = ind.map((it) => it.f * disp(it.c.arq)), som = tem.reduce((t, x) => t + x, 0);
        if (som < tot - 1e-6) parcial = true;
        ind.forEach((it, i) => {
          const k = som > 1e-6 ? tem[i] / som * (tot / it.f) : 0;
          it.g = it.g.map((x) => x * k);
        });
        if (som <= 1e-6) {
          let h = null;
          for (const m of horas) if (Math.abs(m - minutos) <= 120 && disp(sol[nome(m)].arq) >= 1 && (h === null || Math.abs(m - minutos) < Math.abs(h - minutos))) h = m;
          if (h !== null) lista.push({ c: sol[nome(h)], g: cs.map((x) => x * gs * tot), hora: h, f: tot, ind: v4 });
        }
      }
      for (const it of lista) if (it.hora === void 0) {
        const a = disp(it.c.arq);
        if (a < 1) {
          parcial = true;
          it.g = it.g.map((x) => x * a);
        }
      }
      for (let i = lista.length - 1; i >= 0; i--) if (!(lista[i].g[0] + lista[i].g[1] + lista[i].g[2] > 0)) lista.splice(i, 1);
    }
    const media = [0, 0, 0];
    for (const it of lista) for (let i = 0; i < 3; i++) media[i] += it.g[i] * it.c.media[i];
    let mDentro = null, mFora = null, mDia = null;
    if (lista.length && lista.every((it) => it.c.media_dentro && it.c.media_fora)) {
      mDentro = [0, 0, 0];
      mFora = [0, 0, 0];
      mDia = [0, 0, 0];
      for (const it of lista) for (let i = 0; i < 3; i++) {
        mDentro[i] += it.g[i] * it.c.media_dentro[i];
        mFora[i] += it.g[i] * it.c.media_fora[i];
        if (!it.luz) mDia[i] += it.g[i] * it.c.media_dentro[i];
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
    if (dir && dir.media) for (let i = 0; i < 3; i++) media[i] += dir.g[i] * dir.media[i];
    return { lista: lista.slice(0, 7), media, mDentro, mFora, mDia, sol: s, dir, minutos, fSol, parcial };
  }
  async _atualizar(estado) {
    if (this.liberado) return null;
    this._prever(estado);   // SITES-054b: decide the night day-layer gate (_diaOk) BEFORE this paint asks for any 'lo' layer
    const usado = MisturaPonto.estadoDe(estado, this.luzesOrdem);
    const C = this.p.camadas;
    const ult = this.ultimo && this.ultimo.estado, dM = ult ? Math.abs(ult.minutos - usado.minutos) : 1e9;
    const segue = !SOL_ESPERA && !!ult && ult.estacao === usado.estacao && Math.min(dM, 1440 - dM) <= 60 && [C.ceu, C.fora].every((c) => !c || this.pronta(c.arq));
    const agora = performance.now();
    let emFade = false;
    const disp = (arq) => {
      const v = this.pronta(arq);
      if (!v) return 0;
      if (v.usada) return 1;
      const t = Math.min(1, Math.max(0, (agora - v.em) / FADE));
      if (t >= 1) {
        v.usada = true;
        return 1;
      }
      emFade = true;
      return t * t * (3 - 2 * t);
    };
    const cheio = this.plano(estado);
    const visArq = cheio.dir ? [].concat(cheio.dir.vis.arq) : [];
    const pede = (it) => this.textura(it.c.arq, false, !!it.c.joelho, it.ind ? this.maxInd : this.max);
    this.emUso = new Set(cheio.lista.map((it) => it.c.arq));
    if (cheio.dir) for (const a of [C.albedo.arq, C.normal.arq, ...visArq]) this.emUso.add(a);
    const pTx = cheio.lista.map(pede);
    const pDir = cheio.dir ? [this.textura(C.albedo.arq), this.textura(C.normal.arq), ...visArq.map((a) => this.textura(a, true))] : [];
    let pl, tx, tDir;
    if (!segue) {
      tDir = cheio.dir ? await Promise.all(pDir) : null;
      tx = await Promise.all(pTx);
      for (const p of [...pTx, ...pDir]) p.usada = true;
      pl = cheio;
    } else {
      for (const p of [...pTx, ...pDir]) if (!p.tx && !p.aviso) {
        p.aviso = true;
        p.then(() => {
          if (!this.liberado && this.aoRefinar) this.aoRefinar();
        }, () => {
        });
      }
      pl = this.plano(estado, disp);
      for (const it of pl.lista) this.emUso.add(it.c.arq);
      tx = pl.lista.map((it) => (this.pronta(it.c.arq) || {}).tx || null);
      tDir = pl.dir ? [C.albedo.arq, C.normal.arq, ...visArq].map((a) => this.pronta(a).tx) : null;
    }
    for (const it of pl.lista) if (it.c.lo && this.comLo) this.emUso.add(it.c.lo);
    // SITES-054b: the 'lo' refinement waits for the day layers at night (_diaOk false = still decoding them); undefined = not deferred
    const loP = pl.lista.map((it) => it.c.lo && this.comLo && this._diaOk !== false ? this.textura(it.c.lo, false, true) : null);
    const txLo = await Promise.all(loP.map((p) => p ? Promise.race([p, Promise.resolve(void 0)]) : null));
    if (this.liberado) return null;
    if (txLo.some((t) => t === void 0)) Promise.all(loP).then(() => {
      if (this.aoRefinar) this.aoRefinar();
    }).catch(() => {
    });
    const U = this.mat.uniforms;
    U.semRefl.value = estado.reflexo === false ? 1 : 0;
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
    U.tL0.value = U.tL1.value = U.tL2.value = PRETO;
    const pesoLo = pl.lista.map((it, i) => {
      if (!it || !txLo[i]) return -1;
      const md = it.c.media_dentro || it.c.media || [1, 1, 1];
      return 0.2126 * it.g[0] * md[0] + 0.7152 * it.g[1] * md[1] + 0.0722 * it.g[2] * md[2];
    });
    const ordemLo = pesoLo.map((w, i) => [w, i]).filter((x) => x[0] >= 0).sort((p, q) => q[0] - p[0]).slice(0, 3).map((x) => x[1]);
    if (!U.usaVis.value) U.tAlb.value = U.tNor.value = U.tVis.value = U.tVis2.value = PRETO;
    for (let i = 0; i < 7; i++) {
      const it = pl.lista[i];
      U.t.value[i] = it && tx[i] || PRETO;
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
      U.joelho.value[i] = it && it.c.joelho || 0;
      U.joelho2.value[i] = it && it.c.joelho2 || 0.95;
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
    { const qa = (k, d) => { const v = new URLSearchParams(location.search).get(k); const a = v ? v.split(",").map(Number) : null; return a && a.length === 3 && a.every((x) => isFinite(x)) ? a : d; };
      const aD = qa("altodia", ALTO_DIA_U), aN = qa("altonoite", ALTO_NOITE_U);
      for (const [i, u] of [[0, "altoK"], [1, "altoP"], [2, "altoS"]]) this.mat.uniforms[u].value = aN[i] + (aD[i] - aN[i]) * kDia; }
    const balanco = (mm, WB, noite) => {
      const yb = lum(mm);
      const w = mm.map((x) => yb > 0 ? (yb / Math.max(x, 1e-9)) ** WB : 1);
      if (noite) {
        const c = [mm[0] * w[0], mm[1] * w[1], mm[2] * w[2]];
        const rb = c[0] / Math.max(c[2], 1e-9);
        if (rb > 1.25) {
          const k = Math.sqrt(rb / 1.25);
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
      for (const it of pl.lista) if (!it.luz) for (let i = 0; i < 3; i++) mDiaW[i] += it.g[i] * it.c.media[i];
      if (pl.dir && pl.dir.media) for (let i = 0; i < 3; i++) mDiaW[i] += pl.dir.g[i] * pl.dir.media[i];
    }
    const wN = mLuz ? balanco(mLuz, 0.15, true) : balanco(m, 0.15, true);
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
    const tP = performance.now(), movendo = MEIA && segue && this._tPinta !== void 0 && tP - this._tPinta < 150;
    this._tPinta = tP;
    const qs = new URLSearchParams(location.search).get("sloc"), sDia = qs !== null && qs !== "" ? +qs : 0.6;
    U.sLoc.value = 0;
    U.usaChave.value = 0;
    if (sDia > 0) {
      U.modoLum.value = 1;
      this.r.setRenderTarget(this.rtLum);
      this.r.render(this.cena, this.cam);
      U.modoLum.value = 0;
      this.r.setRenderTarget(this.rtLoc);
      this.r.render(this.cenaBorra, this.cam);
      if (this.chaveGPU) {
        this.r.setRenderTarget(this.rtLoc2);
        this.r.render(this.cenaChave, this.cam);
        const kq = new URLSearchParams(location.search).get("chave");
        U.usaChave.value = 1;
        U.chaveT.value = kq ? +kq : -4.3;
        U.kDiaC.value = kDia;
        U.lG.value = 0;
        U.tLoc.value = this.rtLoc2.texture;
        U.sLoc.value = sDia * (0.4 + 0.6 * kDia);
        this._anterior = usado;
      } else {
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
        if (this._chaveLoc && performance.now() - this._chaveLoc.t < 1500 && continuo && this.r.readRenderTargetPixelsAsync) {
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
    }
    const alvo = movendo ? this.rtMeia() : this.rt;
    clearTimeout(this._tmCheio);
    if (movendo) this._tmCheio = setTimeout(() => {
      if (!this.liberado && this.aoRefinar) this.aoRefinar();
    }, 200);
    else if (emFade) this._tmCheio = setTimeout(() => {
      if (!this.liberado && this.aoRefinar) this.aoRefinar();
    }, 40);
    const borda = BORDA && U.usaFora.value > 0.5 && U.tFora.value !== PRETO ? passoBorda(this.r, alvo, U.tFora.value) : null;
    this.r.setRenderTarget(borda ? borda.rt : alvo);
    this.r.render(this.cena, this.cam);
    if (borda) borda.aplica();
    this.r.setRenderTarget(null);
    this.ultimo = {
      ...pl,
      expo: K * U.expo.value,
      lG: U.lG.value + Math.log2(U.expo.value),
      estado: usado,
      veu: U.veuFora.value,
      parcial: !!pl.parcial || movendo || emFade,
      meia: movendo,
      bits12: pl.lista.map((it, i) => U.loIdx.value[i] >= 0 ? it.c.arq : null).filter(Boolean),
      bits8: pl.lista.map((it, i) => it.c.lo && U.loIdx.value[i] < 0 ? it.c.arq : null).filter(Boolean)
    };
    if (U.usaChave.value) {
      const u = this.ultimo;
      u.expo = K * (this._mulChave || 1);
      u.lG = this._lGChave ?? u.lG;
      if (!movendo && !this._lendoChave) {
        this._lendoChave = true;
        const b = new Uint8Array(4), T = U.chaveT.value, kD = U.kDiaC.value;
        this.r.readRenderTargetPixelsAsync(this.rtLoc2, 0, 32, 1, 1, b).then(() => {
          if (b[1] > 127) {
            const lg = (b[0] + b[2] / 255) / 255 * 20 - 16, mul = 2 ** (Math.max(-1, Math.min(2, T - lg)) * kD);
            this._mulChave = mul;
            this._lGChave = lg + Math.log2(mul);
            u.expo = K * mul;
            u.lG = this._lGChave;
          }
        }).catch(() => {
        }).finally(() => {
          this._lendoChave = false;
        });
      }
    }
    this._prever(estado);
    return alvo.texture;
  }
  liberar() {
    this.liberado = true;
    clearTimeout(this._tmCheio);
    if (this._rtMeia) this._rtMeia.dispose();
    this.rt.dispose();
    this.mat.dispose();
    this.rtLum.dispose();
    this.rtLoc.dispose();
    this.matBorra.dispose();
    if (this.rtLoc2) {
      this.rtLoc2.dispose();
      this.matChave.dispose();
    }
    for (const p of this.cache.values()) p.then((t) => t && t.dispose());
  }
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
  dniLux,
  pesoLuzNoite
};
// 03/12: highlight curve [knee, power, knee width in log units] by day and night (MORADIA ALTO_DIA/ALTO_NOITE; tuned on the studio bed)
const ALTO_DIA_U = [0.6, 0.35, 0.3], ALTO_NOITE_U = [0.8, 0.5, 0.3];

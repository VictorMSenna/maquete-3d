import * as THREE from "three";
import { capacidade } from "./capacidade.js";
import { chaveLocal, PREDIO_CFG } from "./predio.js";
import { smooth, fatorDia, fatorLuzesNoite } from "./luz-curva.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
const V = "3d-tiles-renderer@0.5.3";
const CDN = new URL(`./vendor/${V}/build/`, import.meta.url).href;
const DRACO = new URL("./vendor/three@0.186.1/examples/jsm/libs/draco/gltf/", import.meta.url).href;
const LOGO = "assets/marca/google-maps-logo-contorno-escuro.svg";
const CRED_CSS = "pointer-events:none;overflow:visible";
const CRED_ESTILO = ".g3d-cred{display:grid;grid-template-columns:auto minmax(0,auto);column-gap:10px;row-gap:3px;align-items:center;padding:10px 10px 5px;border-radius:8px;background:rgba(0,0,0,.5);color:#fff;font:9px/1.2 system-ui,sans-serif;white-space:normal;box-sizing:border-box}.g3d-cred img{height:21px;width:auto;display:block;grid-row:1;grid-column:1}.g3d-cred .g3d-parte{grid-row:1;grid-column:2;font-weight:600}.g3d-cred .g3d-attr{grid-row:2;grid-column:1/-1;opacity:.92}.g3d-cred .g3d-attr:empty{display:none}@media (min-width:1000px){.g3d-cred{grid-template-columns:auto auto auto;font-size:10px}.g3d-cred .g3d-attr{grid-row:1;grid-column:3}}";
function estiloCredito() {
  if (typeof document === "undefined" || document.getElementById("g3d-cred-css")) return;
  const st = document.createElement("style");
  st.id = "g3d-cred-css";
  st.textContent = CRED_ESTILO;
  document.head.appendChild(st);
}
function htmlCredito(parte) {
  estiloCredito();
  return '<img alt="Google Maps" aria-label="Google Maps" src="' + LOGO + '" referrerpolicy="no-referrer"><span class="g3d-parte">' + parte + '</span><span class="g3d-attr"></span>';
}
const textoDados = (out) => {
  const t = out.filter((a) => a.type === "string" && a.value).map((a) => a.value).join("; ");
  return t ? "Dados do mapa: " + t : "";
};
const ERRO_360 = typeof location !== "undefined" && +new URLSearchParams(location.search).get("gerr") || capacidade().erro360;
const RAIO = typeof location !== "undefined" && +new URLSearchParams(location.search).get("graio") || 2e4;
const QS_FOTO = typeof location !== "undefined" ? new URLSearchParams(location.search).get("gfoto") : null;
const MODO_FOTO = QS_FOTO === "1" || QS_FOTO !== "0" && (capacidade().movel || capacidade().nivel !== "topo");
const ERRO_FOTO = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gferr")) || (capacidade().nivel === "topo" ? 6 : 18);   // 03/12: 14 -> 18 on phones (same look, 1.7 -> 1.0 GB per visit with the 420 MB photo budget)
const FOTO_LADO = capacidade().nivel === "topo" ? 2048 : 1536;
const FOTO_LADO_W = capacidade().nivel === "topo" ? 2048 : 1024;
const FOTO_MIN = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gfmin")) || 99999;
// 03/12 (VER-POSD 17a on the MORADIA copy): during the photo only, iPhone / mid phones get 420 MB instead of their 240-260 MB live budget
// (a quarter face looking down used 688 tiles; the full cache refused the rest -> melted region); back to the live budget at the end.
const FOTO_MB = (+(typeof location !== "undefined" && new URLSearchParams(location.search).get("gfmb")) || (capacidade().nivel === "topo" ? capacidade().movel ? 900 : 1500 : capacidade().nivel === "ios" || capacidade().nivel === "medio" ? 420 : capacidade().tilesMB)) * 1048576;
const FOTO_N = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gfn")) || (capacidade().nivel === "topo" ? 4 : 2);
// 03/12 (owner request; the iPhone / mid phones showed melted buildings): with a 240-260 MB tile budget a whole
// 90-degree face at the photo error does not fit, the renderer stops refining when the cache is full and the face is painted from coarse
// tiles. Those phones now take each face in SUB x SUB regions (same pixels per degree, a quarter of the tiles at a time). ?gsub= overrides.
const FOTO_SUB = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gsub")) || (capacidade().tilesMB < 600 ? 2 : 1);
const FOTO_MIN_REG = FOTO_LADO / 8;   // 03/12: a region whose tiles the full cache still refuses splits in 4, down to 1/8 of the face
const RAPIDO = !(typeof location !== "undefined" && new URLSearchParams(location.search).get("gfr") === "0");
// 25/11 (owner approved): the window photo is ONE pass. Measured on the balcony (varanda), phone 390x844: the old second, detailed pass
// (error 6 at 2048 px per face) downloaded 2.0-2.35 GB in 5-7 min at 100 Mbit/s for a picture next to identical to the quick pass
// alone (261 MB); the mid phones' detail pass (14 at 1536) was 428 MB. Top phones keep 18 px at 2048, the others 14 at 1536 (their
// old final look). ?gferr2= still overrides; ?gdet=1 brings the old second pass back (A/B only).
const ERRO_RAPIDO = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gferr2")) || (capacidade().nivel === "topo" ? ERRO_FOTO * 3 : ERRO_FOTO);
const SO_RAPIDA = !(typeof location !== "undefined" && new URLSearchParams(location.search).get("gdet") === "1");
const FASE1_K = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("g1k")) || 3;
const desligadoPorUrl = () => /[?&]google3d=0/.test(location.search);
async function chaveDaPagina() {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const k = window.__G3D_KEY || (local ? new URLSearchParams(location.search).get("gkey") : null);
  if (k) return k;
  try {
    return (await import("./g3d-chave.js")).CHAVE || "";
  } catch (e) {
    return "";
  }
}
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
function ecef(latDeg, lonDeg, h) {
  const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
  const N = A / Math.sqrt(1 - E2 * Math.sin(la) ** 2);
  return [(N + h) * Math.cos(la) * Math.cos(lo), (N + h) * Math.cos(la) * Math.sin(lo), (N * (1 - E2) + h) * Math.sin(la)];
}
function matrizLocal(lat, lon, h, [dE = 0, dN = 0, dU = 0] = []) {
  const la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
  const e = [-Math.sin(lo), Math.cos(lo), 0];
  const n = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const u = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const P = ecef(lat, lon, h);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const Pe = dot(e, P), Pn = dot(n, P), Pu = dot(u, P);
  const m = new THREE.Matrix4();
  m.set(
    e[0],
    e[1],
    e[2],
    -Pe - dE,
    u[0],
    u[1],
    u[2],
    -Pu - dU,
    -n[0],
    -n[1],
    -n[2],
    Pn + dN,
    0,
    0,
    0,
    1
  );
  return m;
}
const GRADE_GLSL = `
vec3 g3dGrade(vec3 c, vec4 g) {
  c *= g.x;
  float y = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  float y2 = y < g.w ? g.w * pow(y / g.w, g.y) : y; // contrast only BELOW the pivot (lifted blacks of the aerial photo); highlights not pushed (Neutral shoulder)
  c *= y2 / y;
  return max(mix(vec3(y2), c, g.z), vec3(0.0));
}
vec3 g3dOmbro(vec3 x, vec2 o) {
  vec3 s = o.x + (1.0 - o.x) * (1.0 - exp(-max(x - o.x, vec3(0.0)) / (1.0 - o.x))); // max(): no exp overflow under the knee (inf x 0 = NaN in mix)
  return mix(x, mix(x, s, step(vec3(o.x), x)), o.y);
}
`;
// Redesign 14/11 (janelas-cidade): lit windows of the Google city taken from the tile's own day photo, so they sit on the real windows
// of the facade. A window = a patch of the photo clearly darker than its ~5 m surroundings (and than
// its ~2 m surroundings, so a cast shadow does not count), grey or cool like glass (a dark pane is never "saturated"), on a wall that
// faces the camera, more than ~6 m above the street, not green, not on a 1-2 storey house of the footprint map.
// Redesign 15/11 (janelas-cidade-2): every lit thing is a clean axis-aligned rectangle in the plane of the face, never the raw dark
// mask (the mask lit balcony shadows, zig-zag balcony faces and sign letters with their ragged outline).
// Near (pixel <= G3DPERTO m, photo >= G3DKMIN texels/m): (1) from the pixel, the 4 edges of the dark glass (40 cm steps, 3 halvings);
// 0.5-2.6 m tall, 0.4-3.4 m wide; (2) the centre snapped to a 20 cm lattice of the face, the wall level measured again there, and each
// edge searched again from that seed within 25 cm of step 1 (a fixed point: every pixel of a clean window lands on the same box, a
// ragged patch fails); (3) 3 x 3 taps inside >= 7 dark and no in/out alternation along a row (letters, grilles); (4) glass just inside
// and wall >= 30 cm outside each edge at 1/4 and 3/4 of its length (at most G3DMA miss); the box is snapped to 5 cm, inset by sill /
// lintel / jamb margins and drawn only if >= 3 px each way. Balconies: a cell whose seed (the centre of the grid window of that floor x
// bay) is dark glass and stays dark 0.9 m to each side is a balcony recess; a dark band running > 2.4 m both ways is a balcony band:
// both light the grid's bay rectangle inside the recess height (parapet and floor stay dark). Far: one grid rectangle per floor x bay
// cell, lit only if the photo is glass at that cell's window (decided by the cell alone). Light-grey reflective glass (G3DLCLIGA) is
// off: measured in medidas-3d.md. Where the photo is a blur (under ~2.6 texels per metre AND local contrast under uJanG.z), the grid
// takes over, same hash and colours. All the photo work runs only on camera-facing walls.
// uJanG = (gain, darkness ratio, contrast floor, view); gain 0 = no windows; view 1 = start mask, 2 = contrast / texels, 3 = which rule,
// 4 = every detected window lit, 5 = where the near test stopped (tests).
const QS_JAN = typeof location !== "undefined" ? new URLSearchParams(location.search).get("g3djan") : null; // tests: 0 = no windows (before 14/11), 1 = the old grid windows
const JAN_G0 = [QS_JAN === "0" || QS_JAN === "1" ? 0 : 1, 0.78, 0.12];
const JAN_GLSL = `
#if defined(USE_MAP) && !defined(G3D_PLANO)
#define G3DL(c) sqrt(max(dot((c), vec3(0.2126, 0.7152, 0.0722)), 0.0))
#define G3DLC 1.18
#define G3DLC2 1.08
#define G3DLCLIGA 0.0
#define G3DMA 1.0
#define G3DPERTO 0.15
#define G3DKMIN 3.0
#define G3DRAS0 0.2
#define G3DIN(q) step(0.0, modoJ * (limM - G3DL(textureLod(map, vMapUv + jJ * (q), lodMJ).rgb) / lWJ))
    if (uNoiteG > 0.001 && uJanG.x > 0.0) {
      vec3 pxJ = dFdx(vB5), pyJ = dFdy(vB5);
      vec3 nJ = normalize(cross(pxJ, pyJ));
      vec2 uxJ = dFdx(vMapUv), uyJ = dFdy(vMapUv);
      vec3 camJ = (uParaB5 * vec4(cameraPosition, 1.0)).xyz;
      // only walls facing the camera (a wall seen almost edge-on would squeeze its windows into 1-2 pixel slivers); all the photo work below runs on them only (roofs, ground and grazing walls skip it)
      float geoJ = (1.0 - smoothstep(0.35, 0.5, abs(nJ.y))) * smoothstep(G3DRAS0, G3DRAS0 + 0.13, abs(dot(nJ, normalize(camJ - vB5))));
      vec3 emJ = vec3(0.0); float covJ = 0.0, fotoLigaJ = 0.0, mascVerJ = 0.0, contJ = 0.0, pobreJ = 0.0, verdeJ = 0.0, kJ = 0.0, regraJ = 0.0, falhaJ = 0.0;
      if (geoJ > 0.001) {
        float hChaoJ = 3.8;
        if (uTerrExt > 0.0) { vec2 rqJ = (vB5.xz + uTerrExt) / (2.0 * uTerrExt); if (all(greaterThan(rqJ, vec2(0.0))) && all(lessThan(rqJ, vec2(1.0)))) hChaoJ = texture2D(uTerr, rqJ).b * 60.0 - 20.0; }
        float hLocJ = vB5.y - hChaoJ;
        geoJ *= smoothstep(5.0, 7.0, hLocJ);
        if (uMapaR.z > 0.0) {
          vec2 uvMJ = vec2((vB5.x - uMapaR.x) * uMapaR.z, 1.0 - (vB5.z - uMapaR.y) * uMapaR.z);
          if (all(greaterThan(uvMJ, vec2(0.0))) && all(lessThan(uvMJ, vec2(1.0)))) {
            vec2 eMJ = vec2(2.5 * uMapaR.z, 0.0); float topoJ = -1.0; vec4 cMp;
            cMp = texture2D(uMapaP, uvMJ); if (cMp.a > 0.5) topoJ = max(topoJ, cMp.w - 1.0);
            cMp = texture2D(uMapaP, uvMJ + eMJ.xy); if (cMp.a > 0.5) topoJ = max(topoJ, cMp.w - 1.0);
            cMp = texture2D(uMapaP, uvMJ - eMJ.xy); if (cMp.a > 0.5) topoJ = max(topoJ, cMp.w - 1.0);
            cMp = texture2D(uMapaP, uvMJ + eMJ.yx); if (cMp.a > 0.5) topoJ = max(topoJ, cMp.w - 1.0);
            cMp = texture2D(uMapaP, uvMJ - eMJ.yx); if (cMp.a > 0.5) topoJ = max(topoJ, cMp.w - 1.0);
            if (topoJ > 0.0 && topoJ < 9.0) geoJ = 0.0; // a 1-2 storey house of the footprint map: no lit window
          }
        }
        vec2 nhJ = nJ.xz / max(length(nJ.xz), 1e-4);
        vec2 tgJ = vec2(-nhJ.y, nhJ.x);
        float ladoJ = floor(atan(nhJ.y, nhJ.x) * 1.2732 + 0.5);
        if (uAngExt > 0.0) {
          vec2 ruJ = (vB5.xz + uAngExt) / (2.0 * uAngExt);
          if (all(greaterThan(ruJ, vec2(0.0))) && all(lessThan(ruJ, vec2(1.0)))) {
            vec3 anJ = texture2D(uAng, ruJ).rgb;
            if (anJ.b > 0.35) {
              float tJ = atan(anJ.g * 2.0 - 1.0, anJ.r * 2.0 - 1.0) * 0.25;
              vec2 a1J = vec2(cos(tJ), sin(tJ)), a2J = vec2(-a1J.y, a1J.x);
              float d1J = dot(nhJ, a1J), d2J = dot(nhJ, a2J);
              if (abs(d1J) > abs(d2J)) { tgJ = a2J; ladoJ = 20.0 + sign(d1J) * 3.0; } else { tgJ = a1J; ladoJ = 30.0 + sign(d2J) * 3.0; }
            }
          }
        }
        vec2 tszJ = vec2(textureSize(map, 0));
        vec3 e1J = vec3(-nhJ.y, 0.0, nhJ.x), e2J = normalize(vec3(0.0, 1.0, 0.0) - nJ * nJ.y);
        mat2 mJ = mat2(dot(pxJ, e1J), dot(pxJ, e2J), dot(pyJ, e1J), dot(pyJ, e2J));
        float detJ = determinant(mJ);
        if (abs(detJ) < 1e-12) geoJ = 0.0;
        mat2 jJ = mat2(uxJ, uyJ) * inverse(abs(detJ) < 1e-12 ? mat2(1.0) : mJ); // columns: uv per metre along the face, uv per metre up
        kJ = sqrt(abs(determinant(jJ)) * tszJ.x * tszJ.y); // photo texels per metre on this face
        float lodSJ = 0.5 * log2(max(max(dot(uxJ * tszJ, uxJ * tszJ), dot(uyJ * tszJ, uyJ * tszJ)), 1e-8));
        float lodWJ = log2(max(kJ * 0.35, 1e-4)); // a pixel bigger than ~35 cm: the window is a few pixels, average 4 taps
        float lodNJ = max(lodSJ, 0.0);
        // the wall's own level around this point: taps on rings in the plane of the face, read ~50 cm wide; they follow the photo's
        // own UV, so they stay on this facade (a coarse mip of the tile texture mixes unrelated parts of its atlas: roofs, trees, other
        // walls, and made lit slivers on near buildings). 4 taps at 2.2 m first; only a point dark enough to be a window gets 4 more
        // at 2.2 m and 4 at 0.9 m (the cast-shadow test), so a plain wall pays 4 taps
        bool pertoJ = lodSJ <= log2(max(kJ * G3DPERTO, 1e-4)) && kJ >= G3DKMIN; // the window test needs a window of ~8+ pixels and a sharp enough photo; else the far cell rule
        float lodRJ = max(log2(max(kJ * 0.5, 1e-4)), lodNJ);
        vec3 c0J = textureLod(map, vMapUv, lodNJ).rgb;
        vec3 cBJ = vec3(0.0);
        for (int a = 0; a < 4; a++) { float angJ = float(a) * 1.5708; cBJ += textureLod(map, vMapUv + (jJ[0] * cos(angJ) + jJ[1] * sin(angJ)) * 2.2, lodRJ).rgb; }
        float lBJ = max(G3DL(cBJ * 0.25), 0.03), lMJ = lBJ;
        if (pertoJ && (G3DL(c0J) / lBJ < uJanG.y + 0.15 || (G3DLCLIGA > 0.5 && G3DL(c0J) / lBJ > G3DLC - 0.06))) {
          float sMJ = 0.0;
          for (int a = 0; a < 4; a++) {
            float angJ = float(a) * 1.5708;
            cBJ += textureLod(map, vMapUv + (jJ[0] * cos(angJ + 0.7854) + jJ[1] * sin(angJ + 0.7854)) * 2.2, lodRJ).rgb;
            sMJ += G3DL(textureLod(map, vMapUv + (jJ[0] * cos(angJ) + jJ[1] * sin(angJ)) * 0.9, lodRJ).rgb);
          }
          lBJ = max(G3DL(cBJ * 0.125), 0.03); lMJ = max(sMJ * 0.25, 0.03); cBJ *= 0.5;
        }
        cBJ *= 0.25;
        float aaJ = 0.04;
        // too poor for the photo rule = a blur: under ~2.6 photo texels per metre (a 1.3 m window spans < 3.5 texels) AND little local
        // contrast (3 x 3 taps 1.4 m apart, each ~0.7 m wide, so a window always counts); a sharp blank wall keeps no window
        float baixaJ = 1.0 - smoothstep(1.8, 2.6, kJ);
        if (baixaJ > 0.001) {
          float lodCJ = max(log2(max(kJ * 0.7, 1e-4)), lodNJ), qMinJ = 9.0, qMaxJ = 0.0;
          for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
            float qJ = G3DL(textureLod(map, vMapUv + (jJ[0] * float(a) + jJ[1] * float(b)) * 1.4, lodCJ).rgb);
            qMinJ = min(qMinJ, qJ); qMaxJ = max(qMaxJ, qJ);
          }
          contJ = (qMaxJ - qMinJ) / lBJ;
          pobreJ = baixaJ * (1.0 - smoothstep(uJanG.z, uJanG.z + 0.06, contJ));
        }
        verdeJ = step(cBJ.r * 1.04, cBJ.g) * step(cBJ.b, cBJ.g);
        float hrJ = uJanHora / 60.0; hrJ = hrJ < 12.0 ? hrJ + 24.0 : hrJ;
        float occJ = hrJ < 19.0 ? mix(0.28, 0.44, clamp((hrJ - 17.0) / 2.0, 0.0, 1.0)) : hrJ < 22.0 ? 0.44 : hrJ < 24.0 ? mix(0.44, 0.24, (hrJ - 22.0) / 2.0) : mix(0.24, 0.08, clamp((hrJ - 24.0) / 3.0, 0.0, 1.0));
        vec2 nAJ = vec2(tgJ.y, -tgJ.x);
        float sJ = dot(vB5.xz, tgJ), sgJ = dot(e1J.xz, tgJ) < 0.0 ? -1.0 : 1.0;
        vec2 baseIdJ = vec2(ladoJ * 17.0 + floor(dot(vB5.xz, nAJ) / 6.0) * 5.3, ladoJ * 3.1);
        vec2 gqJ = vec2(sJ / 3.0, hLocJ / 2.95);
        vec2 gwJ = max(vec2(abs(dot(pxJ.xz, tgJ)) + abs(dot(pyJ.xz, tgJ)), (abs(pxJ.y) + abs(pyJ.y)) / 0.983) / 3.0, vec2(1e-4)); // pixel footprint in cells
        // pixel footprint in metres on the face (along e1J, up e2J): antialias of the lit rectangles
        float fXJ = max(abs(dot(pxJ, e1J)) + abs(dot(pyJ, e1J)), 1e-4), fYJ = max(abs(dot(pxJ, e2J)) + abs(dot(pyJ, e2J)), 1e-4);
        if (geoJ > 0.001 && verdeJ < 0.5) {
          float mRJ = 0.0; vec2 idRJ = vec2(0.0);
          if (pertoJ) {
            // NEAR: the window this pixel belongs to is found in the photo and lit as ONE axis-aligned rectangle in the plane of the face,
            // never as the raw dark mask. The photo is read a little blurred (thin mullions and transoms vanish).
            float lodMJ = lodNJ + 0.7;
            vec3 cMJ = textureLod(map, vMapUv, lodMJ).rgb;
            float lFJ = G3DL(cMJ);
            float mxF = sqrt(max(cMJ.r, max(cMJ.g, cMJ.b))), mnF = sqrt(min(cMJ.r, min(cMJ.g, cMJ.b))), satF = (mxF - mnF) / (mxF + 0.15);
            float vidroF = max(1.0 - smoothstep(0.20, 0.34, satF), step(cMJ.r * 1.03, cMJ.b) * (1.0 - smoothstep(0.40, 0.55, satF)));
            // kind: 1 = dark glass (under uJanG.y x the wall level), -1 = light-grey reflective glass (over G3DLC x the wall level and over
            // G3DLC2 x its 0.9 m surroundings, grey); "inside the window" for every test below = modoJ * (limM - ratio) >= 0
            // BALCONIES first: the seed of this floor x bay cell (the centre of its grid window). If the photo is dark glass there and
            // 0.9 m to each side (a dark recess wider than a window), it is a balcony: light the window behind it as the grid's bay
            // rectangle inside the recess height, decided by the cell alone (every pixel of the cell, railing or plant, agrees)
            bool varJ = false;
            float cosVJ = dot(e1J.xz, tgJ);
            if (abs(cosVJ) > 0.95) {
              vec2 gcV = floor(gqJ), gfV = fract(gqJ);
              vec2 sdV = vec2((0.5 - gfV.x) * 3.0 / cosVJ, (0.55 - gfV.y) * 2.95);
              float lodVJ = max(log2(max(kJ * 0.5, 1e-4)), lodNJ), limV = uJanG.y + 0.07;
              vec3 sWV = vec3(0.0);
              for (int a = 0; a < 4; a++) { float angJ = float(a) * 1.5708 + 0.7854; sWV += textureLod(map, vMapUv + jJ * (sdV + 2.2 * vec2(cos(angJ), sin(angJ))), lodRJ).rgb; }
              float lWV = max(G3DL(sWV * 0.25), 0.03);
              // the seed must be on this facade: its wall level close to this pixel's (a UV seam sends the read to another part of the atlas)
              if (abs(lWV / lBJ - 1.0) < 0.5 && G3DL(textureLod(map, vMapUv + jJ * sdV, lodVJ).rgb) / lWV < limV
                  && G3DL(textureLod(map, vMapUv + jJ * (sdV + vec2(0.9, 0.0)), lodVJ).rgb) / lWV < limV
                  && G3DL(textureLod(map, vMapUv + jJ * (sdV - vec2(0.9, 0.0)), lodVJ).rgb) / lWV < limV) {
                vec2 bV = vec2(-1.0);
                for (int d = 0; d < 2; d++) {
                  vec2 dvJ = d == 0 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
                  float lo = 0.0, hi = -1.0;
                  for (int i = 1; i <= 6; i++) { float t = float(i) * 0.4; if (G3DL(textureLod(map, vMapUv + jJ * (sdV + dvJ * t), lodVJ).rgb) / lWV >= limV) { hi = t; break; } lo = t; }
                  if (hi > 0.0) { for (int b = 0; b < 3; b++) { float t = 0.5 * (lo + hi); if (G3DL(textureLod(map, vMapUv + jJ * (sdV + dvJ * t), lodVJ).rgb) / lWV >= limV) hi = t; else lo = t; } bV[d] = 0.5 * (lo + hi); }
                }
                float altV = bV.x + bV.y;
                if (bV.x > 0.0 && bV.y > 0.0 && altV >= 0.8 && altV <= 2.8) {
                  varJ = true;
                  float BV = sdV.y - bV.y, TV = sdV.y + bV.x;
                  float dXJ = min(gfV.x - 0.2, 0.8 - gfV.x) * 3.0, fXV = max(gwJ.x * 3.0, 1e-4);
                  float dYJ = min(-(BV + 0.05 + 0.28 * altV), TV - 0.05 - 0.08 * altV);
                  mRJ = smoothstep(-0.5 * fXV, 0.5 * fXV, dXJ) * smoothstep(-0.5 * fYJ, 0.5 * fYJ, dYJ);
                  mRJ *= step(3.0 * fXV, 1.8) * step(3.0 * fYJ, 0.64 * altV - 0.1);
                  idRJ = gcV + baseIdJ + vec2(57.0, 0.0);
                  regraJ = 2.0; falhaJ = 6.0;
                }
              }
            }
            float modoJ = 0.0;
            if (!varJ && lFJ / lBJ < uJanG.y && lFJ / lMJ < 0.92 && vidroF > 0.5) modoJ = 1.0;
            else if (G3DLCLIGA > 0.5 && lFJ / lBJ > G3DLC && lFJ / lMJ > G3DLC2 && satF < 0.12) modoJ = -1.0;
            mascVerJ = modoJ > 0.0 ? 1.0 : modoJ < 0.0 ? 0.5 : 0.0;
            if (modoJ != 0.0) {
              float limM = modoJ > 0.0 ? uJanG.y : G3DLC - 0.04, lWJ = lBJ;
              // 1. from this pixel to the 4 edges of the glass: steps of 40 cm up to 2.4 m, then 3 halvings (~5 cm)
              vec4 bJ = vec4(-1.0);
              for (int d = 0; d < 4; d++) {
                vec2 dvJ = d == 0 ? vec2(0.0, 1.0) : d == 1 ? vec2(0.0, -1.0) : d == 2 ? vec2(1.0, 0.0) : vec2(-1.0, 0.0);
                float lo = 0.0, hi = -1.0;
                for (int i = 1; i <= 6; i++) { float t = float(i) * 0.4; if (G3DIN(dvJ * t) < 0.5) { hi = t; break; } lo = t; }
                if (hi > 0.0) { for (int b = 0; b < 3; b++) { float t = 0.5 * (lo + hi); if (G3DIN(dvJ * t) < 0.5) hi = t; else lo = t; } bJ[d] = 0.5 * (lo + hi); }
                if (d == 1 && (bJ.x < 0.0 || bJ.y < 0.0)) break;
              }
              float altJ = bJ.x + bJ.y, largJ = bJ.z + bJ.w;
              float minA = modoJ > 0.0 ? 0.5 : 0.8, minL = modoJ > 0.0 ? 0.4 : 0.6;
              bool vertJ = bJ.x > 0.0 && bJ.y > 0.0 && altJ >= minA && altJ <= 2.6;
              bool janJ = vertJ && bJ.z > 0.0 && bJ.w > 0.0 && largJ >= minL && largJ <= 3.4;
              bool faixaJ = vertJ && modoJ > 0.0 && bJ.z < 0.0 && bJ.w < 0.0;
              falhaJ = 1.0;
              if (janJ || faixaJ) {
                vec2 cJ = vec2(janJ ? 0.5 * (bJ.z - bJ.w) : 0.0, 0.5 * (bJ.x - bJ.y));
                // the centre snapped to a 20 cm lattice anchored on the face: every test after this runs from that seed, so the pixels of one
                // window (whose first searches differ by a few cm) mostly share the seed and get exactly the same answer
                { float s0J = dot(vB5, e1J), h0J = dot(vB5, e2J); cJ = floor((cJ + vec2(s0J, h0J)) * 5.0 + 0.5) * 0.2 - vec2(s0J, h0J); if (faixaJ) cJ.x = 0.0; }
                falhaJ = 2.0;
                // the wall level again around the box centre (4 taps on a 2.2 m ring)
                vec3 sW = vec3(0.0);
                for (int a = 0; a < 4; a++) { float angJ = float(a) * 1.5708 + 0.7854; sW += textureLod(map, vMapUv + jJ * (cJ + 2.2 * vec2(cos(angJ), sin(angJ))), lodRJ).rgb; }
                lWJ = max(G3DL(sW * 0.25), 0.03);
                if (abs(lWJ / lBJ - 1.0) > 0.5) janJ = faixaJ = false; // the centre is not on this facade (UV seam): no window from here
                // 2. from the centre, each edge must sit within 25 cm of where step 1 put it (glass 25 cm inside, wall 25 cm outside), then 3
                // halvings: every pixel of a clean window ends on the same box (a fixed point); a ragged patch (balcony shadow, foliage,
                // a sign) fails or moves the centre again and is dropped
                vec4 nbJ = vec4(0.0); bool okJ = janJ || faixaJ;
                for (int d = 0; d < 4; d++) {
                  if (!okJ || (faixaJ && d > 1)) break;
                  vec2 dvJ = d == 0 ? vec2(0.0, 1.0) : d == 1 ? vec2(0.0, -1.0) : d == 2 ? vec2(1.0, 0.0) : vec2(-1.0, 0.0);
                  float tolJ = max(0.25, 1.2 * 0.75 * exp2(lodMJ) / max(kJ, 1e-3));
                  float e0 = 0.5 * (d < 2 ? altJ : largJ), lo = max(e0 - tolJ, 0.08), hi = e0 + tolJ;
                  if (G3DIN(cJ + dvJ * lo) < 0.5 || G3DIN(cJ + dvJ * hi) > 0.5) { okJ = false; break; }
                  for (int b = 0; b < 3; b++) { float t = 0.5 * (lo + hi); if (G3DIN(cJ + dvJ * t) < 0.5) hi = t; else lo = t; }
                  nbJ[d] = 0.5 * (lo + hi);
                }
                if (okJ && abs(0.5 * (nbJ.x - nbJ.y)) < 0.15 && (faixaJ || abs(0.5 * (nbJ.z - nbJ.w)) < 0.15)) {
                  falhaJ = 3.0;
                  altJ = nbJ.x + nbJ.y;
                  if (janJ) {
                    largJ = nbJ.z + nbJ.w;
                    float LJ = cJ.x - nbJ.w, RJ = cJ.x + nbJ.z, BJ = cJ.y - nbJ.y, TJ = cJ.y + nbJ.x;
                    // 3. compactness: 3 x 3 taps inside the box, >= 7 inside and a row may not alternate in / out (letters, grilles)
                    float nInJ = 0.0, trJ = 0.0;
                    for (int a = 0; a < 3; a++) {
                      float antJ = -1.0;
                      for (int b = 0; b < 3; b++) {
                        float inJ = G3DIN(vec2(mix(LJ, RJ, (float(b) + 0.5) / 3.0), mix(BJ, TJ, (float(a) + 0.5) / 3.0)));
                        nInJ += inJ; if (antJ >= 0.0 && inJ != antJ) trJ += 1.0; antJ = inJ;
                      }
                    }
                    // 4. straight edges: glass just inside each edge and wall outside it, at 1/4 and 3/4 of its length
                    float maJ = 99.0;
                    if (nInJ >= 7.0 && trJ <= 2.0) {
                      maJ = 0.0; falhaJ = 4.0;
                      // offsets clear of the blur of the read (~0.75 texel of the blurred level), at most 30 % of the window
                      float bluJ = 0.75 * exp2(lodMJ) / max(kJ, 1e-3);
                      float oXJ = min(max(0.1, bluJ), 0.3 * largJ), oYJ = min(max(0.1, bluJ), 0.3 * altJ);
                      // outside: wall for at least 30 cm past every edge (sign letters and grilles sit closer to each other than that)
                      float pXJ = max(0.3, bluJ), pYJ = max(0.3, bluJ);
                      for (int a = 0; a < 2; a++) {
                        float uX = mix(LJ, RJ, 0.25 + 0.5 * float(a)), uY = mix(BJ, TJ, 0.25 + 0.5 * float(a));
                        maJ += 1.0 - G3DIN(vec2(uX, TJ - oYJ)) + G3DIN(vec2(uX, TJ + pYJ));
                        maJ += 1.0 - G3DIN(vec2(uX, BJ + oYJ)) + G3DIN(vec2(uX, BJ - pYJ));
                        maJ += 1.0 - G3DIN(vec2(LJ + oXJ, uY)) + G3DIN(vec2(LJ - pXJ, uY));
                        maJ += 1.0 - G3DIN(vec2(RJ - oXJ, uY)) + G3DIN(vec2(RJ + pXJ, uY));
                      }
                    }
                    if (maJ <= G3DMA) {
                      // edges snapped to a 5 cm lattice anchored on the face (pixels whose searches differ by a few cm draw the same box), then
                      // the lit rectangle = the box inset by sill / lintel / jamb margins, antialiased over the pixel footprint
                      float s0J = dot(vB5, e1J), h0J = dot(vB5, e2J);
                      vec4 xyJ = floor(vec4(s0J + LJ, s0J + RJ, h0J + BJ, h0J + TJ) * 20.0 + 0.5) * 0.05 - vec4(s0J, s0J, h0J, h0J);
                      float iXJ = 0.05 + 0.05 * largJ, iYJ = 0.05 + 0.06 * altJ;
                      float dXJ = min(-(xyJ.x + iXJ), xyJ.y - iXJ), dYJ = min(-(xyJ.z + iYJ), xyJ.w - iYJ);
                      mRJ = smoothstep(-0.5 * fXJ, 0.5 * fXJ, dXJ) * smoothstep(-0.5 * fYJ, 0.5 * fYJ, dYJ);
                      mRJ *= step(3.0 * fXJ, xyJ.y - xyJ.x - 2.0 * iXJ) * step(3.0 * fYJ, xyJ.w - xyJ.z - 2.0 * iYJ); // >= 3 px on screen
                      vec3 pCJ = vB5 + e1J * (0.5 * (xyJ.x + xyJ.y)) + e2J * (0.5 * (xyJ.z + xyJ.w));
                      idRJ = vec2(floor(dot(pCJ.xz, tgJ) / 3.0), floor(pCJ.y / 2.95)) + baseIdJ;
                      regraJ = 1.0; falhaJ = 5.0;
                    }
                  } else {
                    // a dark band running > 2.4 m both ways = a balcony shadow (or a ribbon window), not a window: light the window behind
                    // the balcony as a clean bay rectangle of the grid inside the band height (the parapet at the bottom stays dark)
                    float BJ = cJ.y - nbJ.y, TJ = cJ.y + nbJ.x;
                    float h0J = dot(vB5, e2J);
                    BJ = floor((h0J + BJ) * 20.0 + 0.5) * 0.05 - h0J; TJ = floor((h0J + TJ) * 20.0 + 0.5) * 0.05 - h0J;
                    float sEJ = dot(vB5.xz, e1J.xz) / 3.0, fxJ = fract(sEJ);
                    float dXJ = min(fxJ - 0.2, 0.8 - fxJ) * 3.0;
                    float dYJ = min(-(BJ + 0.05 + 0.28 * altJ), TJ - 0.05 - 0.08 * altJ);
                    mRJ = smoothstep(-0.5 * fXJ, 0.5 * fXJ, dXJ) * smoothstep(-0.5 * fYJ, 0.5 * fYJ, dYJ);
                    mRJ *= step(3.0 * fXJ, 1.8) * step(3.0 * fYJ, 0.64 * altJ - 0.1);
                    idRJ = vec2(floor(sEJ) + 37.0, floor((vB5.y + 0.5 * (BJ + TJ)) / 2.95)) + baseIdJ;
                    regraJ = 2.0; falhaJ = 5.0;
                  }
                }
              }
            }
          } else {
            // FAR (a window is a few pixels): one window rectangle per floor x bay cell of the grid, lit only where the photo shows glass at
            // that cell's window; the wall level is read around the cell, so the whole cell decides together
            vec2 gcJ = floor(gqJ), gfJ = fract(gqJ);
            vec2 dCJ = vec2((0.5 - gfJ.x) * 3.0 * sgJ, (0.55 - gfJ.y) * 2.95);
            vec2 uvCJ = vMapUv + jJ * dCJ;
            vec3 sW = vec3(0.0);
            for (int a = 0; a < 4; a++) { float angJ = float(a) * 1.5708 + 0.7854; sW += textureLod(map, uvCJ + (jJ[0] * cos(angJ) + jJ[1] * sin(angJ)) * 2.0, lodRJ).rgb; }
            float lWF = max(G3DL(sW * 0.25), 0.03);
            vec3 cCJ = textureLod(map, uvCJ, max(log2(max(kJ * 0.7, 1e-4)), lodNJ)).rgb;
            float mxC = sqrt(max(cCJ.r, max(cCJ.g, cCJ.b))), mnC = sqrt(min(cCJ.r, min(cCJ.g, cCJ.b))), satC = (mxC - mnC) / (mxC + 0.15);
            float vidroC = max(1.0 - smoothstep(0.20, 0.34, satC), step(cCJ.r * 1.03, cCJ.b) * (1.0 - smoothstep(0.40, 0.55, satC)));
            mascVerJ = step(G3DL(cCJ) / lWF, uJanG.y + 0.06) * step(0.5, vidroC);
            if (mascVerJ > 0.5) {
              float jgJ = smoothstep(0.22 - gwJ.x, 0.22 + gwJ.x, gfJ.x) * (1.0 - smoothstep(0.78 - gwJ.x, 0.78 + gwJ.x, gfJ.x))
                        * smoothstep(0.30 - gwJ.y, 0.30 + gwJ.y, gfJ.y) * (1.0 - smoothstep(0.80 - gwJ.y, 0.80 + gwJ.y, gfJ.y));
              mRJ = mix(jgJ, 0.28, smoothstep(0.25, 0.5, max(gwJ.x, gwJ.y)));
              idRJ = gcJ + baseIdJ + vec2(0.0, 203.0);
              regraJ = 3.0;
            }
          }
          if (mRJ > 0.001) {
            float ligaJ = uJanG.w > 3.5 ? 1.0 : step(g3dH21(idRJ), occJ); // view 4 = every detected window lit (tests)
            float cortJ = step(g3dH21(idRJ + 5.7), 0.3);
            vec3 corJ = mix(vec3(1.0, 0.64, 0.36), vec3(1.0, 0.82, 0.62), g3dH21(idRJ + 7.3)) * mix(vec3(1.0), vec3(1.0, 0.88, 0.72), cortJ);
            float fJ = (0.55 + 0.45 * g3dH21(idRJ + 3.1)) * mix(1.0, 0.55, cortJ);
            emJ = corJ * fJ * mRJ * ligaJ;
            covJ = mRJ * ligaJ;
            fotoLigaJ = covJ;
          }
          if (pobreJ > 0.001) {
            vec2 gfJ = fract(gqJ), gcJ = floor(gqJ);
            float jgJ = smoothstep(0.22 - gwJ.x, 0.22 + gwJ.x, gfJ.x) * (1.0 - smoothstep(0.78 - gwJ.x, 0.78 + gwJ.x, gfJ.x))
                      * smoothstep(0.30 - gwJ.y, 0.30 + gwJ.y, gfJ.y) * (1.0 - smoothstep(0.80 - gwJ.y, 0.80 + gwJ.y, gfJ.y));
            jgJ = mix(jgJ, 0.28, smoothstep(0.25, 0.5, max(gwJ.x, gwJ.y)));
            vec2 idG = gcJ + baseIdJ + vec2(0.0, 101.0);
            float ligaG = step(g3dH21(idG), occJ) * step(1.0, gcJ.y);
            float cortG = step(g3dH21(idG + 5.7), 0.3);
            vec3 corG = mix(vec3(1.0, 0.64, 0.36), vec3(1.0, 0.82, 0.62), g3dH21(idG + 7.3)) * mix(vec3(1.0), vec3(1.0, 0.88, 0.72), cortG);
            float fG = (0.55 + 0.45 * g3dH21(idG + 3.1)) * mix(1.0, 0.55, cortG);
            emJ = mix(emJ, corG * fG * jgJ * ligaG, pobreJ);
            covJ = mix(covJ, jgJ * ligaG, pobreJ);
          }
        }
      }
      covJ *= geoJ; emJ *= geoJ;
      if (covJ > 0.0) outgoingLight = mix(outgoingLight, 0.55 * uJanG.x * emJ / covJ, uNoiteG * covJ);
      if (uJanG.w > 0.5) {
        // test views: 1 = which pixels start a window test (white dark glass, grey light glass, far: the cell test); 2 = contrast / texels;
        // 3 = which rule lit it (orange photo window, magenta balcony band, yellow far cell, cyan blur grid)
        // 5 = where the near test stopped (red step 1 size, yellow step 2 fixed point, blue compactness, magenta straight edges, green lit rectangle)
        if (uJanG.w > 4.5) outgoingLight = outgoingLight * 0.2 + (falhaJ == 1.0 ? vec3(1.0, 0.0, 0.0) : falhaJ == 2.0 ? vec3(1.0, 1.0, 0.0) : falhaJ == 3.0 ? vec3(0.0, 0.3, 1.0) : falhaJ == 4.0 ? vec3(1.0, 0.0, 1.0) : falhaJ == 5.0 ? vec3(0.0, 1.0, 0.0) : falhaJ == 6.0 ? vec3(0.0, 1.0, 1.0) : vec3(0.0)) * geoJ;
        else
        outgoingLight = uJanG.w < 1.5 ? vec3(mascVerJ * geoJ * (1.0 - verdeJ)) : uJanG.w < 2.5 ? vec3(clamp(contJ * 2.0, 0.0, 1.0), clamp(kJ / 6.0, 0.0, 1.0), pobreJ) * geoJ
          : outgoingLight * (uJanG.w > 3.5 ? 0.15 : 0.4) + (regraJ == 1.0 ? vec3(1.0, 0.5, 0.0) : regraJ == 2.0 ? vec3(1.0, 0.0, 1.0) : vec3(1.0, 0.9, 0.0)) * fotoLigaJ * (1.0 - pobreJ) * geoJ + vec3(0.0, 0.6, 1.0) * covJ * pobreJ;
      }
    }
#undef G3DRAS0
#undef G3DKMIN
#undef G3DPERTO
#undef G3DIN
#undef G3DMA
#undef G3DLCLIGA
#undef G3DLC2
#undef G3DLC
#undef G3DL
#endif

`;
const LUZ_GLSL = `
  {
    vec3 cB = outgoingLight;
    // night: the photo's daylight colour does not survive the dark (red facades stayed vivid orange); keep a third of the chroma
    cB = mix(cB, vec3(dot(cB, vec3(0.2126, 0.7152, 0.0722))), 0.66 * uNoiteG);
    outgoingLight = g3dGrade(cB * uLuz, uGrade); // C7 21/10: day grade (identity at night and in the window photo shots)
    if (uNoiteG > 0.001 && uTerrExt > 0.0${typeof location !== "undefined" && /[?&]g3dlz=0/.test(location.search) ? " && false" : ""}) { // ?g3dlz=0: street-light pools off (tests)
      vec2 rq = (vB5.xz + uTerrExt) / (2.0 * uTerrExt);
      if (all(greaterThan(rq, vec2(0.0))) && all(lessThan(rq, vec2(1.0)))) {
        vec3 lz = texture2D(uTerr, rq).rgb;
        float hrua = vB5.y - (lz.b * 60.0 - 20.0);
        outgoingLight += uNoiteG * (lz.r * vec3(1.0, 0.56, 0.22) + lz.g * vec3(1.0, 0.82, 0.6)) * cB * 1.6 * (1.0 - smoothstep(1.0, 10.0, hrua));
      }
    }
    // Redesign 14/11 (correcao-3d): the old grid windows below stay off. They were cut from world-space grids on photogrammetry
    // that is not planar (balconies, wobble), so close up they floated off the facades as crooked stickers (review of zoom/03).
    // The city's lit windows now come from the tile photo itself (JAN_GLSL, after this block).
    // ?g3djan=1 (tests only) brings the old windows back for comparison; ?g3djan=0 = no windows at all.
    if (uNoiteG > 0.001 && ${typeof location !== "undefined" && /[?&]g3djan=1/.test(location.search) ? "true" : "false"}) {
      vec3 nB = normalize(cross(dFdx(vB5), dFdy(vB5)));
      bool verde = cB.g > cB.r * 1.08 && cB.g > cB.b * 1.04;
      float hLocJ = vB5.y;
      if (uTerrExt > 0.0) { vec2 rqJ = (vB5.xz + uTerrExt) / (2.0 * uTerrExt); if (all(greaterThan(rqJ, vec2(0.0))) && all(lessThan(rqJ, vec2(1.0)))) hLocJ = vB5.y - (texture2D(uTerr, rqJ).b * 60.0 - 20.0); }
      bool altoJ = true;
      if (uMapaR.z > 0.0) {
        vec2 uvJ = vec2((vB5.x - uMapaR.x) * uMapaR.z, 1.0 - (vB5.z - uMapaR.y) * uMapaR.z);
        if (all(greaterThan(uvJ, vec2(0.0))) && all(lessThan(uvJ, vec2(1.0)))) {
          vec2 eJ = vec2(2.5 * uMapaR.z, 0.0); float topoJ = -1.0; vec4 cJ;
          cJ = texture2D(uMapaP, uvJ); if (cJ.a > 0.5) topoJ = max(topoJ, cJ.w - 1.0);
          cJ = texture2D(uMapaP, uvJ + eJ.xy); if (cJ.a > 0.5) topoJ = max(topoJ, cJ.w - 1.0);
          cJ = texture2D(uMapaP, uvJ - eJ.xy); if (cJ.a > 0.5) topoJ = max(topoJ, cJ.w - 1.0);
          cJ = texture2D(uMapaP, uvJ + eJ.yx); if (cJ.a > 0.5) topoJ = max(topoJ, cJ.w - 1.0);
          cJ = texture2D(uMapaP, uvJ - eJ.yx); if (cJ.a > 0.5) topoJ = max(topoJ, cJ.w - 1.0);
          altoJ = topoJ > 12.0 && vB5.y < topoJ - 1.5;
        }
      }
      float janT = -1.0; vec2 celT = vec2(0.0);
      float faceMap = 0.0; // JANELAS-NOITE: this face has an authored map (grid or balcony band); else the far-city rule below applies
      float mapaOk = 0.0, mapaU = 0.0, mapaH = 0.0, mapaRow = 0.0; // JANELAS-NOITE: wall entry point of the camera ray
      float uT = 0.0, hT = 0.0, uST = 0.0, bayT = 3.1, hbT = 0.0; vec2 clT = vec2(0.0); float boxT = 0.0, faceT = 0.0; vec2 nFJ = vec2(1.0, 0.0); // JANELAS-COMBINADAS
      if (uJanN > 0.5 && uPertoJ < 0.5) {
        vec3 camN = (uParaB5 * vec4(cameraPosition, 1.0)).xyz;
        for (int i = 0; i < 32; i++) {
          if (float(i) >= uJanN) break;
          vec4 a = uJanB[2 * i], b = uJanB[2 * i + 1];
          vec2 e1 = b.xy, e2 = vec2(-b.y, b.x), dq = vB5.xz - a.xy, q = vec2(dot(dq, e1), dot(dq, e2));
          if (abs(q.x) > a.z + 4.0 || abs(q.y) > a.w + 4.0 || vB5.y < b.z - 1.0 || vB5.y > b.w + 2.0) continue;
          janT = 0.0; // a footprint building: its windows come only from its wall planes
          if (b.w - b.z < 12.0) break; // low block (1-3 storeys, often under trees): no lit window (cells there were cut into flecks)
          vec2 dc = camN.xz - a.xy, qc = vec2(dot(dc, e1), dot(dc, e2));
          vec3 o = vec3(qc.x, camN.y, qc.y), D = vec3(q.x - qc.x, vB5.y - camN.y, q.y - qc.y);
          vec3 iD = 1.0 / (D + sign(D) * 1e-5 + step(abs(D), vec3(0.0)) * 1e-5);
          vec3 t1 = (vec3(-a.z, b.z, -a.w) - o) * iD, t2 = (vec3(a.z, b.w, a.w) - o) * iD;
          vec3 tn = min(t1, t2), tf = max(t1, t2);
          float tE = max(max(tn.x, tn.y), tn.z), tS = min(min(tf.x, tf.y), tf.z);
          if (!(tE > tS || tE <= 0.0 || tn.y >= max(tn.x, tn.z)) && abs(nB.y) < 0.75 && abs(dot(normalize(nB.xz + 1e-6), tn.x >= tn.z ? e1 : e2)) > 0.35) { bool fxM = tn.x >= tn.z; vec3 PM = o + tE * D; mapaOk = 1.0; mapaU = fxM ? PM.z : PM.x; mapaH = PM.y;
            mapaRow = float(i) * 4.0 + (fxM ? (PM.x > 0.0 ? 0.0 : 1.0) : (PM.z > 0.0 ? 2.0 : 3.0)); }
          if (tE > tS || tE <= 0.0 || tn.y >= max(tn.x, tn.z) || abs(nB.y) > 0.6) break; // missed the box, entered by the roof, or an up-facing fragment
          bool fx = tn.x >= tn.z;
          if ((fx ? abs(abs(q.x) - a.z) : abs(abs(q.y) - a.w)) > 3.0) break; // the fragment is not on that wall (lower houses inside a block rectangle made flecks)
          vec3 P = o + tE * D;
          float ao = fx ? a.w : a.z, u = fx ? P.z : P.x;
          float nb = max(1.0, floor(2.0 * ao / 3.1)), bay = 2.0 * ao / nb;
          vec2 cc = vec2((u + ao) / bay, (P.y - b.z) / 2.85), fr = fract(cc), cl = floor(cc);
          float dentro = step(0.6, cl.x * bay) * step(0.6, 2.0 * ao - (cl.x + 1.0) * bay) * step(1.0, cl.y) * step(b.z + (cl.y + 1.0) * 2.85, b.w - 1.0); // whole cells only (a cell cut by the roof line or a corner made slivers)
          janT = dentro; uT = u; hT = P.y; uST = -ao + cl.x * bay; bayT = bay; hbT = b.z + cl.y * 2.85; clT = cl; boxT = float(i);
          faceT = fx ? (P.x > 0.0 ? 0.0 : 1.0) : (P.z > 0.0 ? 2.0 : 3.0); nFJ = fx ? e1 : e2;
          celT = cl + vec2(float(i) * 37.0 + (fx ? 0.0 : 17.0) + ((fx ? P.x : P.z) > 0.0 ? 5.0 : 0.0), 0.0);
          break;
        }
      }
      float fwU = 1.5 * fwidth(uT), fwH = 1.5 * fwidth(hT);
      if (janT >= 0.0) {
        if (mapaOk > 0.5) {
          int rowM = int(mapaRow); float uT = mapaU, hT = mapaH;
          vec4 pA = texelFetch(uJanMap, ivec2(0, rowM), 0), pB = texelFetch(uJanMap, ivec2(1, rowM), 0);
          vec4 sA = texelFetch(uJanMap, ivec2(80, rowM), 0), sB = texelFetch(uJanMap, ivec2(81, rowM), 0);
          faceMap = max(step(0.5, pA.z) * step(0.5, pB.z), step(0.5, sB.w));
          if (sB.w > 0.5 && uNoiteG > 0.001 && uT > sA.x && uT < sA.y) {
            float rS = floor((hT - sA.z) / sA.w + 0.5);
            if (rS >= 0.0 && rS < sB.x) {
              float lhS = hT - (sA.z + rS * sA.w), uu = (uT - sA.x) / sB.z, un = floor(uu), fu = fract(uu);
              vec2 aaS = max(vec2(fwidth(uT), fwidth(hT)), vec2(1e-3));
              float banda = smoothstep(-aaS.y * 1.5, aaS.y * 1.5, 0.5 * sB.y - abs(lhS)) * smoothstep(0.0, 0.08 + aaS.x / sB.z, min(fu, 1.0 - fu));
              vec2 idS = vec2(un, rS) + vec2(float(rowM) * 53.0, 7.0);
              float hr2 = uJanHora / 60.0; hr2 = hr2 < 12.0 ? hr2 + 24.0 : hr2;
              float occS = hr2 < 19.0 ? mix(0.30, 0.45, clamp((hr2 - 17.0) / 2.0, 0.0, 1.0)) : hr2 < 21.0 ? mix(0.45, 0.38, (hr2 - 19.0) / 2.0) : hr2 < 23.0 ? mix(0.38, 0.22, (hr2 - 21.0) / 2.0) : hr2 < 26.0 ? mix(0.22, 0.08, (hr2 - 23.0) / 3.0) : 0.08;
              float ligaS = step(g3dH21(idS), occS);
              float cortS = 0.55 + 0.45 * smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(6.2832 * (fu * (1.5 + g3dH21(idS + 2.0)) + g3dH21(idS + 5.0))));
              vec3 corS = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.78, 0.55), g3dH21(idS + 9.0)) * (0.5 + 0.4 * g3dH21(idS + 3.0));
              float vS = clamp(lhS / sB.y + 0.5, 0.0, 1.0);
              outgoingLight = mix(outgoingLight, corS * cortS * mix(0.75, 1.05, vS), uNoiteG * ligaS * banda);
            }
          }
          if (pA.z > 0.5 && pB.z > 0.5 && uNoiteG > 0.001) {
            int nC = int(pA.z);
            float c0 = texelFetch(uJanMap, ivec2(2, rowM), 0).x, cN = texelFetch(uJanMap, ivec2(2 + (nC - 1) / 4, rowM), 0)[(nC - 1) - ((nC - 1) / 4) * 4];
            float pas = nC > 1 ? (cN - c0) / float(nC - 1) : 3.0;
            int kE = int(clamp(floor((uT - c0) / max(pas, 0.5) + 0.5), 0.0, float(nC - 1)));
            float cx = -1.0, cU = 0.0, dB = 1e9;
            for (int q = -2; q <= 2; q++) { int k = kE + q; if (k < 0 || k >= nC) continue; float c = texelFetch(uJanMap, ivec2(2 + k / 4, rowM), 0)[k - (k / 4) * 4]; if (abs(uT - c) < dB) { dB = abs(uT - c); cx = float(k); cU = c; } }
            float cy = floor((hT - pB.x) / pB.y + 0.5);
            if (cx >= 0.0 && cy >= 0.0 && cy < pB.z && cy < 62.0) {
              vec4 mk = texelFetch(uJanMap, ivec2(18 + int(cy), rowM), 0);
              float canal = floor(cx / 24.0), bit = cx - canal * 24.0;
              float v = canal < 0.5 ? mk.x : canal < 1.5 ? mk.y : canal < 2.5 ? mk.z : mk.w;
              float tem = mod(floor(v / exp2(bit)), 2.0);
              float lu = uT - cU, lh = hT - (pB.x + cy * pB.y), hw = 0.5 * pA.w, hh = 0.5 * pB.w;
              vec2 aa = max(vec2(fwidth(uT), fwidth(hT)), vec2(1e-3));
              float fora = smoothstep(-aa.x, aa.x, hw - abs(lu)) * smoothstep(-aa.y, aa.y, hh - abs(lh)); // window opening
              float fr = 0.07; // frame width (m)
              float vidro = smoothstep(-aa.x, aa.x, hw - fr - abs(lu)) * smoothstep(-aa.y, aa.y, hh - fr - abs(lh));
              vec2 idJ = vec2(cx, cy) + vec2(rowM * 131, rowM * 17);
              float hA = g3dH21(idJ), hB = g3dH21(idJ + 7.3), hC = g3dH21(idJ + 19.1);
              float mul = step(1.25, pA.w) * (1.0 - smoothstep(0.02, 0.02 + aa.x, abs(lu - (hB - 0.5) * 0.25 * pA.w))); // a mullion on wide windows
              float hr = uJanHora / 60.0; hr = hr < 12.0 ? hr + 24.0 : hr;
              float occ = hr < 19.0 ? mix(0.4, 0.62, clamp((hr - 17.0) / 2.0, 0.0, 1.0)) : hr < 21.0 ? mix(0.62, 0.58, (hr - 19.0) / 2.0) : hr < 23.0 ? mix(0.58, 0.36, (hr - 21.0) / 2.0) : hr < 26.0 ? mix(0.36, 0.12, (hr - 23.0) / 3.0) : 0.12; // of the eligible cells (27/10 Meta: ~30-40 % of the real window cells at 21 h)
              float liga = tem * step(hA, occ${typeof location !== "undefined" && /[?&]jantodas=1/.test(location.search) ? " * 0.0 + 1.0" : ""});
              vec3 corW = hB < 0.35 ? mix(vec3(1.0, 0.58, 0.26), vec3(1.0, 0.68, 0.36), hC) : hB < 0.65 ? vec3(1.0, 0.72, 0.42) : hB < 0.82 ? mix(vec3(0.98, 0.84, 0.58), vec3(0.98, 0.9, 0.7), hC) : hB < 0.92 ? vec3(0.95, 0.9, 0.82) : mix(vec3(0.78, 0.86, 1.0), vec3(0.86, 0.92, 1.0), hC);
              float hF = g3dH21(idJ + 3.7), forcaW = 0.4 + 0.8 * pow(hF, 1.3); forcaW *= hF > 0.95 ? 1.4 : 1.0;
              float yv = clamp(lh / max(2.0 * hh, 1e-3) + 0.5, 0.0, 1.0); // 0 bottom .. 1 top
              float hG = g3dH21(idJ + 11.0);
              float grad = hG < 0.34 ? mix(1.05, 0.45, yv) : hG < 0.5 ? mix(0.5, 1.05, yv) : mix(0.88, 1.0, yv); // curtain lit from below / from above; mild ceiling light
              float temCort = step(g3dH21(idJ + 23.0), 0.2), ladoC = g3dH21(idJ + 29.0) < 0.5 ? -1.0 : 1.0, fracC = 0.3 + 0.4 * g3dH21(idJ + 31.0);
              float cort = temCort * smoothstep(-aa.x * 1.6, aa.x * 1.6, ladoC * lu - hw * (1.0 - 2.0 * fracC));
              vec3 luzW = corW * forcaW * grad * (1.0 - 0.6 * mul) * mix(1.0, 0.55, cort);
              float vidroM = smoothstep(-aa.x * 1.6, aa.x * 1.6, hw - fr - abs(lu)) * smoothstep(-aa.y * 1.6, aa.y * 1.6, hh - fr - abs(lh)); // softer edge
              float dF = length(max(vec2(abs(lu) - hw, abs(lh) - hh), vec2(0.0))), halo = (1.0 - fora) * exp(-dF / 0.2) * step(dF, 0.6);
              float ver = ${typeof location !== "undefined" && /[?&]jangrade=1/.test(location.search) ? "1.0" : "0.0"}; // ?jangrade=1 (tests): every grid cell outlined, green = may light, red = excluded
              outgoingLight = mix(outgoingLight, outgoingLight * 0.7, uNoiteG * tem * (fora - vidro)); // frame: darker than the wall
              outgoingLight = mix(outgoingLight, luzW, uNoiteG * liga * vidroM);
              outgoingLight += uNoiteG * liga * halo * corW * forcaW * 0.12;
              outgoingLight = mix(outgoingLight, mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), tem), ver * (fora - vidro));
            }
          }
        }
      }
      if ((janT < 0.0 || faceMap < 0.5) && !verde && altoJ && abs(nB.y) < 0.3 && hLocJ > 9.0 && vB5.y > 3.5) { // 9 m (3rd floor up): the walls/parapets of the 1-2 storey houses below (prints) got shards
        vec2 tgv = normalize(vec2(-nB.z, nB.x) + 1e-5); float lado = floor(nB.x * 3.0) * 17.0 + floor(nB.z * 3.0) * 5.0; float alin = 1.0, temMapa = 0.0;
        if (uAngExt > 0.0) {
          vec2 ru = (vB5.xz + uAngExt) / (2.0 * uAngExt);
          vec3 an = texture2D(uAng, ru).rgb;
          if (an.b > 0.35 && all(greaterThan(ru, vec2(0.0))) && all(lessThan(ru, vec2(1.0)))) {
            float t = atan(an.g * 2.0 - 1.0, an.r * 2.0 - 1.0) * 0.25;
            vec2 e1 = vec2(cos(t), sin(t)), e2 = vec2(-e1.y, e1.x);
            float d1 = dot(nB.xz, e1), d2 = dot(nB.xz, e2);
            if (abs(d1) > abs(d2)) { tgv = e2; lado = sign(d1) * 17.0; } else { tgv = e1; lado = 40.0 + sign(d2) * 17.0; } temMapa = 1.0; alin = smoothstep(0.95, 0.985, max(abs(d1), abs(d2)) / max(length(nB.xz), 1e-4)); /* JANELAS-GIGANTES 26/10: was 0.88..0.95 (up to 28 deg off: parallelograms) */ // triangles > ~30 deg off the facade (balcony zig-zag) get no window: they only made shards
          }
        }
        float sF = dot(vB5.xz, tgv);
        vec2 cel = vec2(floor(sF / 3.1), floor(vB5.y / 2.85));
        vec2 f = vec2(fract(sF / 3.1), fract(vB5.y / 2.85));
        float jan = smoothstep(0.24, 0.28, f.x) * (1.0 - smoothstep(0.72, 0.76, f.x)) * smoothstep(0.34, 0.38, f.y) * (1.0 - smoothstep(0.84, 0.88, f.y)); // JANELAS-GIGANTES 26/10: 1.49 x 1.43 m (was 1.74 m wide)
        float id = g3dH21(cel + lado + floor(vB5.xz / 40.0) * 3.1);
        jan *= mix(1.0, alin, temMapa) * (uAngExt > 0.0 ? temMapa : 1.0); // RODADA 26/10: inside our facade map only (off-map triangles made loose patches)${typeof location !== "undefined" && /[?&]gangdbg=1/.test(location.search) ? " outgoingLight = vec3(temMapa, alin, jan) * 0.6; cB = vec3(0.0);" : ""} // ?gangdbg=1: R = facade map here, G = triangle on the facade axis, B = window
        float gxJ = length(dFdx(vB5)), gyJ = length(dFdy(vB5));
        jan *= 1.0 - smoothstep(2.5, 4.0, max(gxJ, gyJ) / max(min(gxJ, gyJ), 1e-4));
        vec3 camJ = (uParaB5 * vec4(cameraPosition, 1.0)).xyz;
        jan *= smoothstep(0.30, 0.45, abs(dot(nB, normalize(camJ - vB5))));
        jan *= 1.0 - smoothstep(0.08, 0.16, abs(nB.y));
        jan *= 1.0 - smoothstep(0.05, 0.15, length(fwidth(nB)));
        float dCamJ = length(camJ - vB5);
        jan *= uPertoJ > 0.5 ? smoothstep(45.0, 90.0, dCamJ) : smoothstep(${typeof location !== "undefined" && /[?&]janperto=\d+,\d+/.test(location.search) ? location.search.match(/[?&]janperto=(\d+),(\d+)/).slice(1, 3).map((x) => x + ".0").join(", ") : "150.0, 190.0"}, dCamJ); // ?janperto=A,B (tests): other fade distances in metres${typeof location !== "undefined" && /[?&]jandist=1/.test(location.search) ? " { float dJ = length(camJ - vB5); outgoingLight = cB * 0.35 + jan * (dJ < 40.0 ? vec3(1.0, 0.0, 0.0) : dJ < 60.0 ? vec3(1.0, 0.5, 0.0) : dJ < 80.0 ? vec3(1.0, 1.0, 0.0) : dJ < 110.0 ? vec3(0.0, 1.0, 0.0) : dJ < 150.0 ? vec3(0.0, 1.0, 1.0) : vec3(0.3, 0.3, 1.0)); cB = vec3(0.0); jan = 0.0; }" : ""} // ?jandist=1 (tests): every window cell that passes the gates, coloured by distance to the camera: red < 40 m, orange < 60, yellow < 80, green < 110, cyan < 150, blue beyond
        float acesa = step(id, uFracG) * jan;
        float lum = dot(cB, vec3(0.2126, 0.7152, 0.0722));
        float vidro = 1.0 - smoothstep(0.18, 0.5, lum);
        vec3 quente = mix(vec3(1.0, 0.72, 0.42), vec3(0.95, 0.9, 0.82), step(0.82, g3dH21(cel + 7.0)));
        float forca = 0.32 + 0.68 * pow(g3dH21(cel + 3.0), 1.4);
        outgoingLight += uNoiteG * acesa * mix(0.5, 1.0, vidro) * quente * forca * 0.95;
      }
    }
${JAN_GLSL}
  }`;
const FANT_GLSL = `
uniform sampler2D uMapaP; uniform vec4 uMapaR; uniform vec3 uCamB5; uniform vec3 uAlvoB5; uniform sampler2D uTerr; uniform float uTerrExt;
bool g3dSome(vec4 c) {
  if (c.a < 0.5) return false;
  vec2 a = uCamB5.xz, b = uAlvoB5.xz, ab = b - a;
  float t = clamp(dot(c.xy - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
  float d = length(c.xy - (a + ab * t));
  float hLinha = mix(uCamB5.y, uAlvoB5.y, t), hTopo = c.w - 1.0;
  bool entre = t > 0.05 && t < 0.93 && d < c.z * 0.8 + 14.0 && length(c.xy - b) > 20.0 && hTopo > hLinha - 4.0; // 08/10: +14 m = the tower's half width (edges were left covered)
  bool naCamera = length(c.xy - a) < c.z * 0.8 + 2.0 && uCamB5.y < hTopo + 8.0; // 08/10: only when the camera is at the building's height, not flying over its roof (houses below an aerial camera vanished)
  return entre || naCamera;
}
bool g3dFantasma(vec3 p) {
  if (uMapaR.w < 0.5) return false;
  if (uRet.x < uRet.z && gl_FragCoord.x > uRet.x && gl_FragCoord.x < uRet.z && gl_FragCoord.y > uRet.y && gl_FragCoord.y < uRet.w && vProf < uProf) {
    float ch = 3.8;
    if (uTerrExt > 0.0) { vec2 rq0 = (p.xz + uTerrExt) / (2.0 * uTerrExt); if (all(greaterThan(rq0, vec2(0.0))) && all(lessThan(rq0, vec2(1.0)))) ch = texture2D(uTerr, rq0).b * 60.0 - 20.0; }
    if (p.y > ch + 6.0) return true; // 08/10 (Victor: walls of neighbours still in front of the tower)
  }
  float chao = 3.8;
  if (uTerrExt > 0.0) { vec2 rq = (p.xz + uTerrExt) / (2.0 * uTerrExt); if (all(greaterThan(rq, vec2(0.0))) && all(lessThan(rq, vec2(1.0)))) chao = texture2D(uTerr, rq).b * 60.0 - 20.0; }
  if (p.y < chao + 1.2) return false;
  vec2 uv = vec2((p.x - uMapaR.x) * uMapaR.z, 1.0 - (p.z - uMapaR.y) * uMapaR.z), e = vec2(2.5 * uMapaR.z, 0.0); // map camera up = -z: v 0 at z max
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return false;
  return g3dSome(texture2D(uMapaP, uv)) || g3dSome(texture2D(uMapaP, uv + e.xy)) || g3dSome(texture2D(uMapaP, uv - e.xy))
      || g3dSome(texture2D(uMapaP, uv + e.yx)) || g3dSome(texture2D(uMapaP, uv - e.yx));
}
`;
const GRADE_G3D = { expo: 0.85, contraste: 1.3, sat: 1.2, pivo: 0.18, joelho: 0.6 };
const GRADE_DESL = typeof location !== "undefined" && /[?&]g3dgrade=0/.test(location.search);
function gradeGoogle(el) {
  const e = Number.isFinite(el) ? el : -20, w = GRADE_DESL ? 0 : smooth(-2, 10, e), G = GRADE_G3D;
  const m = (v) => +(1 + (v - 1) * w).toFixed(4);
  return { w: +w.toFixed(4), expo: m(G.expo), contraste: m(G.contraste), sat: m(G.sat), pivo: G.pivo, joelho: G.joelho };
}
const QS8 = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams(""), Q8 = [QS8.get("g3daniso"), QS8.get("g3dmsaa"), QS8.get("g3dnitidez"), QS8.get("g3derrk"), QS8.get("g3dplanos"), QS8.get("g3dplanosr"), QS8.get("g3dplanosdbg")];
const C8 = { aniso: Q8[0] === "0" ? 1 : 16, msaa: Q8[1] === "0" ? 0 : 4, nitidez: Q8[2] == null ? 0.6 : +Q8[2] || 0, erroK: +Q8[3] || 1, planos: Q8[4] === "1" ? 1 : 0, planosR: +Q8[5] || 100, planosPx: 14, planosDbg: Q8[6] === "1" ? 1 : 0 };
const DESPRE = { value: C8.msaa ? 1 : 0 };
const NIT_GLSL = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  if (uNitG > 0.0) {
    vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
    vec3 c0 = sqrt(max(sampledDiffuseColor.rgb, vec3(0.0)));
    vec3 mb = 0.25 * (sqrt(texture2D(map, vMapUv + ux).rgb) + sqrt(texture2D(map, vMapUv - ux).rgb) + sqrt(texture2D(map, vMapUv + uy).rgb) + sqrt(texture2D(map, vMapUv - uy).rgb));
    vec3 c1 = max(c0 + clamp(uNitG * (c0 - mb), vec3(-0.04), vec3(0.04)), vec3(0.0));
    sampledDiffuseColor.rgb = c1 * c1;
  }
  diffuseColor *= sampledDiffuseColor;
#endif
`;
const PLANO_MAP_GLSL = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  if (sampledDiffuseColor.a < 0.995) {
    vec4 m1 = texture2D(map, vMapUv, 3.0), m2 = texture2D(map, vMapUv, 6.0);
    vec3 fo = m1.a > 0.05 ? m1.rgb / m1.a : (m2.a > 0.01 ? m2.rgb / m2.a : vec3(0.45));
    sampledDiffuseColor = vec4(sampledDiffuseColor.rgb + fo * (1.0 - sampledDiffuseColor.a), 1.0);
  }
  diffuseColor *= sampledDiffuseColor;
#endif
`;
let NOITE_DADOS = null;
let PLANOS_DADOS = null;
function luzDaCidade(el) {
  const e = Number.isFinite(el) ? el : -20;
  const k = 0.04 + 0.96 * fatorDia(e), azul = smooth(-14, -3, e) * (1 - smooth(-2, 8, e)), noite = 1 - smooth(-14, -4, e);
  const base = [1, 1, 1].map((v, i) => {
    let x = v;
    x += ([0.9, 0.95, 1.06][i] - x) * azul * 0.6;
    x += ([0.8, 0.86, 1.02][i] - x) * noite;
    return x * k;
  });
  return { base, luzes: fatorLuzesNoite(e) * (1 - smooth(-7, 0, e)) };
}
let sessao = null;
const STATUS = { estado: "parado", erro: null, raiz: 0, bytes: 0, tiles: 0 };
if (typeof window !== "undefined") window.__g3d = STATUS;
// 09/11: short record of the Google session in the console ("[g3d] ..."), to explain a window without the city on the machine where it happens.
// In the module frame, to copy it: copy(__g3dRegistro.join(String.fromCharCode(10))). One line per change, at most one every 5 s, the last 240 kept; no address or key goes in.
const REGISTRO = [];
if (typeof window !== "undefined") window.__g3dRegistro = REGISTRO;
function registra(txt) {
  const l = `[g3d] ${(performance.now() / 1e3).toFixed(1)}s ${String(txt).replace(/https?:\/\/\S+/g, "(url)").replace(/key=[^&\s"]+/g, "key=...")}`;
  REGISTRO.push(l);
  if (REGISTRO.length > 240) REGISTRO.shift();
  console.info(l);
}
function vigiaRegistro(s) {
  let ant = "", vez = 0;
  setInterval(() => {
    const t = s.tiles, st = t.stats || {}, v = s.vistaJanela, F = v && v.foto, R = v && v._reg || {}, dono = s.dono ? s.dono.ehJanela ? "janela" : "cena" : "nenhum", n = (x) => x || 0;
    const pedidos = n(st.queued) + n(st.downloading) + n(st.parsing);
    const sig = [STATUS.estado, STATUS.erro, dono, n(st.visible), n(st.failed), pedidos > 0, v && v.pronto, v && v._fase1, v && v._fim, v && v.ativo, s.vis.fora, F && F.feito].join("|");
    if (sig === ant) return;
    ant = sig;
    const op = v && v.opacidade ? v.opacidade().toFixed(2) : "-";
    registra(`#${++vez} sessao=${STATUS.estado} erro=${STATUS.erro || "-"} nivel=${capacidade().nivel} foto=${MODO_FOTO ? 1 : 0} dono=${dono} tiles fila=${n(st.queued)} baixando=${n(st.downloading)} processando=${n(st.parsing)} visiveis=${n(st.visible)} carregados=${n(st.loaded)} falhos=${n(st.failed)} cacheMB=${Math.round(t.lruCache.cachedBytes / 1048576)} janela=${v ? `pronto:${v.pronto ? 1 : 0} forca:${op} fase1:${v._fase1 === false ? 0 : 1} fim:${v._fim ? 1 : 0} desenhos:${n(R.des)} soCarga:${n(R.so)} semAlvo:${n(R.semAlvo)}${F ? ` faces:${F.i}/${F.faces.length} feito:${F.feito ? 1 : 0}` : ""}` : "ainda-nao"} fora-da-tela=${s.vis.fora ? 1 : 0}`);
  }, 5e3);
}
if (typeof window !== "undefined") window.__g3dC8 = { C8, aplicar(o) {
  Object.assign(C8, o || {});
  DESPRE.value = C8.msaa ? 1 : 0;
  if (sessao) sessao.then((s) => {
    if (s && s.aplicarC8) s.aplicarC8();
  });
  return { ...C8 };
} };
function iniciarGoogle() {
  if (sessao) return sessao;
  sessao = (async () => {
    const chave = await chaveDaPagina();
    if (!chave || desligadoPorUrl()) {
      STATUS.estado = "sem-chave";
      registra(`sessao=sem-chave motivo=${chave ? "google3d=0 na URL" : "chave ausente"}`);
      return null;
    }
    if (!capacidade().google) {
      STATUS.estado = "aparelho-leve";
      registra(`sessao=aparelho-leve motivo=nivel ${capacidade().nivel}`);
      return null;
    }
    STATUS.estado = "carregando";
    registra(`sessao=carregando nivel=${capacidade().nivel} foto=${MODO_FOTO ? 1 : 0}`);
    try {
      const [{ TilesRenderer }, { GoogleCloudAuthPlugin }] = await Promise.all([import(`${CDN}index.js`), import(`${CDN}index.core-plugins.js`)]);
      const tiles = new TilesRenderer();
      const auth = new GoogleCloudAuthPlugin({ apiToken: chave, autoRefreshToken: true, logoUrl: LOGO, useRecommendedSettings: false });
      tiles.registerPlugin(auth);
      let canal = null, sessaoHeroi = null;
      try {
        if (window.parent !== window && typeof BroadcastChannel !== "undefined" && !/[?&]gpartilha=0/.test(location.search)) canal = new BroadcastChannel("g3d-sessao");
      } catch (e) {
        canal = null;
      }
      if (canal) {
        const veio = await new Promise((ok) => {
          const t = setTimeout(() => ok(null), 1500);
          canal.onmessage = (ev) => {
            const d = ev.data;
            if (d && d.sessao) {
              clearTimeout(t);
              ok(d.sessao);
            }
          };
          canal.postMessage({ pede: 1 });
        });
        if (veio) sessaoHeroi = veio;
        else STATUS.canal = "sem-resposta";
        STATUS.respostas = 0;
        canal.onmessage = (ev) => {
          const d = ev.data;
          if (d && d.pede) {
            if ((auth.auth || auth).sessionToken) {
              canal.postMessage({ sessao: (auth.auth || auth).sessionToken });
              STATUS.respostas++;
            } else STATUS.semToken = (STATUS.semToken || 0) + 1;
          }
        };
      }
      const draco = new DRACOLoader();
      draco.setDecoderPath(DRACO);
      const gltf = new GLTFLoader(tiles.manager);
      gltf.setDRACOLoader(draco);
      tiles.manager.addHandler(/\.gltf$/, gltf);
      tiles.errorTarget = 8;
      if (tiles.downloadQueue) {
        if ("maxJobsPerOrigin" in tiles.downloadQueue) tiles.downloadQueue.maxJobsPerOrigin = 30;
        else tiles.downloadQueue.maxJobs = 30;
      }
      if (tiles.parseQueue) tiles.parseQueue.maxJobs = capacidade().parse;
      const movel = capacidade().movel;
      const mb = +new URLSearchParams(location.search).get("gmb") || capacidade().tilesMB;
      tiles.lruCache.maxBytesSize = mb * 1048576;
      tiles.lruCache.minBytesSize = Math.round(mb * 0.95) * 1048576;
      tiles.autoDisableRendererCulling = true;
      const escena = new THREE.Scene();
      escena.add(tiles.group);
      const s = { tiles, escena, TilesRenderer, dono: null, cor: [1, 1, 1] };
      s.vis = { fora: false, visto360: false };
      s.pausa360 = () => s.vis.fora && s.vis.visto360 && !!s.dono && !!s.dono.ehJanela;
      if (typeof window !== "undefined" && window.parent !== window && typeof IntersectionObserver !== "undefined" && !/[?&]gpausa=0/.test(location.search)) {
        new IntersectionObserver((ents) => {
          const fora = !ents.some((x) => x.isIntersecting);
          s.vis.fora = fora;
          if (!fora && s.dono && s.dono.ehJanela) s.vis.visto360 = true;
          if (s.ritmoFora) s.ritmoFora();
          else if (tiles.downloadQueue) tiles.downloadQueue.maxJobsPerOrigin = s.pausa360() ? 0 : 30;
          if (!fora && s.dono && s.dono.acordar) s.dono.acordar();
        }).observe(document.documentElement);
      }
      const atualizaBase = Object.getPrototypeOf(TilesRenderer.prototype).update;
      s.esvaziar = () => {
        if (typeof atualizaBase === "function") atualizaBase.call(tiles);
        else tiles.update();
      };
      s.tomar = (quem, pai, matriz, cam, erro) => {
        if (quem && quem.ehJanela && !s.vis.fora) s.vis.visto360 = true;
        if (s.dono !== quem) {
          if (s.dono && s.dono.restauraCache) s.dono.restauraCache();
          s._recFeito = false;
          if (s.recorte) {
            s.recorte.vizN.value = 0;
            s.recorte.perto.value = 0;
            s.recorte.janN.value = 0;
            s.recorte.janDetOk.value = 0;
            s.recorte.mapaR.value.w = 0;
            s.recorte.ret.value.set(1, 1, 0, 0);
          }
          for (const c of [...tiles.cameras]) tiles.deleteCamera(c);
          tiles.setCamera(cam);
          const g2 = tiles.group;
          if (g2.parent !== pai) {
            g2.parent?.remove(g2);
            pai.add(g2);
          }
          s.dono = quem;
          if (s.ritmoFora) s.ritmoFora();
        }
        const g = tiles.group;
        g.matrixAutoUpdate = false;
        if (!g.matrix.equals(matriz)) {
          g.matrix.copy(matriz);
          g.matrixWorldNeedsUpdate = true;
          if (s.atualizaRecorte) s.atualizaRecorte();
        } else if (s.dono === quem && s.recorte && s.recorte.ecefParaB5 && !s._recFeito) {
          s._recFeito = true;
          s.atualizaRecorte();
        }
        tiles.errorTarget = erro * C8.erroK;
        if (quem && quem._janPlanos) quem._janPlanos();
      };
      s.recorte = {
        liga: { value: 0 },
        min: { value: new THREE.Vector3() },
        max: { value: new THREE.Vector3() },
        paraB5: { value: new THREE.Matrix4() },
        ecefParaB5: null,
        ret: { value: new THREE.Vector4(1, 1, 0, 0) },
        prof: { value: 0 },
        luz: { value: new THREE.Vector3(1, 1, 1) },
        noite: { value: 0 },
        frac: { value: 0.34 },
        perto: { value: 0 },
        janB: { value: Array.from({ length: 64 }, () => new THREE.Vector4()) },
        janN: { value: 0 },
        janDet: { value: null },
        janDetOk: { value: 0 },
        janMap: { value: null },
        janHora: { value: 1260 },
        janG: { value: new THREE.Vector4(JAN_G0[0], JAN_G0[1], JAN_G0[2], 0) },
        grade: { value: new THREE.Vector4(1, 1, 1, 0.18) },
        nit: { value: C8.nitidez },
        viz: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
        vizN: { value: 0 },
        mapa: { value: null },
        mapaR: { value: new THREE.Vector4(0, 0, 0, 0) },
        camB5: { value: new THREE.Vector3() },
        alvoB5: { value: new THREE.Vector3() },
        terr: { value: null },
        terrExt: { value: 0 },
        ang: { value: null },
        angExt: { value: 0 },
        lote: { value: Array.from({ length: 24 }, () => new THREE.Vector2()) },
        loteN: { value: 0 }
      };
      if (typeof window !== "undefined") window.__g3dJanG = s.recorte.janG;
      const shaderRecorte = (sh) => {
        sh.uniforms.uLote = s.recorte.lote;
        sh.uniforms.uLoteN = s.recorte.loteN;
        sh.uniforms.uRecLiga = s.recorte.liga;
        sh.uniforms.uRecMin = s.recorte.min;
        sh.uniforms.uRecMax = s.recorte.max;
        sh.uniforms.uParaB5 = s.recorte.paraB5;
        sh.uniforms.uRet = s.recorte.ret;
        sh.uniforms.uProf = s.recorte.prof;
        sh.uniforms.uLuz = s.recorte.luz;
        sh.uniforms.uNoiteG = s.recorte.noite;
        sh.uniforms.uFracG = s.recorte.frac;
        sh.uniforms.uPertoJ = s.recorte.perto;
        sh.uniforms.uJanB = s.recorte.janB;
        sh.uniforms.uJanN = s.recorte.janN;
        sh.uniforms.uJanDet = s.recorte.janDet;
        sh.uniforms.uJanDetOk = s.recorte.janDetOk;
        sh.uniforms.uJanMap = s.recorte.janMap;
        sh.uniforms.uJanHora = s.recorte.janHora;
        sh.uniforms.uJanG = s.recorte.janG;
        sh.uniforms.uGrade = s.recorte.grade;
        sh.uniforms.uNitG = s.recorte.nit;
        sh.uniforms.uViz = s.recorte.viz;
        sh.uniforms.uVizN = s.recorte.vizN;
        sh.uniforms.uMapaP = s.recorte.mapa;
        sh.uniforms.uMapaR = s.recorte.mapaR;
        sh.uniforms.uCamB5 = s.recorte.camB5;
        sh.uniforms.uAlvoB5 = s.recorte.alvoB5;
        sh.uniforms.uTerr = s.recorte.terr;
        sh.uniforms.uTerrExt = s.recorte.terrExt;
        sh.uniforms.uAng = s.recorte.ang;
        sh.uniforms.uAngExt = s.recorte.angExt;
        sh.vertexShader = "uniform mat4 uParaB5;\nvarying vec3 vB5;\nvarying float vProf;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvB5 = (uParaB5 * modelMatrix * vec4(transformed, 1.0)).xyz;\nvProf = -mvPosition.z;");
        sh.fragmentShader = "uniform mat4 uParaB5;\nuniform vec2 uLote[24];\nuniform float uLoteN;\nbool g3dNoLote(vec2 p) { bool d = false; for (int i = 0; i < 24; i++) { if (float(i) >= uLoteN) break; vec2 a = uLote[i], b = uLote[i + 1 < 24 ? i + 1 : 0]; if (float(i + 1) >= uLoteN) b = uLote[0]; if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) d = !d; } return d; }\nuniform float uRecLiga;\nuniform vec3 uRecMin;\nuniform vec3 uRecMax;\nuniform vec4 uRet;\nuniform float uProf;\nvarying vec3 vB5;\nvarying float vProf;\nuniform vec4 uGrade;\nuniform float uNitG;\nuniform vec4 uViz[16];\nuniform float uVizN;\nbool g3dNoViz(vec3 p) { for (int i = 0; i < 8; i++) { if (float(i) >= uVizN) break; vec4 a = uViz[2 * i], b = uViz[2 * i + 1]; vec2 d = p.xz - a.xy; vec2 q = vec2(dot(d, b.xy), dot(d, vec2(-b.y, b.x))); if (abs(q.x) < a.z && abs(q.y) < a.w && p.y > b.z && p.y < b.w) return true; } return false; }\n" + GRADE_GLSL + "uniform vec3 uLuz;\nuniform float uNoiteG;\nuniform float uFracG;\nuniform float uPertoJ;\nuniform vec4 uJanB[64];\nuniform float uJanN;\nuniform sampler2D uJanDet;\nuniform highp sampler2D uJanMap;\nuniform float uJanHora;\nuniform vec4 uJanG;\nuniform float uJanDetOk;\nuniform sampler2D uAng;\nuniform float uAngExt;\nfloat g3dH21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n" + FANT_GLSL + sh.fragmentShader.replace("#include <map_fragment>", NIT_GLSL).replace("#include <opaque_fragment>", LUZ_GLSL + "\n#include <opaque_fragment>").replace(
          "void main() {",
          "void main() {\n  if (uRecLiga > 0.5 && all(greaterThan(vB5, uRecMin)) && all(lessThan(vB5, uRecMax))) discard;\n  if (uRecLiga > 0.5 && uLoteN > 2.5 && vB5.y > uRecMin.y && vB5.y < uRecMax.y && g3dNoLote(vB5.xz)) discard;\n  if (g3dFantasma(vB5)) discard;\n#ifndef G3D_PLANO\n  if (uVizN > 0.5 && g3dNoViz(vB5)) discard;\n#endif"
        );
      };
      s.shaderRecorte = shaderRecorte;
      new THREE.TextureLoader().load("assets/entorno/fachadas-angulo.webp", (t) => {
        t.colorSpace = THREE.NoColorSpace;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        s.recorte.ang.value = t;
        s.recorte.angExt.value = PREDIO_CFG.entorno.extensaoFachadas_m;
      }, void 0, () => {
      });
      const recortar = (o) => {
        if (!o.isMesh || !o.material || o.material.__recorte) return;
        const m = o.material;
        m.__recorte = true;
        m.onBeforeCompile = shaderRecorte;
        m.customProgramCacheKey = () => "g3d-recorte";
        m.needsUpdate = true;
      };
      tiles.addEventListener("load-model", (ev) => ev.scene.traverse(recortar));
      tiles.addEventListener("load-model", (ev) => ev.scene.traverse((o) => {
        if (o.isMesh) {
          o.layers.enable(3);
          o.receiveShadow = true;
          o.castShadow = false;
        }
      }));
      tiles.addEventListener("load-model", (ev) => ev.scene.traverse((o) => {
        if (o.isMesh && o.material && o.material.map) o.material.map.anisotropy = C8.aniso;
      }));
      s.aplicarC8 = () => {
        s.recorte.nit.value = C8.nitidez;
        tiles.forEachLoadedModel((sc) => sc.traverse((o) => {
          const x = o.isMesh && o.material && o.material.map;
          if (x && x.anisotropy !== C8.aniso) {
            x.anisotropy = C8.aniso;
            x.needsUpdate = true;
          }
        }));
      };
      s.atualizaRecorte = () => {
        if (!s.recorte.ecefParaB5) return;
        tiles.group.updateMatrixWorld(true);
        s.recorte.paraB5.value.copy(s.recorte.ecefParaB5).multiply(new THREE.Matrix4().copy(tiles.group.matrixWorld).invert());
      };
      s.pintar = () => {
      };
      s.definirLuz = (el) => {
        const L = luzDaCidade(el), Gr = gradeGoogle(el);
        s.recorte.luz.value.set(L.base[0], L.base[1], L.base[2]);
        s.recorte.noite.value = L.luzes;
        s.recorte.grade.value.set(Gr.expo, Gr.contraste, Gr.sat, Gr.pivo);
        STATUS.luz = { el: Number.isFinite(el) ? +el.toFixed(2) : null, base: L.base.map((x) => +x.toFixed(4)), luzes: +L.luzes.toFixed(4), grade: Gr };
      };
      await new Promise((ok, falha) => {
        const t = setTimeout(() => falha(new Error("timeout da raiz")), 6e4);
        const aoRaiz = () => {
          clearTimeout(t);
          STATUS.raiz++;
          tiles.removeEventListener("load-root-tileset", aoRaiz);
          ok();
        };
        tiles.addEventListener("load-root-tileset", aoRaiz);
        const aoErro = (ev) => {
          clearTimeout(t);
          tiles.removeEventListener("load-error", aoErro);
          falha(ev.error || new Error("load-error"));
        };
        tiles.addEventListener("load-error", aoErro);
        const cam = new THREE.PerspectiveCamera(60, 1, 1, 1e3);
        cam.updateMatrixWorld();
        tiles.setCamera(cam);
        tiles.setResolution(cam, 256, 256);
        tiles.update();
        s._camInicial = cam;
      });
      tiles.deleteCamera(s._camInicial);
      if (sessaoHeroi) {
        (auth.auth || auth).sessionToken = sessaoHeroi;
        STATUS.sessaoPartilhada = true;
      }
      let errosReg = 0;
      tiles.addEventListener("load-error", (ev) => {
        STATUS.erro = String(ev.error && ev.error.message || ev.error).slice(0, 160);
        if (++errosReg <= 20) registra(`tile falhou (${errosReg}): ${STATUS.erro}`);
      });
      STATUS.estado = "pronto";
      registra("sessao=pronto (raiz recebida)");
      vigiaRegistro(s);
      return s;
    } catch (e) {
      STATUS.estado = "falhou";
      STATUS.erro = String(e && e.message || e).slice(0, 160);
      registra(`sessao=falhou motivo=${STATUS.erro}`);
      return null;
    }
  })();
  return sessao;
}
class VistaGoogle {
  constructor(renderer, s, ref, aoMudar) {
    this.r = renderer;
    this.s = s;
    this.ref = ref;
    this.aoMudar = aoMudar || (() => {
    });
    this.cam = new THREE.PerspectiveCamera(60, 1, 3, 2e4);
    this.camSel = new THREE.PerspectiveCamera(60, 1, 3, RAIO);
    this.dirs = null;
    this.mascaraFonte = null;
    this.rt = null;
    this.ativo = true;
    this.ocioso = 0;
    this.larg = 0;
    this.alt = 0;
    this.escala = 1;
    this.alvoDir = new THREE.Vector3(0, 0, -1);
    this.ligaNaCena();
    this._aoCarregar = () => this.acordar();
    for (const ev of ["load-model", "tiles-load-end", "needs-update", "tile-visibility-change"]) s.tiles.addEventListener(ev, this._aoCarregar);
    this.credito = this.montaCredito();
    this.ehJanela = true;
    s.vistaJanela = this;
    registra("janela: vista criada");
    renderer.domElement.addEventListener("webglcontextlost", () => registra("janela: contexto grafico perdido"));
    renderer.domElement.addEventListener("webglcontextrestored", () => registra("janela: contexto grafico restaurado"));
  }
  ligaNaCena() {
    const { lat, lon, h, ajuste } = this.ref;
    this.matriz = matrizLocal(lat, lon, h, ajuste && ajuste.enu || []);
  }
  dirParaL(dx, dy, dz) {
    const f = -dx, r = -dz;
    const b = (this.ref.rumo + (this.ref.ajuste && this.ref.ajuste.rumo || 0)) * Math.PI / 180;
    const E = Math.sin(b) * f + Math.sin(b + Math.PI / 2) * r, N = Math.cos(b) * f + Math.cos(b + Math.PI / 2) * r;
    return new THREE.Vector3(E, dy, -N);
  }
  tamanho(w, h, escala) {
    this.larg = Math.max(2, Math.round(w * escala));
    this.alt = Math.max(2, Math.round(h * escala));
    this.escala = escala;
    const ns = C8.msaa ? Math.min(C8.msaa, this.r.capabilities.maxSamples || 0) : 0;
    if (this.rt && (this.rt.width !== this.larg || this.rt.height !== this.alt || this.rt.samples !== ns)) {
      this.rt.dispose();
      this.rt = null;
    }
    if (this.rtV && (this.rtV.width !== this.larg || this.rtV.height !== this.alt || this.rtV.samples !== ns)) {
      this.rtV.dispose();
      this.rtV = null;
    }
    if (!this.rt) {
      const gl = this.r.getContext();
      const half = this.r.capabilities.isWebGL2 && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
      this.rt = new THREE.WebGLRenderTarget(this.larg, this.alt, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false, samples: ns });
      this.rt.texture.colorSpace = half ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
      this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter;
    }
    this.resW = w;
    this.resH = h;
  }
  static desenhavel(img) {
    return !!img && (typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement && img.naturalWidth > 0 || typeof HTMLCanvasElement !== "undefined" && img instanceof HTMLCanvasElement || typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap || typeof OffscreenCanvas !== "undefined" && img instanceof OffscreenCanvas);
  }
  definirMascara(img) {
    if (!VistaGoogle.desenhavel(img) || img === this.mascaraFonte) return;
    this.mascaraFonte = img;
    const W = 256, H = 128, c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data, out = [];
    for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) {
      if (px[(r * W + k) * 4] < 64) continue;
      const phi = (k + 0.5) / W * 2 * Math.PI, th = Math.PI * (1 - (r + 0.5) / H);
      out.push(Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th));
    }
    this.dirs = new Float32Array(out);
  }
  definirVidro(img) {
    if (!VistaGoogle.desenhavel(img) || img === this.vidroFonte) return;
    this.vidroFonte = img;
    const W = 256, H = 128, c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data, out = [];
    for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) {
      if (px[(r * W + k) * 4] < 64) continue;
      const phi = (k + 0.5) / W * 2 * Math.PI, th = Math.PI * (1 - (r + 0.5) / H);
      out.push(Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th));
    }
    this.dirsV = new Float32Array(out);
  }
  _janPlanos() {
    const R = this.s.recorte;
    if (!R.janB || !R.ecefParaB5 || !this.matriz || typeof location !== "undefined" && /[?&]janplanos=0/.test(location.search)) {
      if (R.janN) R.janN.value = 0;
      return;
    }
    const chave = this.matriz.elements.map((x) => x.toFixed(2)).join(",");
    if (this._janChave === chave) {
      R.janN.value = this._janN || 0;
      R.janDetOk.value = this._janDet ? 1 : 0;
      if (this._janDet) R.janDet.value = this._janDet.tex;
      return;
    }
    this._janChave = chave;
    this._janN = 0;
    R.janN.value = 0;
    if (!PLANOS_DADOS) PLANOS_DADOS = fetch("assets/entorno/vizinhos-planos.json").then((r) => r.ok ? r.json() : null).catch(() => null);
    if (!NOITE_DADOS) NOITE_DADOS = fetch("assets/entorno/janelas-noite.json", { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).catch(() => null);
    Promise.all([PLANOS_DADOS, NOITE_DADOS]).then(([D, JN]) => {
      if (this._janChave !== chave || !D || !D.partes) return;
      const paraB5 = new THREE.Matrix4().copy(R.ecefParaB5).multiply(this.matriz.clone().invert());
      const olho = new THREE.Vector3(0, 0, 0).applyMatrix4(paraB5);
      const dist = (p) => {
        const c = Math.cos(p.a), s = Math.sin(p.a), dx = olho.x - p.c[0], dz = olho.z - p.c[1];
        const qx = dx * c + dz * s, qz = -dx * s + dz * c;
        return Math.hypot(Math.max(Math.abs(qx) - p.h[0], 0), Math.max(Math.abs(qz) - p.h[1], 0));
      };
      const sel = D.partes.filter((p) => p.fill >= 0.7 && p.y[1] - p.y[0] >= 6).map((p) => ({ p, d: dist(p) })).filter((x) => x.d < 260 && x.d > 2).sort((a, b) => a.d - b.d).slice(0, 32);
      sel.forEach(({ p }, i) => {
        R.janB.value[2 * i].set(p.c[0], p.c[1], p.h[0], p.h[1]);
        R.janB.value[2 * i + 1].set(Math.cos(p.a), Math.sin(p.a), p.y[0], p.y[1]);
      });
      if (!R.janMap.value) {
        const t = new THREE.DataTexture(new Float32Array(96 * 128 * 4), 96, 128, THREE.RGBAFormat, THREE.FloatType);
        t.minFilter = t.magFilter = THREE.NearestFilter;
        R.janMap.value = t;
      }
      {
        const T = R.janMap.value, d = T.image.data, F2 = JN && JN.faces || {};
        d.fill(0);
        let nF = 0;
        sel.forEach(({ p }, i) => {
          for (let f = 0; f < 4; f++) {
            const m = F2[`${p.id}.${p.n || 0}-f${f}`];
            if (!m || !(m.colunas_u.length && m.linhas_h.length || m.sacada)) continue;
            const row = i * 4 + f, k0 = row * 96 * 4, nc = Math.min(64, m.colunas_u.length);
            nF++;
            if (m.sacada) {
              const q = m.sacada;
              d.set([q.u[0], q.u[1], q.h0, q.andar], k0 + 80 * 4);
              d.set([q.linhas, q.alt, q.unidade, 1], k0 + 81 * 4);
            }
            if (!nc || !m.linhas_h.length) continue;
            d.set([0, 0, nc, m.janela.larg], k0);
            d.set([m.linhas_h[0], m.andar, Math.min(62, m.linhas_h.length), m.janela.alt], k0 + 4);
            d.set(m.colunas_u.slice(0, nc), k0 + 8);
            m.mascara.slice(0, 62).forEach((lin, r) => {
              const w = [0, 0, 0, 0];
              for (let c = 0; c < Math.min(nc, lin.length); c++) if (lin[c] === "1") w[Math.floor(c / 24)] += 2 ** (c % 24);
              d.set(w, k0 + (18 + r) * 4);
            });
          }
        });
        T.needsUpdate = true;
        this._janFaces = nF;
      }
      this._janSel = sel.map((x) => x.p);
      this._janDet = null;
      this._janN = sel.length;
      if (this.s.dono === this) R.janN.value = sel.length;
      if (typeof window !== "undefined") window.__g3dJanPlanos = { olho: olho.toArray().map((x) => +x.toFixed(1)), n: sel.length, ids: sel.map((x) => x.p.id + ":" + x.d.toFixed(0)) };
      this.acordar();
    });
  }
  _janDetecta() {
    const R = this.s.recorte, S = this._janSel;
    if (!S || !R.ecefParaB5 || !this.rt) return;
    const W = Math.min(1600, this.larg), H = Math.max(2, Math.round(W * this.alt / this.larg));
    if (!this._detRT || this._detRT.width !== W || this._detRT.height !== H) {
      if (this._detRT) this._detRT.dispose();
      this._detRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false });
    }
    const r = this.r, ant = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    const luz0 = R.luz.value.clone(), noite0 = R.noite.value, grade0 = R.grade.value.clone();
    R.luz.value.set(1, 1, 1);
    R.noite.value = 0;
    R.grade.value.set(1, 1, 1, 0.18);
    r.setRenderTarget(this._detRT);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.s.escena, this.cam);
    const px = new Uint8Array(W * H * 4);
    r.readRenderTargetPixels(this._detRT, 0, 0, W, H, px);
    R.luz.value.copy(luz0);
    R.noite.value = noite0;
    R.grade.value.copy(grade0);
    r.setRenderTarget(ant);
    r.setClearColor(cc, ca);
    if (!this._janDet) {
      const d = new Uint8Array(128 * 4096 * 4);
      const tex = new THREE.DataTexture(d, 128, 4096, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.minFilter = tex.magFilter = THREE.NearestFilter;
      this._janDet = { d, tex, n: 0 };
    }
    const D = this._janDet.d, ML = this._planosParaL(), cam = this.cam, v = new THREE.Vector3();
    cam.updateMatrixWorld(true);
    const lum = (u, h, f) => {
      v.copy(f(u, h)).applyMatrix4(ML).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return -1;
      const x = Math.min(W - 1, Math.max(0, Math.round((v.x * 0.5 + 0.5) * (W - 1)))), y = Math.min(H - 1, Math.max(0, Math.round((v.y * 0.5 + 0.5) * (H - 1)))), k = (y * W + x) * 4;
      if (px[k + 3] < 200) return -1;
      return (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
    };
    let novos = 0;
    S.forEach((p, i) => {
      const c = Math.cos(p.a), s = Math.sin(p.a);
      for (let face = 0; face < 4; face++) {
        const fx = face < 2, sg = face % 2 === 0 ? 1 : -1, off = fx ? p.h[0] : p.h[1], ao = fx ? p.h[1] : p.h[0];
        const f = (u, h) => {
          const qx = fx ? sg * off : u, qy = fx ? u : sg * off;
          return new THREE.Vector3(p.c[0] + qx * c - qy * s, h, p.c[1] + qx * s + qy * c);
        };
        const nb = Math.max(1, Math.floor(2 * ao / 3.1)), bay = 2 * ao / nb, nf = Math.min(32, Math.floor((p.y[1] - p.y[0]) / 2.85));
        for (let cx = 1; cx < Math.min(nb - 1, 128); cx++) for (let cy = 1; cy < nf; cy++) {
          const row = (i * 4 + face) * 32 + cy, k0 = (row * 128 + cx) * 4;
          if (D[k0 + 3] > 0) continue;
          const uS = -ao + cx * bay, hb = p.y[0] + cy * 2.85;
          if (hb + 2.85 > p.y[1] - 1) continue;
          const G = [];
          let lmax = 0, lmin = 9, gmin = -1, fora = false;
          for (let a = 0; a < 8 && !fora; a++) for (let k = 0; k < 12; k++) {
            const x = lum(uS + bay * (k + 0.5) / 12, hb + 2.85 * (a + 0.5) / 8, f);
            if (x < 0) {
              fora = true;
              break;
            }
            G.push(x);
            if (x > lmax) lmax = x;
            if (x < lmin) {
              lmin = x;
              gmin = G.length - 1;
            }
          }
          if (fora) continue;
          const ord = [...G].sort((a2, b2) => a2 - b2), lpar = ord[Math.floor(ord.length * 0.75)], nesc = G.filter((x) => x < 0.6 * lpar).length;
          const ka = gmin % 12, aa = Math.floor(gmin / 12);
          let sw = 0, su = 0, sh = 0;
          G.forEach((x, n) => {
            const k = n % 12, a = Math.floor(n / 12);
            if (Math.abs(k - ka) <= 2 && Math.abs(a - aa) <= 2) {
              const w = Math.max(0, 0.6 * lpar - x);
              sw += w;
              su += w * (k + 0.5) / 12;
              sh += w * (a + 0.5) / 8;
            }
          });
          const ucr = sw > 0 ? su / sw : (ka + 0.5) / 12, uc = uS + ucr * bay, hc = hb + 2.85 * (sw > 0 ? sh / sw : (aa + 0.5) / 8);
          const lC = lum(uc, hc, f), lE = lum(uc - 0.9, hc, f), lD = lum(uc + 0.9, hc, f), lAc = lum(uc, hc + 1, f), lAb = lum(uc, hc - 1, f);
          const ok = lpar > 0.04 && lC >= 0 && lC < 0.6 * lpar && nesc <= 30 && Math.min(lE, lD) > 1.5 * lC && Math.min(lAc, lAb) > 1.5 * lC && hc > hb + 0.6 && hc < hb + 2.4;
          let wl = 0, wr = 0, ht = 0, hd = 0;
          const lim = 0.72 * lpar;
          if (ok) {
            for (let d = 0.1; d <= 1.2; d += 0.1) {
              const x = lum(uc - d, hc, f);
              if (x < 0 || x > lim) break;
              wl = d;
            }
            for (let d = 0.1; d <= 1.2; d += 0.1) {
              const x = lum(uc + d, hc, f);
              if (x < 0 || x > lim) break;
              wr = d;
            }
            for (let d = 0.1; d <= 1.2; d += 0.1) {
              const x = lum((uc - wl + uc + wr) / 2, hc + d, f);
              if (x < 0 || x > lim) break;
              ht = d;
            }
            for (let d = 0.1; d <= 1.2; d += 0.1) {
              const x = lum((uc - wl + uc + wr) / 2, hc - d, f);
              if (x < 0 || x > lim) break;
              hd = d;
            }
          }
          const ucm = (uc - wl + uc + wr) / 2, hcm = (hc + ht + hc - hd) / 2, larg = wl + wr + 0.1, alt = ht + hd + 0.1;
          if (ok) {
            const st = window.__g3dJanMed || (window.__g3dJanMed = []);
            if (st.length < 2e3) st.push([+larg.toFixed(1), +alt.toFixed(1)]);
          }
          D[k0] = ok ? Math.max(1, Math.round(larg / 3 * 255)) : 0;
          D[k0 + 1] = Math.round(Math.min(1, Math.max(0, (ucm - uS) / bay)) * 255);
          D[k0 + 2] = Math.round(Math.min(1, (hcm - hb) / 2.85) * 255);
          D[k0 + 3] = ok ? Math.max(2, Math.round(alt / 3 * 255)) : 1;
          novos++;
        }
      }
    });
    this._janDet.n += novos;
    this._janDet.tex.needsUpdate = true;
    R.janDet.value = this._janDet.tex;
    R.janDetOk.value = 1;
    if (typeof window !== "undefined") window.__g3dJanDet = { celulas: this._janDet.n, achadas: [...D].filter((x, k) => k % 4 === 0 && x > 0).length };
    this.acordar();
  }
  vidroNaTela(camera) {
    return this.dirsV ? this.janelaNaTela(camera, this.dirsV) : { x0: -1, y0: -1, x1: 1, y1: 1 };
  }
  janelaNaTela(camera, dirs) {
    if (!dirs && camera) this._camTela = camera;   // 25/11: the tour camera, so the window photo starts with the side on screen
    const d = dirs || this.dirs;
    if (!d) return { x0: -1, y0: -1, x1: 1, y1: 1 };
    const m = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
    let x0 = 2, y0 = 2, x1 = -2, y1 = -2, n = 0;
    for (let i = 0; i < d.length; i += 3) {
      const x = d[i], y = d[i + 1], z = d[i + 2];
      const vx = m[0] * x + m[4] * y + m[8] * z, vy = m[1] * x + m[5] * y + m[9] * z, vz = m[2] * x + m[6] * y + m[10] * z;
      if (vz > -0.05) continue;
      const w = -vz, sx = (p[0] * vx + p[8] * vz) / w, sy = (p[5] * vy + p[9] * vz) / w;
      if (sx < -1.2 || sx > 1.2 || sy < -1.2 || sy > 1.2) continue;
      n++;
      if (sx < x0) x0 = sx;
      if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy;
      if (sy > y1) y1 = sy;
    }
    if (!n) return null;
    const mg = 0.06, cl = (v) => Math.max(-1, Math.min(1, v));
    return { x0: cl(x0 - mg), y0: cl(y0 - mg), x1: cl(x1 + mg), y1: cl(y1 + mg) };
  }
  _semFantasma() {
    const R = this.s.recorte;
    R.mapaR.value.w = 0;
    R.ret.value.set(1, 1, 0, 0);
  }
  desenha(dir, fov, aspect, janela, soCarregar = false, dirV = null) {
    const reg = this._reg || (this._reg = { des: 0, so: 0, semAlvo: 0 });
    reg[!this.rt ? "semAlvo" : soCarregar ? "so" : "des"]++;
    if (!this.rt) return;
    const d = this.dirParaL(dir.x, dir.y, dir.z);
    this.cam.position.set(0, 0, 0);
    this.cam.up.set(0, 1, 0);
    this.cam.fov = fov;
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
    this.cam.lookAt(d);
    this.cam.updateMatrixWorld(true);
    if (this.s.dono !== this) this.s.pintar([1, 1, 1]);
    const j = janela || { x0: -1, y0: -1, x1: 1, y1: 1 }, cs = this.camSel, W = this.resW, H = this.resH;
    const px = Math.floor((j.x0 + 1) / 2 * W), py = Math.floor((1 - j.y1) / 2 * H);
    const pw = Math.max(2, Math.ceil((j.x1 - j.x0) / 2 * W)), ph = Math.max(2, Math.ceil((j.y1 - j.y0) / 2 * H));
    cs.position.copy(this.cam.position);
    cs.quaternion.copy(this.cam.quaternion);
    cs.up.copy(this.cam.up);
    cs.fov = fov;
    cs.aspect = aspect;
    cs.setViewOffset(W, H, px, py, pw, ph);
    cs.updateProjectionMatrix();
    cs.updateMatrixWorld(true);
    this.janela = { px, py, pw, ph };
    this.s.tomar(this, this.s.escena, this.matriz, cs, this._fase1 !== false && FASE1_K > 1 ? ERRO_360 * FASE1_K : ERRO_360);
    this.s.tiles.setResolution(cs, pw, ph);
    const T = this.s.tiles;
    if (dirV && !soCarregar) {
      if (!this.camV) {
        this.camV = new THREE.PerspectiveCamera(60, 1, 3, 2e4);
        this.camSelV = new THREE.PerspectiveCamera(60, 1, 3, RAIO);
      }
      if (!this.rtV) {
        this.rtV = this.rt.clone();
        this.rtV.texture.colorSpace = this.rt.texture.colorSpace;
      }
      const cv = this.camV, sv = this.camSelV;
      cv.position.set(0, 0, 0);
      cv.up.set(0, 1, 0);
      cv.fov = fov;
      cv.aspect = aspect;
      cv.updateProjectionMatrix();
      cv.lookAt(this.dirParaL(dirV.x, dirV.y, dirV.z));
      cv.updateMatrixWorld(true);
      sv.position.copy(cv.position);
      sv.quaternion.copy(cv.quaternion);
      sv.up.copy(cv.up);
      sv.fov = fov;
      sv.aspect = aspect;
      sv.updateProjectionMatrix();
      sv.updateMatrixWorld(true);
      if (!T.cameras.includes(sv)) T.setCamera(sv);
      T.setResolution(sv, W, H);
    } else if (this.camSelV && T.cameras.includes(this.camSelV)) T.deleteCamera(this.camSelV);
    this.planosPreparar();
    const assa = !soCarregar && this._planosPasso(false);
    this._planosAplica();
    this.s.escena.updateMatrixWorld(true);
    this.s.tiles.update();
    this._faseAtualiza();
    if (soCarregar) {
      const st2 = this.s.tiles.stats;
      if (st2.queued + st2.downloading + st2.parsing > 0 || this.s.tiles.loadProgress < 1) this.acordar();
      return;
    }
    const r = this.r, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    const rtAnt = r.getRenderTarget();
    this._semFantasma();
    r.setRenderTarget(this.rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.s.escena, this.cam);
    if (dirV && this.rtV) {
      r.setRenderTarget(this.rtV);
      r.clear();
      r.render(this.s.escena, this.camV);
    }
    r.setRenderTarget(rtAnt);
    r.setClearColor(cc, ca);
    if (assa) this._planosDepois();
    const st = this.s.tiles.stats;
    STATUS.tiles = st ? st.visible || 0 : 0;
    if (st && (st.queued + st.downloading + st.parsing > 0 || this.s.tiles.loadProgress < 1)) {
      this.acordar();
      this._detQ = 0;
    } else if (this._janSel && this._janSel.length) {
      this._detQ = (this._detQ || 0) + 1;
      if (this._detQ === 20 && /[?&]janret=1/.test(location.search)) this._janDetecta();
    }
    this.atualizaCredito();
  }
  facesDaJanela() {
    const out = [], d = this.dirs, v = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      const cam = this.foto.cams[i];
      let n = 0;
      if (d) for (let k = 0; k < d.length; k += 3) {
        v.copy(this.dirParaL(d[k], d[k + 1], d[k + 2])).multiplyScalar(100).project(cam);
        if (v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1.02 && Math.abs(v.y) <= 1.02) n++;
      }
      else n = 1;
      let m = 0;
      const C = this._camTela;
      if (C && d) {
        const me = C.matrixWorldInverse.elements, pe = C.projectionMatrix.elements;
        for (let k = 0; k < d.length; k += 3) {
          v.copy(this.dirParaL(d[k], d[k + 1], d[k + 2])).multiplyScalar(100).project(cam);
          if (!(v.z < 1 && v.z > -1 && Math.abs(v.x) <= 1.02 && Math.abs(v.y) <= 1.02)) continue;
          const x = d[k], y = d[k + 1], z = d[k + 2];
          const vx = me[0] * x + me[4] * y + me[8] * z, vy = me[1] * x + me[5] * y + me[9] * z, vz = me[2] * x + me[6] * y + me[10] * z;
          if (vz > -0.05) continue;
          const sx = (pe[0] * vx + pe[8] * vz) / -vz, sy = (pe[5] * vy + pe[9] * vz) / -vz;
          if (Math.abs(sx) <= 1.1 && Math.abs(sy) <= 1.1) m++;
        }
      }
      if (n) out.push([i, n, m]);
    }
    out.sort((a, b) => b[2] - a[2] || b[1] - a[1]);
    // 25/11: with the tour camera known, only the faces whose glass is on screen (at least 1 sample); the rest come when the visitor
    // turns to them (passoFoto). Before the camera is known: all, by amount of glass (old rule).
    const tela = this._camTela && SO_RAPIDA ? out.filter((x) => x[2] > 0) : out;
    return (tela.length ? tela : out).slice(0, 4).map((x) => x[0]);
  }
  passoFoto() {
    if (!this.foto) {
      const eixos = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], ups = [[0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, 1, 0]];
      const cams = eixos.map((e, i) => {
        const c = new THREE.PerspectiveCamera(90, 1, 3, RAIO);
        c.up.set(...ups[i]);
        c.lookAt(...e);
        c.updateMatrixWorld(true);
        return c;
      });
      this.foto = { cams, alvos: [], chave: null, faces: [], i: 0, reg: 0, t0: 0, feito: false, prog: 0, mats: [] };
    }
    const F2 = this.foto, ref = this.ref, agora = performance.now();
    const chave = this.unidadeChave || [ref.lat, ref.lon, ref.h, ref.rumo].join("|");
    const alvo = (lado) => {
      const c = new THREE.WebGLRenderTarget(lado, lado, { type: THREE.UnsignedByteType, generateMipmaps: false, depthBuffer: true });
      c.texture.colorSpace = THREE.SRGBColorSpace;
      c.texture.minFilter = c.texture.magFilter = THREE.LinearFilter;
      return c;
    };
    if (chave === F2.chave && this.dirs !== F2.dirsVistos) {
      F2.dirsVistos = this.dirs;
      const falta = this.facesDaJanela().filter((f) => !F2.faces.includes(f)).slice(0, 4 - F2.faces.length);
      if (falta.length) {
        if (F2.feito) {
          F2.k = F2.faces.length;
          F2.reg = 0;
          F2.fila = null;
          F2.t0 = agora;
          F2.feito = false;
          this.restauraCache();
          const c = this.s.tiles.lruCache;
          this._guardaCache();
          c.minBytesSize = 0;
          c.unloadPercent = 1;
          c.maxBytesSize = Math.max(c.maxBytesSize, FOTO_MB);
          try {
            localStorage.setItem(chaveLocal("tabela3d-foto-ativa"), String(Date.now()));
          } catch (e) {
          }
        }
        if (RAPIDO && F2.nRapido >= F2.faces.length) {
          F2.nRapido = F2.faces.length;
          F2.tR0 = agora;
          F2.quietosR = 0;
        }
        for (const f of falta) {
          F2.faces.push(f);
          F2.alvos.push({ A: alvo(FOTO_LADO), W: alvo(FOTO_LADO_W) });
          F2.mats.push(new THREE.Matrix4().multiplyMatrices(F2.cams[f].projectionMatrix, F2.cams[f].matrixWorldInverse));
        }
      }
    }
    if (chave !== F2.chave) {
      F2.chave = chave;
      F2.dirsVistos = this.dirs;
      F2.matriz = this.matriz.clone();
      F2.faces = this.facesDaJanela();
      F2.k = 0;
      F2.nRapido = RAPIDO ? 0 : 99;
      F2.regs = null;   // 03/12 (VER-POSD 17a): the region queue of the point left behind does not carry over
      F2.pintou = 0;
      F2.libera = 0;
      F2.i = 0;
      F2.tR0 = agora;
      F2.quietosR = 0;
      F2.reg = 0;
      F2.t0 = agora;
      F2.feito = false;
      F2.log = [];
      F2.fila = null;
      F2.extras = false;
      F2.fundo = false;
      for (const a of F2.alvos) {
        a.A.dispose();
        a.W.dispose();
      }
      F2.alvos = F2.faces.map(() => ({ A: alvo(FOTO_LADO), W: alvo(FOTO_LADO_W) }));
      F2.mats = F2.faces.map((f) => new THREE.Matrix4().multiplyMatrices(F2.cams[f].projectionMatrix, F2.cams[f].matrixWorldInverse));
      F2.limpos = /* @__PURE__ */ new Set();
      try {
        localStorage.setItem(chaveLocal("tabela3d-foto-ativa"), String(Date.now()));
      } catch (e) {
      }
      if (!window.__g3dSaida) {
        window.__g3dSaida = true;
        addEventListener("pagehide", () => {
          try {
            localStorage.removeItem(chaveLocal("tabela3d-foto-ativa"));
          } catch (e) {
          }
        });
      }
      this.pronto = false;
      this.restauraCache();
      {
        const c = this.s.tiles.lruCache;
        this._guardaCache();
        c.minBytesSize = 0;
        c.unloadPercent = 1;
        c.maxBytesSize = Math.max(c.maxBytesSize, FOTO_MB);
      }
    }
    if (SO_RAPIDA && this._camTela && F2.nRapido === 0 && !F2.ordenado && !F2.pintou) {   // 25/11: the first face captured is the one on screen
      F2.ordenado = true;
      const nova = this.facesDaJanela().filter((f) => F2.faces.includes(f));
      if (nova.length) {
        const ord = nova.map((f) => F2.faces.indexOf(f));
        F2.faces = ord.map((i) => F2.faces[i]);
        const sobra = F2.alvos.filter((_, i) => !ord.includes(i));
        F2.alvos = ord.map((i) => F2.alvos[i]);
        for (const a of sobra) { a.A.dispose(); a.W.dispose(); }
        F2.mats = F2.faces.map((f) => new THREE.Matrix4().multiplyMatrices(F2.cams[f].projectionMatrix, F2.cams[f].matrixWorldInverse));
        F2.tR0 = agora;
      }
    }
    if (SO_RAPIDA && this._camTela && F2.faces.length < 4 && agora - (F2.tVer || 0) > 400) {   // 25/11: a face that came on screen joins
      F2.tVer = agora;
      const novas = this.facesDaJanela().filter((f) => !F2.faces.includes(f)).slice(0, 4 - F2.faces.length);
      if (novas.length) {
        if (F2.feito) {
          F2.feito = false;
          this.restauraCache();
          const c = this.s.tiles.lruCache;
          this._guardaCache();
          c.minBytesSize = 0;
          c.unloadPercent = 1;
          c.maxBytesSize = Math.max(c.maxBytesSize, FOTO_MB);
        }
        F2.nRapido = Math.min(F2.nRapido, F2.faces.length);
        this._pFfim = false;   // the loading bar comes back for the new side
        this._pF = 0;
        F2.tR0 = agora;
        F2.quietosR = 0;
        F2.semFilaR = 0;
        for (const f of novas) {
          F2.faces.push(f);
          F2.alvos.push({ A: alvo(FOTO_LADO), W: alvo(FOTO_LADO_W) });
          F2.mats.push(new THREE.Matrix4().multiplyMatrices(F2.cams[f].projectionMatrix, F2.cams[f].matrixWorldInverse));
        }
      }
    }
    if (F2.feito || !F2.faces.length) {
      if (!F2.faces.length && !F2.feito) {
        F2.feito = true;
      }
      return;
    }
    this.planosPreparar();
    if (this.planos && this.planos.estado !== "pronto" && this.planos.estado !== "off") {
      if (this.planos.estado === "assando") {
        const fc = this.planos.faces[this.planos.i];
        this.s.tomar(this, this.s.escena, F2.matriz || this.matriz, fc.cam || F2.cams[0], ERRO_FOTO);
        if (this._planosPasso(true)) {
          this.s.escena.updateMatrixWorld(true);
          this.s.tiles.update();
          this._planosDepois();
        }
      }
      this.acordar();
      return;
    }
    if (F2.nRapido < F2.faces.length) {
      const L0 = FOTO_LADO, t2 = this.s.tiles, fr = F2.nRapido, base2 = F2.cams[F2.faces[fr]];
      if (!F2.selR) F2.selR = new THREE.PerspectiveCamera(90, 1, 3, RAIO);
      const cam2 = F2.selR;
      cam2.quaternion.copy(base2.quaternion);
      cam2.position.set(0, 0, 0);
      cam2.up.copy(base2.up);
      const rgR = SO_RAPIDA ? this._regAtual(F2) : { x: 0, y: 0, w: L0 };
      if (rgR.w < L0) cam2.setViewOffset(L0, L0, rgR.x, rgR.y, rgR.w, rgR.w);
      else cam2.clearViewOffset();
      cam2.updateProjectionMatrix();
      cam2.updateMatrixWorld(true);
      this.s.tomar(this, this.s.escena, F2.matriz || this.matriz, cam2, ERRO_RAPIDO);
      this._planosAplica();
      if (t2.cameras.length !== 1 || t2.cameras[0] !== cam2) {
        for (const c of [...t2.cameras]) t2.deleteCamera(c);
        t2.setCamera(cam2);
      }
      t2.setResolution(cam2, rgR.w, rgR.w);
      this.s.escena.updateMatrixWorld(true);
      t2.update();
      const st2 = t2.stats, pend2 = st2.queued + st2.downloading + st2.parsing, tempo2 = agora - F2.tR0;
      F2.semFilaR = pend2 === 0 ? (F2.semFilaR || 0) + 1 : 0;
      F2.quietosR = pend2 === 0 && (t2.loadProgress === void 0 || t2.loadProgress >= 1 || F2.semFilaR >= 30) ? (F2.quietosR || 0) + 1 : 0;
      F2.prog = Math.min(0.99, (fr + 0.5) / F2.faces.length) * (SO_RAPIDA ? 1 : 0.5);
      if (F2.quietosR >= 3 && tempo2 > 150 && SO_RAPIDA && tempo2 <= 12e4) {   // 03/12: quiet with refused tiles -> free and load again, or 4 smaller regions
        const dec = this._regDecide(F2, rgR);
        if (dec !== "pinta") {
          F2.log.push({ f: F2.faces[fr], reg: [rgR.x, rgR.y, rgR.w], [dec]: true, ms: Math.round(tempo2) });
          if (dec === "divide") F2.tR0 = agora;
          F2.quietosR = 0; F2.semFilaR = 0;
          this.acordar();
          return;
        }
      }
      if (F2.quietosR >= 3 && tempo2 > 150 || tempo2 > (SO_RAPIDA ? 12e4 : 15e3)) {   // 25/11: no cut at 15 s (half-loaded face = blocks in the horizon)
        const r = this.r, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ant = r.getRenderTarget(), al = F2.alvos[fr];
        const R = this.s.recorte, luz0 = R.luz.value.clone(), noite0 = R.noite.value, grade0 = R.grade.value.clone();
        r.setClearColor(0, 0);
        this._semFantasma();
        for (const [rt, lado, liga] of [[al.A, FOTO_LADO, true], [al.W, FOTO_LADO_W, false]]) {
          if (liga) {
            R.luz.value.set(1, 1, 1);
            R.noite.value = 0;
            R.grade.value.set(1, 1, 1, 0.18);
          } else {
            R.luz.value.set(0, 0, 0);
            R.noite.value = 1;
          }
          F2.limpos.add(rt);
          rt.scissorTest = false;
          rt.viewport.set(0, 0, lado, lado);
          r.setRenderTarget(rt);
          if (!F2.pintou) r.clear();
          if (rgR.w < L0) {   // 03/12: region rect (y from the top, as setViewOffset); the target's origin is bottom-left
            const e = lado / L0, ls = Math.round(rgR.w * e), x = Math.round(rgR.x * e), y = lado - Math.round(rgR.y * e) - ls;
            rt.viewport.set(x, y, ls, ls); rt.scissor.set(x, y, ls, ls); rt.scissorTest = true; r.setRenderTarget(rt);
            if (F2.pintou) r.clear();
          }
          r.render(this.s.escena, cam2);
          rt.scissorTest = false;
          rt.viewport.set(0, 0, lado, lado);
        }
        R.luz.value.copy(luz0);
        R.noite.value = noite0;
        R.grade.value.copy(grade0);
        r.setRenderTarget(ant);
        r.setClearColor(cc, ca);
        F2.log.push({ f: F2.faces[fr], reg: [rgR.x, rgR.y, rgR.w], rapido: true, ms: Math.round(tempo2), vis: st2.visible, recusadas: st2.refused || 0 });
        if (SO_RAPIDA) {
          F2.pintou = (F2.pintou || 0) + 1; F2.libera = 0; F2.regs.shift();
          if (F2.regs.length) {   // next region of the same face (03/12)
            F2.tR0 = agora; F2.quietosR = 0; F2.semFilaR = 0;
            this.acordar();
            return;
          }
          F2.regs = null;
        }
        F2.nRapido++;
        F2.tR0 = agora;
        F2.quietosR = 0;
        F2.semFilaR = 0;
        F2.i = Math.max(F2.nRapido, F2.k);
        F2.t0 = agora;
        if (F2.nRapido >= (SO_RAPIDA ? 1 : F2.faces.length) && !this.pronto) {   // 25/11: the city shows with the first face (the one on screen)
          this.pronto = true;
          this.tPronto = agora;
        }
        this.atualizaCredito();
        if (SO_RAPIDA && F2.nRapido >= F2.faces.length) {   // 25/11: done after the quick pass (see ERRO_RAPIDO)
          F2.feito = true;
          STATUS.tiles = st2.visible || 0;
          if (capacidade().nivel === "topo") this.restauraCache();
          else this.soltaCache();
          try {
            localStorage.removeItem(chaveLocal("tabela3d-foto-ativa"));
          } catch (e) {
          }
        }
      }
      this.acordar();
      return;
    }
    const N = FOTO_N, L = FOTO_LADO;
    if (!F2.fila) {
      F2.fila = [];
      for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) F2.fila.push([k * L / N, j * L / N, L / N]);
      F2.feitosF = 0;
    }
    const [x, y, w] = F2.fila[0];
    const t = this.s.tiles, base = F2.cams[F2.faces[F2.k]];
    if (!F2.sel) F2.sel = new THREE.PerspectiveCamera(90, 1, 3, RAIO);
    const cam = F2.sel;
    cam.quaternion.copy(base.quaternion);
    cam.position.set(0, 0, 0);
    cam.up.copy(base.up);
    cam.setViewOffset(L, L, x, y, w, w);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.s.tomar(this, this.s.escena, F2.matriz || this.matriz, cam, ERRO_FOTO);
    this._planosAplica();
    if (t.cameras.length !== 1 || t.cameras[0] !== cam) {
      for (const c of [...t.cameras]) t.deleteCamera(c);
      t.setCamera(cam);
    }
    t.setResolution(cam, w, w);
    this.s.escena.updateMatrixWorld(true);
    t.update();
    const st = t.stats, pend = st.queued + st.downloading + st.parsing, tempo = agora - F2.t0;
    F2.prog = (F2.k + Math.min(0.99, F2.feitosF / (L * L))) / F2.faces.length;
    F2.semFila = pend === 0 ? (F2.semFila || 0) + 1 : 0;
    F2.quietos = pend === 0 && (t.loadProgress === void 0 || t.loadProgress >= 1 || F2.semFila >= 30) ? (F2.quietos || 0) + 1 : 0;
    const cheio = t.lruCache.isFull();
    if (cheio && w > FOTO_MIN && tempo > 300) {
      F2.fila.shift();
      const h = w / 2;
      F2.fila.unshift([x, y, h], [x + h, y, h], [x, y + h, h], [x + h, y + h, h]);
      const c = t.lruCache, mx = c.maxBytesSize;
      for (const k of [...t.cameras]) t.deleteCamera(k);
      c.maxBytesSize = 1;
      this.s.esvaziar();
      c.maxBytesSize = mx;
      F2.t0 = agora;
      F2.quietos = 0;
      this.acordar();
      return;
    }
    if (F2.quietos >= 3 && tempo > 200 || cheio && pend === 0 && tempo > 12e3 || tempo > 6e4) {
      F2.quietos = 0;
      F2.log.push({ f: F2.faces[F2.k], r: F2.reg, ms: Math.round(tempo), cheio: t.lruCache.isFull(), mb: Math.round(t.lruCache.cachedBytes / 1048576), vis: st.visible });
      const r = this.r, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ant = r.getRenderTarget(), al = F2.alvos[F2.k];
      const R = this.s.recorte, luz0 = R.luz.value.clone(), noite0 = R.noite.value, grade0 = R.grade.value.clone();
      r.setClearColor(0, 0);
      const pinta = (rt, lado, ms) => {
        const k = lado / L, vx = Math.round(x * k), vy = Math.round((L - y - w) * k), vw = Math.round(w * k);
        if (!F2.limpos.has(rt)) {
          F2.limpos.add(rt);
          rt.scissorTest = false;
          rt.viewport.set(0, 0, lado, lado);
          r.setRenderTarget(rt);
          r.clear();
        }
        if (ms) {
          r.setRenderTarget(this._alvoMS(vw));
          r.clear();
          r.render(this.s.escena, cam);
        }
        rt.viewport.set(vx, vy, vw, vw);
        rt.scissor.set(vx, vy, vw, vw);
        rt.scissorTest = true;
        r.setRenderTarget(rt);
        r.clear();
        if (ms) r.render(this._copiaMS.cena, this._copiaMS.cam);
        else r.render(this.s.escena, cam);
        rt.scissorTest = false;
        rt.viewport.set(0, 0, lado, lado);
      };
      this._semFantasma();
      R.luz.value.set(1, 1, 1);
      R.noite.value = 0;
      R.grade.value.set(1, 1, 1, 0.18);
      pinta(al.A, FOTO_LADO, C8.msaa > 0);
      R.luz.value.set(0, 0, 0);
      R.noite.value = 1;
      pinta(al.W, FOTO_LADO_W);
      R.luz.value.copy(luz0);
      R.noite.value = noite0;
      R.grade.value.copy(grade0);
      r.setRenderTarget(ant);
      r.setClearColor(cc, ca);
      this.atualizaCredito();
      {
        const c = t.lruCache, mx = c.maxBytesSize;
        if (c.cachedBytes > mx * 0.7) {
          for (const k of [...t.cameras]) t.deleteCamera(k);
          c.maxBytesSize = 1;
          this.s.esvaziar();
          c.maxBytesSize = mx;
        }
      }
      F2.fila.shift();
      F2.feitosF += w * w;
      F2.reg++;
      F2.t0 = agora;
      if (!F2.fila.length) {
        F2.fila = null;
        F2.reg = 0;
        F2.k++;
      }
      F2.i = Math.max(F2.nRapido >= 99 ? 0 : F2.nRapido, F2.k);
      if (F2.k >= 1 && !this.pronto && !RAPIDO) {
        this.pronto = true;
        this.tPronto = agora;
      }
      if (F2.k >= F2.faces.length && !F2.extras && F2.faces.length < 4) {
        F2.extras = true;
        const p0 = F2.faces[0], viz = p0 < 2 ? [4, 5] : p0 > 3 ? [0, 1] : [];
        const add = [...viz, 3].filter((f) => !F2.faces.includes(f)).slice(0, 4 - F2.faces.length);
        const alvo2 = (lado) => {
          const c = new THREE.WebGLRenderTarget(lado, lado, { type: THREE.UnsignedByteType, generateMipmaps: false, depthBuffer: true });
          c.texture.colorSpace = THREE.SRGBColorSpace;
          c.texture.minFilter = c.texture.magFilter = THREE.LinearFilter;
          return c;
        };
        for (const f of add) {
          F2.faces.push(f);
          F2.alvos.push({ A: alvo2(FOTO_LADO), W: alvo2(FOTO_LADO_W) });
          F2.mats.push(new THREE.Matrix4().multiplyMatrices(F2.cams[f].projectionMatrix, F2.cams[f].matrixWorldInverse));
        }
        if (add.length) {
          F2.fundo = true;
          if (!this.pronto) {
            this.pronto = true;
            this.tPronto = agora;
          }
        }
      }
      if (F2.k >= F2.faces.length) {
        F2.feito = true;
        this._soltaMS();
        cam.clearViewOffset();
        if (!this.pronto) {
          this.pronto = true;
          this.tPronto = agora;
        }
        STATUS.tiles = st.visible || 0;
        if (capacidade().nivel === "topo") this.restauraCache();
        else this.soltaCache();
        try {
          localStorage.removeItem(chaveLocal("tabela3d-foto-ativa"));
        } catch (e) {
        }
      }
    }
    this.acordar();
  }
  _alvoMS(lado) {
    const ns = Math.min(C8.msaa, this.r.capabilities.maxSamples || 0);
    if (!this._ms || this._ms.width !== lado || this._ms.samples !== ns) {
      if (this._ms) this._ms.dispose();
      this._ms = new THREE.WebGLRenderTarget(lado, lado, { type: THREE.UnsignedByteType, samples: ns, generateMipmaps: false, depthBuffer: true });
      this._ms.texture.colorSpace = THREE.SRGBColorSpace;
      this._ms.texture.minFilter = this._ms.texture.magFilter = THREE.NearestFilter;
    }
    if (!this._copiaMS) {
      const m = new THREE.ShaderMaterial({
        uniforms: { t: { value: null } },
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false,
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: "uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv);\n#include <colorspace_fragment>\n}"
      });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
      q.frustumCulled = false;
      const cena = new THREE.Scene();
      cena.add(q);
      this._copiaMS = { cena, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m };
    }
    this._copiaMS.m.uniforms.t.value = this._ms.texture;
    return this._ms;
  }
  _soltaMS() {
    if (this._ms) {
      this._ms.dispose();
      this._ms = null;
    }
  }
  planosPreparar() {
    const R = this.s.recorte;
    if (!C8.planos || !R.ecefParaB5 || !this.matriz) {
      if (this.planos) this.planosLimpa();
      return;
    }
    const chave = (this.unidadeChave || [this.ref.lat, this.ref.lon, this.ref.h].join("|")) + "|" + C8.planosR;
    if (this.planos && this.planos.chave === chave) return;
    this.planosLimpa();
    const P = this.planos = { chave, estado: "dados", faces: [], caixas: [], i: 0 };
    if (!PLANOS_DADOS) PLANOS_DADOS = fetch("assets/entorno/vizinhos-planos.json").then((r) => r.ok ? r.json() : null).catch(() => null);
    PLANOS_DADOS.then((D) => {
      if (this.planos !== P) return;
      if (!D || !D.partes) {
        P.estado = "off";
        return;
      }
      this._planosMonta(D);
      this.acordar();
    });
  }
  _planosMonta(D) {
    const P = this.planos, R = this.s.recorte;
    const paraB5 = new THREE.Matrix4().copy(R.ecefParaB5).multiply(this.matriz.clone().invert());
    const olho = new THREE.Vector3(0, 0, 0).applyMatrix4(paraB5);
    P.olho = olho.toArray().map((x) => +x.toFixed(2));
    const dist = (p) => {
      const c = Math.cos(p.a), s = Math.sin(p.a), dx = olho.x - p.c[0], dz = olho.z - p.c[1];
      const qx = dx * c + dz * s, qz = -dx * s + dz * c;
      return Math.hypot(Math.max(Math.abs(qx) - p.h[0], 0), Math.max(Math.abs(qz) - p.h[1], 0));
    };
    const sel = D.partes.filter((p) => p.fill >= 0.7 && p.y[1] - p.y[0] >= 6).map((p) => ({ p, d: dist(p) })).filter((x) => x.d < C8.planosR && x.d > 2).sort((a, b) => a.d - b.d).slice(0, 8);
    const Y = new THREE.Vector3(0, 1, 0);
    for (const { p, d } of sel) {
      const c = Math.cos(p.a), s = Math.sin(p.a), U = new THREE.Vector3(c, 0, s), W = new THREE.Vector3(-s, 0, c);
      const C0 = new THREE.Vector3(p.c[0], (p.y[0] + p.y[1]) / 2, p.c[1]), alt = p.y[1] - p.y[0];
      P.caixas.push({ id: p.id, n: p.n, d: +d.toFixed(1), c: p.c, h: p.h, a: p.a, y: p.y });
      for (const [N, hn, ho] of [[U, p.h[0], p.h[1]], [U.clone().negate(), p.h[0], p.h[1]], [W, p.h[1], p.h[0]], [W.clone().negate(), p.h[1], p.h[0]]]) {
        const centro = C0.clone().addScaledVector(N, hn);
        if (new THREE.Vector3().subVectors(olho, centro).dot(N) < 0.5) continue;
        const dirF = N.clone().negate(), dir = new THREE.Vector3().crossVectors(dirF, Y).normalize();
        P.faces.push({ id: p.id, centro, n: N.clone(), up: Y.clone(), dir, larg: 2 * ho, alt });
      }
      if (olho.y > p.y[1] + 1) {
        const centro = new THREE.Vector3(p.c[0], p.y[1], p.c[1]), dir = new THREE.Vector3().crossVectors(new THREE.Vector3(0, -1, 0), W).normalize();
        P.faces.push({ id: p.id, centro, n: Y.clone(), up: W.clone(), dir, larg: 2 * p.h[0], alt: 2 * p.h[1], teto: true });
      }
    }
    P.estado = P.faces.length ? "assando" : "off";
    P.t0 = performance.now();
    if (typeof window !== "undefined") window.__g3dPlanos = { olho: P.olho, caixas: P.caixas, faces: P.faces.length };
  }
  _planosParaL() {
    return new THREE.Matrix4().copy(this.s.tiles.group.matrix).multiply(new THREE.Matrix4().copy(this.s.recorte.ecefParaB5).invert());
  }
  _planosPasso(exclusivo) {
    const P = this.planos;
    if (!P || P.estado !== "assando") return false;
    const t = this.s.tiles, f = P.faces[P.i], ML = this._planosParaL(), D = 10;
    if (!f.cam) {
      f.w = Math.max(32, Math.min(1024, Math.round(f.larg * C8.planosPx)));
      f.h = Math.max(32, Math.min(1024, Math.round(f.alt * C8.planosPx)));
      f.cam = new THREE.OrthographicCamera(-f.larg / 2, f.larg / 2, f.alt / 2, -f.alt / 2, D - 5, D + 6);
      f.rt = new THREE.WebGLRenderTarget(f.w, f.h, { type: THREE.UnsignedByteType, generateMipmaps: true, depthBuffer: true, samples: Math.min(4, this.r.capabilities.maxSamples || 0) });
      f.rt.texture.colorSpace = THREE.SRGBColorSpace;
      f.rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
      f.rt.texture.magFilter = THREE.LinearFilter;
      f.rt.texture.anisotropy = 8;
      f.t0 = performance.now();
      f.q = 0;
    }
    const pos = f.centro.clone().addScaledVector(f.n, D).applyMatrix4(ML), alvo = f.centro.clone().applyMatrix4(ML);
    f.cam.position.copy(pos);
    f.cam.up.copy(f.up).transformDirection(ML);
    f.cam.lookAt(alvo);
    f.cam.updateMatrixWorld(true);
    if (exclusivo) {
      if (t.cameras.length !== 1 || t.cameras[0] !== f.cam) {
        for (const c of [...t.cameras]) t.deleteCamera(c);
        t.setCamera(f.cam);
      }
    } else if (!t.cameras.includes(f.cam)) t.setCamera(f.cam);
    t.setResolution(f.cam, f.w, f.h);
    return true;
  }
  _planosDepois() {
    const P = this.planos;
    if (!P || P.estado !== "assando") return;
    const t = this.s.tiles, f = P.faces[P.i], st = t.stats, pend = st.queued + st.downloading + st.parsing, agora = performance.now();
    f.q = pend === 0 ? f.q + 1 : 0;
    if (!(f.q >= 4 && agora - f.t0 > 300 || agora - f.t0 > 2e4)) {
      this.acordar();
      return;
    }
    const r = this.r, R = this.s.recorte, ant = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    const luz0 = R.luz.value.clone(), noite0 = R.noite.value, grade0 = R.grade.value.clone(), viz0 = R.vizN.value;
    this._semFantasma();
    R.luz.value.set(1, 1, 1);
    R.noite.value = 0;
    R.grade.value.set(1, 1, 1, 0.18);
    R.vizN.value = 0;
    if (this._planosG) this._planosG.visible = false;
    this.s.escena.updateMatrixWorld(true);
    r.setRenderTarget(f.rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.s.escena, f.cam);
    r.setRenderTarget(ant);
    r.setClearColor(cc, ca);
    R.luz.value.copy(luz0);
    R.noite.value = noite0;
    R.grade.value.copy(grade0);
    R.vizN.value = viz0;
    if (this._planosG) this._planosG.visible = true;
    if (t.cameras.includes(f.cam)) t.deleteCamera(f.cam);
    f.ms = Math.round(agora - f.t0);
    P.i++;
    if (P.i >= P.faces.length) this._planosFim();
    this.acordar();
  }
  _planosFim() {
    const P = this.planos, g = this._planosG = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.name = "g3d-planos";
    for (const f of P.faces) {
      const a = f.dir.clone().multiplyScalar(f.larg / 2), b = f.up.clone().multiplyScalar(f.alt / 2), c = f.centro;
      const v = [c.clone().sub(a).sub(b), c.clone().add(a).sub(b), c.clone().add(a).add(b), c.clone().sub(a).add(b)];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(v.flatMap((p) => p.toArray()), 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.MeshBasicMaterial({ map: f.rt.texture, side: THREE.DoubleSide, color: C8.planosDbg ? 16740464 : 16777215 });
      m.onBeforeCompile = (sh) => {
        this.s.shaderRecorte(sh);
        sh.fragmentShader = "#define G3D_PLANO\n" + sh.fragmentShader.replace(NIT_GLSL, PLANO_MAP_GLSL);
      };
      m.customProgramCacheKey = () => "g3d-plano";
      const me = new THREE.Mesh(geo, m);
      me.frustumCulled = false;
      g.add(me);
    }
    this.s.escena.add(g);
    P.estado = "pronto";
    P.ms = Math.round(performance.now() - P.t0);
    if (typeof window !== "undefined" && window.__g3dPlanos) {
      window.__g3dPlanos.ms = P.ms;
      window.__g3dPlanos.pronto = true;
    }
  }
  _planosAplica() {
    const P = this.planos, R = this.s.recorte;
    if (!P || P.estado !== "pronto" || !this._planosG) {
      R.vizN.value = 0;
      return;
    }
    this._planosG.matrix.copy(this._planosParaL());
    this._planosG.matrixWorldNeedsUpdate = true;
    P.caixas.forEach((k, i) => {
      R.viz.value[2 * i].set(k.c[0], k.c[1], k.h[0] + 1.5, k.h[1] + 1.5);
      R.viz.value[2 * i + 1].set(Math.cos(k.a), Math.sin(k.a), k.y[0] + 0.5, k.y[1] + 0.3);
    });
    R.vizN.value = P.caixas.length;
  }
  planosLimpa() {
    const P = this.planos;
    this.planos = null;
    this.s.recorte.vizN.value = 0;
    if (this._planosG) {
      this.s.escena.remove(this._planosG);
      this._planosG.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      this._planosG = null;
    }
    if (P) for (const f of P.faces) {
      if (f.rt) f.rt.dispose();
      if (f.cam && this.s.tiles.cameras.includes(f.cam)) this.s.tiles.deleteCamera(f.cam);
    }
  }
  refazerFoto() {
    if (this.foto) {
      this.foto.chave = null;
      this.foto.feito = false;
    }
    this.acordar();
  }
  _guardaCache() {
    const c = this.s.tiles.lruCache;
    if (!this._cache0) this._cache0 = { min: c.minBytesSize, max: c.maxBytesSize, pct: c.unloadPercent };
  }
  // 03/12: region queue of one face (regs / pintou / libera on the photo object). Grid FOTO_SUB x FOTO_SUB.
  _regAtual(o) {
    if (!o.regs || !o.regs.length) {
      const w = FOTO_LADO / FOTO_SUB; o.regs = [];
      for (let j = 0; j < FOTO_SUB; j++) for (let i = 0; i < FOTO_SUB; i++) o.regs.push({ x: i * w, y: j * w, w });
      o.pintou = 0; o.libera = 0;
    }
    return o.regs[0];
  }
  // quiet region: "pinta" | "espera" (tiles refused by the full cache: free the unused ones and load again, 3x) | "divide" (4 halves)
  _regDecide(o, rg) {
    const c = this.s.tiles.lruCache;
    if (!((this.s.tiles.stats.refused || 0) > 0)) return "pinta";
    if ((o.libera || 0) < 3) { o.libera = (o.libera || 0) + 1; c.unloadUnusedContent(); return "espera"; }
    if (rg.w / 2 < FOTO_MIN_REG) return "pinta";
    const h = rg.w / 2;
    o.regs.splice(0, 1, { x: rg.x, y: rg.y, w: h }, { x: rg.x + h, y: rg.y, w: h }, { x: rg.x, y: rg.y + h, w: h }, { x: rg.x + h, y: rg.y + h, w: h });
    o.libera = 0;
    return "divide";
  }
  soltaCache() {
    if (capacidade().nivel === "topo") return;
    const t = this.s.tiles, c = t.lruCache;
    this._guardaCache();
    for (const k of [...t.cameras]) t.deleteCamera(k);
    c.minBytesSize = 0;
    c.maxBytesSize = 1;
    c.unloadPercent = 1;
    this.s.esvaziar();
    this._solto = true;
  }
  restauraCache() {
    if (!this._cache0) return;
    const c = this.s.tiles.lruCache;
    c.minBytesSize = this._cache0.min;
    c.maxBytesSize = this._cache0.max;
    c.unloadPercent = this._cache0.pct;
    this._solto = false;
  }
  progressoFoto(ver) {
    const el = this.carga, F2 = this.foto;
    if (!el || !F2) return;
    if (F2.chave !== this._pFchave) {
      this._pFchave = F2.chave;
      this._pF = 0;
      this._pFfim = false;
    }
    this._pF = Math.max(this._pF || 0, F2.feito ? 1 : F2.prog);
    if (F2.feito && !F2.fundo && !this._pFfim && !el.hidden) {
      this._pFfim = true;
      el.querySelector("b").style.width = "100%";
      setTimeout(() => {
        el.hidden = true;
      }, 900);
      return;
    }
    if (this._pFfim) return;
    const mostra = ver && !F2.feito && !F2.fundo;
    if (el.hidden === mostra) el.hidden = !mostra;
    if (mostra) el.querySelector("b").style.width = Math.round(4 + 96 * this._pF) + "%";
  }
  opacidade() {
    return this.pronto ? Math.min(1, (performance.now() - this.tPronto) / 800) : 0;
  }
  recomeca() {
    this.pronto = false;
    this._lote = null;
    this._quieto = 0;
    this._fase1 = true;
    this._t1 = null;
    this._q1 = 0;
    this._fim = false;
    if (this._some) {
      clearTimeout(this._some);
      this._some = 0;
    }
  }
  _faseAtualiza() {
    if (FASE1_K <= 1) return;
    const t = this.s.tiles, st = t.stats, pend = st.queued + st.downloading + st.parsing, agora = performance.now();
    if (this._t1 == null) this._t1 = agora;
    this._q1 = pend === 0 ? (this._q1 || 0) + 1 : 0;
    if (this._fase1 === false) return;
    const quieto = this._q1 >= 15 && (t.loadProgress === void 0 || t.loadProgress >= 1 || this._q1 >= 30);
    if (st.visible > 0 && quieto || t.lruCache.isFull() || agora - this._t1 > 8e3 && st.visible >= 30) {
      this._fase1 = false;
      this._q1 = 0;
      this._fase1ms = Math.round(agora - this._t1);
      if (!this.pronto) {
        this.pronto = true;
        this.tPronto = agora;
      }
      this.acordar();
    }
  }
  progresso(janelaNaTela) {
    const st = this.s.tiles.stats, pend = st.queued + st.downloading + st.parsing, el = this.carga;
    if (!el) return;
    const barra = el.querySelector("b");
    if (FASE1_K > 1) {
      if (this._fim) return;
      if (!this.pronto && st.visible >= 100) {
        this.pronto = true;
        this.tPronto = performance.now();
      }
      if (!this._lote) this._lote = { base: st.loaded, p: 0, b2: null };
      const Lt = this._lote;
      let f;
      if (this._fase1 !== false) {
        const fe = Math.max(0, st.loaded - Lt.base);
        f = pend > 0 ? 0.6 * fe / (fe + pend) : Lt.p;
      } else {
        if (Lt.b2 == null) Lt.b2 = st.loaded;
        const fe = Math.max(0, st.loaded - Lt.b2);
        f = 0.6 + 0.4 * (pend > 0 ? fe / (fe + pend) : 1);
      }
      Lt.p = Math.max(Lt.p, Math.min(f, this._fase1 !== false ? 0.6 : 0.99));
      const ver2 = !!janelaNaTela;
      if (this._fase1 === false && this._q1 >= 15 && (this.s.tiles.loadProgress === void 0 || this.s.tiles.loadProgress >= 1 || this._q1 >= 30)) {
        this._fim = true;
        barra.style.width = "100%";
        if (ver2) el.hidden = false;
        this._some = setTimeout(() => {
          el.hidden = true;
          this._some = 0;
        }, 900);
        return;
      }
      if (el.hidden === ver2) el.hidden = !ver2;
      if (ver2) barra.style.width = Math.round(4 + 96 * Lt.p) + "%";
      return;
    }
    if (pend > 0) {
      if (!this._lote) this._lote = { base: st.loaded, p: 0 };
      const feitos = Math.max(0, st.loaded - this._lote.base);
      this._lote.p = Math.max(this._lote.p, feitos / (feitos + pend));
      clearTimeout(this._some);
      this._some = 0;
    }
    this._quieto = pend === 0 ? (this._quieto || 0) + 1 : 0;
    const feitosL = this._lote ? Math.max(0, st.loaded - this._lote.base) : 0;
    const loteOk = !!this._lote && feitosL + pend >= 200 && feitosL / (feitosL + pend) >= 0.85;
    if (!this.pronto && st.visible > 0 && (pend === 0 && this._quieto >= 15 || loteOk || st.visible >= 100 || this.s.tiles.lruCache.isFull())) {
      this.pronto = true;
      this.tPronto = performance.now();
    }
    if (pend === 0) {
      if (this._lote && !this._some) {
        barra.style.width = "100%";
        this._some = setTimeout(() => {
          el.hidden = true;
          this._lote = null;
          this._some = 0;
        }, 900);
      }
      return;
    }
    const ver = !!janelaNaTela;
    if (el.hidden === ver) el.hidden = !ver;
    if (ver) barra.style.width = Math.round(4 + 96 * this._lote.p) + "%";
  }
  acordar() {
    this.ocioso = 0;
    if (this._laco || !this.ativo) return;
    const passo = () => {
      this._laco = 0;
      if (!this.ativo) return;
      if (this.s.pausa360 && this.s.pausa360()) return;
      const t = this.s.tiles, st = t.stats || {};
      const ocupado = (st.queued || 0) + (st.downloading || 0) + (st.parsing || 0) > 0 || t.loadProgress !== void 0 && t.loadProgress < 1;
      this.aoMudar();
      this.ocioso = ocupado ? 0 : this.ocioso + 1;
      if (this.ocioso < 30 && !this._laco) this._laco = requestAnimationFrame(passo);
    };
    this._laco = requestAnimationFrame(passo);
  }
  montaCredito() {
    const d = document.createElement("div");
    d.className = "t360-g3d g3d-cred";
    d.innerHTML = htmlCredito("Vista da janela: Google Maps<br>apartamento: render ilustrativo");
    this.carga = document.createElement("div");
    this.carga.className = "t360-g3d-carga";
    this.carga.hidden = true;
    this.carga.innerHTML = "<span>Montando a vista real da cidade</span><i><b></b></i>";
    return d;
  }
  atualizaCredito() {
    const out = [];
    this.s.tiles.getAttributions(out);
    const txt = textoDados(out);
    const el = this.credito.querySelector(".g3d-attr");
    if (el && el.textContent !== txt) el.textContent = txt;
  }
  liberar() {
    registra("janela: vista liberada");
    this.ativo = false;
    if (this._laco) cancelAnimationFrame(this._laco);
    for (const ev of ["load-model", "tiles-load-end", "needs-update", "tile-visibility-change"]) this.s.tiles.removeEventListener(ev, this._aoCarregar);
    if (this.s.dono === this) {
      for (const c of [...this.s.tiles.cameras]) this.s.tiles.deleteCamera(c);
      this.s.dono = null;
    }
    if (this.rt) this.rt.dispose();
    if (this.rtV) this.rtV.dispose();
    if (this.foto) {
      for (const a of this.foto.alvos) {
        a.A.dispose();
        a.W.dispose();
      }
      this.foto = null;
    }
    this._soltaMS();
    this.planosLimpa();
    try {
      localStorage.removeItem(chaveLocal("tabela3d-foto-ativa"));
    } catch (e) {
    }
    this.restauraCache();
    this.credito.remove();
    if (this.carga) this.carga.remove();
  }
}
const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tG;
uniform sampler2D tM;
uniform vec2 res;
uniform vec3 ganho;
uniform float forca;
uniform vec3 ceuTopo;
uniform vec3 ceuHoriz;
uniform sampler2D fA0; uniform sampler2D fA1; uniform sampler2D fA2; uniform sampler2D fA3;
uniform sampler2D fW0; uniform sampler2D fW1; uniform sampler2D fW2; uniform sampler2D fW3;
uniform mat4 fM[4];
uniform float nF;
uniform float nOk;
uniform vec3 luzBase;
uniform float luzesN;
uniform float usaCubo;
uniform float rumoB;
uniform vec4 gradeF;
uniform vec2 ombro;
uniform float despre; // C8: 1 = Google's pixels are premultiplied by coverage at the edges (MSAA): divide back
${GRADE_GLSL}// 08/10 glass of the facade seen from the balcony (Victor: the city reflected in it was gone; with Google's 3D): tV.r = glass,
uniform sampler2D tV;
uniform float usaVidro;
uniform float espelho;
uniform float forcaV;
uniform float kDiaV;
uniform sampler2D tPano;
uniform float panoSrgb;
uniform sampler2D tGV;
uniform float temJanela;
uniform vec3 caixaMin;
uniform vec3 caixaMax;
uniform float usaCaixa;
bool cubo(vec3 d, out vec4 g){
  float f = -d.x, r = -d.z;
  vec3 L = vec3(sin(rumoB) * f + cos(rumoB) * r, d.y, -(cos(rumoB) * f - sin(rumoB) * r));
  g = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    if (float(k) >= nOk) break;
    vec4 c = fM[k] * vec4(L, 1.0);
    if (c.w <= 0.0) continue;
    vec2 q = c.xy / c.w;
    if (abs(q.x) > 1.0 || abs(q.y) > 1.0) continue;
    vec2 uv = q * 0.5 + 0.5; vec4 a; vec3 w;
    if (k == 0) { a = texture2D(fA0, uv); w = texture2D(fW0, uv).rgb; }
    else if (k == 1) { a = texture2D(fA1, uv); w = texture2D(fW1, uv).rgb; }
    else if (k == 2) { a = texture2D(fA2, uv); w = texture2D(fW2, uv).rgb; }
    else { a = texture2D(fA3, uv); w = texture2D(fW3, uv).rgb; }
    vec3 ac = despre > 0.5 && a.a > 0.0 ? a.rgb / a.a : a.rgb;
    g = vec4(g3dGrade(ac * luzBase, gradeF) + w * luzesN, a.a);
    return true;
  }
  return false;
}
vec3 paraSrgb(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  float m = texture2D(tM, vUv).r;
  float phi = vUv.x * 6.28318530718, th = 3.14159265359 * (1.0 - vUv.y);
  vec3 d = vec3(cos(phi) * sin(th), cos(th), sin(phi) * sin(th));
  vec3 ceu = mix(ceuHoriz, ceuTopo, smoothstep(0.5, 0.6, vUv.y));
  vec3 rgb = vec3(0.0); float a = 0.0; // premultiplied output (blend ONE, ONE_MINUS_SRC_ALPHA)
  if (m > 0.002 && temJanela > 0.5) { // the window: Google's city where the pano's 'fora' mask is open
    vec4 g; bool ok = true;
    if (usaCubo > 0.5) ok = cubo(d, g); else { g = texture2D(tG, gl_FragCoord.xy / res); if (despre > 0.5 && g.a > 0.0) g.rgb /= g.a; }
    if (ok) { float aw = m * forca; rgb += paraSrgb(mix(ceu, g3dOmbro(g.rgb * ganho, ombro), g.a)) * aw; a += aw;${typeof location !== "undefined" && /[?&]g3dburaco=1/.test(location.search) ? " if (vUv.y < 0.5 && g.a < 0.5) rgb = vec3(1.0, 0.0, 1.0) * aw;" : ""} } // face not shot yet: our render's city stays. 22/10 ITEM 8: ?g3dburaco=1 paints MAGENTA where Google drew nothing BELOW the horizon (the 'sky-coloured holes' under the balcony railing), for counting in tests
  }
  if (usaVidro > 0.5) {
    vec2 v = texture2D(tV, vUv).rg;
    if (v.r > 0.002) {
      vec4 g; bool ok = true;
      if (usaCubo > 0.5) ok = cubo(vec3(-d.x, d.y, d.z), g);
      else if (espelho > 0.5) { g = texture2D(tGV, vec2(res.x - gl_FragCoord.x, gl_FragCoord.y) / res); if (despre > 0.5 && g.a > 0.0) g.rgb /= g.a; }
      else ok = false;
      vec2 uvR = vec2(fract(0.5 - vUv.x), vUv.y); // the mirrored direction (forward flips) in the panorama's own uv
      if (usaCaixa > 0.5) { // R3a (Victor 13/10: 'reflete como se o piso da varanda nao existisse'): parallax of the balcony
        vec3 L = vec3(-d.x, d.y, -d.z); // forward, up, right
        vec3 Gp = L * (caixaMin.x / min(L.x, -1e-4)); // point on the glass plane behind the eye
        vec3 Rd = vec3(-L.x, L.y, L.z); Rd = mix(Rd, vec3(1e-5), step(abs(Rd), vec3(1e-6))); // no division by 0
        vec3 tA = (caixaMin - Gp) / Rd, tB = (caixaMax - Gp) / Rd, tF = max(tA, tB);
        float sx = max(min(min(tF.x, tF.y), tF.z), 0.0);
        vec3 P = Gp + Rd * sx; vec3 q = normalize(vec3(-P.x, P.y, -P.z)); // back to the scene frame
        float ph = atan(q.z, q.x); ph += step(ph, 0.0) * 6.28318530718;
        uvR = vec2(ph / 6.28318530718, 1.0 - acos(clamp(q.y, -1.0, 1.0)) / 3.14159265359);
      }
      float mR = smoothstep(0.1, 0.9, texture2D(tM, uvR).r);
      vec3 pR = texture2D(tPano, uvR).rgb; if (panoSrgb > 0.5) pR = pow(pR, vec3(2.2)); pR = min(pR, vec3(1.0));
      if (!ok) { g = vec4(0.0); ok = true; mR = 0.0; } // no picture of the city here yet: the balcony still reflects
      if (ok) {
        float w = v.r * (0.25 + 0.75 * v.g) * forcaV * forca;
        rgb += paraSrgb(mix(pR, mix(ceu, g3dOmbro(g.rgb * ganho, ombro), g.a), mR)) * w; a += w * kDiaV; // 08/10 Victor: the floor of the balcony blocks the city in the reflection
      }
    }
  }
  gl_FragColor = vec4(rgb, min(a, 1.0));
}`;
function materialSobreposicao() {
  const forcaV = +(typeof location !== "undefined" && new URLSearchParams(location.search).get("gvidro") || 0.4);
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      tG: { value: null },
      tM: { value: null },
      res: { value: new THREE.Vector2(1, 1) },
      ganho: { value: new THREE.Vector3(1, 1, 1) },
      forca: { value: 1 },
      fA0: { value: null },
      fA1: { value: null },
      fA2: { value: null },
      fA3: { value: null },
      fW0: { value: null },
      fW1: { value: null },
      fW2: { value: null },
      fW3: { value: null },
      fM: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
      nF: { value: 0 },
      nOk: { value: 0 },
      luzBase: { value: new THREE.Vector3(1, 1, 1) },
      luzesN: { value: 0 },
      usaCubo: { value: 0 },
      rumoB: { value: 0 },
      tV: { value: null },
      usaVidro: { value: 0 },
      tGV: { value: null },
      temJanela: { value: 1 },
      caixaMin: { value: new THREE.Vector3() },
      caixaMax: { value: new THREE.Vector3() },
      usaCaixa: { value: 0 },
      tPano: { value: null },
      panoSrgb: { value: 0 },
      espelho: { value: 0 },
      forcaV: { value: forcaV },
      kDiaV: { value: 1 },
      gradeF: { value: new THREE.Vector4(1, 1, 1, 0.18) },
      ombro: { value: new THREE.Vector2(0.6, 0) },
      despre: DESPRE,
      ceuTopo: { value: new THREE.Vector3(0.05, 0.15, 0.46) },
      ceuHoriz: { value: new THREE.Vector3(0.3, 0.44, 0.7) }
    }
  });
}
function ceuParaSol(el) {
  const e = Number.isFinite(el) ? el : -20;
  const dia = smooth(-2, 10, e), crep = smooth(-8, 0, e) * (1 - smooth(4, 14, e));
  const L = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  // 05/12 (owner: grey sky, 'por um ceu bonito de dia e de noite'): day deeper blue, night navy with a warm city glow at the horizon (same as the MORADIA)
  let topo = L([3e-3, 7e-3, 0.032], [0.05, 0.15, 0.46], dia), horiz = L([0.042, 0.028, 0.05], [0.3, 0.44, 0.7], dia);
  topo = L(topo, [0.16, 0.2, 0.42], crep * 0.5);
  horiz = L(horiz, [0.85, 0.6, 0.42], crep * 0.45);
  return { topo, horiz };
}
function ganhoParaSol(el, { dia = 1.35, noite = 0.14 } = {}) {
  const t = Math.min(1, Math.max(0, ((Number.isFinite(el) ? el : -12) + 4) / 14)), k = t * t * (3 - 2 * t);
  const tint = [0.55 + 0.45 * k, 0.68 + 0.32 * k, 1];
  const g = noite + (dia - noite) * k;
  return tint.map((x) => x * g);
}
function inflar(P, m) {
  const pts = P[0][0] === P[P.length - 1][0] && P[0][1] === P[P.length - 1][1] ? P.slice(0, -1) : P.slice();
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sg = area > 0 ? 1 : -1, n = pts.length, out = [];
  const nor = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [sg * dy / l, -sg * dx / l];
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i], n0 = nor(pts[(i - 1 + n) % n], p), n1 = nor(p, pts[(i + 1) % n]);
    let bx = n0[0] + n1[0], by = n0[1] + n1[1];
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;
    const k = Math.min(3, 1 / Math.max(0.33, bx * n1[0] + by * n1[1]));
    out.push([p[0] + bx * m * k, p[1] + by * m * k]);
  }
  return out;
}
async function ligarGoogleCena({ scene, camera, renderer, ref, aoMudar, esconder = [], mostrar = () => {
}, recorte = null }) {
  const s = await iniciarGoogle();
  if (!s) return null;
  const { tiles } = s;
  if (typeof window !== "undefined") window.__g3dTiles = tiles;
  const la = ref.lat * Math.PI / 180, lo = ref.lon * Math.PI / 180, b = ref.rumoX * Math.PI / 180;
  const e = [-Math.sin(lo), Math.cos(lo), 0];
  const n = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const u = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const ax = [0, 1, 2].map((i) => Math.sin(b) * e[i] + Math.cos(b) * n[i]);
  const az = [0, 1, 2].map((i) => Math.sin(b + Math.PI / 2) * e[i] + Math.cos(b + Math.PI / 2) * n[i]);
  const P = ecef(ref.lat, ref.lon, ref.h), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const m = new THREE.Matrix4();
  m.set(ax[0], ax[1], ax[2], -dot(ax, P), u[0], u[1], u[2], -dot(u, P), az[0], az[1], az[2], -dot(az, P), 0, 0, 0, 1);
  const g = tiles.group;
  g.renderOrder = -1;
  if (recorte && !/[?&]recorte=0/.test(location.search)) {
    s.recorte.min.value.copy(recorte.min);
    s.recorte.max.value.copy(recorte.max);
    s.recorte.ecefParaB5 = m.clone();
    s.recorte.liga.value = 1;
    if (recorte.lote && recorte.lote.length >= 3) {
      const L = inflar(recorte.lote, recorte.margemLote || 1.5).slice(0, 24);
      L.forEach((p, i) => s.recorte.lote.value[i].set(p[0], p[1]));
      s.recorte.loteN.value = L.length;
    }
    s._recFeito = false;
    if (s.atualizaRecorte) s.atualizaRecorte();
  }
  let ganhoCena = [1, 1, 1];
  const tam = new THREE.Vector2(), camSelFora = new THREE.PerspectiveCamera();
  let falhou = false, mostrando = false;
  const cred = document.createElement("div");
  cred.className = "g3d-cena g3d-cred";
  cred.style.cssText = "position:absolute;right:8px;bottom:120px;z-index:5;max-width:calc(100% - 16px);" + CRED_CSS;
  cred.innerHTML = htmlCredito("Cidade 3D: Google Maps<br>prédio em destaque: maquete própria");
  let credT = 0;
  const posCred = () => {
    const agora = performance.now();
    if (agora - credT < 300) return;
    credT = agora;
    const pai = renderer.domElement.parentElement.getBoundingClientRect();
    const vis = (q) => {
      const e2 = document.querySelector(q);
      return e2 && !e2.hidden && e2.offsetParent !== null ? e2.getBoundingClientRect() : null;
    };
    let topo = pai.bottom - 30, dir = 8;
    for (const q of ["#sol-painel", "#sol-painel .sol-dica", "#card", "#unidades"]) {
      const r = vis(q);
      if (!r || !r.height) continue;
      if (innerWidth >= 1e3 && (q === "#card" || q === "#unidades")) {
        dir = Math.max(dir, pai.right - r.left + 8);
        continue;
      }
      topo = Math.min(topo, r.top);
    }
    const baixo = Math.round(pai.bottom - topo + 8);
    cred.style.bottom = baixo + "px";
    cred.style.right = Math.round(dir) + "px";
    cred.style.left = "auto";
    if (recorte && recorte.min) {
      const xs = [], ys = [];
      for (const x of [recorte.min.x, recorte.max.x]) for (const y of [0, recorte.max.y]) for (const z of [recorte.min.z, recorte.max.z]) {
        vCred.set(x, y, z).project(camera);
        if (vCred.z > 1) continue;
        xs.push((vCred.x * 0.5 + 0.5) * pai.width);
        ys.push((-vCred.y * 0.5 + 0.5) * pai.height);
      }
      if (xs.length) {
        const T = [Math.min(...xs) - 6, Math.min(...ys) - 6, Math.max(...xs) + 6, Math.max(...ys) + 6];
        const w = cred.offsetWidth, h = cred.offsetHeight, y1 = pai.height - baixo, y0 = y1 - h;
        const toca = (x0, x1) => x0 < T[2] && x1 > T[0] && y0 < T[3] && y1 > T[1];
        if (toca(pai.width - dir - w, pai.width - dir) && !toca(8, 8 + w)) {
          cred.style.right = "auto";
          cred.style.left = "8px";
        }
      }
    }
  };
  const vCred = new THREE.Vector3();
  cred.hidden = true;
  renderer.domElement.parentElement.appendChild(cred);
  const carga = document.createElement("div");
  carga.style.cssText = "position:absolute;left:10px;top:132px;z-index:5;display:flex;flex-direction:column;gap:3px;padding:4px 8px;border-radius:7px;background:rgba(0,0,0,.45);color:#fff;font:10px/1.2 system-ui,sans-serif;pointer-events:none;width:150px";
  carga.innerHTML = '<span>Montando a cidade real</span><i style="display:block;height:2px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden"><b style="display:block;height:100%;width:4%;background:#fff;transition:width .4s ease"></b></i>';
  renderer.domElement.parentElement.appendChild(carga);
  let lote0 = null, pMax = 0;
  let refino = null;
  const aoCarregar = () => aoMudar && aoMudar();
  for (const ev of ["load-model", "tiles-load-end", "needs-update"]) tiles.addEventListener(ev, aoCarregar);
  const out = [];
  let laco = 0, quieto = 0;
  const pendente = () => {
    const st = tiles.stats;
    return st.queued + st.downloading + st.parsing > 0 || tiles.loadProgress < 1;
  };
  let foraDaTela = false;
  const fila = tiles.downloadQueue, campoFila = fila && ("maxJobsPerOrigin" in fila ? "maxJobsPerOrigin" : "maxJobs"), filaMax = fila ? fila[campoFila] : 30;
  s.ritmoFora = () => {
    if (!fila) return;
    const lento = foraDaTela && mostrando && (!s.dono || s.dono === api);
    const v = s.pausa360 && s.pausa360() ? 0 : lento ? 2 : filaMax;
    if (fila[campoFila] !== v) fila[campoFila] = v;
  };
  const bombear = () => {
    quieto = 0;
    if (laco || falhou) return;
    const passo = () => {
      laco = 0;
      if (falhou) return;
      if (foraDaTela && mostrando && (!s.dono || s.dono === api)) return;
      aoMudar && aoMudar();
      quieto = pendente() ? 0 : quieto + 1;
      if (quieto < 30 && !laco) laco = requestAnimationFrame(passo);
    };
    laco = requestAnimationFrame(passo);
  };
  if (typeof window !== "undefined" && window.parent !== window && typeof IntersectionObserver !== "undefined" && !/[?&]gpausa=0/.test(location.search)) {
    new IntersectionObserver((ents) => {
      const fora = !ents.some((x) => x.isIntersecting);
      if (fora === foraDaTela) return;
      foraDaTela = fora;
      s.ritmoFora();
      if (!fora) bombear();
    }).observe(document.documentElement);
  }
  const api = {
    tiles,
    perf: { n: 0, ms: 0 },
    get mostrando() {
      return mostrando && !falhou;
    },
    antes(congelado = false) {
      if (falhou || congelado) return;
      try {
        const t0 = performance.now();
        if (s.dono && s.dono !== api && s.dono.ativo) return;
        if (s.dono !== api) {
          const voltando = !!s.dono && mostrando;
          s.tomar(api, scene, m, camSelFora, ERRO_360 * 1.25);
          s.pintar(ganhoCena);
          s.recorte.perto.value = 1;
          if (voltando) {
            refino = { lote0: null, pMax: 0, t0: performance.now() };
            carga.querySelector("b").style.width = "4%";
            renderer.domElement.parentElement.appendChild(carga);
            bombear();
          }
        }
        renderer.getDrawingBufferSize(tam);
        camera.updateMatrixWorld(true);
        const card = document.getElementById("card"), rc = card && !card.hidden ? card.getBoundingClientRect() : null;
        const fr = rc && rc.width > innerWidth * 0.8 && rc.top > innerHeight * 0.3 ? Math.min(1, rc.top / innerHeight + 0.05) : 1;
        camSelFora.copy(camera, false);
        camSelFora.far = Math.min(camSelFora.far, RAIO);
        if (fr < 1) camSelFora.setViewOffset(tam.x, tam.y, 0, 0, tam.x, Math.round(tam.y * fr));
        else camSelFora.clearViewOffset();
        camSelFora.updateProjectionMatrix();
        camSelFora.updateMatrixWorld(true);
        tiles.setResolution(camSelFora, tam.x, Math.round(tam.y * fr));
        tiles.update();
        out.length = 0;
        tiles.getAttributions(out);
        const txt = textoDados(out);
        const el = cred.querySelector(".g3d-attr");
        if (el.textContent !== txt) el.textContent = txt;
        if (cred.hidden && !api.noite && !falhou && g.visible && tiles.stats.visible > 0 && txt) cred.hidden = false;
        if (!cred.hidden) posCred();
        const st = tiles.stats, pend = st.queued + st.downloading + st.parsing;
        if (!mostrando) {
          if (lote0 == null) lote0 = st.loaded;
          const feitos = st.loaded - lote0;
          pMax = Math.max(pMax, pend > 0 ? feitos / (feitos + pend) : 0);
          carga.querySelector("b").style.width = Math.round(4 + 96 * pMax) + "%";
          if (st.visible > 8 && (pend === 0 || pMax >= 0.85 || tiles.lruCache.isFull())) {
            mostrando = true;
            carga.remove();
            cred.hidden = !!api.noite;
            s.ritmoFora();
          }
        }
        if (refino) {
          if (refino.lote0 == null) refino.lote0 = st.loaded;
          const feitos = st.loaded - refino.lote0;
          refino.pMax = Math.max(refino.pMax, pend > 0 ? feitos / (feitos + pend) : 1);
          carga.querySelector("b").style.width = Math.round(4 + 96 * refino.pMax) + "%";
          if (pend === 0 && tiles.loadProgress >= 1 && performance.now() - refino.t0 > 500 || tiles.lruCache.isFull() && pend === 0 && performance.now() - refino.t0 > 3e3 || performance.now() - refino.t0 > 3e4) {
            carga.remove();
            refino = null;
          }
        }
        if (api.preFoto) {
          const P2 = api.preFoto;
          P2.q = pend === 0 ? P2.q + 1 : 0;
          if (P2.q >= 3 && performance.now() - P2.t0 > 300 || performance.now() - P2.t0 > 15e3) {
            P2.reg++;
            P2.t0 = performance.now();
            P2.q = 0;
            if (P2.reg >= FOTO_N * FOTO_N) {
              api.pararPreCarga();
            } else api.passoPreFoto();
          }
          bombear();
        }
        if (pendente()) bombear();
        api.perf.n++;
        api.perf.ms += performance.now() - t0;
        if (STATUS.erro && /403|429|quota|key|denied|permission/i.test(STATUS.erro)) throw new Error(STATUS.erro);
      } catch (err) {
        api.desligar(err);
      }
    },
    async preCarregar({ andar, final } = {}) {
      if (falhou || andar == null || final == null) return;
      const { GEO_PREDIO: G } = await import("./google-geo.js");
      const f = G.finais[String(final)];
      if (!f) return;
      const [u2, v, hp] = PREDIO_CFG.tour360.olhoJanela;
      const x = f.M[0] * u2 + f.M[1] * v + f.t[0], z = f.M[2] * u2 + f.M[3] * v + f.t[1], y = G.laje_1 + (andar - 1) * G.piso + hp;
      const W = Math.round(innerWidth * Math.min(3, devicePixelRatio || 1)), H = Math.round(innerHeight * Math.min(3, devicePixelRatio || 1));
      if (!api.camPre) api.camPre = new THREE.PerspectiveCamera(90, 1, 3, RAIO);
      const c = api.camPre;
      c.fov = innerHeight > innerWidth ? 90 : 75;
      c.aspect = W / H;
      const y0 = Math.round(H * 0.37), hh = Math.round(H * 0.4);
      c.setViewOffset(W, H, 0, y0, W, hh);
      c.position.set(x, y, z);
      c.up.set(0, 1, 0);
      c.lookAt(x + f.M[1] * 100, y, z + f.M[3] * 100);
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      if (s.dono !== api) return;
      if (MODO_FOTO) {
        c.fov = 95;
        c.aspect = 1;
        c.clearViewOffset();
        c.updateProjectionMatrix();
        api.preFoto = { reg: 0, t0: performance.now(), q: 0 };
        api.preCarga = { andar, final };
        api.passoPreFoto();
        bombear();
        return;
      }
      if (!tiles.cameras.includes(c)) tiles.setCamera(c);
      tiles.setResolution(c, Math.round(W * 1.25), Math.round(hh * 1.25));
      api.preCarga = { andar, final };
      bombear();
    },
    pararPreCarga() {
      if (api.camPre && tiles.cameras.includes(api.camPre)) tiles.deleteCamera(api.camPre);
      api.preCarga = null;
      api.preFoto = null;
    },
    passoPreFoto() {
      const P2 = api.preFoto, c = api.camPre;
      if (!P2 || !c || s.dono !== api) return;
      const N = FOTO_N, L = FOTO_LADO, w = L / N, x = P2.reg % N * w, y = Math.floor(P2.reg / N) * w;
      c.setViewOffset(L, L, x, y, w, w);
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      if (!tiles.cameras.includes(c)) tiles.setCamera(c);
      const k = ERRO_360 * 1.25 / ERRO_FOTO;
      tiles.setResolution(c, Math.round(w * k), Math.round(w * k));
    },
    terreno(tex, ext) {
      s.recorte.terr.value = tex;
      s.recorte.terrExt.value = ext;
    },
    mapaPredios(tex, minX, minZ, tam2) {
      s.recorte.mapa.value = tex;
      s.recorte.mapaR.value.set(minX, minZ, 1 / tam2, 0);
    },
    fantasma(cam, alvo) {
      if (s.dono !== api) return;
      if (!s.recorte.mapa.value) return;
      s.recorte.mapaR.value.w = cam ? 1 : 0;
      if (cam) {
        s.recorte.camB5.value.copy(cam);
        s.recorte.alvoB5.value.copy(alvo);
      }
    },
    telaTorre(r, prof) {
      if (s.dono !== api) return;
      if (r) {
        s.recorte.ret.value.set(r[0], r[1], r[2], r[3]);
        s.recorte.prof.value = prof;
      } else s.recorte.ret.value.set(1, 1, 0, 0);
    },
    aplicarRecorte(material) {
      material.onBeforeCompile = s.shaderRecorte;
      material.customProgramCacheKey = () => "g3d-recorte-sombra";
      material.needsUpdate = true;
    },
    definirNoite(v) {
      if (api.noite === v) return;
      api.noite = v;
      g.visible = !v;
      cred.hidden = v || falhou || !(mostrando || tiles.stats.visible > 0);
    },
    definirSol(el) {
      s.definirLuz(el);
      api.el = el;
    },
    desligar(err) {
      falhou = true;
      mostrando = false;
      carga.remove();
      if (laco) cancelAnimationFrame(laco);
      if (s.dono === api) {
        scene.remove(g);
        s.dono = null;
      }
      cred.remove();
      mostrar();
      console.warn("google3d (cena) desligado", err && err.message);
      aoMudar && aoMudar();
    }
  };
  bombear();
  return api;
}
export {
  C8,
  GRADE_G3D,
  MODO_FOTO,
  STATUS,
  VistaGoogle,
  ceuParaSol,
  desligadoPorUrl,
  ecef,
  estiloCredito,
  ganhoParaSol,
  gradeGoogle,
  htmlCredito,
  iniciarGoogle,
  ligarGoogleCena,
  luzDaCidade,
  materialSobreposicao,
  matrizLocal,
  textoDados
};

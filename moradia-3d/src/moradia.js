// Demo de moradia (Fabrica-3D D3, 26/10/2026): página do tour 360 do apartamento ilustrativo, SEM prédio.
// Mesmo contrato do módulo anônimo (LEIA.md): parâmetros ponto, hora, estacao, luzes, reflexo, horamin, cred; mensagens de entrada
// { fonte:'site', id, irPara:{ponto}, hora, estacao, luzes, reflexo, reduzido } com resposta { fonte:'modulo-3d', pronto:{ id, tour } } ou
// { fonte:'modulo-3d', erro:{ id, motivo } }; saída { fonte:'modulo-3d', estado }, { fonte:'modulo-3d', tour:{ ponto, minutos, luzes } } e,
// com cred=site, { fonte:'modulo-3d', credito:[{ tipo:'janela', dados, visivel }] } (26/10: janela = cidade do Google, como o modulo do Upper).
import { abrirTour360 } from "./tour360.js";
import { criarRelogio, controleSol } from "./sol.js";   // 09/11: the sun bar of the building module (same file, same rules): hold button, hour, season line, graded rail
import { SOL } from "./dados-sol.js";

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const pai = window.parent !== window ? window.parent : null;
const manda = (m) => { try { pai && pai.postMessage({ fonte: "modulo-3d", ...m }, "*"); } catch (e) { } };
const estadoHtml = (e) => { document.documentElement.dataset.estado = e; manda({ estado: e, sem3d: false }); };
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.round(t) % 60).padStart(2, "0")}`;
const ESTACOES = ["primavera", "verao", "outono", "inverno"];

function estacaoDoRelogio() {
  const d = new Date(), m = d.getMonth() + 1, dia = d.getDate(), md = m * 100 + dia;
  return md >= 1221 || md < 320 ? "verao" : md < 621 ? "outono" : md < 923 ? "inverno" : "primavera";
}
function luzesDe(v) {
  if (v == null) return null;
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, !!x]));
  return Object.fromEntries(String(v).split(",").map((k) => k.trim()).filter(Boolean).map((k) => [k, true]));
}

// &embutido=1 (26/10, same as the anonymous module's app.js): inside the site's iframe a vertical gesture scrolls the PAGE and a
// horizontal one turns the 360. tour360.js already lets the wheel through without Ctrl (zoom = Ctrl + wheel or pinch); this adds the
// touch-action:pan-y on the tour surfaces so a vertical finger drag reaches the page.
if (q.get("embutido") === "1" || (window.parent !== window && q.get("embutido") !== "0")) {   // D13: framed = embedded
  document.documentElement.classList.add("embutido");
  const st0 = document.createElement("style"); st0.id = "embutido-css";
  st0.textContent = "html.embutido #palco,html.embutido .t360,html.embutido .t360-cv,html.embutido canvas{touch-action:pan-y!important}html.embutido.tour-cheia #palco,html.embutido.tour-cheia .t360,html.embutido.tour-cheia .t360-cv,html.embutido.tour-cheia canvas{touch-action:none!important}";   // 26/11 Tela cheia: every gesture to the view
  document.head.appendChild(st0);
}
estadoHtml("carregando");
if (q.get("cred") === "site") {   // the site draws the credits: hide ours + Google's, post the Google attribution (same as app.js of the Upper module)
  $("#cred").hidden = true;
  const sc = document.createElement("style"); sc.textContent = ".g3d-cred,.t360-vg-credito{display:none!important}html.tour-cheia .g3d-cred{display:grid!important}html.tour-cheia .t360-vg-credito{display:block!important}";   document.head.appendChild(sc);   // 26/11: in full screen the page band is hidden, the tour shows its own credit
}
const creditos = () => [...document.querySelectorAll(".g3d-cred,.t360-vg-credito")].map((c) => {
  const tipo = c.classList.contains("t360-vg-credito") ? "vista-gerada" : "janela", at = c.querySelector(".g3d-attr");
  return { tipo, dados: tipo === "vista-gerada" ? c.textContent : (at ? at.textContent : "").replace(/^Dados do mapa: /, ""), visivel: !c.hidden && c.isConnected };
});
let credSig = null;
const BASE = "assets/render/tour360/";
const man = await (await fetch(BASE + "manifesto.json", { cache: "no-store" })).json();
man.base = man.base || BASE;
// 27/10 (round 3, location study; review only): ?torre=lat,lon,ground_h_ellipsoidal,bearing[,floor] moves the synthetic tower -> every
// point's geodetic eye is recomputed with the encoder's formula (plan centre u 7.5 v 7.0; slab = 3.06 m x floor above the ground, 18 -> 55.08 m as in torre-sintetica-vnc.json)
if (q.get("corte")) {   // review only: "lat,lon;lat,lon;...|h_min,h_max" (ellipsoidal) - the low building on the candidate lot, cut from the Google view
  const [pol, hh] = q.get("corte").split("|"); man.corteTorre = { poligono: pol.split(";").map((v) => v.split(",").map(Number)), h: hh.split(",").map(Number) };
}
if (q.get("gnoite")) man.cena = { ...man.cena, noiteGoogleGanho: +q.get("gnoite") };   // review only: night lift of the Google base (park sites)
if (q.get("torre")) {
  const [la0, lo0, h0, rumo, andar] = q.get("torre").split(",").map(Number), laj = 3.06 * (andar || 18);
  const la = la0 * Math.PI / 180, w = Math.sqrt(1 - 0.00669437999014 * Math.sin(la) ** 2), Mr = 6378137 * (1 - 0.00669437999014) / w ** 3, Nr = 6378137 / w, b = rumo * Math.PI / 180;
  for (const p of man.pontos) {
    const du = p.pos[0] - 7.5, dv = p.pos[1] - 7.0, E = Math.sin(b) * dv - Math.cos(b) * du, Nn = Math.cos(b) * dv + Math.sin(b) * du;
    p.geo = { lat: la0 + Nn / Mr * 180 / Math.PI, lon: lo0 + E / (Nr * Math.cos(la)) * 180 / Math.PI, h: h0 + laj + p.pos[2], rumo };
  }
}   // layer paths in the manifest are relative to its folder
const IDS = man.pontos.map((p) => p.id);
const horaMin = hm(q.get("horamin"));
let minutos = hm(q.get("hora"));
if (minutos == null) { const d = new Date(); minutos = d.getHours() * 60 + d.getMinutes(); }
if (horaMin != null) minutos = Math.max(minutos, horaMin);
minutos = Math.min(1439, Math.max(0, minutos));
const estacao = ESTACOES.includes(q.get("estacao")) ? q.get("estacao") : estacaoDoRelogio();
const pontoPedido = IDS.includes(q.get("ponto")) ? q.get("ponto") : (man.cena && man.cena.inicio) || IDS[0];
const luzesIni = q.has("luzes") ? luzesDe(q.get("luzes")) : null;

// details card: only the apartment (area, rooms), no price, no unit
const M = man.apartamento || {};
$("#area").textContent = $("#det-area").textContent = String(Math.round(M.area_m2 || 183));
$("#det-amb").replaceChildren(...(M.ambientes || []).map(([n, a]) => {
  const li = document.createElement("li"); const s1 = document.createElement("span"), s2 = document.createElement("span");
  s1.textContent = n; s2.textContent = a || ""; li.append(s1, s2); return li;
}));
const det = $("#det"), bDet = $("#btn-det");
bDet.addEventListener("click", () => { det.hidden = !det.hidden; bDet.setAttribute("aria-expanded", String(!det.hidden)); });
$("#det-fechar").addEventListener("click", () => { det.hidden = true; bDet.setAttribute("aria-expanded", "false"); });

const api = await abrirTour360({ container: $("#palco"), manifesto: man, ponto: pontoPedido, estacao, minutos, luzes: luzesIni || undefined, reflexo: false });
if (!api) { estadoHtml("contexto-perdido"); throw new Error("tour 360 indisponivel"); }
// the tour's own close button has nowhere to go here
const st = document.createElement("style"); st.textContent = ".t360-fechar{display:none!important}"; document.head.append(st);

// hour / season bar: the building module's clock (criarRelogio) drives the tour, its control (controleSol) is the bar; same numbers as that
// module's config (1 h per second while held, the night in 3 s, a short tap = 30 min). The clock is the only source of the hour: the tour is
// told on the next frame (as the building module does), so holding the button repaints at most once per frame.
const CFG_SOL = { sol: { horasPorSegundo: 1, noiteSegundos: 3, toqueCurtoMin: 30, toqueCurtoMs: 260, estacaoInicial: estacao, horaInicial: fmt(minutos),
  rotulo: "Simulação do sol para São Paulo; apartamento e vista ilustrativos." } };
const rel = criarRelogio(SOL, CFG_SOL);
$("#sol").append(controleSol(rel, CFG_SOL));
rel.hora(rel.info().t);   // the control measured its width before being attached (short date line): one tick re-renders it at the real width
// Embedded (11/11, phone): on a phone the hour bar is a ~110-px block at the bottom of a frame that fills the screen. Its rail and its
// hold button had touch-action:none and the rail's touchstart called preventDefault (sol.js), so a vertical drag that started there
// never reached the page, and the next drag from the same spot landed on the bar again. Here, as the canvas already does: pan-y on the
// rail and the button (a sideways drag still moves the hour, a vertical one scrolls the page). sol.js is the building module's file,
// byte for byte, so it stays as is: its rail touchstart listener is not reached (stopPropagation on the holder, capture), the rail's
// own native thumb movement is kept on the clock's hour, and a press that the browser turns into a page scroll (pointercancel) puts
// the hour back where it was before the finger came down.
if (document.documentElement.classList.contains("embutido")) {
  const caixa = $("#sol"), faixa = caixa.querySelector(".sol-range");
  const st1 = document.createElement("style"); st1.id = "embutido-sol-css";
  st1.textContent = "html.embutido #sol .sol-range,html.embutido #sol .sol-btn{touch-action:pan-y!important}";
  document.head.appendChild(st1);
  let toqueNoTrilho = false, horaAntes = null;
  caixa.addEventListener("touchstart", (e) => { if (e.target === faixa) { toqueNoTrilho = true; e.stopPropagation(); } }, { capture: true, passive: true });
  const fimToque = () => setTimeout(() => { toqueNoTrilho = false; }, 0);   // after the rail's own change event of touchend
  caixa.addEventListener("touchend", fimToque, true);
  caixa.addEventListener("touchcancel", fimToque, true);
  const segura = (e) => { if (toqueNoTrilho && e.target === faixa) { e.stopImmediatePropagation(); faixa.value = String(Math.round(rel.info().t)); } };
  caixa.addEventListener("input", segura, true);
  caixa.addEventListener("change", segura, true);
  caixa.addEventListener("pointerdown", (e) => { horaAntes = e.pointerType === "touch" ? rel.info().t : null; }, true);
  caixa.addEventListener("pointerup", () => { horaAntes = null; });
  caixa.addEventListener("pointercancel", () => { if (horaAntes != null) rel.hora(horaAntes); horaAntes = null; });   // bubble: after sol.js
}
let solPend = null, solRaf = 0, pintura = Promise.resolve();
const aplicaSol = (i) => { const e = api.estado(); if (i.est !== e.estacao) pintura = api.definirEstacao(i.est); if (i.t !== e.minutos) pintura = api.definirHora(i.t); };
rel.ouvir((i) => {
  if (horaMin != null && i.t < horaMin) { queueMicrotask(() => rel.hora(horaMin)); return; }
  solPend = i;
  if (!solRaf) solRaf = requestAnimationFrame(() => { solRaf = 0; aplicaSol(solPend); });
});

// out: state changes (point, hour, lights), polled — the tour has no event for them
const resumo = () => { const e = api.estado(); return { ponto: e.ponto, minutos: Math.round(e.minutos), luzes: Object.keys(e.luzes || {}).filter((k) => e.luzes[k]) }; };
let ultimo = "";
setInterval(() => {
  const e = api.estado(); if (e.andando) return;
  const r = resumo(), k = JSON.stringify(r);
  if (k !== ultimo) { ultimo = k; manda({ tour: r }); const i = rel.info(); if (!i.segurando && !solRaf && Math.round(i.t) !== r.minutos) rel.hora(e.minutos); }
  if (q.get("cred") === "site") { const l = creditos(), sg = JSON.stringify(l); if (sg !== credSig) { credSig = sg; manda({ credito: l }); } }
}, 500);

// in: messages from the parent page only
window.addEventListener("message", async (ev) => {
  const m = ev.data;
  if (!m || m.fonte !== "site" || (pai && ev.source !== pai)) return;
  const id = m.id;
  try {
    if (m.irPara && m.irPara.ponto != null) {
      if (!IDS.includes(m.irPara.ponto)) { manda({ erro: { id, motivo: "ponto-invalido" } }); return; }
      // reduced motion (26/10, same as the anonymous module): the parent's flag `reduzido: true` or the iframe's own media query -> cut, no walk
      const reduz = m.reduzido === true || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
      await api.irPara(m.irPara.ponto, reduz ? { dur: 1 } : undefined);
    }
    if (ESTACOES.includes(m.estacao)) { rel.estacao(m.estacao); await api.definirEstacao(m.estacao); }
    const t = hm(m.hora); if (t != null) { const t2 = Math.min(1439, Math.max(horaMin != null ? horaMin : 0, t)); rel.hora(t2); await api.definirHora(t2); }
    const l = luzesDe(m.luzes);
    if (l) { const e = api.estado(); for (const k of Object.keys(e.luzes || {})) await api.definirLuz(k, !!l[k]); }
    await pintura;
    const e = api.estado();
    manda({ pronto: { id, tour: { ponto: e.ponto, minutos: Math.round(e.minutos), estacao: e.estacao, luzes: Object.keys(e.luzes || {}).filter((k) => e.luzes[k]), reflexo: false } } });
  } catch (err) { manda({ erro: { id, motivo: String(err && err.message || err) } }); }
});

estadoHtml("pronto");
window.__tour = api;

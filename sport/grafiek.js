"use strict";
/* Kleine SVG-grafieken zonder externe bibliotheek. Alle dagen-grafieken delen één kruislijn. */
const NS = "http://www.w3.org/2000/svg";
const el = (n, a = {}, ouder) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]);
  if (ouder) ouder.append(e);
  return e;
};
const html = (n, a = {}, ...kinderen) => {
  const e = document.createElement(n);
  for (const k in a) k === "k" ? e.style.setProperty("--k", a[k]) : e.setAttribute(k, a[k]);
  e.append(...kinderen);
  return e;
};
const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const DAGEN = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
const dt = s => new Date(s + "T12:00:00");
const kort = s => { const d = dt(s); return d.getDate() + " " + MAANDEN[d.getMonth()]; };
const lang = s => DAGEN[dt(s).getDay()] + " " + kort(s);
const nr = (x, d = 0) => x == null ? "–" : x.toLocaleString("nl-BE", {minimumFractionDigits: d, maximumFractionDigits: d}).replace("-", "\u2212");

function stappen(lo, hi, n = 4) {
  const ruw = (hi - lo) / n || 1, m = 10 ** Math.floor(Math.log10(ruw));
  const s = [1, 2, 2.5, 5, 10].map(x => x * m).find(x => x >= ruw);
  const uit = [];
  for (let v = Math.floor(lo / s) * s; v < hi + s * .999; v += s) uit.push(+v.toFixed(6));
  return uit;
}

/* Beweging: alleen als het systeem dat toelaat, en altijd vanuit een geldige eindtoestand. */
const kalm = matchMedia("(prefers-reduced-motion:reduce)");
let snel = false;  // tijdens afspelen of slepen volgt alles meteen, zonder eigen animatie
const VLOT = "cubic-bezier(.16,1,.3,1)";
const beweeg = (e, van, ms = 700, extra = {}) => kalm.matches || snel || !e?.animate || document.hidden ? null : e.animate([van, {}], {duration: ms, easing: VLOT, fill: "backwards", ...extra});
const ontrol = (svg, ms = 1100) => kalm.matches || document.hidden ? null : svg.animate([{clipPath: "inset(-30px 100% -30px -60px)"}, {clipPath: "inset(-30px -80px -30px -60px)"}], {duration: ms, easing: VLOT});
/* Andere periode: de grafiek zoomt vanaf vandaag in of uit in plaats van te verspringen. */
function zoom(svg, factor, anker) {
  if (kalm.matches || document.hidden || !svg || Math.abs(factor - 1) < .02) return;
  for (const ouder of [svg, svg.querySelector(".berg-in")].filter(Boolean)) {
    const g = el("g", {style: `transform-origin:${anker}px 0`}), vormen = [...ouder.children].filter(e => !["text", "g"].includes(e.tagName));
    ouder.prepend(g); g.append(...vormen);
    g.animate([{transform: `scaleX(${factor})`}, {transform: "none"}], {duration: 900, easing: VLOT});
    [...ouder.children].filter(e => e.tagName === "text").forEach(t => t.animate([{opacity: 0}, {opacity: 0, offset: .35}, {opacity: 1}], {duration: 900}));
  }
  const klem = {clipPath: "inset(-30px 0 -30px 0)"}; svg.animate([klem, klem], 900);
}
/* Grafieken tekenen zich één keer uit zodra je ernaartoe scrolt. */
const gezien = new WeakSet();
const kijker = new IntersectionObserver(lijst => lijst.forEach(e => {
  if (!e.isIntersecting || gezien.has(e.target) || !e.target.querySelector("svg")) return;
  gezien.add(e.target); kijker.unobserve(e.target); e.target.dispatchEvent(new Event("onthul"));
}), {rootMargin: "0px 0px -60px"});

const kruis = {vast: new Set(), dag: null, kies(d) { this.dag = d; this.vast.forEach(f => f(d)); }, lijst: new Set(), zet(i, bron) { this.lijst.forEach(f => f(i, bron)); }};

/* rijen: [{datum,...}]; lagen: {soort, w:rij=>waarde, kleur, naam, eenheid, dec} */
function tekenGrafiek(doel, rijen, lagen, o = {}) {
  if (doel._los) doel._los();
  doel.replaceChildren();
  const waarden = [];
  for (const r of rijen) for (const l of lagen) {
    const v = l.w(r);
    if (l.soort === "stapel") { if (v) waarden.push(v.reduce((a, b) => a + b, 0)); }
    else if (Array.isArray(v)) waarden.push(v[0], v[1]);
    else if (v != null) waarden.push(v);
  }
  const data = lagen.filter(l => !l.label).some(l => rijen.some(r => l.w(r) != null));
  if (!data || (o.leeg && waarden.every(v => !v))) return doel.append(html("p", {class: "geen"}, o.leeg || "Nog geen gegevens in deze periode."));
  const W = Math.max(280, doel.clientWidth), H = o.hoogte || 230, L = 40, R = o.rechts ?? 74, T = 12, B = 30;
  let lo = Math.min(...waarden), hi = Math.max(...waarden);
  if (o.nul) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const as = stappen(lo, hi, o.ticks || 4);
  lo = as[0]; hi = as.at(-1);
  const stap = (W - L - R) / rijen.length;
  const x = i => L + stap * (i + .5), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: 0, "aria-label": o.titel});
  for (const v of as) {
    el("line", {x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 && lo < 0 ? "var(--as)" : "var(--lijn)"}, svg);
    el("text", {x: L - 8, y: y(v) + 4, "text-anchor": "end"}, svg).textContent = nr(v, as.some(q => q % 1) ? 1 : 0);
  }
  const elke = Math.ceil(rijen.length / Math.max(2, Math.floor((W - L - R) / 85)));
  rijen.forEach((r, i) => {
    if ((rijen.length - 1 - i) % elke === 0 && x(i) > L + 12)
      el("text", {x: x(i), y: H - 5, "text-anchor": "middle"}, svg).textContent = kort(r.datum);
  });
  // Aaneengesloten stukken: een ontbrekende nacht laat een gat in de lijn.
  const stukken = f => {
    const uit = []; let nu = null;
    rijen.forEach((r, i) => { const v = f(r); if (v == null) nu = null; else { if (!nu) uit.push(nu = []); nu.push([i, v]); } });
    return uit;
  };
  const kolom = (i, van, tot, kleur, rond) => {
    const b = Math.min(24, Math.max(1.5, stap - Math.min(2, stap * .3))), a = y(van), c = y(tot), h = Math.abs(a - c);
    if (h < .3) return;
    const q = rond ? Math.min(4, b / 2, h) : 0, l = x(i) - b / 2, s = c < a ? 1 : -1;
    el("path", {fill: kleur, d: `M${l},${a}V${c + s * q}q0,${-s * q} ${q},${-s * q}h${b - 2 * q}q${q},0 ${q},${s * q}V${a}Z`}, svg);
  };
  const einden = [];
  for (const l of lagen) {
    if (l.soort === "band") for (const s of stukken(l.w)) {
      const boven = s.map(([i, v]) => `${x(i)},${y(v[1])}`), onder = s.map(([i, v]) => `${x(i)},${y(v[0])}`).reverse();
      el("polygon", {points: boven.concat(onder).join(" "), fill: "var(--band)"}, svg);
    }
    if (l.soort === "lijn") {
      const st = stukken(l.w);
      for (const s of st)
        if (s.length > 1) el("path", {d: "M" + s.map(([i, v]) => `${x(i)},${y(v)}`).join("L"), fill: "none", stroke: l.kleur,
          "stroke-width": l.streep ? 1.5 : 3, "stroke-dasharray": l.streep, "stroke-linejoin": "round", "stroke-linecap": "round"}, svg);
        else el("circle", {cx: x(s[0][0]), cy: y(s[0][1]), r: 2, fill: l.kleur}, svg);
      if (l.label) el("text", {x: W - R + 8, y: y(l.w()) + 4}, svg).textContent = l.label;
      if (l.eind && st.length) { const [i, v] = st.at(-1).at(-1); einden.push({l, i, v, ty: y(v)}); }
    }
    if (l.soort === "stip") rijen.forEach((r, i) => {
      const v = l.w(r);
      if (v != null) el("circle", {cx: x(i), cy: y(v), r: rijen.length > 100 ? 2.5 : 3.5, fill: l.kleur}, svg);
    });
    if (l.soort === "kolom") rijen.forEach((r, i) => { const v = l.w(r); if (v) kolom(i, 0, v, l.kleur, true); });
    if (l.soort === "stapel") rijen.forEach((r, i) => {
      const v = l.w(r) || [], top = v.findLastIndex(q => q > 0); let som = 0;
      const gat = 2 * (hi - lo) / (H - T - B);
      v.forEach((q, k) => { if (q > 0) { kolom(i, som + (som ? Math.min(gat, q / 2) : 0), som + q, l.kleur[k], k === top); som += q; } });
    });
  }
  einden.sort((a, b) => a.ty - b.ty).forEach((e, k, a) => { if (k && e.ty - a[k - 1].ty < 20) e.ty = a[k - 1].ty + 20; });
  for (const e of einden) {
    el("circle", {cx: x(e.i), cy: y(e.v), r: 6.5, fill: e.l.kleur, stroke: "var(--grond)", "stroke-width": 3}, svg);
    el("text", {x: x(e.i) + 14, y: e.ty + 6, class: "eind"}, svg).textContent = nr(e.v, e.l.dec) + (e.l.kortEenheid || "");
  }
  svg.anker = W - R;
  aanwijzer(doel, svg, rijen, {W, L, stap, x, y1: T, y2: H - B}, o);
}

/* Kruislijn, tekstvak en toetsenbord, gedeeld door alle grafieken. */
function aanwijzer(doel, svg, rijen, {W, L, stap, x, y1, y2, kleur}, o) {
  const vast = el("line", {y1, y2, stroke: kleur || "var(--inkt)", "stroke-width": 2.5, visibility: "hidden"}, svg);
  const lijn = el("line", {y1, y2, stroke: kleur || "var(--inkt)", "stroke-width": 1.5, visibility: "hidden"}, svg);
  const tip = html("div", {class: "tip"}); tip.hidden = true;
  doel.append(svg, tip);
  let nu = rijen.length - 1;
  const zetVast = d => {
    const i = d ? rijen.findIndex(r => r.datum === d) : -1;
    vast.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    if (i >= 0) { vast.setAttribute("x1", x(i)); vast.setAttribute("x2", x(i)); }
  };
  const toon = (i, bron, py) => {
    const aan = i != null && i < rijen.length;
    lijn.setAttribute("visibility", aan ? "visible" : "hidden");
    tip.hidden = !(aan && bron === svg);
    if (!aan) return;
    lijn.setAttribute("x1", x(i)); lijn.setAttribute("x2", x(i));
    if (bron !== svg) return;
    nu = i;
    const r = rijen[i];
    tip.replaceChildren(html("b", {}, o.kop ? o.kop(r, py) : lang(r.datum)), ...o.tip(r, py).filter(q => q).map(([naam, waarde, kleur]) =>
      html("div", {}, html("span", {}, ...(kleur ? [html("i", {k: kleur})] : []), naam), html("span", {}, waarde))));
    const br = tip.offsetWidth, links = x(i) + 14 + br > W ? x(i) - 14 - br : x(i) + 14;
    tip.style.left = Math.max(0, links) + "px";
    if (o.volg && py != null) tip.style.top = Math.max(0, Math.min(y2 - tip.offsetHeight, py - 20)) + "px";
  };
  const zet = (i, py) => o.los ? toon(i, svg, py) : kruis.zet(i, svg);
  const plek = e => { const k = svg.getBoundingClientRect(); return [Math.max(0, Math.min(rijen.length - 1, Math.floor(((e.clientX - k.left) * W / k.width - L) / stap))), (e.clientY - k.top) * W / k.width]; };
  svg.addEventListener("pointermove", e => {
    const [i, py] = plek(e); zet(i, py);
    if (o.sleep && e.buttons === 1 && kruis.dag !== rijen[i].datum) { snel = true; o.kies(rijen[i], py); snel = false; }
  });
  if (o.kies) {
    svg.addEventListener("mousedown", e => e.preventDefault());  // geen focuskader bij een muisklik
    svg.style.cursor = "pointer";
    svg.addEventListener("click", e => { const [i, py] = plek(e); o.kies(rijen[i], py); });
  }
  svg.addEventListener("pointerleave", () => zet(null));
  svg.addEventListener("blur", () => zet(null));
  svg.addEventListener("keydown", e => {
    if (e.key === "Enter" && o.kies) o.kies(rijen[nu]);
    const d = {ArrowLeft: -1, ArrowRight: 1}[e.key];
    if (d) { e.preventDefault(); zet(Math.max(0, Math.min(rijen.length - 1, lijn.getAttribute("visibility") === "hidden" ? nu : nu + d))); }
  });
  if (!o.los) {
    kruis.lijst.add(toon); kruis.vast.add(zetVast); zetVast(kruis.dag);
    doel._los = () => { kruis.lijst.delete(toon); kruis.vast.delete(zetVast); };
  }
  doel.onthul = () => o.onthul ? o.onthul(svg) : ontrol(svg);
  if (!doel._kijkt) { doel._kijkt = true; doel.addEventListener("onthul", () => doel.onthul()); }
  if (!gezien.has(doel)) kijker.observe(doel);
}

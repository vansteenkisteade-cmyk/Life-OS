"use strict";
const $ = id => document.getElementById(id);
const SPORT = {lopen: ["Lopen", "var(--s1)"], fietsen: ["Fietsen", "var(--s2)"], zwemmen: ["Zwemmen", "var(--s3)"], overig: ["Overig", "var(--s4)"]};
const STATUS = {laag: "duidelijk onder je normale bereik", onder: "onder je normale bereik", balans: "in balans", boven: "boven je normale bereik"};
const BRON = {vermogen: "Vermogen", tempo: "Tempo", hartslag: "Hartslag", duur: "Duur (geschat)"};
const EFFECT = {RECOVERY: "Herstel", AEROBIC_BASE: "Aerobe basis", TEMPO: "Tempo", LACTATE_THRESHOLD: "Drempel", VO2MAX: "VO2max", ANAEROBIC_CAPACITY: "Anaeroob", SPEED: "Snelheid"};
const keuze = Object.assign({periode: "90", band: "b60", maat: "load", sportfilter: ""}, JSON.parse(localStorage.getItem("keuze") || "{}"));
let D = null, aantal = 15;

let gekozen = null;
const uit = new Set();
const uur = m => m == null ? "–" : `${Math.floor(Math.round(m) / 60)} u ${String(Math.round(m) % 60).padStart(2, "0")}`;
const plus = (x, d = 0) => x == null ? "–" : (x > 0 ? "+" : "") + nr(x, d);
/* In Life OS komt alles uit je eigen Firebase (wolk.js), op je Mac van het dashboard zelf. */
const WOLK = window.WOLK || null;
const vraag = async (pad, body) => {
  if (WOLK) return WOLK.vraag(pad, body);
  let r;
  try {
    r = await fetch(pad, body && {method: "POST", headers: {"X-Sportdashboard": "1", "Content-Type": "application/json"}, body: JSON.stringify(body)});
  } catch { throw new Error("Het dashboard draait niet meer op deze Mac. Herstart je Mac of open de map en voer installeer.sh uit."); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.fout || "Er ging iets mis.");
  return j;
};
const legenda = (id, items) => $(id).replaceChildren(...items.map(([naam, kleur, soort]) => html("span", {}, html("i", {k: kleur, class: soort || ""}), naam)));

const ADVIES = {groen: "Train zoals gepland", oranje: "Hou het rustig", rood: "Herstel eerst"};
const zonderGat = (rij, f) => rij.map(f).filter(v => v != null);
const gem = r => r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;

function toonVandaag() {
  const totNu = gekozen ? D.dagen.slice(0, D.dagen.findIndex(q => q.datum === gekozen) + 1) : D.dagen;
  const metNacht = totNu.filter(d => d.hrv != null), d = gekozen ? totNu.at(-1) : metNacht.at(-1), nu = totNu.at(-1);
  $("held-in").hidden = !d;
  if (!d) return;
  document.documentElement.dataset.signaal = d.signaal || "";
  $("oordeel-datum").textContent = lang(d.datum) + (gekozen || d.datum === D.vandaag ? "" : ", de nacht van vandaag is er nog niet");
  const advies = ADVIES[d.signaal] || (d.hrv == null ? "Geen nacht gemeten" : "Nog te weinig nachten voor een advies");
  if ($("oordeel").textContent !== advies) { $("oordeel").textContent = advies; beweeg($("oordeel"), {transform: "translateY(26px)", clipPath: "inset(0 0 100% 0)"}, 650); }
  document.querySelector("meta[name=theme-color]").content = {groen: "#07603f", oranje: "#a84300", rood: "#a3132d"}[d.signaal] || "#333c5c";
  $("dag-nu").replaceChildren(html("i", {class: "sein " + (d.signaal || "")}), (d.datum === D.vandaag ? "Vandaag" : kort(d.datum)) + ", " + advies.toLowerCase());
  $("dag-vandaag").hidden = !gekozen;
  $("dag-verder").disabled = !gekozen; $("dag-terug").disabled = totNu.length < 2;
  const redenen = [];
  if (d.status) redenen.push(`Je HRV van de voorbije week is ${STATUS[d.status]}.`);
  if (d.z != null) redenen.push(d.z < -1.5 ? "Deze nacht was je HRV uitzonderlijk laag voor jou." : d.z < -.5 ? "Deze nacht lag je HRV aan de lage kant." : d.z > .5 ? "Deze nacht lag je HRV aan de hoge kant." : "Deze nacht was je HRV normaal voor jou.");
  if (d.status || d.z != null || nu.vorm != null) redenen.push(nu.vorm == null ? "Je trainingen tellen nog niet mee, want de Garmin-data ontbreekt." : nu.vorm < -30 ? "Je bent veel zwaarder belast dan je gewoon bent." : nu.vorm < -10 ? "Je zit in een opbouwfase." : "Je bent fris genoeg om te trainen.");
  $("redenen").textContent = redenen.join(" ");
  toonSchaal(d);
  const vandaag = D.activiteiten.filter(a => a.datum === nu.datum && a.minuten >= 1);
  $("dagtraining").replaceChildren(...vandaag.map(a => { const b = html("button", {class: "knop"}, html("i", {k: SPORT[a.sport][1]}), `${a.naam}, ${uur(a.minuten)}`); b.onclick = () => openTraining(a.id); return b; }));

  const reeks = totNu.slice(-14);
  const vak = (naam, waarde, eenheid, bij, f, nul) => html("div", {}, html("dt", {}, naam), html("dd", {class: "waarde"}, html("span", {"data-tel": naam}, waarde), " ", html("small", {}, eenheid)), html("dd", {class: "bij"}, bij || "\u00a0"), mini(reeks.map(f), nul, naam));
  const gs = gem(zonderGat(metNacht.slice(-31, -1), q => q.slaap)), v7 = totNu.at(-8)?.ctl;
  const oud = toonVandaag.oud || {};
  toonVandaag.oud = {"HRV deze nacht": [d.hrv, v => nr(v)], Rusthartslag: [d.rhr, v => nr(v)], Slaap: [d.slaap, uur], Vorm: [nu.tsb, v => plus(v)], Fitness: [nu.ctl, v => nr(v)]};
  $("cijfers").replaceChildren(
    vak("HRV deze nacht", nr(d.hrv), "ms", d.b60 && `Normaal ${nr(d.b60[0])} tot ${nr(d.b60[1])}`, q => q.hrv),
    vak("Rusthartslag", nr(d.rhr), "bpm", d.rhr60 && `Gemiddeld ${nr(d.rhr60)}`, q => q.rhr),
    vak("Slaap", uur(d.slaap), "", gs && `Gemiddeld ${uur(gs)}`, q => q.slaap, true),
    vak("Vorm", plus(nu.tsb), "", nu.vorm == null ? "Wacht op Garmin" : `${nu.vorm < -30 ? "Zwaar belast" : nu.vorm < -10 ? "In opbouw" : "Fris"}, ${plus(nu.vorm)} % van fitness`, q => q.tsb, true),
    vak("Fitness", nr(nu.ctl), "", v7 != null && nu.ctl != null && `${plus(nu.ctl - v7, 1)} in een week`, q => q.ctl));
  document.querySelectorAll("[data-tel]").forEach(e => { const [naar, vorm] = toonVandaag.oud[e.dataset.tel]; tel(e, oud[e.dataset.tel]?.[0] ?? (toonVandaag.eerder ? null : 0), naar, vorm); });
  toonVandaag.eerder = true;
}

/* Getallen lopen naar hun nieuwe waarde. */
function tel(e, van, naar, vorm) {
  if (van == null || naar == null || van === naar || snel || kalm.matches || document.hidden) return;
  const begin = performance.now(), ms = 650, eind = vorm(naar);
  const stap = t => { const p = Math.min(1, (t - begin) / ms); e.textContent = p < 1 ? vorm(van + (naar - van) * (1 - (1 - p) ** 4)) : eind; if (p < 1 && e.isConnected) requestAnimationFrame(stap); };
  requestAnimationFrame(stap); setTimeout(() => { e.textContent = eind; }, ms + 80);
}

/* Reis naar een andere dag; zonder datum terug naar vandaag. */
function kiesDag(datum) {
  if (datum && !D.dagen.some(q => q.datum === datum)) return;
  gekozen = datum && datum !== D.vandaag ? datum : null;
  // De opening kan hoger of lager worden; houd wat je bekijkt op zijn plaats.
  const s = $("seizoen"), was = s.getBoundingClientRect().top;
  kruis.kies(gekozen);
  toonVandaag();
  const schuif = s.getBoundingClientRect().top - was;
  if (schuif && was < innerHeight * .6) scrollBy({top: schuif, behavior: "instant"});
}
const schuifDag = n => {
  const i = gekozen ? D.dagen.findIndex(q => q.datum === gekozen) : D.dagen.length - 1;
  kiesDag(D.dagen[Math.max(0, Math.min(D.dagen.length - 1, i + n))].datum);
};

/* Veertien dagen in het klein; de laatste kolom is vandaag. */
function mini(w, nul, naam) {
  const v = w.filter(q => q != null), svg = el("svg", {viewBox: "0 0 170 34", role: "img", "aria-label": `${naam}, laatste 14 dagen`, preserveAspectRatio: "xMinYMid meet"});
  if (!v.length) return svg;
  let lo = Math.min(...v), hi = Math.max(...v);
  if (nul) { lo = Math.min(0, lo); hi = Math.max(0, hi); } 
  const y = q => 30 - 26 * (q - lo) / (hi - lo || 1);
  w.forEach((q, i) => {
    if (q == null) return;
    const kleur = i === w.length - 1 ? "#fff" : "var(--held-licht)", dek = i === w.length - 1 ? 1 : .5, x = i * 12.2 + 2;
    if (nul) el("rect", {x, width: 8, rx: 2, y: Math.min(y(q), y(0)), height: Math.max(2, Math.abs(y(q) - y(0))), fill: kleur, opacity: dek}, svg);
    else el("circle", {cx: x + 4, cy: y(q), r: i === w.length - 1 ? 4 : 3, fill: kleur, opacity: dek}, svg);
  });
  return svg;
}

/* Waar ligt je week in je normale bereik? */
function toonSchaal(d) {
  const doel = $("schaal"); doel.replaceChildren();
  if (!d.b60 || d.gem7 == null) return;
  const week = zonderGat(D.dagen.filter(q => q.datum <= d.datum).slice(-7), q => q.hrv && {v: q.hrv, nu: q.datum === d.datum});
  const W = Math.max(280, doel.clientWidth), alles = [...d.b60.slice(0, 2), d.gem7, ...week.map(q => q.v)];
  const lo = Math.min(...alles) - 4, hi = Math.max(...alles) + 4, x = v => 8 + (W - 16) * (v - lo) / (hi - lo);
  const svg = el("svg", {viewBox: `0 0 ${W} 150`, height: 150, role: "img", "aria-label": `Weekgemiddelde ${nr(d.gem7)} ms, normaal bereik ${nr(d.b60[0])} tot ${nr(d.b60[1])} ms`});
  el("line", {x1: 0, x2: W, y1: 84, y2: 84, stroke: "#fff", "stroke-opacity": .35, "stroke-width": 2}, svg);
  el("rect", {x: x(d.b60[0]), width: x(d.b60[1]) - x(d.b60[0]), y: 60, height: 48, rx: 10, fill: "#fff", "fill-opacity": .2}, svg);
  d.b60.slice(0, 2).forEach((v, i) => el("text", {x: x(v), y: 130, "text-anchor": i ? "end" : "start"}, svg).textContent = i ? `${nr(v)} ms` : nr(v));
  el("text", {x: x((d.b60[0] + d.b60[1]) / 2), y: 130, "text-anchor": "middle"}, svg).textContent = x(d.b60[1]) - x(d.b60[0]) > 170 ? "jouw normaal" : "";
  week.forEach(q => el("circle", {cx: x(q.v), cy: 84, r: q.nu ? 8 : 5.5, fill: q.nu ? "var(--held)" : "var(--held-licht)", stroke: q.nu ? "#fff" : "none", "stroke-width": 3}, svg));
  const wijzer = el("g", {}, svg);
  el("rect", {x: x(d.gem7) - 2.5, y: 46, width: 5, height: 68, rx: 2.5, fill: "#fff"}, wijzer);
  const mx = x(d.gem7), anker = mx < 60 ? "start" : mx > W - 60 ? "end" : "middle";
  el("text", {x: mx, y: 34, class: "groot", "text-anchor": anker}, wijzer).textContent = `${nr(d.gem7)} ms`;
  doel.append(html("figcaption", {}, gekozen ? "Je HRV in die week, tegenover je normale bereik" : "Je HRV deze week, tegenover je normale bereik"), svg);
  const vorigeX = toonSchaal.x ?? 8;
  if (Math.abs(vorigeX - mx) > 1) beweeg(wijzer, {transform: `translateX(${vorigeX - mx}px)`}, 900);
  toonSchaal.x = mx;
}

/* Fitness als etappeprofiel; de berg loopt over in het veld met je vorm. */
function toonSeizoen(r) {
  const doel = $("g-seizoen");
  if (doel._los) doel._los();
  doel.replaceChildren();
  r = r.filter(q => q.ctl != null);
  if (r.length < 2) return doel.append(html("p", {class: "geen"}, "Koppel Garmin om je seizoen te zien."));
  const W = doel.clientWidth, smal = W < 720, rand = Math.max(smal ? 18 : 24, (W - 1360) / 2 + Math.min(56, Math.max(18, W * .04)));
  const top = smal ? 84 : 96, voet = smal ? 330 : 440, H = voet + 300, vm = voet + 92, tv = voet + 262, L = rand + (smal ? 8 : 30), R = rand + 46;
  const max = Math.max(...r.map(q => Math.max(q.ctl, q.atl))) * 1.03, stap = (W - L - R) / r.length;
  const x = i => L + stap * (i + .5), y = v => voet - (voet - top) * v / max;
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: 0, "aria-label": "Fitness, vermoeidheid en vorm per dag"});
  const g = el("g", {class: "berg-in", style: `transform-origin:0 ${voet}px`}, svg), pad = f => r.map((q, i) => `${x(i)},${y(f(q))}`).join("L");
  el("rect", {x: -6 * W, y: voet - 1, width: 13 * W, height: H - voet + 1, fill: "var(--berg)"}, svg);
  const gloed = el("linearGradient", {id: "gloed", x1: 0, x2: 0, y1: 0, y2: 1}, el("defs", {}, svg));
  el("stop", {offset: 0, "stop-color": "var(--berg-top)"}, gloed); el("stop", {offset: 1, "stop-color": "var(--berg)"}, gloed);
  const rug = `${-6 * W},${y(r[0].ctl)}L${pad(q => q.ctl)}L${7 * W},${y(r.at(-1).ctl)}`;
  el("path", {d: `M${rug}V${voet}H${-6 * W}Z`, fill: "url(#gloed)"}, g);
  el("path", {d: `M${rug}`, fill: "none", stroke: "#fff", "stroke-width": 2, "stroke-opacity": .85, "stroke-linejoin": "round"}, g);
  // Vorm is het vlak tussen fitness en vermoeidheid: geel als je belast bent, lichtblauw als je fris bent.
  const vlakken = []; let stuk = null;
  r.forEach((q, i) => {
    const gat = q.ctl - q.atl, fris = gat >= 0;
    if (stuk && stuk.fris !== fris) {
      const p = r[i - 1], vg = p.ctl - p.atl, t = vg / (vg - gat), snij = [x(i - 1) + stap * t, y(p.ctl + (q.ctl - p.ctl) * t)];
      stuk.boven.push(snij); vlakken.push(stuk); stuk = {fris, boven: [snij], onder: []};
    }
    stuk ||= {fris, boven: [], onder: []};
    stuk.boven.push([x(i), y(q.ctl)]); stuk.onder.push([x(i), y(q.atl)]);
  });
  vlakken.push(stuk);
  for (const v of vlakken) el("path", {d: `M${[...v.boven, ...v.onder.reverse()].join("L")}Z`, fill: v.fris ? "var(--fris)" : "var(--moe)", "fill-opacity": v.fris ? .42 : .34}, g);
  for (const [naam, teken] of [["Fris", 1], ["Belast", -1]]) {
    const gat = q => teken * (q.ctl - q.atl), k = r.reduce((b, q, i) => x(i) > L + 40 && x(i) < W - R - 60 && gat(q) > gat(r[b]) ? i : b, Math.floor(r.length / 2)), q = r[k];
    if (!smal && Math.abs(y(q.ctl) - y(q.atl)) > 44 && gat(q) > 0) el("text", {x: x(k), y: y(q.ctl) + (teken > 0 ? 24 : -12), "text-anchor": "middle", class: "naam"}, g).textContent = naam;
  }
  for (const v of stappen(0, max, 3).filter(v => v && v < max)) {
    const inBerg = y(v) > y(r[0].ctl);
    el("line", {x1: rand, x2: W - rand, y1: y(v), y2: y(v), stroke: "#fff", "stroke-opacity": .16}, g);
    if (!smal) el("text", {x: rand - 2, y: y(v) - 6, class: inBerg ? "op" : ""}, g).textContent = nr(v);
  }
  // Vlaggen op de zwaarste trainingen van deze periode, met genoeg afstand ertussen.
  const plek = new Map(r.map((q, i) => [q.datum, i])), vlag = [], ruimte = smal ? 150 : 215;
  for (const a of [...D.activiteiten].sort((p, q) => q.load - p.load)) {
    const i = plek.get(a.datum);
    if (i == null || !a.load || vlag.length >= (smal ? 2 : 5)) continue;
    const links = x(i) > W - rand - 190, van = x(i) - (links ? ruimte : 8), tot = x(i) + (links ? 8 : ruimte);
    if (vlag.every(f => tot < f.van || van > f.tot)) vlag.push({i, a, van, tot, links});
  }
  for (const {i, a, links} of vlag) {
    const k = links ? -1 : 1, anker = links ? "end" : "start";
    el("line", {x1: x(i), x2: x(i), y1: 22, y2: y(r[i].ctl), stroke: "#fff", "stroke-opacity": .7, "stroke-width": 1.5}, g);
    el("path", {d: `M${x(i)},22l${12 * k},6l${-12 * k},6z`, fill: SPORT[a.sport][1]}, g);
    const naam = a.naam.length > (smal ? 17 : 25) ? a.naam.slice(0, smal ? 16 : 24) + "…" : a.naam;
    el("text", {x: x(i) + 18 * k, y: 32, "text-anchor": anker, class: "naam"}, g).textContent = naam;
    el("text", {x: x(i) + 18 * k, y: 50, "text-anchor": anker, class: "vlagkm"}, g).textContent = `${kort(a.datum)}, ${a.km ? nr(a.km, 1) + " km" : uur(a.minuten)}`;
  }
  el("path", {d: "M" + pad(q => q.atl), fill: "none", stroke: "var(--moe)", "stroke-width": 3.5, "stroke-linejoin": "round", "stroke-linecap": "round"}, g);
  const l = r.at(-1), fit = {}, vrm = {}, tss = {};
  // Namen op de grafiek zelf, zodat er geen legenda nodig is.
  fit.e = el("text", {x: W - R - 4, y: voet - 18, class: "wit", "text-anchor": "end", style: "font-size:20px"}, svg);
  const hoogMoe = r.reduce((b, q, i) => x(i) > L + 90 && x(i) < W - R - 90 && q.atl > r[b].atl && vlag.every(f => Math.abs(x(f.i) - x(i)) > 3 || y(q.atl) > 90) ? i : b, Math.floor(r.length / 2));
  el("text", {x: x(hoogMoe) + 12, y: y(r[hoogMoe].atl) + 4, class: "naam"}, g).textContent = "Vermoeidheid";
  // Vorm: staven rond nul in hetzelfde veld.
  const uiterst = Math.max(34, ...r.map(q => Math.abs(q.tsb))), sch = 56 / uiterst, b = Math.min(20, Math.max(1.5, stap * .68));
  el("rect", {x: rand, width: W - R - rand, y: vm + 10 * sch, height: 20 * sch, fill: "#fff", "fill-opacity": .09}, svg);
  r.forEach((q, i) => el("rect", {x: x(i) - b / 2, width: b, y: q.tsb > 0 ? vm - q.tsb * sch : vm, height: Math.max(1, Math.abs(q.tsb) * sch), rx: Math.min(3, b / 2), fill: "#fff", "fill-opacity": q.vorm < -30 ? 1 : .55}, svg));
  el("line", {x1: rand, x2: W - R, y1: vm + 30 * sch, y2: vm + 30 * sch, stroke: "#fff", "stroke-width": 1.5, "stroke-dasharray": "6 4"}, svg);
  el("text", {x: W - R + 6, y: vm + 30 * sch + 4, class: "op"}, svg).textContent = "\u221230";
  el("text", {x: W - R + 6, y: vm + 10 * sch + 4, class: "op"}, svg).textContent = "\u221210";
  vrm.e = el("text", {x: rand, y: voet + 22, class: "wit", style: "font-size:16px"}, svg);
  el("text", {x: rand + 92, y: voet + 22, class: "op"}, svg).textContent = smal ? "lichte band: opbouw" : "Fitness min vermoeidheid (TSB). In de lichte band bouw je op, onder de stippellijn is het zwaar.";
  // TSS per dag, op een eigen schaal.
  const topT = Math.max(1, ...r.map(q => q.load));
  tss.e = el("text", {x: rand, y: tv - 72, class: "wit", style: "font-size:16px"}, svg);
  r.forEach((q, i) => { if (q.load) { const h = 58 * q.load / topT; el("line", {x1: x(i), x2: x(i), y1: tv, y2: tv - h, stroke: "#fff", "stroke-opacity": .4, "stroke-width": Math.min(3, b)}, svg); el("circle", {cx: x(i), cy: tv - h, r: Math.min(4.5, Math.max(2, b * .6)), fill: "#fff"}, svg); } });
  el("line", {x1: rand, x2: W - R, y1: tv, y2: tv, stroke: "#fff", "stroke-opacity": .3}, svg);
  const elke = Math.ceil(r.length / Math.max(3, Math.floor((W - L - R) / 110)));
  r.forEach((q, i) => { if ((r.length - 1 - i) % elke === 0 && x(i) > rand + 14) el("text", {x: x(i), y: H - 16, "text-anchor": "middle", class: "op"}, svg).textContent = kort(q.datum); });
  aanwijzer(doel, svg, r, {W, L, stap, x, y1: top - 20, y2: H - 36, kleur: "#ffffff90"}, {sleep: true, kies: q => kiesDag(q.datum), onthul: s => { const b = s.querySelector(".berg-in"); beweeg(b, {transform: "scaleY(0)"}, 1300); }, tip: q => [["Fitness", nr(q.ctl), "#7f98ff"], ["Vermoeidheid", nr(q.atl), "var(--moe)"], ["Vorm", plus(q.tsb)], ["TSS", nr(q.load)],
    ...D.activiteiten.filter(a => a.datum === q.datum).map(a => [a.naam.slice(0, 26), nr(a.load), SPORT[a.sport][1]])]});
  svg.anker = W - R;
  // De renner staat op de berg bij de gekozen dag en rijdt mee als je sleept of afspeelt.
  const renner = el("g", {class: "renner"}, g);
  const punt = [["#fff", "var(--berg)"], ["var(--moe)", "#fff"]].map(([fill, stroke]) => el("circle", {r: 8, fill, stroke, "stroke-width": 3}, renner));
  const staf = el("line", {stroke: "#fff", "stroke-width": 3}, renner); renner.prepend(staf);
  const bord = el("g", {}, renner), bordVlak = el("rect", {y: -17, height: 26, rx: 13, fill: "#10173a"}, bord), bordTekst = el("text", {y: 1, "text-anchor": "middle", class: "wit", style: "font-size:14px"}, bord);
  const rijd = dag => {
    const k = dag ? r.findIndex(q => q.datum === dag) : r.length - 1;
    renner.style.visibility = k < 0 ? "hidden" : "visible";
    const q = r[k] || l;
    punt[0].style.transform = `translate(${x(Math.max(0, k))}px,${y(q.ctl)}px)`;
    punt[1].style.transform = `translate(${x(Math.max(0, k))}px,${y(q.atl)}px)`;
    const rx = x(Math.max(0, k)), y1 = y(q.ctl), y2 = y(q.atl);
    staf.setAttribute("x1", rx); staf.setAttribute("x2", rx); staf.setAttribute("y1", y1); staf.setAttribute("y2", y2);
    bordTekst.textContent = `Vorm ${plus(q.tsb)}`;
    const bb = bordTekst.textContent.length * 8.4 + 22; bordVlak.setAttribute("x", -bb / 2); bordVlak.setAttribute("width", bb);
    bord.style.transform = `translate(${Math.max(bb / 2 + 6, Math.min(W - bb / 2 - 6, rx))}px,${Math.min(y1, y2) - 24}px)`;
    fit.e.textContent = `Fitness ${nr(q.ctl)}`; vrm.e.textContent = `Vorm ${plus(q.tsb)}`; tss.e.textContent = `TSS ${nr(q.load)}`;
  };
  const los = doel._los; kruis.vast.add(rijd); rijd(kruis.dag);
  doel._los = () => { los(); kruis.vast.delete(rijd); };
}

/* Bergruggen die de delen aan elkaar rijgen; de vorm komt uit je eigen cijfers. */
function rug(waarden, W, basis, hoogte, diep, rand = 0) {
  const lo = Math.min(...waarden), hi = Math.max(...waarden), n = waarden.length - 1;
  const p = waarden.map((v, i) => [rand + (W - 2 * rand) * i / n, basis - hoogte * (v - lo) / (hi - lo || 1)]);
  let d = `M0,${p[0][1]}`;
  for (const [x, y] of p) d += `L${x},${y}`;
  return {d: d + `H${W}V${diep}H0Z`, p};
}
function toonLandschap() {
  const W = document.documentElement.clientWidth, dag = $("dageraad"), H = dag.clientHeight, weken = [];
  for (let i = D.dagen.length; i > 0; i -= 7) weken.unshift(D.dagen.slice(Math.max(0, i - 7), i).reduce((s, q) => s + (q.load || 0), 0));
  const w = weken.length > 3 ? weken.slice(-(W < 640 ? 9 : 18)) : [1, 3, 2, 4, 1];
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, width: W, height: H});
  [[w.slice().reverse(), .52, .4, 90], [w.map((_, i) => w[(i * 5 + 3) % w.length]), .74, .36, 50], [w, .98, .34, 14]].forEach(([v, basis, hoog, diepte], k) =>
    el("path", {d: rug(v, W, H * basis, H * hoog, H + 200).d, class: "laag l" + k, "data-diepte": diepte}, svg));
  dag.replaceChildren(svg);
  const fit = D.dagen.filter(q => q.ctl != null);
  $("slot").hidden = fit.length < 14;
  if (fit.length < 14) return;
  const top = fit.reduce((a, b) => b.ctl > a.ctl ? b : a), elke = Math.max(1, Math.round(fit.length / 40)), ti = fit.indexOf(top);
  const punten = fit.filter((q, i) => i % elke === ti % elke), h = W < 640 ? 230 : 340, s2 = el("svg", {viewBox: `0 0 ${W} ${h}`, width: W, height: h, "aria-hidden": true});
  const {d, p} = rug(punten.map(q => q.ctl), W, h - 20, h - 130, h + 4, W * .07), [tx, ty] = p[punten.indexOf(top)], kant = tx > W - 60 ? -1 : 1;
  el("path", {d, fill: "var(--berg)"}, s2);
  const vlag = el("g", {class: "topvlag", style: `transform-origin:${tx}px ${ty}px`}, s2);
  el("path", {d: `M${tx},${ty + 6}V${ty - 74}`, stroke: "var(--inkt)", "stroke-width": 4, "stroke-linecap": "round"}, vlag);
  el("path", {d: `M${tx + 2 * kant},${ty - 74}l${44 * kant},15l${-44 * kant},15z`, fill: "#ff7b1c"}, vlag);
  $("slot-berg").replaceChildren(s2);
  $("slot-tekst").textContent = `Je hoogste punt sinds ${kort(fit[0].datum)}: fitness ${nr(top.ctl)} op ${kort(top.datum)}.`;
  $("slot-dag").onclick = () => { stopSpel(); kiesDag(top.datum); scrollTo({top: 0}); };
  scrol();
}

/* Eén scroll-lus: ruggen schuiven op eigen diepte, het menu volgt waar je bent. */
let wachtScrol = false;
function scrol() {
  wachtScrol = false;
  const vh = innerHeight;
  if (!kalm.matches) {
    const r = $("dageraad").getBoundingClientRect(), p = Math.max(0, Math.min(1, r.top / vh + .15));
    document.querySelectorAll(".laag").forEach(e => { e.style.transform = `translateY(${p * e.dataset.diepte}px)`; });
  }
  let nu = null;
  for (const a of document.querySelectorAll("nav a")) if ($(a.hash.slice(1)).getBoundingClientRect().top < vh * .45) nu = a;
  document.querySelectorAll("nav a").forEach(a => a === nu ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  const nav = document.querySelector("nav");
  nav.style.setProperty("--x", (nu ? nu.offsetLeft : 0) + "px"); nav.style.setProperty("--b", nu ? nu.offsetWidth : 0);
}
addEventListener("scroll", () => { if (!wachtScrol) { wachtScrol = true; requestAnimationFrame(scrol); } }, {passive: true});
const glijd = () => document.querySelectorAll(".keuze").forEach(k => {
  const b = k.querySelector("[aria-pressed=true]"); if (!b || !b.offsetWidth) return;
  k.style.setProperty("--x", b.offsetLeft + "px"); k.style.setProperty("--b", b.offsetWidth + "px");
});
document.fonts.ready.then(() => { glijd(); if (D) scrol(); });

/* Speel de gekozen periode dag per dag af. */
let spel = null;
function stopSpel() {
  clearInterval(spel); spel = null;
  $("speel").setAttribute("aria-pressed", "false"); $("speel-tekst").textContent = "Speel je seizoen af"; $("dag-nu").setAttribute("aria-live", "polite");
}
function speel() {
  if (spel) return stopSpel();
  const n = +keuze.periode, rij = (n ? D.dagen.slice(-n) : D.dagen).filter(q => q.ctl != null).map(q => q.datum);
  if (rij.length < 2) return;
  let i = gekozen ? rij.indexOf(gekozen) : 0; if (i < 0 || i >= rij.length - 1) i = 0;
  $("speel").setAttribute("aria-pressed", "true"); $("speel-tekst").textContent = "Pauzeer"; $("dag-nu").setAttribute("aria-live", "off");
  const stap = () => {
    if (i >= rij.length - 1) { stopSpel(); return kiesDag(null); }
    snel = true; try { kiesDag(rij[i++]); } finally { snel = false; }
  };
  spel = setInterval(stap, Math.max(60, 11000 / rij.length)); stap();
}

function toonGrafieken() {
  const n = +keuze.periode, r = n ? D.dagen.slice(-n) : D.dagen, b = keuze.band, dgn = b === "b60" ? 60 : 30;
  const band = q => q[b] && [q[b][0], q[b][1]];
  toonSeizoen(r);
  $("hrv-uitleg").textContent = `Je weekgemiddelde hoort in het groene bereik te liggen, berekend uit je vorige ${dgn} nachten. Het advies bovenaan gebruikt altijd 60 dagen.`;
  legenda("leg-hrv", [["Weekgemiddelde", "var(--inkt)"], ["Nacht", "var(--stip)", "stip"], ["Normaal bereik", "var(--band)", "blokje"]]);
  tekenGrafiek($("g-hrv"), r, [
    {soort: "band", w: band}, {soort: "stip", w: q => q.hrv, kleur: "var(--stip)"},
    {soort: "lijn", w: q => q.gem7, kleur: "var(--inkt)", eind: true, kortEenheid: " ms"}],
    {hoogte: 380, kies: q => kiesDag(q.datum), titel: "HRV per nacht met weekgemiddelde en normaal bereik", tip: q => [
      ["Nacht", nr(q.hrv) + " ms", "var(--stip)"], ["Weekgemiddelde", nr(q.gem7) + " ms", "#fff"],
      band(q) && ["Normaal", `${nr(q[b][0])} tot ${nr(q[b][1])} ms`, "#6fd3b4"]]});
  const F = ["var(--diep)", "var(--rem)", "var(--licht)"];
  legenda("leg-slaap", [["Diep", F[0], "blokje"], ["Rem", F[1], "blokje"], ["Licht", F[2], "blokje"]]);
  tekenGrafiek($("g-slaap"), r, [{soort: "stapel", w: q => q.slaap && [q.diep || 0, q.rem || 0, Math.max(0, q.slaap - (q.diep || 0) - (q.rem || 0))].map(m => m / 60), kleur: F}],
    {hoogte: 280, kies: q => kiesDag(q.datum), rechts: 8, nul: true, ticks: 6, titel: "Uren slaap per nacht", tip: q => [["Slaap", uur(q.slaap)], ["Diep", uur(q.diep), F[0]], ["Rem", uur(q.rem), F[1]], ["Slaapscore", nr(q.slaapscore)]]});
  legenda("leg-rhr", [["Weekgemiddelde", "var(--inkt)"], ["Nacht", "var(--stip)", "stip"], ["Gemiddelde van 60 dagen", "var(--zacht)", "streep"]]);
  tekenGrafiek($("g-rhr"), r, [{soort: "lijn", w: q => q.rhr60, kleur: "var(--zacht)", streep: "6 4"}, {soort: "stip", w: q => q.rhr, kleur: "var(--stip)"},
    {soort: "lijn", w: q => q.rhr7, kleur: "var(--inkt)", eind: true}],
    {hoogte: 280, kies: q => kiesDag(q.datum), rechts: 48, titel: "Rusthartslag per nacht", tip: q => [["Nacht", nr(q.rhr), "var(--stip)"], ["Weekgemiddelde", nr(q.rhr7, 1), "#fff"], ["Gemiddelde 60 dagen", nr(q.rhr60, 1)]]});
  toonWeken(); toonLandschap(); glijd();
}

/* Kalender: elke bol is een training, daaronder het totaal van die week. */
function toonWeken() {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const dagNr = s => (dt(s).getDay() + 6) % 7, maandag = s => { const d = dt(s); d.setDate(d.getDate() - dagNr(s)); return iso(d); };
  const namen = Object.keys(SPORT), m = keuze.maat, waarde = a => m === "load" ? a.load : m === "uren" ? a.minuten / 60 : a.km || 0;
  const doel = $("g-week"), W = Math.max(280, doel.clientWidth), L = W < 640 ? 26 : 92, weken = new Map();
  for (const d of D.dagen) { const w = maandag(d.datum); if (!weken.has(w)) weken.set(w, {datum: w, dag: [{}, {}, {}, {}, {}, {}, {}], som: Object.fromEntries(namen.map(k => [k, 0])), aantal: 0}); }
  for (const a of D.activiteiten) {
    const w = weken.get(maandag(a.datum)); if (!w || !waarde(a) || uit.has(a.sport)) continue;
    const dag = w.dag[dagNr(a.datum)]; dag[a.sport] = (dag[a.sport] || 0) + waarde(a); w.som[a.sport] += waarde(a); w.aantal++;
  }
  const rijen = [...weken.values()].slice(-Math.floor((W - L) / 34));
  const dec = m === "load" ? 0 : 1, een = {load: "", uren: " u", km: " km"}[m];
  $("week-uitleg").textContent = "Hoe groter de bol, hoe groter de training. Klik op een sport om ze te verbergen, of op een bol om die training te openen. " + {load: "Eén uur op je drempel is 100 TSS.", uren: "", km: "Trainingen zonder afstand zie je hier niet."}[m];
  $("leg-week").replaceChildren(...namen.map(k => {
    const b = html("button", {"aria-pressed": !uit.has(k)}, html("i", {k: SPORT[k][1], class: "stip"}), SPORT[k][0]);
    b.onclick = () => { uit.has(k) ? uit.delete(k) : uit.size < namen.length - 1 && uit.add(k); toonWeken(); bollen($("g-week").querySelector("svg"), 0); $("leg-week").children[namen.indexOf(k)].focus(); };
    return b;
  }));
  doel.replaceChildren();
  const stap = (W - L) / rijen.length, rij = 42, vak = Math.min(stap, rij), T = 6, gridH = 7 * rij, voet = T + gridH + 170, H = voet + 30;
  const x = i => L + stap * (i + .5), top = Math.max(1, ...rijen.flatMap(w => w.dag.flatMap(d => Object.values(d)))), topW = Math.max(1, ...rijen.map(w => namen.reduce((s, k) => s + w.som[k], 0)));
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: 0, "aria-label": "Trainingen per dag en per week"});
  ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"].forEach((d, k) => {
    el("text", {x: 0, y: T + rij * (k + .5) + 5}, svg).textContent = L < 60 ? d.slice(0, 2) : d;
    rijen.forEach((w, i) => { if (!Object.keys(w.dag[k]).length) el("circle", {cx: x(i), cy: T + rij * (k + .5), r: 1.8, fill: "var(--as)"}, svg); });
  });
  rijen.forEach((w, i) => {
    w.dag.forEach((d, k) => {
      const s = Object.entries(d).sort((a, b) => b[1] - a[1]);
      s.forEach(([sport, v], q) => {
        const straal = Math.max(3, (vak / 2 - 1) * Math.sqrt(v / top)), dx = s.length > 1 ? (q - (s.length - 1) / 2) * vak * .4 : 0;
        el("circle", {cx: x(i) + dx, cy: T + rij * (k + .5), r: straal, class: "bol", "data-i": i, fill: SPORT[sport][1], stroke: "var(--grond)", "stroke-width": s.length > 1 ? 2 : 0}, svg);
      });
    });
    const b = Math.min(26, stap * .62), schaal = 112 / topW; let y = voet;
    const delen = namen.filter(k => w.som[k]);
    delen.forEach((k, q) => { const h = Math.max(1, w.som[k] * schaal - (q ? 2 : 0)); y -= h; el("rect", {x: x(i) - b / 2, y, width: b, height: h, class: "week", "data-i": i, rx: Math.min(4, h / 2), fill: SPORT[k][1]}, svg); if (q < delen.length - 1) y -= 2; });
    const som = namen.reduce((s, k) => s + w.som[k], 0);
    if (som && stap > 32) el("text", {x: x(i), y: y - 9, "text-anchor": "middle", style: "font-weight:650"}, svg).textContent = nr(som, dec && som < 100 ? 1 : 0);
  });
  el("text", {x: 0, y: voet - 4}, svg).textContent = L < 60 ? "" : "Week" + (een && ` (${een.trim()})`);
  // Boven de weekstaven wijs je een dag aan, eronder een hele week.
  const dagVan = (w, py) => { const k = Math.floor((py - T) / rij); if (py == null || k < 0 || k > 6) return null; const d = dt(w.datum); d.setDate(d.getDate() + k); return iso(d); };
  const opDag = s => { const a = D.activiteiten.filter(q => q.datum === s && q.minuten >= 1); return a.length ? a.flatMap(q => [[q.naam.slice(0, 28), "", SPORT[q.sport][1]], ["", [uur(q.minuten), q.km && nr(q.km, 1) + " km", q.load && "TSS " + nr(q.load)].filter(Boolean).join(", ")]]) : [["Geen training", ""]]; };
  const elke = Math.max(1, Math.ceil(62 / stap));
  rijen.forEach((w, i) => { if ((rijen.length - 1 - i) % elke === 0) el("text", {x: x(i), y: H - 6, "text-anchor": "middle"}, svg).textContent = kort(w.datum); });
  aanwijzer(doel, svg, rijen, {W, L, stap, x, y1: H - 24, y2: H - 24}, {los: true, volg: true, onthul: s => bollen(s, 26),
    kies: (q, py) => { const d = dagVan(q, py); if (!d || d > D.vandaag) return; const a = D.activiteiten.filter(q => q.datum === d && q.minuten >= 1 && !uit.has(q.sport)).sort((p, q) => waarde(q) - waarde(p))[0]; a ? openTraining(a.id) : kiesDag(d); },
    kop: (q, py) => dagVan(q, py) ? lang(dagVan(q, py)) : "Week van " + kort(q.datum),
    tip: (q, py) => dagVan(q, py) ? opDag(dagVan(q, py)) : [...namen.filter(k => q.som[k]).map(k => [SPORT[k][0], nr(q.som[k], dec) + een, SPORT[k][1]]),
      ["Totaal", nr(namen.reduce((a, k) => a + q.som[k], 0), dec) + een], ["Trainingen", nr(q.aantal)]]});
}

/* Bollen en staven groeien per week van links naar rechts. */
function bollen(svg, tussen) {
  svg.querySelectorAll(".bol").forEach(b => beweeg(b, {transform: "scale(0)"}, 620, {delay: b.dataset.i * tussen}));
  svg.querySelectorAll(".week").forEach(b => beweeg(b, {transform: "scaleY(0)"}, 620, {delay: 120 + b.dataset.i * tussen}));
}

function tabel(t, koppen, rijen) {
  const cel = (soort, v, c) => { const e = html(soort, c ? {class: c} : {}); e.append(v instanceof Node ? v : String(v)); return e; };
  t.replaceChildren(html("thead", {}, html("tr", {}, ...koppen.map(([k, c]) => cel("th", k, c)))),
    html("tbody", {}, ...rijen.map(r => html("tr", {}, ...r.map((v, i) => cel("td", v, koppen[i][1]))))));
}
function toonActiviteiten() {
  const alle = D.activiteiten.filter(a => a.minuten >= 1 && (!keuze.sportfilter || a.sport === keuze.sportfilter));
  $("act-aantal").textContent = `${nr(alle.length)} trainingen sinds 1 juli 2026` + (alle.some(a => a.geschat) ? ". Bij ≈ is de TSS geschat op duur, omdat de hartslag ontbreekt." : "");
  const naam = a => { const f = document.createDocumentFragment(); f.append(html("span", {class: "sport", k: SPORT[a.sport][1], title: SPORT[a.sport][0]}), html("button", {class: "link", "data-id": a.id}, a.naam)); return f; };
  const tempo = a => !a.km || !a.minuten ? "–" : a.sport === "fietsen" ? nr(a.km / a.minuten * 60, 1) + " km/u" :
    a.sport === "overig" ? "–" : (s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} ${a.sport === "zwemmen" ? "/100 m" : "/km"}`)(Math.round(a.minuten * 60 / a.km / (a.sport === "zwemmen" ? 10 : 1)));
  const top = Math.max(1, ...D.activiteiten.map(a => a.load));
  const staaf = a => { const i = html("i", {k: SPORT[a.sport][1]}); i.style.setProperty("--b", 100 * a.load / top + "%"); return html("span", {class: "staaf"}, i, (a.geschat ? "≈ " : "") + (a.load ? nr(a.load) : "–")); };
  tabel($("t-act"), [["Datum"], ["Training"], ["Duur", "n"], ["Afstand", "n"], ["Tempo", "n"], ["Hartslag", "n"], ["Effect"], ["Berekend uit"], ["TSS", "n"]],
    alle.slice(0, aantal).map(a => [kort(a.datum), naam(a), uur(a.minuten), a.km ? nr(a.km, 1) + " km" : "–", tempo(a), nr(a.hartslag), EFFECT[a.effect] || "–", BRON[a.bron], staaf(a)]));
  $("t-act").querySelectorAll("tbody tr").forEach(r => { r.onclick = () => openTraining(+r.querySelector("[data-id]").dataset.id); });
  $("meer").hidden = alle.length <= aantal;
}
const DAGKOL = [["Datum", d => d.datum], ["Signaal", d => d.signaal], ["HRV", d => d.hrv], ["HRV 7 dagen", d => d.gem7], ["Normaal van", d => d.b60?.[0]], ["Normaal tot", d => d.b60?.[1]],
  ["Rusthartslag", d => d.rhr], ["Slaap (min)", d => d.slaap], ["Slaapscore", d => d.slaapscore], ["Readiness", d => d.readiness], ["TSS", d => d.load], ["Fitness", d => d.ctl], ["Vermoeidheid", d => d.atl], ["Vorm", d => d.tsb], ["Vorm (% van fitness)", d => d.vorm]];
function toonDagen() {
  if ($("dagcijfers").open) tabel($("t-dag"), DAGKOL.map(([k], i) => [k, i > 1 ? "n" : ""]), D.dagen.toReversed().map(d => DAGKOL.map(([, f], i) => { const v = f(d); return v == null ? "–" : i === 0 ? kort(v) : typeof v === "number" ? nr(v, v % 1 ? 1 : 0) : v; })));
}

const geleden = s => { const m = Math.floor((Date.now() - new Date(s)) / 60000); return m < 1 ? "zojuist" : m < 60 ? `${m} min geleden` : wanneer(s); };
function wanneer(s) {
  if (!s) return "nog nooit";
  const dag = s.slice(0, 10), t = s.slice(11, 16);
  return dag === D.vandaag ? "vandaag om " + t : kort(dag) + " om " + t;
}
function toonStand(s) {
  const oudste = [s.oura.gelukt, s.garmin.gelukt].includes(null) ? null : [s.oura.gelukt, s.garmin.gelukt].sort()[0];
  $("bijgewerkt").textContent = s.bezig ? "Bezig met ophalen…" : oudste ? "Bijgewerkt " + geleden(oudste) : "";
  $("ververs").disabled = s.bezig;
  const m = [];
  if (s.lifeos) $("lifeos-stand").textContent = s.lifeos.fout || (s.lifeos.gekoppeld ? `Gekoppeld. Laatst doorgestuurd: ${wanneer(s.lifeos.gelukt)}.` : "Nog niet gekoppeld. Meld je aan om dit dashboard ook in Life OS op je iPhone te zien.");
  for (const [k, naam, gevolg] of [["oura", "Oura", "je HRV en slaap"], ["garmin", "Garmin", "je TSS en vorm"]]) {
    const b = s[k];
    $(k + "-stand").textContent = b.fout || (b.gekoppeld ? `Gekoppeld. Laatst opgehaald: ${wanneer(b.gelukt)}.` : "Nog niet gekoppeld.");
    if (!b.fout && b.gekoppeld) continue;
    const tekst = `${b.fout || naam + " is nog niet gekoppeld."} ` + (b.gelukt ? `Daardoor lopen ${gevolg} maar tot ${wanneer(b.gelukt)}.` : `Daardoor ontbreken ${gevolg}.`);
    m.push(html("div", {class: "melding", role: "status"}, html("span", {}, tekst),
      ...(b.koppelen || !b.gekoppeld ? [Object.assign(html("button", {class: "knop"}, `Koppel ${naam}`), {onclick: () => $("koppelingen").showModal()})] : [])));
  }
  $("meldingen").replaceChildren(...m);
}
function toonAlles() {
  toonStand(D.stand);
  $("drempel-hint").hidden = !D.drempels.filter(d => d.van <= D.vandaag).at(-1)?.schatting;
  const iets = D.dagen.some(d => d.hrv != null || d.load);
  $("inhoud").hidden = !iets; $("leeg").hidden = iets;
  if (!iets && D.leeg) { $("held-in").hidden = true; $("leeg").replaceChildren(html("h2", {}, D.leeg[0]), html("p", {}, D.leeg[1])); }
  else if (!iets) { $("held-in").hidden = true; $("leeg").replaceChildren(html("h2", {}, D.stand.bezig ? "Je gegevens worden opgehaald" : "Nog geen gegevens"), html("p", {}, D.stand.bezig ? "De eerste keer duurt dat een minuutje. Deze pagina vult zich vanzelf." : "Koppel Oura en Garmin via de knop Koppelingen rechtsboven.")); }
  else { toonVandaag(); toonGrafieken(); toonActiviteiten(); toonDagen(); }
}

let vorige = "";
async function laad() {
  try {
    const s = await vraag("/api/stand"), sleutel = JSON.stringify(s) + new Date().toDateString();
    if (sleutel !== vorige) { D = await vraag("/api/data"); vorige = sleutel; toonAlles(); const m = !laad.eerder && location.hash.match(/^#training-(\d+)$/); laad.eerder = true; if (m) openTraining(+m[1]); }
  } catch (e) { vorige = ""; $("meldingen").replaceChildren(html("div", {class: "melding", role: "alert"}, e.message)); }
  setTimeout(laad, D?.stand.bezig ? 2000 : 15000);
}

for (const id of ["periode", "band", "maat", "sportfilter"]) {
  const zet = () => $(id).querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === keuze[id]));
  $(id).addEventListener("click", e => {
    if (e.target.dataset.v == null) return;
    const lengte = () => +keuze.periode ? Math.min(+keuze.periode, D.dagen.length) : D.dagen.length, eerst = lengte();
    if (id === "periode") stopSpel();
    keuze[id] = e.target.dataset.v; localStorage.setItem("keuze", JSON.stringify(keuze)); zet(); glijd();
    if (id === "sportfilter") { aantal = 15; toonActiviteiten(); } else if (id === "maat") { toonWeken(); bollen($("g-week").querySelector("svg"), 0); }
    else {
      toonGrafieken();
      if (id === "band") ontrol($("g-hrv").querySelector("svg"), 800);
      else for (const g of ["g-seizoen", "g-hrv", "g-slaap", "g-rhr"]) { const v = $(g).querySelector("svg"); if (v) zoom(v, eerst / lengte(), v.anker); }
    }
  });
  zet();
}
$("ververs").onclick = async () => {
  $("ververs").disabled = true; $("bijgewerkt").textContent = "Bezig met ophalen…";
  try { await vraag("/api/ververs", {}); } catch (e) { alertMelding(e); if (WOLK) { $("ververs").disabled = false; $("bijgewerkt").textContent = ""; return; } }
  D.stand.bezig = true; vorige = ""; setTimeout(async () => { D = await vraag("/api/data"); toonAlles(); }, 2500);
};
const alertMelding = e => $("meldingen").replaceChildren(html("div", {class: "melding", role: "alert"}, e.message));
$("meer").onclick = () => { aantal += 30; toonActiviteiten(); };
$("dagcijfers").addEventListener("toggle", toonDagen);
$("csv").onclick = () => {
  const tekst = "\ufeff" + [DAGKOL.map(k => k[0]), ...D.dagen.map(d => DAGKOL.map(([, f]) => String(f(d) ?? "").replace(".", ",")))].map(r => r.join(";")).join("\r\n");
  const a = html("a", {href: URL.createObjectURL(new Blob([tekst], {type: "text/csv"})), download: `sportdata-${D.vandaag}.csv`}); a.click(); URL.revokeObjectURL(a.href);
};
const alsTempo = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "";
$("open-drempels").onclick = $("hint-drempels").onclick = () => D && openZones();
$("open-koppelingen").onclick = () => $("koppelingen").showModal();
$("sluit").onclick = () => $("koppelingen").close();
const formulier = (id, pad, na) => $(id)?.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, knop = f.querySelector("button"), tekst = knop.textContent;
  knop.disabled = true; knop.textContent = "Even geduld…"; $("koppel-fout").textContent = "";
  try { const j = await vraag(pad, Object.fromEntries(new FormData(f))); f.reset(); na(j); }
  catch (x) { $("koppel-fout").textContent = x.message; }
  knop.disabled = false; knop.textContent = tekst;
});
const klaar = j => {
  $("garmin-form").hidden = !j.klaar; $("code-form").hidden = j.klaar;
  if (j.klaar) { $("koppelingen").close(); vorige = ""; setTimeout(laadNu, 1500); }
  else $("code-form").elements.code.focus();
};
const laadNu = async () => { D = await vraag("/api/data"); toonAlles(); };
formulier("garmin-form", "/api/garmin/aanmelden", klaar);
formulier("code-form", "/api/garmin/code", klaar);
formulier("lifeos-form", "/api/lifeos/aanmelden", () => { $("lifeos-stand").textContent = "Gekoppeld. Je gegevens worden doorgestuurd."; setTimeout(laadNu, 4000); });
if ($("oura-koppel")) $("oura-koppel").onclick = async () => {
  $("koppel-fout").textContent = "";
  try { location.href = (await vraag("/api/oura/koppelen", {})).adres; } catch (x) { $("koppel-fout").textContent = x.message; }
};
let wacht; addEventListener("resize", () => { clearTimeout(wacht); wacht = setTimeout(() => { if (D && !$("inhoud").hidden) { toonVandaag(); toonGrafieken(); } }, 150); });
$("dag-terug").onclick = () => { stopSpel(); schuifDag(-1); };
$("dag-verder").onclick = () => { stopSpel(); schuifDag(1); };
$("dag-vandaag").onclick = () => { stopSpel(); kiesDag(null); };
$("speel").onclick = speel;
$("inhoud").addEventListener("pointerdown", e => { if (spel && e.target.closest(".grafiek")) stopSpel(); });
setInterval(() => D && toonStand(D.stand), 30000);
laad();

"use strict";
/* Drempels en zones, samen per sport. Een reeks grenzen is telkens het begin van zone 2, 3, 4 … */
const ZSOORT = {lopen: ["hartslag", "tempo"], fietsen: ["hartslag", "vermogen"], zwemmen: ["hartslag", "tempo"], overig: ["hartslag"]};
const ZNAAM = {hartslag: "Hartslag", tempo: "Tempo", vermogen: "Vermogen"}, ALTIJD = "2000-01-01";
const Z = {sport: "lopen", soort: "hartslag", grenzen: []};
const zEenheid = (sport, soort) => soort === "hartslag" ? "bpm" : soort === "vermogen" ? "W" : sport === "zwemmen" ? "/100 m" : "/km";
const zWaarde = (soort, v) => soort === "tempo" ? alsTempo(v) : String(v);
const zReeks = (sport, soort) => D.zones.filter(z => z.sport === sport && z.soort === soort);
const zonesOp = (sport, soort, datum) => zReeks(sport, soort).filter(z => z.van <= datum).sort((a, b) => a.van < b.van ? 1 : -1)[0];

function zoneTekst(z, i) {
  const e = zEenheid(z.sport, z.soort), g = z.grenzen, w = v => zWaarde(z.soort, v), t = z.soort === "tempo";
  if (!i) return `${t ? "trager dan" : "onder"} ${w(g[0])} ${e}`;
  return i === g.length ? (t ? `${w(g[i - 1])} ${e} en sneller` : `vanaf ${w(g[i - 1])} ${e}`) : `${w(g[i - 1])} tot ${w(t ? g[i] + 1 : g[i] - 1)} ${e}`;
}
/* Seconden per zone, geteld uit het verloop van de training. */
function tijdInZones(P, z) {
  const bron = {hartslag: P.hf, vermogen: P.watt, tempo: P.v}[z.soort]; if (!bron || !(P.t?.length > 10)) return null;
  const stap = (P.t.at(-1) - P.t[0]) / (P.t.length - 1), per = z.sport === "zwemmen" ? 100 : 1000, s = Array(z.grenzen.length + 1).fill(0);
  // Tempo uit gps schommelt; hetzelfde venster van 15 s als in de grafiek.
  const v = z.soort === "tempo" ? vloei(bron.map(q => q < (z.sport === "zwemmen" ? .3 : 1.2) ? null : q), Math.round(15 / stap)) : bron;
  v.forEach((q, i) => {
    if (q == null) return;
    const w = z.soort === "tempo" ? per / q : q, in_ = z.grenzen.filter(g => z.soort === "tempo" ? Math.round(w) <= g : Math.round(w) >= g).length;
    s[in_] += i ? P.t[i] - P.t[i - 1] : stap;
  });
  return s;
}
const zoneKnop = (sport, soort) => { const b = html("button", {class: "link"}, "Pas zones aan"); b.onclick = () => openZones(sport, soort); return b; };

/* Voorstel volgens de gangbare indelingen: Friel voor hartslag en tempo, Coggan voor vermogen. */
function voorstel(sport, soort) {
  const d = drempelNu();
  // Met beide loopdrempels: zone 3 begint op de eerste, zone 4 op de tweede. De twee buitenste grenzen zijn vuistregels.
  if (sport === "lopen" && soort === "tempo" && d.loop1 && d.loop) return [d.loop1 * 1.1, d.loop1, d.loop, d.loop * .95].map(Math.round);
  if (sport === "lopen" && soort === "hartslag" && d.hf1) return [d.hf1 * .9, d.hf1, d.hf, (d.hf + d.hf_max) / 2].map(Math.round);
  if (soort === "vermogen") return d.ftp && [.56, .76, .91, 1.06, 1.21, 1.51].map(f => Math.round(f * d.ftp));
  if (soort === "tempo") { const t = sport === "zwemmen" ? d.zwem : d.loop; return t && [1.29, 1.14, 1.06, .99].map(f => Math.round(f * t)); }
  return (sport === "fietsen" ? [.81, .9, .94, 1] : [.85, .9, .95, 1]).map(f => Math.round(f * ((sport === "fietsen" ? d.hf_fiets : sport === "zwemmen" ? d.hf_zwem : 0) || d.hf)));
}

const drempelNu = () => { const l = [...D.drempels].sort((a, b) => a.van < b.van ? 1 : -1); return l.find(q => q.van <= D.vandaag) || l.at(-1); };
const VELDEN = ["ftp", "hf", "hf1", "hf_fiets", "hf_zwem", "hf_max", "hf_rust", "variant"], TEMPOS = ["loop", "loop1", "zwem"];
const DUITLEG = {lopen: "De eerste drempel is waar lactaat begint te stijgen, de tweede wat je ongeveer een uur volhoudt. Je TSS rekent met de tweede.",
  fietsen: "Zonder drempelhartslag geldt die van het lopen. Je TSS rekent met je FTP, of met je hartslag als er geen vermogen is.",
  zwemmen: "Zonder drempelhartslag geldt die van het lopen. Je TSS rekent met je tempo, of met je hartslag als er geen afstand is.",
  overig: "Voor andere sporten geldt de drempelhartslag van het lopen."};

function toonDrempels(kies) {
  const nu = kies || drempelNu(), v = $("drempel-form").elements;
  for (const k of VELDEN) v[k].value = nu[k] ?? "";
  for (const k of TEMPOS) v[k].value = alsTempo(nu[k]);
  v.van.value = kies ? (kies.van === ALTIJD ? "" : kies.van) : nu.schatting ? "" : D.vandaag;
  $("drempel-fout").textContent = ""; $("drempel-fout").className = "";
  $("drempel-lijst").replaceChildren(...[...D.drempels].sort((a, b) => a.van < b.van ? 1 : -1).map(d => {
    const tekst = [(d.loop1 || d.hf1) && "lopen eerste drempel " + [d.loop1 && alsTempo(d.loop1) + "/km", d.hf1 && d.hf1 + " bpm"].filter(Boolean).join(" en "), "lopen tweede drempel " + [d.loop && alsTempo(d.loop) + "/km", d.hf + " bpm"].filter(Boolean).join(" en "),
      (d.ftp || d.hf_fiets) && "fietsen " + [d.ftp && d.ftp + " W", d.hf_fiets && d.hf_fiets + " bpm"].filter(Boolean).join(" en "), (d.zwem || d.hf_zwem) && "zwemmen " + [d.zwem && alsTempo(d.zwem) + "/100 m", d.hf_zwem && d.hf_zwem + " bpm"].filter(Boolean).join(" en ")].filter(Boolean).join(", ");
    const p = html("p", {}, html("b", {}, d.van === ALTIJD ? "Vanaf het begin" : `Vanaf ${kort(d.van)} ${d.van.slice(0, 4)}`), `: ${tekst}${d.schatting ? " (geschat)" : ""} `);
    const pas = html("button", {class: "link", type: "button"}, "Pas aan"); pas.onclick = () => { toonDrempels(d); $("drempels").scrollTop = 0; }; p.append(pas);
    if (d.van !== ALTIJD) { const w = html("button", {class: "link", type: "button"}, "Verwijder"); w.onclick = () => bewaarDrempels({wis: d.van}, "Verwijderd."); p.append(w); }
    return p;
  }));
}
async function bewaarDrempels(b, klaar) {
  const m = $("drempel-fout"); m.textContent = WOLK ? "Je Mac rekent alles na…" : ""; m.className = "";
  try {
    await vraag("/api/drempels", b); await laadNu(); toonDrempels(); if (!Z.vuil) toonZones(); m.textContent = klaar;
    if (paneel.open && T.d) openTraining(T.id);
  } catch (x) { m.className = "fout"; m.textContent = x.message; }
}

function toonZones(kies) {
  Z.vuil = false;
  document.querySelectorAll(".drempel-rijen").forEach(e => { e.hidden = e.dataset.sport !== Z.sport; });
  $("drempel-kop").textContent = Z.sport === "overig" ? "Hartslag" : `Drempels ${SPORT[Z.sport][0].toLowerCase()}`; $("drempel-uitleg").textContent = DUITLEG[Z.sport];
  $("zone-kop").textContent = Z.sport === "overig" ? "Zones andere sporten" : `Zones ${SPORT[Z.sport][0].toLowerCase()}`;
  const knoppen = (id, lijst, nu, zet) => $(id).replaceChildren(...lijst.map(([v, n]) => { const b = html("button", {type: "button", "aria-pressed": v === nu}, n); b.onclick = () => { zet(v); toonZones(); $(id).querySelector("[aria-pressed=true]").focus(); }; return b; }));
  if (!ZSOORT[Z.sport].includes(Z.soort)) Z.soort = ZSOORT[Z.sport][1] || "hartslag";
  knoppen("zone-sport", Object.entries(SPORT).map(([k, v]) => [k, v[0]]), Z.sport, v => { Z.sport = v; });
  knoppen("zone-soort", ZSOORT[Z.sport].map(k => [k, ZNAAM[k]]), Z.soort, v => { Z.soort = v; });
  const nu = kies || zonesOp(Z.sport, Z.soort, D.vandaag), v = voorstel(Z.sport, Z.soort);
  Z.grenzen = (nu ? nu.grenzen : v || Array(Z.soort === "vermogen" ? 6 : 4).fill("")).map(q => q === "" ? "" : zWaarde(Z.soort, q));
  $("zone-uitleg").textContent = nu ? "Vul in waar elke zone begint. Het einde volgt vanzelf."
    : v ? "Je hebt hier nog geen eigen zones. Dit is een voorstel uit je drempels: pas het aan en bewaar." : `Je hebt hier nog geen eigen zones. Vul in waar elke zone begint. Het einde volgt vanzelf.`;
  $("zone-voorstel").hidden = !v; $("zone-form").elements.van.value = nu && nu.van !== ALTIJD ? nu.van : "";
  $("zone-melding").textContent = ""; $("zone-melding").className = ""; rijenZones();
  const lijst = zReeks(Z.sport, Z.soort).sort((a, b) => a.van < b.van ? 1 : -1);
  $("zone-lijst").hidden = !lijst.length;
  $("zone-lijst").replaceChildren(html("h4", {}, "Bewaarde zones"), ...lijst.map(z => {
    const p = html("p", {}, html("b", {}, z.van === ALTIJD ? "Voor alle trainingen" : `Vanaf ${kort(z.van)} ${z.van.slice(0, 4)}`), `: ${z.grenzen.length + 1} zones, zone 2 begint op ${zWaarde(z.soort, z.grenzen[0])} ${zEenheid(z.sport, z.soort)} `);
    const pas = html("button", {class: "link", type: "button"}, "Pas aan"), weg = html("button", {class: "link", type: "button"}, "Verwijder");
    pas.onclick = () => toonZones(z); weg.onclick = () => bewaarZones({...z, van: z.van === ALTIJD ? "" : z.van, wis: true}, "Verwijderd."); p.append(pas, weg); return p;
  }));
  glijd();
}
function rijenZones(focus) {
  const e = zEenheid(Z.sport, Z.soort), tempo = Z.soort === "tempo";
  const tot = i => { const q = Z.grenzen[i]; if (!q) return ""; if (!tempo) return Number.isInteger(+q) ? `tot ${+q - 1} ${e}` : ""; const m = q.match(/^(\d{1,2}):([0-5]\d)$/); return m ? `tot ${alsTempo(m[1] * 60 + +m[2] + 1)} ${e}` : ""; };
  const einden = [], n = Z.grenzen.length;
  const rij = (i, veld) => { const s = html("span", {class: "zacht"}, i < n ? tot(i) : tempo ? "en sneller" : "en hoger"); einden.push(s); return html("label", {class: "zone-rij"}, html("b", {}, `Zone ${i + 1}`), veld, s); };
  $("zone-rijen").replaceChildren(rij(0, html("span", {class: "zacht"}, tempo ? "alles trager" : "vanaf 0")), ...Z.grenzen.map((q, i) => {
    const veld = html("input", {value: q, inputmode: tempo ? "text" : "numeric", placeholder: tempo ? "4:30" : "", "aria-label": `Begin van zone ${i + 2} in ${e}`});
    veld.oninput = () => { Z.grenzen[i] = veld.value.trim(); einden[i].textContent = tot(i); };
    return rij(i + 1, veld);
  }));
  $("zone-eraf").disabled = n <= 1; $("zone-erbij").disabled = n >= 9;
  if (focus) $("zone-rijen").querySelector(".zone-rij:last-child input")?.focus();
}
async function bewaarZones(b, klaar) {
  const m = $("zone-melding"); m.textContent = WOLK ? "Je Mac verwerkt dit…" : ""; m.className = "";
  try {
    await vraag("/api/zones", b); D.zones = (await vraag("/api/data")).zones; toonZones(); m.textContent = klaar;
    if (paneel.open && T.d) { const y = paneel.scrollTop, k = T.keuze; toonTraining(D.activiteiten.find(a => a.id === T.id)); if (k) kiesStuk(...k); paneel.scrollTop = y; }
  } catch (x) { m.className = "fout"; m.textContent = x.message; }
}
function openZones(sport, soort) { if (sport) Z.sport = sport; if (soort) Z.soort = soort; if (!$("drempels").open) $("drempels").showModal(); toonDrempels(); toonZones(); if (soort) $("zone-form").scrollIntoView({block: "start"}); else $("drempels").scrollTop = 0; }
$("sluit-drempels").onclick = () => $("drempels").close();
$("drempel-form").addEventListener("submit", e => { e.preventDefault(); bewaarDrempels(Object.fromEntries(new FormData(e.target)), "Bewaard. Alles is herberekend."); });
$("zone-erbij").onclick = () => { Z.grenzen.push(""); rijenZones(true); };
$("zone-eraf").onclick = () => { Z.grenzen.pop(); rijenZones(); };
$("zone-voorstel").onclick = () => { Z.grenzen = voorstel(Z.sport, Z.soort).map(q => zWaarde(Z.soort, q)); rijenZones(); };
$("zone-form").addEventListener("submit", e => { e.preventDefault(); bewaarZones({sport: Z.sport, soort: Z.soort, van: e.target.elements.van.value, grenzen: Z.grenzen}, "Bewaard. Je trainingen gebruiken deze zones meteen."); });

// Nog niet bewaarde zones blijven staan als je intussen je drempels bewaart.
$("zone-form").addEventListener("input", () => { Z.vuil = true; });
for (const k of ["zone-erbij", "zone-eraf"]) $(k).addEventListener("click", () => { Z.vuil = true; });

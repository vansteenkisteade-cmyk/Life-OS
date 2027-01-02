"use strict";
/* Detailweergave van één training: verloop, route, zones, rondes, beste inspanningen en alle waarden. */
const KLEUR = {lopen: "#2446e0", fietsen: "#9c3f00", zwemmen: "#006b60", overig: "#8a2864"};
const klok = s => { if (s == null) return "–"; s = Math.round(s); const u = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), q = String(s % 60).padStart(2, "0"); return u ? `${u}:${String(m).padStart(2, "0")}:${q}` : `${m}:${q}`; };
const gang = (v, sport) => !v || v <= 0 ? "–" : sport === "lopen" ? klok(1000 / v) + " /km" : sport === "zwemmen" ? klok(100 / v) + " /100 m" : nr(v * 3.6, 1) + " km/u";
const gangNaam = s => s === "lopen" || s === "zwemmen" ? "Tempo" : "Snelheid";
const afst = m => m == null ? "–" : m < 1000 ? nr(m) + " m" : nr(m / 1000, 2) + " km";
const MERK = {1609.344: "1 mijl", 21097.5: "Halve marathon", 42195: "Marathon"};
// Reeksen over de training: naam, kleur, weergave, en of een kop standaard open staat.
const reeksen = sport => ({
  hf: ["Hartslag", "var(--g-hf)", v => nr(v) + " bpm", true],
  v: [gangNaam(sport), "var(--s1)", v => gang(v, sport), true],
  watt: ["Vermogen", "var(--s2)", v => nr(v) + " W", true],
  hoog: ["Hoogte", "var(--g-hoog)", v => nr(v) + " m", true],
  cad: ["Cadans", "var(--s3)", v => nr(v) + " per min", true],
  gas: ["Tempo, gecorrigeerd voor helling", "var(--s1)", v => gang(v, sport)],
  adem: ["Ademhaling", "var(--s3)", v => nr(v) + " per min"],
  stap: ["Staplengte", "var(--s1)", v => nr(v / 100, 2) + " m"],
  grond: ["Grondcontact", "var(--s2)", v => nr(v) + " ms"],
  op: ["Verticale beweging", "var(--s4)", v => nr(v, 1) + " cm"],
  opv: ["Verticale verhouding", "var(--s4)", v => nr(v, 1) + " %"],
  stamina: ["Stamina", "var(--s3)", v => nr(v) + " %"],
  temp: ["Temperatuur", "var(--g-hoog)", v => nr(v) + " °C"],
  vermogenkg: ["Vermogen per kilo", "var(--s2)", v => nr(v, 1) + " W/kg"],
  conditie: ["Prestatieconditie", "var(--s4)", v => plus(v)],
});
/* Alle losse waarden van Garmin, per groep. Wat hier niet staat, komt onderaan onder zijn eigen naam. */
const tijdw = v => klok(v), heel = e => v => nr(v) + e, een1 = e => v => nr(v, 1) + e;
const WAARDEN = {
  "Tijd en afstand": {duration: ["Duur", tijdw], movingDuration: ["Tijd in beweging", tijdw], elapsedDuration: ["Tijd met pauzes", tijdw], distance: ["Afstand", afst], averageSpeed: ["Gemiddeld", gang], averageMovingSpeed: ["Gemiddeld in beweging", gang], maxSpeed: ["Snelste", gang], avgGradeAdjustedSpeed: ["Gecorrigeerd voor helling", gang]},
  "Hart en adem": {averageHR: ["Gemiddelde hartslag", heel(" bpm")], maxHR: ["Hoogste hartslag", heel(" bpm")], minHR: ["Laagste hartslag", heel(" bpm")], recoveryHeartRate: ["Herstel na de training", heel(" slagen")], avgRespirationRate: ["Ademhaling", heel(" per min")], maxRespirationRate: ["Snelste ademhaling", heel(" per min")], minRespirationRate: ["Traagste ademhaling", heel(" per min")]},
  "Vermogen": {averagePower: ["Gemiddeld vermogen", heel(" W")], normalizedPower: ["Genormaliseerd vermogen", heel(" W")], maxPower: ["Hoogste vermogen", heel(" W")], maxPowerTwentyMinutes: ["Beste 20 minuten", heel(" W")], totalWork: ["Arbeid", heel(" kcal")]},
  "Techniek": {averageRunCadence: ["Cadans", heel(" per min")], maxRunCadence: ["Hoogste cadans", heel(" per min")], averageBikeCadence: ["Cadans", heel(" per min")], maxBikeCadence: ["Hoogste cadans", heel(" per min")], averageSwimCadence: ["Slagen per minuut", heel("")], strideLength: ["Staplengte", v => nr(v / 100, 2) + " m"], groundContactTime: ["Grondcontact", heel(" ms")], groundContactBalanceLeft: ["Balans links", een1(" %")], verticalOscillation: ["Verticale beweging", een1(" cm")], verticalRatio: ["Verticale verhouding", een1(" %")], steps: ["Stappen", heel("")], averageSWOLF: ["SWOLF", heel("")], averageStrokes: ["Slagen per baan", een1("")], totalNumberOfStrokes: ["Slagen in totaal", heel("")], numberOfActiveLengths: ["Banen", heel("")], poolLength: ["Lengte van het bad", heel(" m")], totalExerciseReps: ["Herhalingen", heel("")], activeSets: ["Sets", heel("")]},
  "Parcours": {elevationGain: ["Hoogtemeters omhoog", heel(" m")], elevationLoss: ["Hoogtemeters omlaag", heel(" m")], maxElevation: ["Hoogste punt", heel(" m")], minElevation: ["Laagste punt", heel(" m")], avgElevation: ["Gemiddelde hoogte", heel(" m")], averageTemperature: ["Temperatuur aan je pols", heel(" °C")], maxTemperature: ["Warmst aan je pols", heel(" °C")], minTemperature: ["Koudst aan je pols", heel(" °C")]},
  "Effect en energie": {trainingEffect: ["Aeroob effect (op 5)", een1("")], anaerobicTrainingEffect: ["Anaeroob effect (op 5)", een1("")], activityTrainingLoad: ["Load volgens Garmin", heel("")], calories: ["Energie", heel(" kcal")], bmrCalories: ["Waarvan in rust", heel(" kcal")], waterEstimated: ["Geschat zweetverlies", heel(" ml")], moderateIntensityMinutes: ["Matig intensieve minuten", heel("")], vigorousIntensityMinutes: ["Intensieve minuten", heel("")], beginPotentialStamina: ["Stamina bij de start", heel(" %")], endPotentialStamina: ["Stamina op het einde", heel(" %")], minAvailableStamina: ["Laagste stamina", heel(" %")], differenceBodyBattery: ["Body Battery", v => plus(v)], directWorkoutRpe: ["Hoe zwaar voelde het (op 10)", v => nr(v / 10)], directWorkoutFeel: ["Hoe voelde je je (op 100)", heel("")]},
};
// Garmin rekent deze met een FTP die niet van Ade is; het dashboard toont zijn eigen TSS.
const VERBERG = new Set(["functionalThresholdPower", "trainingStressScore", "intensityFactor", "startLatitude", "startLongitude", "endLatitude", "endLongitude", "minActivityLapDuration", "minPower", "averageStrokeDistance", "maxVerticalSpeed"]);

const T = {id: null, d: null, as: "t", aan: null, keuze: null, i: null};
const paneel = $("training-detail");
const volgorde = () => D.activiteiten.filter(a => a.minuten >= 1);

async function openTraining(id) {
  const a = D.activiteiten.find(q => q.id === id); if (!a) return;
  if (!paneel.open) { T.terug = document.activeElement; paneel.showModal(); document.documentElement.style.overflow = "hidden"; }
  if (location.hash !== "#training-" + id) history[location.hash.startsWith("#training-") ? "replaceState" : "pushState"](null, "", "#training-" + id);
  Object.assign(T, {id, d: null, keuze: null, i: null, aan: null});
  paneel.scrollTop = 0; kopTraining(a);
  $("td-inhoud").replaceChildren(html("p", {class: "geen", role: "status"}, "De gegevens van deze training worden opgehaald…"));
  try { const d = await vraag("/api/training/" + id); if (T.id === id) { T.d = d; toonTraining(a); } }
  catch (e) {
    if (T.id !== id) return;
    const k = html("button", {class: "knop"}, "Probeer opnieuw"); k.onclick = () => openTraining(id);
    $("td-inhoud").replaceChildren(html("div", {class: "geen", role: "alert"}, html("p", {}, e.message), k));
  }
}
paneel.addEventListener("close", () => {
  T.id = null; document.documentElement.style.overflow = "";
  if (location.hash.startsWith("#training-")) history.replaceState(null, "", location.pathname);
  T.terug?.focus?.({preventScroll: true});
});
addEventListener("popstate", () => { const m = location.hash.match(/^#training-(\d+)$/); if (m && D) openTraining(+m[1]); else if (paneel.open) paneel.close(); });
$("td-sluit").onclick = () => paneel.close();

function kopTraining(a) {
  const lijst = volgorde(), i = lijst.findIndex(q => q.id === a.id);
  paneel.style.setProperty("--kop", KLEUR[a.sport]);
  $("td-datum").textContent = `${lang(a.datum)}${a.datum.slice(0, 4) === D.vandaag.slice(0, 4) ? "" : " " + a.datum.slice(0, 4)}, ${a.start}`;
  $("td-naam").textContent = a.naam;
  const stap = (knop, j) => { $(knop).disabled = !lijst[j]; $(knop).onclick = () => openTraining(lijst[j].id); };
  stap("td-vorige", i + 1); stap("td-volgende", i - 1);
  $("td-cijfers").replaceChildren(); $("td-berg").replaceChildren();
}

function toonTraining(a) {
  const {waarden: w, verloop: P, pieken} = T.d, t = T.d.training, sport = a.sport, R = reeksen(sport), doel = $("td-inhoud");
  const vakje = (naam, waarde, bij) => waarde && waarde !== "–" ? [html("div", {}, html("dt", {}, naam), html("dd", {class: "waarde"}, waarde), html("dd", {class: "bij"}, bij || "\u00a0"))] : [];
  $("td-cijfers").replaceChildren(
    ...vakje("Duur", klok(w.duration ?? a.minuten * 60), w.elapsedDuration - w.duration > 60 ? `${klok(w.elapsedDuration)} met pauzes` : ""),
    ...vakje("Afstand", w.distance > 0 ? afst(w.distance) : "", w.elevationGain ? `${nr(w.elevationGain)} m omhoog` : w.numberOfActiveLengths ? `${nr(w.numberOfActiveLengths)} banen` : ""),
    ...vakje(gangNaam(sport), w.distance > 0 ? gang(w.averageSpeed, sport) : "", w.maxSpeed ? `snelst ${gang(w.maxSpeed, sport)}` : ""),
    ...vakje("Hartslag", w.averageHR ? nr(w.averageHR) + " bpm" : "", w.maxHR ? `hoogst ${nr(w.maxHR)}` : ""),
    ...vakje("Vermogen", w.averagePower ? nr(w.averagePower) + " W" : "", w.normalizedPower ? `genormaliseerd ${nr(w.normalizedPower)} W` : ""),
    ...vakje("TSS", (t.geschat ? "≈ " : "") + nr(t.load), `uit ${BRON[t.bron].toLowerCase()}`));
  // De training zelf vormt de berg: hoogte, of anders je hartslag.
  const berg = P.hoog || P.hf || P.watt;
  if (berg) {
    const v = vul(vloei(berg, 9)), lo = Math.min(...v), hi = Math.max(...v), n = v.length - 1;
    const svg = el("svg", {viewBox: "0 0 1000 120", preserveAspectRatio: "none", "aria-hidden": true});
    el("path", {d: "M" + v.map((q, i) => `${(1000 * i / n).toFixed(1)},${(112 - 96 * (q - lo) / (hi - lo || 1)).toFixed(1)}`).join("L") + "V121H0Z", fill: "var(--grond)"}, svg);
    $("td-berg").replaceChildren(svg);
  }
  doel.replaceChildren();
  const blok = (titel, uitleg, ...in_) => { const s = html("section", {class: "td-blok"}, html("h3", {}, titel), ...(uitleg ? [html("p", {class: "zacht"}, uitleg)] : []), ...in_); doel.append(s); return s; };

  const beschik = Object.keys(R).filter(k => P[k] && P[k].some(v => v != null && v !== 0));
  if (beschik.length && P.t.length > 10) {
    T.aan = new Set(beschik.filter(k => R[k][3]));
    if (!P.m || !(P.m.at(-1) > 0)) T.as = "t";
    const knoppen = html("div", {class: "td-reeksen", role: "group", "aria-label": "Grafieken"}), as = html("div", {class: "keuze", role: "group", "aria-label": "Horizontale as"});
    for (const k of beschik) {
      const b = html("button", {"aria-pressed": T.aan.has(k)}, html("i", {k: R[k][1]}), R[k][0]);
      b.onclick = () => { T.aan.has(k) ? T.aan.delete(k) : T.aan.add(k); b.setAttribute("aria-pressed", T.aan.has(k)); tekenVerloop(sport); }; knoppen.append(b);
    }
    for (const [v, naam] of P.m?.at(-1) > 0 ? [["t", "Tijd"], ["m", "Afstand"]] : []) {
      const b = html("button", {"data-v": v, "aria-pressed": T.as === v}, naam);
      b.onclick = () => { T.as = v; as.querySelectorAll("button").forEach(q => q.setAttribute("aria-pressed", q === b)); glijd(); tekenVerloop(sport); }; as.append(b);
    }
    const s = blok("Verloop", "Beweeg over de grafieken om elk moment af te lezen. Sleep om een stuk te kiezen, dan zie je de cijfers van alleen dat stuk.",
      html("div", {class: "td-balk"}, knoppen, ...(as.children.length ? [as] : [])), html("div", {id: "td-stuk", role: "status"}), html("div", {id: "td-grafieken"}));
    s.id = "td-verloop"; tekenVerloop(sport); glijd();
  }

  const paar = html("div", {class: "td-paar"});
  if (P.lat && P.lon) paar.append(html("section", {class: "td-blok"}, html("h3", {}, "Route"), html("p", {class: "zacht"}, `Getekend uit je gps, zonder kaart van buitenaf. Je locatie ${WOLK || D.stand.lifeos?.gekoppeld ? "staat alleen op je Mac en in je eigen Life OS" : "blijft op deze Mac"}.`), route(P)));
  const eigen = (soort, kleur) => {
    const z = zonesOp(sport, soort, a.datum), s = z && tijdInZones(P, z); if (!s || !s.some(q => q > 30)) return false;
    paar.append(html("section", {class: "td-blok"}, html("h3", {}, {hartslag: "Hartslagzones", tempo: "Tempozones", vermogen: "Vermogenszones"}[soort]), html("p", {class: "zacht"}, "Met je eigen zones. ", zoneKnop(sport, soort)), zoneLijst(s.map((q, i) => [`Zone ${i + 1}`, zoneTekst(z, i), q]), kleur)));
    return true;
  };
  const totaal = T.d.hf_zones.reduce((q, z) => q + z.s, 0);
  if (!eigen("hartslag", "var(--g-hf)") && totaal) paar.append(html("section", {class: "td-blok"}, html("h3", {}, "Hartslagzones"), html("p", {class: "zacht"}, "Met de zones die in Garmin staan. ", zoneKnop(sport, "hartslag")), zoneLijst(T.d.hf_zones.map((z, i, l) => [`Zone ${z.zone}`, l[i + 1] ? `${z.van} tot ${l[i + 1].van - 1} bpm` : `vanaf ${z.van} bpm`, z.s]), "var(--g-hf)")));
  const ftp = T.d.ftp;
  if (sport === "lopen" || sport === "zwemmen") eigen("tempo", "var(--s1)");
  if (sport === "fietsen" && !eigen("vermogen", "var(--s2)") && P.watt && ftp) {
    const g = [0, .55, .75, .9, 1.05, 1.2, 1.5], namen = ["Herstel", "Duur", "Tempo", "Drempel", "VO2max", "Anaeroob", "Sprint"], s = g.map(() => 0);
    P.watt.forEach((v, i) => { if (v != null && i) s[g.findLastIndex(q => v >= q * ftp)] += P.t[i] - P.t[i - 1]; });
    paar.append(html("section", {class: "td-blok"}, html("h3", {}, "Vermogenszones"), html("p", {class: "zacht"}, `Berekend met je FTP van ${ftp} W. `, zoneKnop(sport, "vermogen")), zoneLijst(namen.map((n, i) => [n, g[i + 1] ? `${nr(g[i] * ftp)} tot ${nr(g[i + 1] * ftp - 1)} W` : `vanaf ${nr(g[i] * ftp)} W`, s[i]]), "var(--s2)")));
  }
  if (paar.children.length) doel.append(paar);

  const best = [];
  if (pieken.afstand?.length) best.push([html("h4", {}, "Snelste afstanden"), pieken.afstand.map(p => [MERK[p.m] || (p.m < 1000 ? p.m + " m" : p.m / 1000 + " km"), klok(p.s), gang(p.m / p.s, sport), p.van, p.van + p.s])]);
  if (pieken.watt?.length) best.push([html("h4", {}, "Hoogste vermogen"), pieken.watt.map(p => [p.s < 60 ? p.s + " s" : p.s / 60 + " min", nr(p.watt) + " W", ftp && sport === "fietsen" ? nr(100 * p.watt / ftp) + " % van FTP" : "", p.van, p.van + p.s])]);
  if (best.length) blok("Beste stukken", "Klik op een stuk om het in de grafieken te zien.", html("div", {class: "td-paar"}, ...best.map(([kop, rijen]) => {
    const t = html("table", {}); tabel(t, [["Stuk"], ["Resultaat", "n"], ["", "n"]], rijen.map(r => [stukKnop(r[0], r[3], r[4]), r[1], r[2]])); return html("div", {class: "tabel"}, kop, t);
  })));
  const rondes = T.d.rondes;
  if (rondes.length > 1) {
    const t = html("table", {}), kol = [["Ronde", "", (r, i) => stukKnop(`${i + 1}${{WARMUP: ", opwarming", COOLDOWN: ", uitlopen", RECOVERY: ", herstel", REST: ", rust"}[r.soort] || ""}`, r.van, r.van + r.s)], ["Tijd", "n", r => klok(r.s)],
      ["Afstand", "n", r => r.m ? afst(r.m) : null], [gangNaam(sport), "n", r => r.m ? gang(r.v, sport) : null], ["Hartslag", "n", r => r.hf && nr(r.hf)], ["Hoogst", "n", r => r.hf_max && nr(r.hf_max)], ["Vermogen", "n", r => r.watt && nr(r.watt) + " W"],
      ["Cadans", "n", r => r.cad && nr(r.cad)], ["Omhoog", "n", r => r.op && nr(r.op) + " m"], ["Omlaag", "n", r => r.neer && nr(r.neer) + " m"], ["Banen", "n", r => r.banen && nr(r.banen)], ["SWOLF", "n", r => r.swolf && nr(r.swolf)]].filter(k => rondes.some((r, i) => k[2](r, i)));
    tabel(t, kol, rondes.map((r, i) => kol.map(k => k[2](r, i) || "–")));
    blok("Rondes", "Klik op een ronde om ze in de grafieken te zien.", html("div", {class: "tabel"}, t));
  }
  if (T.d.sets.length) { const t = html("table", {}), naam = s => s ? (s[0] + s.slice(1).toLowerCase()).replaceAll("_", " ") : "Onbekende oefening"; tabel(t, [["Set"], ["Oefening"], ["Herhalingen", "n"], ["Gewicht", "n"], ["Tijd", "n"]], T.d.sets.map((s, i) => [i + 1, naam(s.naam), nr(s.keer), s.kg ? nr(s.kg, 1) + " kg" : "–", klok(s.s)])); blok("Sets", "", html("div", {class: "tabel"}, t)); }

  const groepen = Object.entries(WAARDEN).map(([g, v]) => [g, Object.entries(v).filter(([k]) => w[k] != null && !(w[k] === 0 && !/Effect|Min/.test(k))).map(([k, [naam, f]]) => [naam, f === gang ? gang(w[k], sport) : f(w[k])])]);
  const eff = groepen.find(g => g[0] === "Effect en energie")[1];
  if (T.d.drift != null) groepen.find(g => g[0] === "Hart en adem")[1].push(["Hartslagdrift", nr(T.d.drift, 1) + " %"]);
  if (EFFECT[a.effect]) eff.unshift(["Soort training volgens Garmin", EFFECT[a.effect]]);
  if (T.d.weer) { const q = T.d.weer; groepen.push(["Weer", [["Temperatuur", nr(q.temp) + " °C"], q.voelt != null && ["Voelt als", nr(q.voelt) + " °C"], q.wind != null && ["Wind", nr(q.wind) + " km/u" + (q.richting ? " uit " + q.richting.toUpperCase().replaceAll("S", "Z").replaceAll("E", "O") : "")], q.vocht != null && ["Luchtvochtigheid", nr(q.vocht) + " %"]].filter(Boolean)]); }
  const bekend = new Set(Object.values(WAARDEN).flatMap(Object.keys)), rest = Object.entries(w).filter(([k]) => !bekend.has(k) && !VERBERG.has(k));
  const lijst = r => html("dl", {}, ...r.map(([n, v]) => html("div", {}, html("dt", {}, n), html("dd", {}, v))));
  blok("Alle waarden", T.d.drift != null ? "Hartslagdrift is hoeveel je prestatie per hartslag zakt in de tweede helft. Onder 5 % bleef je inspanning stabiel." : "",
    html("div", {class: "td-groepen"}, ...groepen.filter(g => g[1].length).map(([g, r]) => html("div", {}, html("h4", {}, g), lijst(r)))),
    ...(rest.length ? [html("details", {class: "td-rest"}, html("summary", {}, "Overige waarden onder hun Garmin-naam"), lijst(rest.map(([k, v]) => [k, nr(v, v % 1 ? 2 : 0)])))] : []));
}

const stukKnop = (naam, van, tot) => { if (!$("td-verloop") && !T.d.verloop.t?.length) return naam; const b = html("button", {class: "link"}, naam); b.onclick = () => { kiesStuk(plekVan(van), plekVan(tot)); $("td-verloop")?.scrollIntoView({block: "start"}); }; return b; };
const plekVan = s => { const t = T.d.verloop.t; let a = 0, b = t.length - 1; while (a < b) { const m = (a + b) >> 1; t[m] < s ? a = m + 1 : b = m; } return a; };
const vul = v => { let l = v.find(q => q != null) ?? 0; return v.map(q => q == null ? l : l = q); };
const vloei = (v, n) => n < 2 ? v : v.map((q, i) => q == null ? null : gem(v.slice(Math.max(0, i - (n >> 1)), i + (n >> 1) + 1).filter(z => z != null)));
function zoneLijst(z, kleur) {
  const som = z.reduce((s, q) => s + q[2], 0), top = Math.max(...z.map(q => q[2]));
  return html("div", {class: "zones"}, ...z.toReversed().map(([naam, grens, s]) => { const i = html("i", {k: kleur}); i.style.width = 100 * s / top + "%"; return html("div", {}, html("span", {}, html("b", {}, naam), " ", html("small", {}, grens)), html("span", {class: "baan"}, i), html("span", {class: "n"}, `${klok(s)} `, html("small", {}, nr(100 * s / som) + " %"))); }));
}

/* Route uit de gps-punten, met de plek die je in de grafieken aanwijst. */
function route(P) {
  const p = P.lat.map((a, i) => a == null || P.lon[i] == null ? null : [P.lon[i], a]), q = p.filter(Boolean), k = Math.cos(q[0][1] * Math.PI / 180);
  const X = q.map(v => v[0] * k), Y = q.map(v => v[1]), x0 = Math.min(...X), y1 = Math.max(...Y), b = Math.max(...X) - x0, h = y1 - Math.min(...Y), W = 560, H = 360, s = Math.min((W - 36) / (b || 1e-9), (H - 36) / (h || 1e-9));
  const punt = v => [(W - b * s) / 2 + (v[0] * k - x0) * s, (H - h * s) / 2 + (y1 - v[1]) * s];
  const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Route van de training", class: "route"}), lijn = "M" + q.map(v => punt(v).map(z => z.toFixed(1))).join("L");
  el("path", {d: lijn, class: "onder"}, svg); el("path", {d: lijn, class: "boven"}, svg);
  T.stukLijn = el("path", {class: "stuk"}, svg);
  const [sx, sy] = punt(q[0]), [ex, ey] = punt(q.at(-1));
  el("circle", {cx: ex, cy: ey, r: 6, class: "eind"}, svg); el("circle", {cx: sx, cy: sy, r: 6, class: "start"}, svg);
  const stip = el("circle", {r: 8, class: "hier", visibility: "hidden"}, svg);
  T.opRoute = i => { const v = i == null ? null : p[i]; stip.setAttribute("visibility", v ? "visible" : "hidden"); if (v) { const [x, y] = punt(v); stip.setAttribute("cx", x); stip.setAttribute("cy", y); } };
  T.stukRoute = (a, z) => { const d = a == null ? [] : p.slice(a, z + 1).filter(Boolean); T.stukLijn.setAttribute("d", d.length > 1 ? "M" + d.map(v => punt(v).map(c => c.toFixed(1))).join("L") : ""); };
  return svg;
}

/* De grafieken onder elkaar, met één gedeelde wijzer en één gedeelde keuze. */
function tekenVerloop(sport) {
  const P = T.d.verloop, R = reeksen(sport), doel = $("td-grafieken"), W = Math.max(300, doel.clientWidth), L = sport === "fietsen" ? 52 : 58, as = T.as === "m" ? vul(P.m) : P.t;
  const x0 = as[0], x1 = as.at(-1), x = v => L + (W - L - 2) * (v - x0) / (x1 - x0 || 1), stap = (P.t.at(-1) - P.t[0]) / (P.t.length - 1);
  doel.replaceChildren(); T.lagen = [];
  const ids = Object.keys(R).filter(k => T.aan.has(k));
  if (!ids.length) return doel.append(html("p", {class: "geen"}, "Kies hierboven minstens één grafiek."));
  ids.forEach((k, nu) => {
    const [naam, kleur, toon] = R[k], tempo = (k === "v" || k === "gas") && sport !== "fietsen" && sport !== "overig", laatste = nu === ids.length - 1;
    // Tempo, vermogen en techniek schommelen per seconde; een venster van 15 s houdt de lijn leesbaar.
    let v = P[k].map(q => (tempo && q < (sport === "lopen" ? 1.2 : .3)) ? null : q);
    if (!["hf", "hoog", "temp", "stamina", "conditie"].includes(k)) v = vloei(v, Math.round(15 / stap));
    const s = v.filter(q => q != null).sort((a, b) => a - b); if (!s.length) return;
    let lo = k === "watt" ? 0 : s[Math.floor(s.length * .01)], hi = k === "watt" ? s.at(-1) : s[Math.ceil(s.length * .995) - 1]; const marge = (hi - lo) * .08 || 1; if (k !== "watt") lo -= marge; hi += marge; lo = k === "hoog" || k === "temp" || k === "conditie" ? lo : Math.max(tempo ? .2 : 0, lo);
    const h = 118, H = h + (laatste ? 26 : 4), y = q => 4 + (h - 8) * (1 - (Math.max(lo, Math.min(hi, q)) - lo) / (hi - lo));
    const svg = el("svg", {viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: nu ? -1 : 0, "aria-label": `${naam} tijdens de training`});
    const streep = tempo ? [.2, .5, .8].map(f => lo + (hi - lo) * f) : stappen(lo, hi, 3).filter(q => q > lo && q < hi);
    for (const q of streep) { el("line", {x1: L, x2: W, y1: y(q), y2: y(q), stroke: "var(--lijn)"}, svg); el("text", {x: L - 8, y: y(q) + 4, "text-anchor": "end"}, svg).textContent = tempo ? klok((sport === "zwemmen" ? 100 : 1000) / q) : k === "v" ? nr(q * 3.6) : k === "stap" ? nr(q / 100, 2) : nr(q, hi - lo < 4 ? 1 : 0); }
    // Je drempels van die dag als stippellijn, waar ze binnen de grafiek vallen.
    const dr = T.d.drempel || {}, grens = k === "hf" ? [[dr.hf1, "1e"], [(sport === "fietsen" ? dr.hf_fiets : sport === "zwemmen" ? dr.hf_zwem : 0) || dr.hf, "2e"]] : k === "v" && sport === "lopen" ? [[dr.loop1 && 1000 / dr.loop1, "1e"], [dr.loop && 1000 / dr.loop, "2e"]] : k === "v" && sport === "zwemmen" ? [[dr.zwem && 100 / dr.zwem, ""]] : k === "watt" && sport === "fietsen" ? [[dr.ftp, ""]] : [];
    for (const [q, n] of grens) if (q > lo && q < hi) { el("line", {x1: L, x2: W, y1: y(q), y2: y(q), stroke: "var(--inkt)", "stroke-width": 1.5, "stroke-dasharray": "5 4", "stroke-opacity": .6}, svg); el("text", {x: W - 4, y: y(q) - 5, "text-anchor": "end", class: "drempel"}, svg).textContent = k === "watt" ? "FTP" : sport === "lopen" ? `${n} drempel` : "Drempel"; }
    const keus = el("rect", {y: 0, height: h, class: "keus", visibility: "hidden"}, svg);
    const delen = []; let deel = null; v.forEach((q, i) => { if (q == null) deel = null; else { if (!deel) delen.push(deel = []); deel.push(`${x(as[i]).toFixed(1)},${y(q).toFixed(1)}`); } });
    for (const d of delen) { const [a, z] = [d[0].split(",")[0], d.at(-1).split(",")[0]]; el("path", {d: `M${a},${h}L${d.join("L")}L${z},${h}Z`, fill: kleur, "fill-opacity": k === "hoog" ? .35 : .12}, svg); el("path", {d: "M" + d.join("L"), fill: "none", stroke: kleur, "stroke-width": 2, "stroke-linejoin": "round"}, svg); }
    if (laatste) {
      const max = T.as === "m" ? x1 / 1000 : x1 / 60, st = [1, 2, 5, 10, 15, 20, 30, 60, 120].find(q => max / q <= Math.max(3, W / 90)) || 240;
      for (let q = 0; q <= max; q += st) if (x(q * (T.as === "m" ? 1000 : 60)) < W - 30 || q === 0) el("text", {x: x(q * (T.as === "m" ? 1000 : 60)), y: H - 5, "text-anchor": q ? "middle" : "start"}, svg).textContent = T.as === "m" ? q + (q ? "" : " km") : q + (q ? "" : " min");
    }
    const lijn = el("line", {y1: 0, y2: h, stroke: "var(--inkt)", "stroke-width": 1.5, visibility: "hidden"}, svg), stip = el("circle", {r: 4.5, fill: kleur, stroke: "var(--grond)", "stroke-width": 2, visibility: "hidden"}, svg);
    const lees = html("b", {}), vak = html("div", {class: "td-grafiek grafiek"}, html("div", {class: "td-kop"}, html("span", {}, naam), lees), svg);
    doel.append(vak);
    T.lagen.push({k, v, toon, lees, lijn, stip, keus, x: i => x(as[i]), y});
    const plek = e => { const r = svg.getBoundingClientRect(), q = x0 + (x1 - x0) * ((e.clientX - r.left) * W / r.width - L) / (W - L - 2); let a = 0, b = as.length - 1; while (a < b) { const m = (a + b) >> 1; as[m] < q ? a = m + 1 : b = m; } return a; };
    let begin = null;
    svg.addEventListener("pointerdown", e => { if (e.button) return; begin = plek(e); svg.setPointerCapture(e.pointerId); });
    svg.addEventListener("pointermove", e => { const i = plek(e); wijs(i); if (begin != null && Math.abs(i - begin) > 2) kiesStuk(begin, i); });
    svg.addEventListener("pointerup", e => { if (begin != null && Math.abs(plek(e) - begin) <= 2) kiesStuk(null); begin = null; });
    svg.addEventListener("pointercancel", () => { begin = null; });
    svg.addEventListener("pointerleave", () => begin == null && wijs(null)); svg.addEventListener("blur", () => wijs(null));
    svg.addEventListener("keydown", e => { const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!d) return; e.preventDefault(); const was = T.i ?? 0, n = Math.max(0, Math.min(as.length - 1, was + d * 5)); if (e.shiftKey) kiesStuk(T.keuze ? (T.anker ??= T.keuze[0]) : T.anker = was, n); wijs(n); });
  });
  wijs(null); kiesStuk(...(T.keuze || [null]));
}
function wijs(i) {
  if (!T.d) return;
  T.i = i; const P = T.d.verloop, [a, z] = T.keuze || [0, P.t.length - 1];
  for (const l of T.lagen || []) {
    const v = i == null ? null : l.v[i], aan = i != null;
    l.lijn.setAttribute("visibility", aan ? "visible" : "hidden"); l.stip.setAttribute("visibility", v != null ? "visible" : "hidden");
    if (aan) { const x = l.x(i); l.lijn.setAttribute("x1", x); l.lijn.setAttribute("x2", x); if (v != null) { l.stip.setAttribute("cx", x); l.stip.setAttribute("cy", l.y(v)); } }
    l.lees.textContent = aan ? `${v == null ? "–" : l.toon(v)} op ${T.as === "m" ? afst(P.m[i]) : klok(P.t[i])}` : (q => q == null ? "–" : l.toon(q) + " gemiddeld")(middel(l.k, a, z));
  }
  T.opRoute?.(i);
}
/* Gemiddelde over een stuk; tempo komt uit afstand en tijd, zodat stilstaan meetelt zoals bij Garmin. */
function middel(k, a, z) {
  const P = T.d.verloop;
  if (k === "v" && P.m && z > a && P.m[z] > P.m[a]) return (P.m[z] - P.m[a]) / (P.t[z] - P.t[a]);
  return gem(P[k].slice(a, z + 1).filter(q => q != null));
}
function kiesStuk(a, z) {
  const P = T.d?.verloop, doel = $("td-stuk"); if (!doel || !P) return;
  T.keuze = a == null || a === z ? null : [Math.min(a, z), Math.max(a, z)]; if (!T.keuze) T.anker = null;
  for (const l of T.lagen || []) { l.keus.setAttribute("visibility", T.keuze ? "visible" : "hidden"); if (T.keuze) { const x = l.x(T.keuze[0]); l.keus.setAttribute("x", x); l.keus.setAttribute("width", Math.max(1, l.x(T.keuze[1]) - x)); } }
  T.stukRoute?.(...(T.keuze || [null])); wijs(T.i);
  if (!T.keuze) return doel.replaceChildren();
  const [i, j] = T.keuze, R = reeksen(T.d.training.sport), cel = (n, v) => html("span", {}, n + " ", html("b", {}, v)), uit = [cel("Stuk", `${klok(P.t[i])} tot ${klok(P.t[j])}`), cel("Duur", klok(P.t[j] - P.t[i]))];
  if (P.m?.[j] > 0) uit.push(cel("Afstand", afst(P.m[j] - P.m[i])));
  for (const k of ["v", "hf", "watt", "cad"]) if (P[k] && (k !== "v" || P.v.some(q => q))) { const q = middel(k, i, j); if (q != null) uit.push(cel(R[k][0], R[k][2](q))); }
  if (P.hf) uit.push(cel("Hoogste hartslag", nr(Math.max(...P.hf.slice(i, j + 1).map(q => q ?? 0))) + " bpm"));
  if (P.hoog) { const h = vul(vloei(P.hoog, 5)).slice(i, j + 1); uit.push(cel("Omhoog", "≈ " + nr(h.reduce((s, q, n) => s + (n ? Math.max(0, q - h[n - 1]) : 0), 0)) + " m")); }
  const weg = html("button", {class: "knop"}, "Hele training"); weg.onclick = () => kiesStuk(null);
  doel.replaceChildren(html("div", {class: "stuk"}, ...uit, weg));
}
let wachtTd; addEventListener("resize", () => { clearTimeout(wachtTd); wachtTd = setTimeout(() => { if (paneel.open && T.d && $("td-grafieken")) tekenVerloop(T.d.training.sport); }, 150); });

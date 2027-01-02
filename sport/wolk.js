"use strict";
/* Sportdashboard in Life OS. Je Mac haalt Oura en Garmin op, rekent alles uit en zet het in
   users/<jij>/sport. Vragen die rekenwerk kosten (drempels, zones, verversen, een oudere training)
   gaan via users/<jij>/sportvraag naar je Mac en komen daar met een antwoord terug. */
(() => {
  const WACHT = 50000, UIT = "Je Mac antwoordt niet. ";
  const LEEG = (kop, tekst) => ({vandaag: vandaag(), dagen: [], activiteiten: [], drempels: [], zones: [], leeg: [kop, tekst],
    stand: {bezig: false, oura: {gekoppeld: true, gelukt: null}, garmin: {gekoppeld: true, gelukt: null}}});
  const vandaag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const pak = async b => JSON.parse(await new Response(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  const DB = `https://firestore.googleapis.com/v1/projects/${window.LIFEOS_CONFIG?.firebase?.projectId}/databases/(default)/documents/users/`;
  const TRAAG = "Je sportgegevens laden niet. Heb je internet? Ik probeer het vanzelf opnieuw.";
  let gegevens = null, ontvangen = null, user = null, bezig = null, gekeken = 0;
  const hooguit = (p, ms, tekst) => new Promise((ok, mis) => { const t = setTimeout(() => mis(new Error(tekst)), ms); p.then(ok, mis).finally(() => clearTimeout(t)); });

  /* Rechtstreeks lezen en schrijven, zonder de Firestore-bibliotheek: die kan blijven hangen als Life OS
     in een ander venster of in de achtergrond openstaat. Elke vraag krijgt zo een einde of een melding. */
  async function db(pad, opties = {}, opnieuw) {
    const token = await hooguit(user.getIdToken(!!opnieuw), 10000, TRAAG);
    let r;
    try {
      r = await fetch(DB + user.uid + "/" + pad, {...opties, cache: "no-store", signal: AbortSignal.timeout(20000),
        headers: {Authorization: "Bearer " + token, ...(opties.body && {"Content-Type": "application/json"})}});
    } catch { throw new Error(TRAAG); }
    if (r.status === 401 && !opnieuw) return db(pad, opties, true);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("Je sportgegevens konden niet geladen worden (fout " + r.status + ").");
    return (await hooguit(r.json(), 20000, TRAAG)).fields || {};
  }

  /* Kopie op dit toestel, zodat Sport ook zonder internet opent. Uitloggen in Life OS wist ze. */
  const plek = naam => "./sport/kopie/" + user.uid + "/" + naam;
  const bewaar = async (naam, v) => { try { await (await caches.open("sport-kopie")).put(plek(naam), new Response(JSON.stringify(v))); } catch { /* dan zonder kopie */ } };
  const kopie = async naam => { try { return await (await (await caches.open("sport-kopie")).match(plek(naam))).json(); } catch { return null; } };
  async function lees(naam) {
    const f = await db("sport/" + naam); if (!f) return null;
    const v = {gz: f.gz.bytesValue, op: +f.op.integerValue}; bewaar(naam, v); return v;
  }
  const toon = async v => { const g = await pak(v.gz); gegevens = g; ontvangen = v.op; };

  async function haal() {
    if (ontvangen) { const f = await db("sport/data?mask.fieldPaths=op"); if (f && +f.op.integerValue === ontvangen) { gekeken = Date.now(); return; } }
    const v = await lees("data");
    if (v) await toon(v);
    else { ontvangen = null; gegevens = LEEG("Koppel eerst je Mac", "Open Sportdashboard op je Mac, klik op Koppelingen en meld je aan bij Life OS. Daarna verschijnt hier alles vanzelf."); }
    gekeken = Date.now();
  }
  const ververs = () => bezig ??= haal().finally(() => { bezig = null; });

  async function aanmelding() {
    const c = window.LIFEOS_CONFIG;
    if (!window.firebase || !c?.firebase?.apiKey) throw new Error("Life OS kon niet laden. Heb je internet? Herlaad daarna deze pagina.");
    if (!firebase.apps.length) firebase.initializeApp(c.firebase);
    let stop = () => {};
    try { return await hooguit(new Promise((ok, mis) => { stop = firebase.auth().onAuthStateChanged(ok, mis); }), 10000, "Je aanmelding laadt niet. Sluit Life OS volledig en open het opnieuw."); }
    finally { stop(); }
  }
  async function begin() {
    if (!user) user = await aanmelding();
    if (!user) { gegevens = LEEG("Je bent niet aangemeld", "Ga terug naar Life OS, meld je aan en open Sport opnieuw."); return; }
    const oud = await kopie("data");
    if (!oud) return ververs();
    // Is de server er niet meteen bij, dan eerst wat op dit toestel staat.
    const net = ververs(); net.catch(() => {});
    try { await hooguit(net, 2500, TRAAG); } catch (e) { if (!gegevens) await toon(oud); }
  }
  let start = null;
  const klaar = () => start ??= begin().catch(e => { start = null; throw e; });

  const alles = () => { const nu = vandaag(); return {...gegevens, vandaag: nu > gegevens.vandaag ? nu : gegevens.vandaag}; };

  /* Zet een vraag klaar voor de Mac en wacht op het antwoord. */
  async function viaMac(pad, body, blijf, uit) {
    const plaats = `sportvraag/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, einde = Date.now() + WACHT;
    const weg = () => db(plaats, {method: "DELETE"}).catch(() => {});
    await db(plaats, {method: "PATCH", body: JSON.stringify({fields: {pad: {stringValue: pad}, body: {stringValue: JSON.stringify(body || {})}, klaar: {booleanValue: false}, op: {integerValue: String(Date.now())}}})});
    while (Date.now() < einde) {
      await new Promise(ok => setTimeout(ok, 1500));
      const v = await db(plaats).catch(() => null);
      if (!v?.klaar?.booleanValue) continue;
      weg(); if (v.fout?.stringValue) throw new Error(v.fout.stringValue);
      // De Mac antwoordt pas nadat de gegevens verstuurd zijn.
      if (bezig) await bezig.catch(() => {});
      return ververs();
    }
    if (!blijf) weg();
    throw new Error(uit);
  }

  async function training(id) {
    const a = gegevens.activiteiten.find(q => q.id === id), naam = "t-" + id;
    let v;
    try { v = await lees(naam); } catch (e) { v = await kopie(naam); if (!v) throw e; }
    if (!v) {
      await viaMac("/api/training/" + id, null, true, "Deze training staat nog niet in Life OS. Je Mac haalt ze op zodra hij aanstaat.");
      v = await lees(naam);
    }
    const d = await pak(v.gz);
    const drempel = [...gegevens.drempels].sort((p, q) => p.van < q.van ? 1 : -1).find(q => q.van <= a.datum) || gegevens.drempels[0] || {};
    return {...d, ftp: drempel.ftp, drempel, training: a};
  }

  async function vraag(pad, body) {
    const b = document.getElementById("bijgewerkt"); if (!gegevens && b) b.textContent = "Laden…";
    try { await klaar(); } catch (e) { if (b) b.textContent = ""; throw e; }
    // Elke minuut kijken of je Mac iets nieuws stuurde; lukt dat niet, dan blijft staan wat er staat.
    if (pad === "/api/stand" && user && !document.hidden && Date.now() - gekeken > 60000) ververs().catch(() => {});
    if (pad === "/api/stand") return alles().stand;
    if (pad === "/api/data") return structuredClone(alles());
    if (!user) throw new Error("Je bent niet aangemeld in Life OS.");
    const m = pad.match(/^\/api\/training\/(\d+)$/); if (m) return training(+m[1]);
    if (pad === "/api/ververs") return viaMac(pad, body, false, UIT + "Nieuwe gegevens komen vanzelf zodra hij aanstaat.");
    if (pad === "/api/drempels" || pad === "/api/zones") return viaMac(pad, body, true, UIT + "Je wijziging staat klaar en wordt verwerkt zodra hij aanstaat.");
    throw new Error("Dit kan alleen op je Mac.");
  }
  window.WOLK = {vraag};
})();

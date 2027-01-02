"use strict";
/* Sportdashboard in Life OS. Je Mac haalt Oura en Garmin op, rekent alles uit en zet het in
   users/<jij>/sport. Vragen die rekenwerk kosten (drempels, zones, verversen, een oudere training)
   gaan via users/<jij>/sportvraag naar je Mac en komen daar met een antwoord terug. */
(() => {
  const WACHT = 50000, UIT = "Je Mac antwoordt niet. ";
  const LEEG = (kop, tekst) => ({vandaag: vandaag(), dagen: [], activiteiten: [], drempels: [], zones: [], leeg: [kop, tekst],
    stand: {bezig: false, oura: {gekoppeld: true, gelukt: null}, garmin: {gekoppeld: true, gelukt: null}}});
  const vandaag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const pak = async b => JSON.parse(await new Response(new Blob([b.toUint8Array()]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  let gegevens = null, ontvangen = null, map = null, verwerkt = Promise.resolve();

  const klaar = (async () => {
    const c = window.LIFEOS_CONFIG;
    if (!window.firebase || !c?.firebase?.apiKey) throw new Error("Life OS kon niet laden. Heb je internet?");
    firebase.initializeApp(c.firebase);
    const db = firebase.firestore();
    try { await db.enablePersistence({synchronizeTabs: true}); } catch { /* werkt dan zonder offline kopie */ }
    const user = await new Promise(ok => { const stop = firebase.auth().onAuthStateChanged(u => { stop(); ok(u); }); });
    if (!user) { gegevens = LEEG("Je bent niet aangemeld", "Ga terug naar Life OS, meld je aan en open Sport opnieuw."); return; }
    const basis = db.collection("users").doc(user.uid);
    map = {sport: basis.collection("sport"), vraag: basis.collection("sportvraag")};
    // Eerst wat op dit toestel staat, tenzij de server er meteen bij is. Daarna blijft het vanzelf bij.
    await new Promise((ok, mis) => {
      let uitstel;
      map.sport.doc("data").onSnapshot({includeMetadataChanges: true}, s => {
        if (!s.exists && s.metadata.fromCache && navigator.onLine) return;
        const op = s.exists ? s.data().op : 0;
        if (op !== ontvangen) {
          ontvangen = op;
          verwerkt = (async () => { gegevens = s.exists ? await pak(s.data().gz) : LEEG("Koppel eerst je Mac", "Open Sportdashboard op je Mac, klik op Koppelingen en meld je aan bij Life OS. Daarna verschijnt hier alles vanzelf."); })();
          verwerkt.catch(mis);
        }
        if (!s.metadata.fromCache || !navigator.onLine) { clearTimeout(uitstel); verwerkt.then(ok, mis); } else uitstel ??= setTimeout(() => verwerkt.then(ok, mis), 1500);
      }, e => mis(new Error("Je sportgegevens konden niet geladen worden (" + e.code + ").")));
    });
  })();
  klaar.catch(() => {});

  const alles = () => { const nu = vandaag(); return {...gegevens, vandaag: nu > gegevens.vandaag ? nu : gegevens.vandaag}; };

  /* Zet een vraag klaar voor de Mac en wacht op het antwoord. */
  async function viaMac(pad, body, blijf, uit) {
    const ref = map.vraag.doc(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    await new Promise((ok, mis) => {
      let stop = () => {};
      const einde = (f, x) => { clearTimeout(t); stop(); f(x); };
      const t = setTimeout(() => { if (!blijf) ref.delete().catch(() => {}); einde(mis, new Error(uit)); }, WACHT);
      stop = ref.onSnapshot(s => {
        const v = s.exists && s.data(); if (!v || !v.klaar) return;
        ref.delete().catch(() => {}); v.fout ? einde(mis, new Error(v.fout)) : einde(ok);
      }, () => einde(mis, new Error(uit)));
      ref.set({pad, body: JSON.stringify(body || {}), klaar: false, op: Date.now()}).catch(() => einde(mis, new Error(uit)));
    });
    await nieuwste();
  }
  /* De Mac antwoordt pas nadat de gegevens verstuurd zijn; wacht tot ze ook hier verwerkt zijn. */
  async function nieuwste() {
    const s = await map.sport.doc("data").get();
    if (s.exists && s.data().op !== ontvangen) { ontvangen = s.data().op; verwerkt = pak(s.data().gz).then(g => { gegevens = g; }); }
    await verwerkt;
  }

  async function training(id) {
    const a = gegevens.activiteiten.find(q => q.id === id), ref = map.sport.doc("t-" + id);
    let s = await ref.get();
    if (!s.exists) {
      await viaMac("/api/training/" + id, null, true, "Deze training staat nog niet in Life OS. Je Mac haalt ze op zodra hij aanstaat.");
      s = await ref.get();
    }
    const d = await pak(s.data().gz);
    const drempel = [...gegevens.drempels].sort((p, q) => p.van < q.van ? 1 : -1).find(q => q.van <= a.datum) || gegevens.drempels[0] || {};
    return {...d, ftp: drempel.ftp, drempel, training: a};
  }

  async function vraag(pad, body) {
    await klaar; await verwerkt;
    if (pad === "/api/stand") return alles().stand;
    if (pad === "/api/data") return structuredClone(alles());
    if (!map) throw new Error("Je bent niet aangemeld in Life OS.");
    const m = pad.match(/^\/api\/training\/(\d+)$/); if (m) return training(+m[1]);
    if (pad === "/api/ververs") return viaMac(pad, body, false, UIT + "Nieuwe gegevens komen vanzelf zodra hij aanstaat.");
    if (pad === "/api/drempels" || pad === "/api/zones") return viaMac(pad, body, true, UIT + "Je wijziging staat klaar en wordt verwerkt zodra hij aanstaat.");
    throw new Error("Dit kan alleen op je Mac.");
  }
  window.WOLK = {vraag};
})();

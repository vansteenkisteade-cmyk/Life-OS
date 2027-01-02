/* Life OS muziek – draait via GitHub Actions (muziek.yml).
   Haalt je laatste nummers op bij Spotify en zet ze in users/{uid}/muziek/live-JJJJ-MM.

   Schrijft ALLEEN in users/{uid}/muziek (live-JJJJ-MM en spotify). Je taken, geld, kot, anderen
   en stage raakt dit script nooit aan. De koppeling maak je in Groef (groef.html); er is geen extra secret nodig. */
import admin from "firebase-admin";

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
if (!sa.project_id) { console.error("FIREBASE_SERVICE_ACCOUNT ontbreekt"); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const maandVan = ts => new Date(ts).toISOString().slice(0, 7), leeg = () => ({ tr: {}, p: [] });
/* zelfde vorm als in groef.html */
function omzetten(items) {
  const m = {};
  for (const { track: x, played_at } of items || []) {
    const ts = Date.parse(played_at); if (!x || !x.uri || !ts) continue;
    const L = m[maandVan(ts)] ||= leeg(), a = (x.artists || [])[0] || {}, im = (x.album || {}).images || [];
    L.tr[x.uri] = [x.name, a.name || "Onbekend", (x.album || {}).name || "", (im[1] || im[0] || {}).url || "", a.id || ""];
    L.p.push([ts, x.uri, x.duration_ms || 0]);
  }
  return m;
}
function meng(L, nw) {
  const heb = new Set(L.p.map(x => x[0] + x[1])); let n = 0;
  for (const x of nw.p) { if (heb.has(x[0] + x[1])) continue; heb.add(x[0] + x[1]); L.p.push(x); L.tr[x[1]] = nw.tr[x[1]]; n++; }
  if (n) L.p.sort((a, b) => a[0] - b[0]);
  return n;
}
async function sleutel(ref) {
  let s = (await ref.get()).data(); if (!s || !s.r || !s.cid || s.error === "verlopen") return null;
  for (let poging = 0; poging < 2; poging++) {
    if (s.a && Date.now() < s.e) return s.a;
    const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.r, client_id: s.cid }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { await ref.set({ a: j.access_token, r: j.refresh_token || s.r, e: Date.now() + (j.expires_in - 60) * 1e3, error: "" }, { merge: true }); return j.access_token; }
    if (j.error !== "invalid_grant") throw Error("Spotify weigert (" + (j.error || r.status) + ")");
    const nu = (await ref.get()).data(); if (!nu || !nu.r) return null;
    if (nu.r === s.r) { await ref.set({ error: "verlopen" }, { merge: true }); console.log("toestemming verlopen, opnieuw koppelen in de app"); return null; }
    s = nu; // de app vernieuwde de koppeling net zelf
  }
  return null;
}
async function gebruiker(u) {
  const K = u.collection("muziek"), ref = K.doc("spotify"), t = await sleutel(ref); if (!t) return;
  const r = await fetch("https://api.spotify.com/v1/me/player/recently-played?limit=50", { headers: { Authorization: "Bearer " + t } });
  if (!r.ok) throw Error("Spotify gaf foutcode " + r.status);
  let n = 0;
  for (const [k, nw] of Object.entries(omzetten((await r.json()).items))) {
    const d = K.doc("live-" + k);
    n += await db.runTransaction(async tr => { const s = await tr.get(d), L = s.exists ? Object.assign(leeg(), JSON.parse(s.data().j)) : leeg(), x = meng(L, nw); if (x) tr.set(d, { j: JSON.stringify(L), upd: Date.now() }); return x; });
  }
  await ref.set({ lastOk: Date.now() }, { merge: true });
  console.log(n, "nieuwe nummers");
}
let mis = 0;
for (const u of await db.collection("users").listDocuments()) { try { await gebruiker(u); } catch (e) { mis++; console.error("fout:", e.message); } }
process.exit(mis ? 1 : 0);

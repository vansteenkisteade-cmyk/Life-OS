/* Life OS – Muziek (vroeger de losse app Groef).
   Luisterstatistieken uit je Spotify-export, aangevuld met je laatste nummers via de Spotify-koppeling.

   Opslag: users/{uid}/muziek in Firestore, los van je taken, geld, kot en stage (die staan in users/{uid}/docs).
     hist            welke bewaarde geschiedenis geldt (cur) en welke ervoor (prev)
     hist-<n>-<i>    de geschiedenis zelf, gezipt en in stukken
     live-JJJJ-MM    nummers die via de koppeling binnenkwamen (ook door meldingen/muziek.mjs)
     spotify         de koppeling
     art             hoezen en genres */
window.MZ = (() => {
"use strict";
const tel = (n, een, meer) => `${N(n)} ${Math.round(n) === 1 ? een : meer}`;
const nf = new Intl.NumberFormat("nl-BE"), N = x => nf.format(Math.round(x)), N1 = x => x.toLocaleString("nl-BE", {maximumFractionDigits:1});
const DN = ["maandag","dinsdag","woensdag","donderdag","vrijdag","zaterdag","zondag"], MN = MSHORT, MIN = 30000, DAG = 864e5;
const dt = t => new Date(t).toLocaleDateString("nl-BE", {day:"numeric", month:"long", year:"numeric"});
const tm = t => { const d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const dur = ms => ms >= 36e5 ? N1(ms / 36e5) + " uur" : N(ms / 6e4) + " min";
const lees = k => { try { return JSON.parse(localStorage.getItem("lifeos-muziek-" + k)); } catch(e) { return null; } };
const zet = (k, v) => { try { v == null ? localStorage.removeItem("lifeos-muziek-" + k) : localStorage.setItem("lifeos-muziek-" + k, JSON.stringify(v)); } catch(e) {} };
const AN0 = () => ({g:"maand", m:"min", q:"", wd:"", h1:0, h2:23, sh:"", min:1, sort:"auto"});
const Z = {v:"over", rm:"cum", p:"365", d1:"", d2:"", m:"ms", k:"tr", q:"", lq:"", lim:30, ...(lees("ui") || {}), an:{...AN0(), ...((lees("ui") || {}).an || {})}};
const SEC = [["over","Overzicht"],["top","Toplijsten"],["reis","Tijdreis"],["ritme","Ritme"],["records","Records"],["analyse","Analyse"],["log","Geschiedenis"]];
if (!SEC.some(s => s[0] === Z.v)) Z.v = "over";

/* ---------- hoezen: elke artiest een vaste kleur, elke titel een eigen patroon ---------- */
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }, hue = a => hash(a) % 360;
function cover(a, s = ""){
  const h = hue(a), q = hash(a + "|" + s), c1 = `hsl(${h} 45% 40%)`, c2 = `hsl(${(h + 35 + q % 60) % 360} 62% 68%)`, c3 = `hsl(${h} 45% 20%)`, x = 20 + q % 60, y = 20 + (q >> 6) % 60, k = (q >>> 12) % 5;
  const g = k === 0 ? [46,34,22,10].map((r, i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? c3 : c2}"/>`).join("")
    : k === 1 ? [0,1,2,3].map(i => `<path d="M0 ${30 + i*18}Q25 ${10 + i*18 + q % 16} 50 ${30 + i*18}T100 ${30 + i*18}V100H0z" fill="${[c2,c3,c1,c2][i]}"/>`).join("")
    : k === 2 ? [0,1,2,3].map(i => { const X = i % 2 * 50, Y = (i >> 1) * 50, t = (q >>> (14 + i)) % 2; return `<path d="${t ? `M${X} ${Y}h50a50 50 0 0 1-50 50z` : `M${X + 50} ${Y + 50}h-50a50 50 0 0 1 50-50z`}" fill="${i % 3 ? c2 : c3}"/>`; }).join("")
    : k === 3 ? `<g transform="rotate(${q % 180} 50 50)">${[0,1,2,3,4].map(i => `<rect x="-30" y="${i*24 - 10}" width="160" height="${6 + i*3}" fill="${i % 2 ? c3 : c2}"/>`).join("")}</g>`
    : `<circle cx="50" cy="${40 + q % 20}" r="30" fill="${c2}"/><rect y="58" width="100" height="42" fill="${c3}"/>`;
  return `<svg class="cov" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${c1}"/>${g}</svg>`;
}
const naam = (k, i) => k === "tr" ? [D.tr[i].n, D.ar[D.tr[i].a]] : k === "al" ? [D.al[i].n, D.ar[D.al[i].a]] : [D.ar[i], ""];
const beeld = (k, i) => D.art[k === "ar" ? "ar:" + D.ar[i] : k === "al" ? "al:" + D.ar[D.al[i].a] + "\0" + D.al[i].n : "tr:" + D.tr[i].u];
const art = (k, i) => { const u = beeld(k, i), [n, s] = naam(k, i); return /^https:\/\//.test(u || "") ? `<img class="cov" src="${esc(u)}" alt="" loading="lazy">` : k === "ar" ? cover(n) : cover(s, n); };

/* ---------- gegevens: één kolom per veld ---------- */
// s: 0 uitgebreide export, 1 gewone export (1 jaar), 2 koppeling uit een back-up, 3 koppeling (staat in live-JJJJ-MM)
const leeg = () => ({v:1, tr:[], ar:[], al:[], pf:[], cc:[], ts:[], ms:[], t:[], l:[], f:[], p:[], c:[], s:[], art:{}, gen:{}});
let D = leeg(), ix, R = [], first = {tr:new Map(), ar:new Map(), al:new Map()}, FR = [], ver = 0, demo = false, klaar = false, laden = null, fout = "", bezig = "";
let hist = null, live = {}, spo = null, arts = {art:{}, gen:{}}, vanWie = null;
function index(){ ix = {tr:new Map(D.tr.map((x, i) => [x.k + "\0" + x.a + "\0" + x.n, i])), ar:new Map(D.ar.map((x, i) => [x, i])), al:new Map(D.al.map((x, i) => [x.a + "\0" + x.n, i])), pf:new Map(D.pf.map((x, i) => [x, i])), cc:new Map(D.cc.map((x, i) => [x, i])), seen:new Set(D.ts.map((x, i) => x + "|" + D.t[i] + "|" + D.ms[i]))}; }
const nr = (m, key, list, val) => { let i = m.get(key); if (i === undefined) { i = list.length; list.push(val); m.set(key, i); } return i; };
function add(o){
  const a = nr(ix.ar, o.artist, D.ar, o.artist), t = nr(ix.tr, o.k + "\0" + a + "\0" + o.track, D.tr, {n:o.track, a, k:o.k, u:o.uri || ""});
  if (o.uri && !D.tr[t].u) D.tr[t].u = o.uri;
  const key = o.ts + "|" + t + "|" + o.ms; if (ix.seen.has(key)) return 0; ix.seen.add(key);
  D.ts.push(o.ts); D.ms.push(o.ms); D.t.push(t); D.l.push(o.album ? nr(ix.al, a + "\0" + o.album, D.al, {n:o.album, a}) : -1);
  D.f.push(o.f); D.p.push(nr(ix.pf, o.pf, D.pf, o.pf)); D.c.push(nr(ix.cc, o.cc, D.cc, o.cc)); D.s.push(o.s); return 1;
}
function toestel(p){ p = (p || "").toLowerCase(); return !p ? "Onbekend" : /ios|iphone|ipad/.test(p) ? "iPhone of iPad" : /android/.test(p) && !/tv|cast/.test(p) ? "Android" : /web/.test(p) ? "Webspeler" : /cast|sonos|speaker|tv|partner|alexa|home/.test(p) ? "Speaker of tv" : /windows/.test(p) ? "Windows" : /os ?x|mac/.test(p) ? "Mac" : /linux/.test(p) ? "Linux" : "Andere"; }
function rij(x){
  if (!x) return null;
  if (x.ts && "ms_played" in x) {
    const ts = Date.parse(x.ts), book = x.audiobook_title, pod = x.episode_name || book, track = x.master_metadata_track_name || x.episode_name || x.audiobook_chapter_title || book; if (!track || !ts) return null;
    return {ts, ms:+x.ms_played || 0, track, artist:x.master_metadata_album_artist_name || x.episode_show_name || book || "Onbekend", album:x.master_metadata_album_album_name || "", uri:x.spotify_track_uri || x.spotify_episode_uri || "", k:!x.master_metadata_track_name && pod ? 1 : 0, pf:toestel(x.platform), cc:x.conn_country || "?", f:(x.skipped === true || x.reason_end === "fwdbtn" ? 1 : 0) | (x.shuffle ? 2 : 0) | (x.offline ? 4 : 0), s:0};
  }
  if (x.endTime && "msPlayed" in x) {
    const ts = Date.parse(x.endTime.replace(" ", "T") + ":00Z"), track = x.trackName || x.episodeName; if (!ts || !track) return null;
    return {ts, ms:+x.msPlayed || 0, track, artist:x.artistName || x.podcastName || "Onbekend", album:"", uri:"", k:x.trackName ? 0 : 1, pf:"Onbekend", cc:"?", f:0, s:1};
  }
  return null;
}
function samen(B){ let n = 0; B.ts.forEach((ts, i) => { const t = B.tr[B.t[i]]; n += add({ts, ms:B.ms[i], track:t.n, artist:B.ar[t.a], album:B.l[i] < 0 ? "" : B.al[B.l[i]].n, uri:t.u, k:t.k, pf:B.pf[B.p[i]], cc:B.cc[B.c[i]], f:B.f[i], s:B.s[i] === 3 ? 2 : B.s[i]}); }); Object.assign(D.art, B.art); Object.assign(D.gen, B.gen); return n; }
const KF = {tr:"t", ar:"a", al:"l"};
/* bruikbare rijen: bronnen die elkaar overlappen tellen maar één keer */
function bouw(){
  let e0 = 1/0, e1 = -1/0, s1 = -1/0; D.ts.forEach((t, i) => { if (D.s[i] === 0) { if (t < e0) e0 = t; if (t > e1) e1 = t; } else if (D.s[i] === 1 && t > s1) s1 = t; });
  const live0 = Math.max(e1, s1), liveGezien = new Set(); R = [];
  D.ts.forEach((ts, i) => { const s = D.s[i]; if (s === 1 && ts >= e0 && ts <= e1 + 6e4 || s >= 2 && ts <= live0 + 6e4) return;
    if (s >= 2) { const key = ts + "|" + D.t[i]; if (liveGezien.has(key)) return; liveGezien.add(key); }
    const d = new Date(ts), t = D.t[i]; R.push({ts, ms:D.ms[i], t, a:D.tr[t].a, l:D.l[i], k:D.tr[t].k, f:D.f[i], p:D.p[i], c:D.c[i], s, y:d.getFullYear(), mo:d.getMonth(), d:d.getFullYear()*1e4 + (d.getMonth() + 1)*100 + d.getDate(), h:d.getHours(), w:(d.getDay() + 6) % 7}); });
  R.sort((a, b) => a.ts - b.ts);
  first = {tr:new Map(), ar:new Map(), al:new Map()}; for (const r of R) if (!r.k && r.ms >= MIN) for (const k of ["tr","ar","al"]) { const v = r[KF[k]]; if (v >= 0 && !first[k].has(v)) first[k].set(v, r.ts); }
  const m = new Map(); for (const r of R) { if (r.k) continue; const k = r.y*12 + r.mo; let f = m.get(k); if (!f) m.set(k, f = {ms:0, n:0, A:new Map()}); let a = f.A.get(r.a); if (!a) f.A.set(r.a, a = {k:r.a, ms:0, n:0}); f.ms += r.ms; a.ms += r.ms; if (r.ms >= MIN) { a.n++; f.n++; } }
  FR = []; if (m.size) { const ks = [...m.keys()], hi = Math.max(...ks); for (let k = Math.min(...ks); k <= hi; k++) FR.push({k, l:MONTHS[k % 12] + " " + Math.floor(k / 12), ...(m.get(k) || {ms:0, n:0, A:new Map()})}); }
  T.i = FR.length - 1; ver++;
}

/* ---------- voorbeelddata (alleen in het geheugen, wordt nooit bewaard) ---------- */
function maakDemo(){
  D = leeg(); index(); let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const A = ["Noordzee FM","Lena Ostrava","Kasseikop","Velvet Tram","Mira Dool","De Lage Landen","Polderkoorts","Juno Parade","Zomeruur","Otis Verlaine","Nachtbus 12","Klein Brabant","Sable Club","Haven 9","Fien & De Maan","Tango Diesel","Blauwe Vinvis","Ravel Court"];
  const W = ["Zilver","Laatste trein","Kust","Halfzeven","Regenjas","Ver weg","Neon","Ochtend","Bakfiets","Driekwart","Zout","Wakker","Rondpunt","Echo","Kermis","Stilte"];
  const now = Date.now(), hw = [1,.5,.3,.2,.2,.4,1.5,4,5,3,3,3,3.5,3,3,4,6,8,7,5,5,5,4,2];
  for (let d = 820; d >= 0; d--) { const day = new Date(now - d * DAG); day.setHours(0, 0, 0, 0); const we = day.getDay() % 6 === 0, n = Math.floor((we ? 14 : 22) * (.4 + rnd() * 1.2) * (1 + .3 * Math.sin(d / 40)));
    for (let i = 0; i < n; i++) { let h = 0; do h = Math.floor(rnd() * 24); while (rnd() * 8 > hw[h] * (we && h < 9 ? .2 : 1));
      const ai = Math.abs(Math.min(17, Math.floor(Math.pow(rnd(), 1.9) * 18 + Math.sin(d / 90) * 2 + 2) % 18)), ti = Math.floor(Math.pow(rnd(), 1.6) * 12), skip = rnd() < .14, pod = rnd() < .02, ts = day.getTime() + h * 36e5 + Math.floor(rnd() * 36e5);
      if (ts > now) continue;
      add({ts, ms:pod ? 18e5 + Math.floor(rnd() * 18e5) : skip ? Math.floor(rnd() * 4e4) : 15e4 + ((ai*7 + ti*13) % 90) * 1e3, track:pod ? "Aflevering " + (1 + Math.floor(rnd() * 40)) : W[(ai*3 + ti) % 16] + (ti > 7 ? " (live)" : ""), artist:pod ? "De Kopgroep" : A[ai], album:pod ? "" : ["Eerste plaat","Tweede adem"][ti % 2], k:pod ? 1 : 0, pf:rnd() < .7 ? "iPhone of iPad" : "Mac", cc:"BE", f:(skip ? 1 : 0) | (rnd() < .4 ? 2 : 0), s:0}); } }
  demo = true; bouw();
}

/* ---------- opslag ---------- */
const cloud = () => backend === "cloud" && COL, KOL = () => COL.parent.collection("muziek"), wie = () => backend === "cloud" && CUR_USER ? CUR_USER.uid : "lokaal";
const idb = new Promise(ok => { try { const q = indexedDB.open("lifeos-muziek", 1); q.onupgradeneeded = () => q.result.createObjectStore("s"); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch(e) { ok(null); } });
const idbDo = async (mode, f) => { const d = await idb; if (!d) return null; return new Promise((ok, no) => { const x = d.transaction("s", mode), q = f(x.objectStore("s")); x.oncomplete = () => ok(q.result ?? true); x.onerror = x.onabort = () => no(x.error); }); };
const idbGet = k => idbDo("readonly", s => s.get(wie() + ":" + k)).then(v => v === true ? null : v).catch(() => null), idbZet = (k, v) => idbDo("readwrite", s => s.put(v, wie() + ":" + k)).catch(() => null), idbWis = k => idbDo("readwrite", s => s.delete(wie() + ":" + k)).catch(() => null);
const STUK = 900000;
async function pak(o){ return new JSZip().file("d.json", JSON.stringify(o)).generateAsync({type:"uint8array", compression:"DEFLATE"}); }
async function open(u8){ return JSON.parse(await (await JSZip.loadAsync(u8)).file("d.json").async("string")); }
/* alles behalve wat al in de live-documenten staat */
function bewaarbaar(){ const H = {...D, art:{}, gen:{}}; ["ts","ms","t","l","f","p","c","s"].forEach(k => { H[k] = D[k].filter((_, i) => D.s[i] !== 3); }); return H; }
async function bewaarHist(){
  const H = bewaarbaar(), st = Date.now().toString(36);
  if (!cloud()) { const v = await idbGet("hist"); if (v) await idbZet("histprev", v); if (!await idbZet("hist", {st, D:H})) throw Error("Bewaren op dit toestel lukte niet."); hist = {cur:{st, rows:H.ts.length, at:Date.now()}, prev:v ? {st:v.st} : null}; zet("hist", hist); return; }
  if (!navigator.onLine) throw Error("Je bent offline. Probeer opnieuw zodra je internet hebt.");
  const u = await pak(H), n = Math.ceil(u.length / STUK), K = KOL();
  for (let i = 0; i < n; i++) { meld(`Bewaren, deel ${i + 1} van ${n}…`); await K.doc(`hist-${st}-${i}`).set({b:firebase.firestore.Blob.fromUint8Array(u.slice(i * STUK, (i + 1) * STUK))}); }
  const oud = hist && hist.prev; // pas als alles binnen is, geldt de nieuwe; de vorige blijft om terug te draaien
  const nieuw = {cur:{st, n, rows:H.ts.length, at:Date.now()}, prev:(hist && hist.cur) || null};
  await K.doc("hist").set(nieuw); hist = nieuw; await idbZet("hist", {st, D:H});
  if (oud) for (let i = 0; i < oud.n; i++) K.doc(`hist-${oud.st}-${i}`).delete().catch(() => {});
}
async function haalHist(){
  if (!cloud()) { hist = lees("hist"); const v = await idbGet("hist"); return v ? v.D : null; }
  const m = await KOL().doc("hist").get(); hist = m.exists ? clean(m.data()) : null;
  const v = await idbGet("hist"); if (!hist || !hist.cur) return null; if (v && v.st === hist.cur.st) return v.D;
  const delen = []; for (let i = 0; i < hist.cur.n; i++) { const d = await KOL().doc(`hist-${hist.cur.st}-${i}`).get(); if (!d.exists) throw Error("Een deel van je luistergeschiedenis ontbreekt. Laad je export opnieuw."); delen.push(d.data().b.toUint8Array()); }
  const u = new Uint8Array(delen.reduce((a, d) => a + d.length, 0)); let o = 0; delen.forEach(d => { u.set(d, o); o += d.length; });
  const H = await open(u); await idbZet("hist", {st:hist.cur.st, D:H}); return H;
}
const LIVE0 = () => ({tr:{}, p:[]}), maandVan = ts => new Date(ts).toISOString().slice(0, 7);
const uitDoc = d => { try { return Object.assign(LIVE0(), JSON.parse(d.j)); } catch(e) { return LIVE0(); } };
async function haalLive(vanaf){
  if (!cloud()) { const v = await idbGet("live") || {}; return v; }
  const q = await KOL().where(firebase.firestore.FieldPath.documentId(), ">=", "live-" + vanaf).where(firebase.firestore.FieldPath.documentId(), "<", "live-9").get(), r = {};
  q.docs.forEach(d => { r[d.id.slice(5)] = uitDoc(d.data()); }); return r;
}
function voegLive(){ let n = 0; Object.values(live).forEach(L => L.p.forEach(([ts, u, ms]) => { const t = L.tr[u]; if (!t) return; n += add({ts, ms, track:t[0], artist:t[1], album:t[2], uri:u, k:0, pf:"Onbekend", cc:"?", f:0, s:3}); if (t[3]) { D.art["tr:" + u] = t[3]; if (t[2]) D.art["al:" + t[1] + "\0" + t[2]] ??= t[3]; } })); Object.assign(D.art, arts.art); Object.assign(D.gen, arts.gen); return n; }
async function bewaarArt(){ if (!cloud()) return idbZet("art", arts); return KOL().doc("art").set({j:JSON.stringify(arts)}); }

function teken(){ if (UI.view === "muziek" || UI.view === "instellingen" && UI.inst === "muziek") render(true); }
const meld = t => { bezig = t; const e = $("#mz-msg"); if (e) e.textContent = t; };
function laad(opnieuw){
  if (laden) return laden; if (klaar && !opnieuw) return Promise.resolve();
  fout = ""; vanWie = wie();
  laden = (async () => { const voor = vanWie;
    try {
      const H = await haalHist(); let laatst = 0; if (H) for (let i = 0; i < H.ts.length; i++) if (H.s[i] < 2 && H.ts[i] > laatst) laatst = H.ts[i];
      const lv = await haalLive(laatst ? maandVan(laatst) : "0000"), a = cloud() ? (d => d.exists ? JSON.parse(d.data().j) : null)(await KOL().doc("art").get()) : await idbGet("art"); await haalSpo();
      if (voor !== wie()) return;
      D = H ? {...H, art:{...H.art}, gen:{...H.gen}} : leeg(); live = lv; arts = Object.assign({art:{}, gen:{}}, a || {}); demo = false; index(); voegLive(); bouw(); klaar = true;
    } catch(e) { fout = "Je muziek kon niet geladen worden. " + (e.code === "unavailable" ? "Kijk je internet na." : e.message || ""); }
  })().finally(() => { laden = null; teken(); }); return laden;
}
function weg(){ D = leeg(); R = []; FR = []; klaar = false; demo = false; hist = null; live = {}; spo = null; arts = {art:{}, gen:{}}; fout = ""; ver++; halt(); }

/* ---------- Spotify-koppeling (PKCE: geen geheime sleutel nodig) ---------- */
const TERUG = location.origin + location.pathname.replace(/index\.html$/, ""), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function haalSpo(){ if (!cloud()) return spo = lees("spotify"); const d = await KOL().doc("spotify").get(); return spo = d.exists ? clean(d.data()) : null; }
async function zetSpo(o){ spo = Object.assign({}, spo, o); if (!cloud()) return zet("spotify", spo); return KOL().doc("spotify").set(o, {merge:true}); }
const gekoppeld = () => !!(spo && spo.r), eind = () => spo && spo.auth ? spo.auth + 180 * DAG : 0, dagenOver = () => gekoppeld() && eind() ? Math.floor((eind() - Date.now()) / DAG) : 999;
async function koppel(){
  const c = (($("#mz-cid") || {}).value || (spo || {}).cid || "").trim(); if (!/^[0-9a-f]{32}$/i.test(c)) return toast("Een Client ID bestaat uit 32 tekens. Kijk hem na.");
  const v = b64(crypto.getRandomValues(new Uint8Array(48))), st = "mz." + b64(crypto.getRandomValues(new Uint8Array(12))); zet("pk", {c, v, st});
  const ch = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
  location.href = "https://accounts.spotify.com/authorize?" + new URLSearchParams({client_id:c, response_type:"code", redirect_uri:TERUG, scope:"user-read-recently-played", state:st, code_challenge_method:"S256", code_challenge:ch});
}
async function token(body){
  const r = await fetch("https://accounts.spotify.com/api/token", {method:"POST", body:new URLSearchParams(body)}), j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = Error("Spotify weigerde de koppeling (" + (j.error_description || j.error || r.status) + ")."); e.grant = j.error === "invalid_grant"; throw e; }
  return j;
}
async function sleutel(){
  await haalSpo(); if (!gekoppeld()) throw Error("Spotify is nog niet gekoppeld."); if (spo.a && Date.now() < spo.e) return spo.a;
  const vers = async () => { const oud = spo.r, j = await token({grant_type:"refresh_token", refresh_token:oud, client_id:spo.cid}); await zetSpo({a:j.access_token, r:j.refresh_token || oud, e:Date.now() + (j.expires_in - 60) * 1e3, error:""}); return spo.a; };
  const r0 = spo.r; try { return await vers(); } catch(e) {
    if (!e.grant) throw e;
    await haalSpo(); if (gekoppeld() && spo.r !== r0) return spo.a && Date.now() < spo.e ? spo.a : vers(); // een ander toestel of de robot was net eerst
    await zetSpo({error:"verlopen"}); throw Error("Je toestemming voor Spotify is verlopen. Koppel opnieuw.");
  }
}
async function api(pad){ const a = await sleutel(), r = await fetch("https://api.spotify.com/v1/" + pad, {headers:{Authorization:"Bearer " + a}}); if (!r.ok) { const e = Error(r.status === 429 ? "Spotify vraagt om even te wachten. Probeer het straks opnieuw." : r.status === 403 ? "Spotify laat dit niet toe (403). Kijk of je Premium actief is en of je account bij de app staat." : "Spotify gaf foutcode " + r.status + "."); e.st = r.status; throw e; } return r.json(); }
/* zelfde vorm als in meldingen/muziek.mjs */
function omzetten(items){ const m = {}; (items || []).forEach(({track:x, played_at}) => { const ts = Date.parse(played_at); if (!x || !x.uri || !ts) return; const L = m[maandVan(ts)] ||= LIVE0(), a = (x.artists || [])[0] || {}, im = ((x.album || {}).images || []); L.tr[x.uri] = [x.name, a.name || "Onbekend", (x.album || {}).name || "", (im[1] || im[0] || {}).url || "", a.id || ""]; L.p.push([ts, x.uri, x.duration_ms || 0]); }); return m; }
function mengLive(L, nw){ const heb = new Set(L.p.map(x => x[0] + x[1])); let n = 0; nw.p.forEach(x => { if (heb.has(x[0] + x[1])) return; heb.add(x[0] + x[1]); L.p.push(x); L.tr[x[1]] = nw.tr[x[1]]; n++; }); if (n) L.p.sort((a, b) => a[0] - b[0]); return n; }
let syncT = 0, syncBezig = null;
function sync(luid){
  if (syncBezig) return syncBezig; if (!luid && Date.now() - syncT < 6e5) return Promise.resolve(0); syncT = Date.now();
  return syncBezig = (async () => {
    try {
      if (!luid) { await haalSpo(); if (!gekoppeld() || spo.error) return 0; }
      const m = omzetten((await api("me/player/recently-played?limit=50")).items); let n = 0;
      for (const [k, nw] of Object.entries(m)) {
        if (cloud()) { const ref = KOL().doc("live-" + k); let L, x = 0; await firebase.firestore().runTransaction(async tr => { const d = await tr.get(ref); L = d.exists ? uitDoc(d.data()) : LIVE0(); x = mengLive(L, nw); if (x) tr.set(ref, {j:JSON.stringify(L), upd:Date.now()}); }); n += x; live[k] = L; }
        else { const v = await idbGet("live") || {}; n += mengLive(v[k] ||= LIVE0(), nw); await idbZet("live", v); live[k] = v[k]; }
      }
      await zetSpo({lastOk:Date.now(), error:""});
      const vm = maandVan(Date.now() - 7 * DAG); if (!live[vm]) { if (cloud()) { const d = await KOL().doc("live-" + vm).get(); if (d.exists) live[vm] = uitDoc(d.data()); } else { const v = await idbGet("live") || {}; if (v[vm]) live[vm] = v[vm]; } } kort();
      if (klaar && !demo && n) { voegLive(); bouw(); }
      if (luid) toast(n ? `${N(n)} nieuwe ${n === 1 ? "nummer" : "nummers"} opgehaald` : "Alles was al bij"); return n;
    } catch(e) { if (luid) toast(e.message); return 0; }
  })().finally(() => { syncBezig = null; teken(); });
}
/* het regeltje op Vandaag: laatste 7 dagen, uit de koppeling */
function kort(){ const van = Date.now() - 7 * DAG, A = {}; let ms = 0; Object.values(live).forEach(L => L.p.forEach(([ts, u, d]) => { if (ts < van || !L.tr[u]) return; ms += d; const a = L.tr[u][1]; A[a] = (A[a] || 0) + d; })); const t = Object.entries(A).sort((a, b) => b[1] - a[1])[0]; zet("kort", {wie:wie(), ms, top:t ? t[0] : "", at:Date.now()}); if (UI.view === "overzicht") render(true); }
async function enkel(pad){ try { return await api(pad); } catch(e) { if (e.st === 404) return null; throw e; } }
/* hoezen en genres: Spotify geeft ze nog maar één per één */
async function hoezen(){
  if (demo) return; let n = 0;
  try {
    const ids = new Map(); Object.values(live).forEach(L => Object.values(L.tr).forEach(t => { if (t[4]) ids.set(t[1], t[4]); }));
    const muz = R.filter(r => !r.k), tr = groep(muz, r => r.t).sort((a, b) => b.ms - a.ms).slice(0, 80).map(g => D.tr[g.k]).filter(t => /^spotify:track:\w+$/.test(t.u) && (!D.art["tr:" + t.u] || !ids.has(D.ar[t.a]) && !D.art["ar:" + D.ar[t.a]]));
    for (const [i, t] of tr.entries()) { meld(`Hoezen ophalen, ${i + 1} van ${tr.length}…`); const j = await enkel("tracks/" + t.u.split(":")[2]); if (!j) continue; const an = D.ar[t.a], im = (j.album && j.album.images) || [], u = (im[1] || im[0] || {}).url; if (u) { arts.art["tr:" + t.u] = u; arts.art["al:" + an + "\0" + j.album.name] = u; n++; } const a = (j.artists || []).find(x => x.name === an); if (a) ids.set(an, a.id); }
    const ar = groep(muz, r => r.a).sort((a, b) => b.ms - a.ms).slice(0, 50).map(g => D.ar[g.k]).filter(a => ids.has(a) && !D.art["ar:" + a]);
    for (const [i, a] of ar.entries()) { meld(`Artiesten ophalen, ${i + 1} van ${ar.length}…`); const j = await enkel("artists/" + ids.get(a)); if (!j) continue; const im = j.images || [], u = (im[1] || im[0] || {}).url; if (u) { arts.art["ar:" + a] = u; n++; } if ((j.genres || []).length) arts.gen[a] = j.genres; }
    toast(n ? `${N(n)} beelden opgehaald` : "Alle beelden waren er al");
  } catch(e) { toast(e.message); }
  if (n) { await bewaarArt().catch(() => {}); Object.assign(D.art, arts.art); Object.assign(D.gen, arts.gen); ver++; }
  meld(""); teken();
}
/* terug van Spotify: index.html zette de code klaar */
let verwerkt = false;
async function naStart(){
  if (backend !== "cloud" && backend !== "local" || !S.ready) return;
  if (vanWie && vanWie !== wie()) { weg(); vanWie = null; verwerkt = false; syncT = 0; }
  if (verwerkt) return; verwerkt = true; vanWie = wie();
  let p = null; try { p = JSON.parse(sessionStorage.getItem("lifeos-muziekcode")); sessionStorage.removeItem("lifeos-muziekcode"); } catch(e) {}
  if (p) {
    const k = lees("pk"); zet("pk", null);
    try {
      if (p.error) throw Error("De koppeling met Spotify werd geannuleerd."); if (!k || k.st !== p.state) throw Error("De koppeling klopte niet. Probeer opnieuw vanuit dezelfde browser.");
      const j = await token({grant_type:"authorization_code", code:p.code, redirect_uri:TERUG, client_id:k.c, code_verifier:k.v});
      await zetSpo({cid:k.c, a:j.access_token, r:j.refresh_token, e:Date.now() + (j.expires_in - 60) * 1e3, auth:Date.now(), error:""}); toast("Spotify is gekoppeld"); await laad(); await sync(true);
    } catch(e) { toast(e.message); }
    return teken();
  }
  setTimeout(() => sync(false), 2500);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && verwerkt && S.ready) sync(false); });

/* ---------- bestanden ---------- */
async function neem(files){
  if (bezig) return; if (!klaar && !demo) await laad(); if (fout) return toast(fout);
  if (demo) { await stopDemo(); if (fout) return toast(fout); }
  const was = clean({...D}); let n = 0, over = 0, found = 0;
  const eet = txt => { const j = JSON.parse(txt); if (j && j.v === 1 && Array.isArray(j.ts) && Array.isArray(j.tr)) { found++; n += samen(j); Object.assign(arts.art, j.art); Object.assign(arts.gen, j.gen); return; } if (!Array.isArray(j) || !j.some(x => x && ("ms_played" in x || "msPlayed" in x))) return; found++; for (const x of j) { const o = rij(x); o ? n += add(o) : over++; } };
  const adem = () => new Promise(r => setTimeout(r));
  try {
    for (const f of files) { meld(`${f.name} lezen…`); await adem();
      if (/\.zip$/i.test(f.name)) { if (!window.JSZip) throw Error("Het onderdeel om zips te openen laadde niet. Herlaad de app met internet aan."); const z = await JSZip.loadAsync(f), l = Object.values(z.files).filter(x => !x.dir && /(streaming_?history|endsong)[^/]*\.json$/i.test(x.name)); for (const [i, x] of l.entries()) { meld(`Bestand ${i + 1} van ${l.length} verwerken…`); eet(await x.async("string")); await adem(); } }
      else eet(await f.text()); }
    if (!found) throw Error("Geen luistergeschiedenis gevonden. Kijk of het de zip met streaminggeschiedenis is.");
    if (n) { await bewaarHist(); if (Object.keys(arts.art).length) await bewaarArt(); Z.p = "all"; zet("ui", Z); }
    bouw(); meld(""); toast(`${N(n)} nieuwe rijen geladen${over ? `, ${N(over)} zonder titel overgeslagen` : ""}`); if (n) go("muziek"); else teken();
  } catch(e) { D = was; index(); bouw(); meld(""); toast("Dat lukte niet. " + (e instanceof SyntaxError ? "Het bestand is geen geldige JSON." : e.message)); teken(); }
}
async function stopDemo(){ demo = false; klaar = false; D = leeg(); bouw(); await laad(true); }
async function vorige(){
  try {
    if (!cloud()) { const v = await idbGet("histprev"), c = await idbGet("hist"); if (!v) return; await idbZet("hist", v); await idbZet("histprev", c); hist = {cur:{st:v.st, rows:v.D.ts.length, at:Date.now()}, prev:{st:c.st}}; zet("hist", hist); }
    else { const h = {cur:hist.prev, prev:hist.cur}; await KOL().doc("hist").set(h); }
    klaar = false; await laad(true); toast("Vorige versie teruggezet");
  } catch(e) { toast("Terugzetten lukte niet. " + (e.message || "")); }
}
async function wisAlles(){
  try { if (cloud()) { const q = await KOL().get(); for (const d of q.docs) await d.ref.delete(); } for (const k of ["hist","histprev","live","art"]) await idbWis(k); ["hist","spotify","kort"].forEach(k => zet(k, null)); weg(); klaar = true; index(); bouw(); toast("Al je muziekgegevens zijn gewist"); teken(); }
  catch(e) { toast("Wissen lukte niet helemaal. Probeer opnieuw met internet aan."); }
}
async function vergeet(){ for (const k of ["hist","histprev","live","art"]) await idbWis(k); zet("kort", null); }
const csvTekst = rs => "\ufeff" + rs.map(r => r.map(x => typeof x === "number" ? String(Math.round(x * 100) / 100).replace(".", ",") : '"' + String(x).replace(/"/g, '""') + '"').join(";")).join("\r\n");

/* ---------- periode en groeperen ---------- */
function bereik(){
  const z = R.length ? R[R.length - 1].ts : Date.now();
  if (Z.p === "all") return [R[0] ? R[0].ts : 0, z + 1, null];
  if (/^y\d+/.test(Z.p)) { const y = +Z.p.slice(1); return [+new Date(y, 0, 1), +new Date(y + 1, 0, 1), +new Date(y - 1, 0, 1)]; }
  if (Z.p === "c") { const a = Z.d1 ? +new Date(Z.d1 + "T00:00") : R[0] ? R[0].ts : 0, b = new Date((Z.d2 || "2999-12-31") + "T00:00"); b.setDate(b.getDate() + 1); const e = Math.max(a, Math.min(+b, z + 1)); return [a, e, a - (e - a)]; }
  const e = new Date(); e.setHours(0, 0, 0, 0); e.setDate(e.getDate() + 1); const a = new Date(e); a.setDate(a.getDate() - +Z.p); const q = new Date(a); q.setDate(q.getDate() - +Z.p); return [+a, +e, +q];
}
let cur = [], prev = [], pods = [], rg = [0, 0, null];
function kies(){ rg = bereik(); cur = []; prev = []; pods = []; for (const r of R) { if (r.ts >= rg[0] && r.ts < rg[1]) (r.k ? pods : cur).push(r); else if (rg[2] !== null && r.ts >= rg[2] && r.ts < rg[0] && !r.k) prev.push(r); } }
function groep(rows, f){ const m = new Map(); for (const r of rows) { const k = f(r); if (k === -1) continue; let g = m.get(k); if (!g) m.set(k, g = {k, ms:0, n:0, all:0, sk:0}); g.ms += r.ms; g.all++; if (r.ms >= MIN) g.n++; if (r.f & 1) g.sk++; } return [...m.values()]; }
const op = (a, b) => b[Z.m] - a[Z.m] || b.ms - a.ms, totaal = rows => { let ms = 0, n = 0; for (const r of rows) { ms += r.ms; if (r.ms >= MIN) n++; } return {ms, n}; };
const str = n => tel(n, "stream", "streams"), val = g => Z.m === "ms" ? dur(g.ms) : str(g.n), val2 = g => Z.m === "ms" ? str(g.n) : dur(g.ms), eenh = r => Z.m === "ms" ? r.ms / 6e4 : r.ms >= MIN ? 1 : 0;
const mf = v => Z.m === "ms" ? N(v) + " min" : str(v), eenheid = () => Z.m === "ms" ? "minuten" : "streams";
const pnaam = () => Z.p === "all" ? "aller tijden" : Z.p === "c" ? "je gekozen periode" : /^y/.test(Z.p) ? Z.p.slice(1) : ({28:"de laatste 4 weken", 182:"de laatste 6 maanden", 365:"de laatste 12 maanden"})[Z.p];
const geen = (t = "Geen muziek in deze periode.") => `<div class="cd em"><p>${t}</p></div>`;
function lijst(k, l, pr){
  return l.length ? `<div class="cd">${l.map((g, i) => { const [n, s] = naam(k, g.k), r = g.r ?? i + 1; let mv = ""; if (pr) { const p = pr.get(g.k); mv = p === undefined ? "nieuw" : p > r ? `<span class="good">▲ ${p - r}</span>` : p < r ? `<span class="bad">▼ ${r - p}</span>` : ""; }
    return `<button type="button" class="rw mzr" data-mz="detail" data-k="${k}" data-i="${g.k}"><span class="rk">${r}</span><span class="mzh${k === "ar" ? " o" : ""}">${art(k, g.k)}</span><span class="mn"><b>${esc(n)}</b>${s || mv ? `<small>${[esc(s), mv].filter(Boolean).join(" · ")}</small>` : ""}</span><span class="rt"><b>${val(g)}</b><small>${val2(g)}</small></span></button>`; }).join("")}</div>` : geen();
}
const bars = l => { const mx = Math.max(1e-9, ...l.map(x => x[1])); return `<div class="bs">${l.map(([n, v, t]) => `<div><span>${esc(n)}</span><b>${esc(t)}</b>${balk(v / mx * 100)}</div>`).join("")}</div>`; };
const meer = n => n > 0 ? `<div class="stk">${knop('data-mz="meer"', `Toon meer (${N(n)})`, "w")}</div>` : "";

/* ---------- grafiek: wordt getekend zodra de breedte gekend is ---------- */
let GR = {};
function grafiek(id, titel, pts, fmt){ GR[id] = {pts, fmt}; const top = pts.reduce((a, p) => p.v > (a ? a.v : 0) ? p : a, null); return `<div class="cd pd"><p class="mzcap" id="cap-${id}" aria-live="polite">${top ? `Meest: ${esc(top.t || top.l)}, ${esc(fmt(top.v))}` : "Nog niets"}</p><div class="mzc" data-mzc="${id}" role="img" aria-label="${esc(titel)}${top ? `. Meest: ${esc(top.t || top.l)}, ${esc(fmt(top.v))}` : ""}"></div></div>`; }
const mooi = m => { const p = 10 ** Math.floor(Math.log10(m || 1)); return [1,2,2.5,5,10].map(x => x * p).find(x => x >= m) || m; };
function tekenGr(el){
  const c = GR[el.dataset.mzc], w = el.clientWidth; if (!c || !w) return; const h = 180, L = 40, B = 24, T0 = 8, mx = mooi(Math.max(1, ...c.pts.map(p => p.v))), n = c.pts.length, bw = (w - L) / n, ev = Math.ceil(n / Math.max(1, Math.floor((w - L) / 52)));
  el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` + [0,.5,1].map(f => { const y = T0 + (h - T0 - B) * (1 - f); return `<line x1="${L}" x2="${w}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${N1(mx * f)}</text>`; }).join("") + c.pts.map((p, i) => { const H = (h - T0 - B) * p.v / mx, x = L + i * bw, b = Math.min(bw - (bw > 5 ? 2 : bw > 2 ? .6 : 0), 34);
    return `<g data-mzp="${i}"><rect class="hit" x="${x}" y="0" width="${bw}" height="${h - B}"/><path d="${barPath(x + (bw - b) / 2, h - B - H, b, H)}"/></g>${i % ev === 0 ? `<text x="${x + bw / 2}" y="${h - 5}" text-anchor="middle">${esc(p.l)}</text>` : ""}`; }).join("") + "</svg>";
}
function wijs(e){ const g = e.target.closest && e.target.closest("[data-mzp]"); if (!g) return; const el = g.closest("[data-mzc]"), c = GR[el.dataset.mzc], p = c && c.pts[+g.dataset.mzp], cap = document.getElementById("cap-" + el.dataset.mzc); if (!p || !cap) return; cap.textContent = `${p.t || p.l}: ${c.fmt(p.v)}`; el.querySelectorAll(".nu").forEach(x => x.classList.remove("nu")); g.classList.add("nu"); }
document.addEventListener("pointermove", wijs); document.addEventListener("click", wijs);
function verloop(rs, a, b){
  const opDag = (b - a) / DAG <= 93, m = new Map(), key = r => opDag ? r.d : r.y * 100 + r.mo; for (const r of rs) m.set(key(r), (m.get(key(r)) || 0) + eenh(r));
  const out = [], d = new Date(a); d.setHours(0, 0, 0, 0); if (!opDag) d.setDate(1); const end = Math.min(b, Math.max(Date.now(), R.length ? R[R.length - 1].ts : 0) + 1);
  while (+d < end && out.length < 2000) { const k = opDag ? d.getFullYear()*1e4 + (d.getMonth() + 1)*100 + d.getDate() : d.getFullYear()*100 + d.getMonth(); out.push({l:opDag ? d.getDate() + " " + MN[d.getMonth()] : (b - a) / DAG > 400 ? MN[d.getMonth()] + " '" + String(d.getFullYear()).slice(2) : MN[d.getMonth()], t:opDag ? dt(d) : MONTHS[d.getMonth()] + " " + d.getFullYear(), v:m.get(k) || 0}); opDag ? d.setDate(d.getDate() + 1) : d.setMonth(d.getMonth() + 1); }
  return out;
}
/* de plaat: je week per uur, binnen is maandag, buiten zondag */
function plaat(inShow){
  const m = Array.from({length:7}, () => Array(24).fill(0)); for (const r of cur) m[r.w][r.h] += eenh(r);
  let mx = 0, pw = 0, ph = 0; m.forEach((x, w) => x.forEach((v, h) => { if (v > mx) { mx = v; pw = w; ph = h; } })); const P = (r, a) => { a = (a - 90) * Math.PI / 180; return (230 + r * Math.cos(a)).toFixed(1) + " " + (230 + r * Math.sin(a)).toFixed(1); };
  let s = ""; m.forEach((x, w) => { const r0 = 72 + w * 18.5, r1 = r0 + 16; x.forEach((v, h) => { const a = h * 15 + .5, b = h * 15 + 14.5, q = mx ? v / mx : 0; s += `<path style="fill:${inShow ? `rgb(255 255 255/${(.08 + q * .92).toFixed(2)})` : `color-mix(in srgb,var(--pr) ${Math.round(q * 100)}%,var(--so))`}" d="M${P(r0, a)}A${r0} ${r0} 0 0 1 ${P(r0, b)}L${P(r1, b)}A${r1} ${r1} 0 0 0 ${P(r1, a)}Z"/>`; }); });
  const t = groep(cur, r => r.a).sort(op)[0]; if (t) { const id = inShow ? "mzl2" : "mzl1"; s += `<clipPath id="${id}"><circle cx="230" cy="230" r="58"/></clipPath><g clip-path="url(#${id})">${cover(D.ar[t.k]).replace('class="cov"', 'x="170" y="170" width="120" height="120"')}</g>`; }
  [[0,230,14],[6,454,235],[12,230,457],[18,6,235]].forEach(([h, x, y]) => s += `<text x="${x}" y="${y}" text-anchor="middle">${h}u</text>`);
  return {svg:`<svg class="mzd" viewBox="-14 -4 488 468" role="img" aria-label="Luistertijd per uur en weekdag">${s}</svg>`, mx, pw, ph};
}

/* ---------- tijdreis ---------- */
let T = {i:0, on:0, sp:1}, els = new Map();
function halt(){ clearTimeout(T.on); T.on = 0; const b = $("#mz-play"); if (b) b.textContent = "Afspelen"; }
function beeldje(){
  const f = FR[T.i], box = $("#mz-race"); if (!f || !box) return; let l;
  if (Z.rm === "cum") { const m = new Map(); for (let i = 0; i <= T.i; i++) for (const a of FR[i].A.values()) { const o = m.get(a.k) || {k:a.k, ms:0, n:0}; o.ms += a.ms; o.n += a.n; m.set(a.k, o); } l = [...m.values()]; } else l = [...f.A.values()];
  l = l.sort(op).slice(0, 10); const mx = Math.max(1, l[0] ? l[0][Z.m] : 0); box.style.setProperty("--sp", (reduceMotion() ? 0 : T.on ? 900 / T.sp : 400) + "ms");
  $("#mz-when").textContent = ucf(f.l); $("#mz-wsub").textContent = l.length ? (Z.rm === "cum" ? "Totaal tot en met deze maand" : "Alleen deze maand") : "In deze maand luisterde je niets"; const sc = $("#mz-scrub"); sc.value = T.i; sc.setAttribute("aria-valuetext", f.l);
  const keep = new Set(l.map(g => g.k)); for (const [k, e] of els) if (!keep.has(k)) { e.style.opacity = 0; e.style.transform = "translateY(540px)"; els.delete(k); setTimeout(() => e.remove(), 700); }
  l.forEach((g, i) => { let e = els.get(g.k); if (!e) { e = document.createElement("button"); e.type = "button"; e.className = "mzb"; Object.assign(e.dataset, {mz:"detail", k:"ar", i:g.k}); e.innerHTML = `<span class="mzh o">${art("ar", g.k)}</span><span class="tk2"><i style="width:0;background:hsl(${hue(D.ar[g.k])} 42% 36%)"></i><span><b>${esc(D.ar[g.k])}</b><em></em></span></span>`; e.style.transform = "translateY(540px)"; e.style.opacity = 0; box.append(e); els.set(g.k, e); void e.offsetWidth; }
    e.style.transform = `translateY(${i * 52}px)`; e.style.opacity = 1; e.querySelector("i").style.width = Math.max(1, g[Z.m] / mx * 100) + "%"; e.querySelector("em").textContent = val(g); });
}
function stap(){ if (UI.view !== "muziek" || Z.v !== "reis" || $("#modal .scrim") || T.i >= FR.length - 1) return halt(); T.i++; T.on = setTimeout(stap, 900 / T.sp); beeldje(); }
function speel(){ if (T.on) return halt(); if (T.i >= FR.length - 1) T.i = 0; T.on = setTimeout(stap, 500); $("#mz-play").textContent = "Pauze"; beeldje(); }

/* ---------- schermen ---------- */
const genres = () => { const m = new Map(); for (const g of groep(cur, r => r.a)) for (const x of D.gen[D.ar[g.k]] || []) { const o = m.get(x) || {k:x, ms:0, n:0}; o.ms += g.ms; o.n += g.n; m.set(x, o); } return [...m.values()].sort(op); };
const vgl = (a, b) => rg[2] === null || !b ? "" : `, ${a >= b ? "+" : "−"}${N(Math.abs(a - b) / b * 100)}%`;
const V = {
  over(){
    if (!cur.length) return geen(); const top = k => groep(cur, r => r[KF[k]]).sort(op), A = top("ar"), a = A[0], t = totaal(cur), p = totaal(prev), ge = genres().slice(0, 8), pd = totaal(pods).ms;
    const nw = [...first.ar.values()].filter(t => t >= rg[0] && t < rg[1]).length, dagen = new Set(cur.map(r => r.d)).size;
    const pm = new Map(); for (const g of groep(cur, r => (r.y * 100 + r.mo) + "|" + r.a)) { const [k, ai] = g.k.split("|"), o = pm.get(k); if (!o || g[Z.m] > o[Z.m]) pm.set(k, {...g, a:+ai}); }
    const mnd = [...pm].sort((x, y) => y[0] - x[0]).slice(0, 12), alles = (k, l) => l > 5 ? knop(`data-mz="top" data-k="${k}"`, "Alles", "lnk") : "";
    const L = (k, titel) => { const l = top(k); return sectie(titel, lijst(k, l.slice(0, 5)), alles(k, l.length)); };
    return `<div class="two"><div><section class="hero mzhero" style="--h:${hue(D.ar[a.k])}"><div class="hi"><div class="mzt"><span class="mzh o">${art("ar", a.k)}</span><div><p class="lb">Nummer 1 van ${esc(pnaam())}</p><p class="say">${esc(D.ar[a.k])}</p><p class="lb">${val(a)}</p></div></div>
      <div class="fact"><div><b>${N(t.ms / 6e4)}</b><span>minuten${vgl(t.ms, p.ms)}</span></div><div><b>${N(t.n)}</b><span>streams${vgl(t.n, p.n)}</span></div><div><b>${N(new Set(cur.map(r => r.t)).size)}</b><span>nummers</span></div><div><b>${N(A.length)}</b><span>artiesten, op ${tel(dagen, "dag", "dagen")}</span></div></div><div class="bb">${knop('data-mz="show"', "Bekijk je show", "p")}${knop('data-mz="sec" data-v="reis"', "Tijdreis", "p2")}</div></div></section>
      ${sectie("Luistertijd", grafiek("c1", "Luistertijd in " + eenheid(), verloop(cur, rg[0], rg[1]), mf))}${L("ar", "Artiesten")}</div><div>${L("tr", "Nummers")}${L("al", "Albums")}
      ${ge.length ? sectie("Genres", `<div class="cd pd">${bars(ge.map(g => [g.k, g[Z.m], val(g)]))}</div><p class="nt">Een artiest kan in meerdere genres meetellen.</p>`) : ""}
      ${mnd.length > 1 ? sectie("Artiest van de maand", `<div class="mzm">${mnd.map(([k, g]) => `<button type="button" data-mz="detail" data-k="ar" data-i="${g.a}"><span class="mzh">${art("ar", g.a)}</span><b>${esc(D.ar[g.a])}</b><small>${MN[k % 100]} ${Math.floor(k / 100)}</small></button>`).join("")}</div>`) : ""}
      <p class="nt">${nw ? tel(nw, "artiest", "artiesten") + " hoorde je voor het eerst." : ""}${pd ? ` Daarnaast luisterde je ${dur(pd)} naar podcasts en luisterboeken; die tellen niet mee bij muziek.` : ""}</p></div></div>`;
  },
  top(){ return `<div class="top">${keuze('data-mz="soort" data-k', [["tr","Nummers"],["ar","Artiesten"],["al","Albums"],["po","Podcasts"]], Z.k, "Soort")}</div><div class="sr"><label class="fi">${ico("zoek", 18)}<input id="mz-q" type="search" value="${esc(Z.q)}" placeholder="Titel of artiest" aria-label="Zoeken"></label></div><div id="mz-lijst">${deel.top()}</div>`; },
  reis(){ return FR.length ? `<div class="nar"><div class="cd pd mzreis"><div class="ht"><p class="big2"><b id="mz-when"></b></p>${knop('data-mz="snel" id="mz-snel" aria-label="Snelheid"', T.sp + "×", "sm")}</div><p class="muted small" id="mz-wsub"></p><div id="mz-race"></div><input type="range" id="mz-scrub" min="0" max="${FR.length - 1}" value="0" aria-label="Maand in je geschiedenis"><div class="bb">${knop('data-mz="speel" id="mz-play"', "Afspelen", "p")}</div></div><div style="margin-top:14px">${keuze('data-mz="rm" data-k', [["cum","Opgeteld"],["mnd","Per maand"]], Z.rm, "Tellen")}</div></div>` : geen(); },
  ritme(){
    if (!cur.length) return geen(); const H = Array(24).fill(0), W = Array(7).fill(0), M = Array(12).fill(0); let sh = 0, sk = 0, of = 0, ex = 0; for (const r of cur) { const u = eenh(r); H[r.h] += u; W[r.w] += u; M[r.mo] += u; if (r.s === 0) { ex++; if (r.f & 2) sh++; if (r.f & 1) sk++; if (r.f & 4) of++; } }
    const pf = groep(cur, r => r.p).sort(op), pc = x => N1(x / ex * 100) + "%", pl = plaat();
    return `<div class="two"><div><section class="cd pd mzp"><p><b>${ucf(DN[pl.pw])} rond ${pl.ph} uur is jouw moment</b></p>${pl.svg}<p class="nt" style="margin:0">De binnenste ring is maandag, de buitenste zondag.</p></section>${sectie("Per uur", grafiek("c1", "Per uur van de dag", H.map((v, i) => ({l:i + "u", t:i + " tot " + (i + 1) + " uur", v})), mf))}</div><div>${sectie("Per weekdag", grafiek("c2", "Per weekdag", W.map((v, i) => ({l:DN[i].slice(0, 2), t:DN[i], v})), mf))}${sectie("Per maand van het jaar", grafiek("c3", "Per maand van het jaar", M.map((v, i) => ({l:MN[i], t:MONTHS[i], v})), mf))}
      ${ex ? sectie("Hoe je luistert", `<div class="cd pd">${[["overgeslagen", sk], ["in shuffle", sh], ["offline", of]].map(x => `<div class="mzf"><span>${ucf(x[0])}</span><b>${pc(x[1])}</b></div>`).join("")}</div>`) : ""}${sectie("Toestellen", `<div class="cd pd">${bars(pf.map(g => [D.pf[g.k], g[Z.m], val(g)]))}</div>`)}</div></div>`;
  },
  records(){
    if (!cur.length) return geen(); const d = groep(cur, r => r.d).sort((a, b) => b.ms - a.ms), kd = k => new Date(Math.floor(k / 1e4), Math.floor(k / 100) % 100 - 1, k % 100), dagen = [...new Set(cur.filter(r => r.ms >= MIN).map(r => r.d))].sort((a, b) => a - b);
    let st = 0, best = 0, be = 0, pd = 0; for (const k of dagen) { const t = kd(k); st = pd && Math.round((t - pd) / DAG) === 1 ? st + 1 : 1; if (st > best) { best = st; be = t; } pd = t; }
    const rep = f => groep(cur.filter(r => r.ms >= MIN), r => r.d + "|" + f(r)).sort((a, b) => b.n - a.n)[0], r1 = rep(r => r.t), r2 = rep(r => r.a);
    let sm = 0, ss = 0, sl = 0, bs = 0, bt = 0; for (const r of cur) { const b = r.ts - r.ms; if (b - sl > 12e5) { sm = 0; ss = b; } sm += r.ms; sl = r.ts; if (sm > bs) { bs = sm; bt = ss; } }
    const mo = new Map(); for (const r of cur) if (r.ms >= MIN) (mo.get(r.a) || mo.set(r.a, new Set()).get(r.a)).add(r.y * 12 + r.mo); const ly = [...mo].sort((a, b) => b[1].size - a[1].size)[0];
    const k = (t, s, v) => `<div class="rw nx"><span class="mn"><b class="wrp">${esc(t)}</b><small>${esc(s)}</small></span><span class="rt"><b>${esc(v)}</b></span></div>`, out = [k("Drukste dag", dt(kd(d[0].k)), dur(d[0].ms)), k("Langste luistersessie", `vanaf ${dt(bt)} om ${tm(bt)}, pauzes korter dan 20 min`, dur(bs))];
    if (best) out.push(k("Langste reeks op rij", "tot en met " + dt(be), inTotaal(best, "dag", "dagen")));
    if (r1) { const [a, b] = r1.k.split("|"); out.push(k(D.tr[b].n, `${D.ar[D.tr[b].a]}, op ${dt(kd(+a))}`, r1.n + " keer")); } if (r2) { const [a, b] = r2.k.split("|"); out.push(k(D.ar[b], "op " + dt(kd(+a)), str(r2.n))); } if (ly) out.push(k(D.ar[ly[0]], "trouwste artiest, in de meeste maanden gedraaid", inTotaal(ly[1].size, "maand", "maanden")));
    let c = 0; const ms = []; for (const r of R) if (!r.k && r.ms >= MIN) { c++; if ([1,100,1e3,5e3].includes(c) || c % 1e4 === 0) ms.push([c, r]); }
    return `<div class="two"><div>${sectie("Records", `<div class="cd">${out.join("")}</div>`)}</div><div>${sectie("Mijlpalen sinds je eerste stream", `<div class="cd">${ms.reverse().map(([c, r]) => `<button type="button" class="rw" data-mz="detail" data-k="tr" data-i="${r.t}"><span class="mn"><b>${esc(D.tr[r.t].n)}</b><small>${esc(D.ar[r.a])}, ${dt(r.ts)}</small></span><span class="rt"><b>${N(c)}e</b></span></button>`).join("")}</div>`)}</div></div>`;
  },
  analyse(){
    const a = Z.an, uren = Array.from({length:24}, (_, i) => [i, i + " uur"]), sel = (t, k, l) => `<label class="fl"><span>${t}</span><select data-mza="${k}">${l.map(x => `<option value="${x[0]}" ${String(x[0]) === String(a[k]) ? "selected" : ""}>${x[1]}</option>`).join("")}</select></label>`;
    return `<div class="chs">${PRE.map((p, i) => `<button type="button" class="ch" data-mz="pre" data-i="${i}">${p[0]}</button>`).join("")}</div><div class="two"><div class="fs"><div class="g2">${sel("Groepeer op", "g", Object.entries(G).map(([k, x]) => [k, x[0]]))}${sel("Meet", "m", Object.entries(ME).map(([k, x]) => [k, x[0]]))}</div>
      <details class="fold" style="margin-top:0" ${a.q || a.wd !== "" || +a.h1 || +a.h2 !== 23 || a.sh || +a.min > 1 || a.sort !== "auto" ? "open" : ""}><summary>Filters</summary>${veld("Titel, artiest of album bevat", 'data-mza="q" id="mz-aq"', a.q)}<div class="g2">${sel("Dagen", "wd", [["","Alle dagen"],["w","Weekdagen"],["e","Weekend"], ...DN.map((d, i) => [i, d])])}${sel("Shuffle", "sh", [["","Aan of uit"],["1","Aan"],["0","Uit"]])}${sel("Van", "h1", uren)}${sel("Tot en met", "h2", uren)}${veld("Minstens keer gestart", 'data-mza="min" id="mz-amin" inputmode="numeric"', a.min)}${sel("Volgorde", "sort", [["auto","Automatisch"],["hoog","Hoog naar laag"],["laag","Laag naar hoog"]])}</div></details></div><div id="mz-lijst">${deel.analyse()}</div></div>`;
  },
  log(){ return `<div class="sr"><label class="fi">${ico("zoek", 18)}<input id="mz-lq" type="search" value="${esc(Z.lq)}" placeholder="Titel of artiest" aria-label="Zoeken"></label></div><div id="mz-lijst">${deel.log()}</div>`; }
};
/* het deel dat bij typen alleen ververst */
const deel = {
  top(){ const po = Z.k === "po", k = po ? "ar" : Z.k, all = groep(po ? pods : cur, r => r[KF[k]]).sort(op), pr = !po && rg[2] !== null && prev.length ? new Map(groep(prev, r => r[KF[k]]).sort(op).map((g, i) => [g.k, i + 1])) : null; all.forEach((g, i) => g.r = i + 1); const q = Z.q.trim().toLowerCase(), f = q ? all.filter(g => naam(k, g.k).join(" ").toLowerCase().includes(q)) : all; return f.length ? lijst(k, f.slice(0, Z.lim), pr) + meer(f.length - Z.lim) : geen(q ? "Niets gevonden." : po ? "Geen podcasts in deze periode." : undefined); },
  log(){ const all = [...cur, ...pods].sort((a, b) => b.ts - a.ts), q = Z.lq.trim().toLowerCase(), f = q ? all.filter(r => (D.tr[r.t].n + " " + D.ar[r.a]).toLowerCase().includes(q)) : all; if (!f.length) return geen(q ? "Niets gevonden." : undefined); const dg = []; f.slice(0, Z.lim * 2).forEach(r => { const l = dg[dg.length - 1]; l && l[0].d === r.d ? l.push(r) : dg.push([r]); });
    return `<p class="nt">${N(f.length)} keer gestart</p>` + dg.map(l => sectie(`${ucf(DN[l[0].w])} ${dt(l[0].ts)}`, `<div class="cd">${l.map(r => `<button type="button" class="rw" data-mz="detail" data-k="${r.k ? "ar" : "tr"}" data-i="${r.k ? r.a : r.t}"><span class="wh">${tm(r.ts)}</span><span class="mn"><b>${esc(D.tr[r.t].n)}</b><small>${esc(D.ar[r.a])}${r.f & 1 ? " · overgeslagen" : ""}</small></span><span class="rt">${Math.floor(r.ms / 6e4)}:${pad(Math.floor(r.ms / 1e3) % 60)}</span></button>`).join("")}</div>`)).join("") + meer(f.length - Z.lim * 2); },
  analyse(){ const r = reken(), a = Z.an, g = G[a.g], m = ME[a.m]; return r.l.length ? sectie(`${m[0]} per ${g[0].toLowerCase()}`, (r.tijd && r.l.length > 1 ? grafiek("c1", m[0], r.l.map(x => ({l:x.l.replace("week van ", "").replace(/ 20(\d\d)$/, " '$1").replace(/\/20\d\d$/, ""), t:x.l, v:x.v})), m[2]) + '<div style="height:12px"></div>' : "") + `<div class="cd pd">${bars((r.tijd ? r.l.slice().reverse() : r.l).slice(0, Z.lim).map(x => [x.l, x.v, m[2](x.v)]))}</div>${meer(r.l.length - Z.lim)}<p class="nt">${N(r.l.length)} groepen uit ${N(r.tot)} keer gestart.</p>`, knop('data-mz="acsv"', "CSV", "lnk")) : geen("Niets gevonden. Maak de filters ruimer."); }
};
const wk = r => { const d = new Date(r.ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - r.w); return iso(d); };
const G = {nummer:["Nummer", r => r.t, k => D.tr[k].n + ", " + D.ar[D.tr[k].a]], artiest:["Artiest", r => r.a, k => D.ar[k]], album:["Album", r => r.l, k => D.al[k].n + ", " + D.ar[D.al[k].a]], jaar:["Jaar", r => r.y, k => "" + k, 1], maand:["Maand", r => r.y * 100 + r.mo, k => MN[k % 100] + " " + Math.floor(k / 100), 1], week:["Week", wk, k => "week van " + fmtDate(k), 1], dag:["Dag", r => r.d, k => `${pad(k % 100)}/${pad(Math.floor(k / 100) % 100)}/${Math.floor(k / 1e4)}`, 1], weekdag:["Weekdag", r => r.w, k => DN[k], 1], uur:["Uur van de dag", r => r.h, k => k + " uur", 1], toestel:["Toestel", r => r.p, k => D.pf[k]], land:["Land", r => r.c, k => D.cc[k]], shuffle:["Shuffle", r => r.f & 2 ? 1 : 0, k => k ? "Aan" : "Uit"]};
const ME = {min:["Minuten", g => g.ms / 6e4, v => N(v) + " min"], streams:["Streams vanaf 30 s", g => g.n, N], starts:["Keer gestart", g => g.all, N], skip:["Percentage overgeslagen", g => g.sk / g.all * 100, v => N1(v) + "%"], gem:["Gemiddeld beluisterd", g => g.ms / g.all / 1e3, v => N(v) + " s"], unr:["Verschillende nummers", g => g.T.size, N], una:["Verschillende artiesten", g => g.A.size, N], nieuw:["Nieuwe artiesten", g => g.nw, N]};
const PRE = [["Minuten per maand", {g:"maand", m:"min"}], ["Wat ik 's nachts draai", {g:"artiest", m:"min", h1:0, h2:5}], ["Vaakst overgeslagen", {g:"nummer", m:"skip", min:10}], ["Ontdekkingen per maand", {g:"maand", m:"nieuw"}], ["Weekendartiesten", {g:"artiest", m:"streams", wd:"e"}], ["Variatie per jaar", {g:"jaar", m:"unr"}]];
function reken(){
  const a = Z.an, g = G[a.g] || G.maand, m = ME[a.m] || ME.min, q = a.q.trim().toLowerCase(), map = new Map(), h1 = +a.h1, h2 = +a.h2; let tot = 0;
  for (const r of cur) { if (a.wd !== "" && (a.wd === "w" ? r.w > 4 : a.wd === "e" ? r.w < 5 : r.w != a.wd)) continue; if (h1 <= h2 ? r.h < h1 || r.h > h2 : r.h < h1 && r.h > h2) continue; if (a.sh !== "" && !!(r.f & 2) !== (a.sh === "1")) continue;
    if (q && !(D.tr[r.t].n + " " + D.ar[r.a] + " " + (r.l < 0 ? "" : D.al[r.l].n)).toLowerCase().includes(q)) continue; const k = g[1](r); if (k === -1) continue; tot++;
    let o = map.get(k); if (!o) map.set(k, o = {k, ms:0, n:0, all:0, sk:0, nw:0, T:new Set(), A:new Set()}); o.ms += r.ms; o.all++; if (r.ms >= MIN) o.n++; if (r.f & 1) o.sk++; o.T.add(r.t); o.A.add(r.a); if (first.ar.get(r.a) === r.ts && r.ms >= MIN) o.nw++; }
  const l = [...map.values()].filter(o => o.all >= (+a.min || 1)).map(o => ({k:o.k, l:g[2](o.k), v:m[1](o)})), tijd = !!g[3] && a.sort === "auto"; l.sort(tijd ? (x, y) => x.k < y.k ? -1 : 1 : a.sort === "laag" ? (x, y) => x.v - y.v : (x, y) => y.v - x.v);
  return {l, tot, tijd};
}
function detail(k, i){
  const f = KF[k], rs = R.filter(r => r[f] === i); if (!rs.length) return; halt(); const t = totaal(rs), [n, s] = naam(k, i), rk = groep(R.filter(r => r.k === rs[0].k), r => r[f]).sort(op).findIndex(g => g.k === i) + 1, ex = rs.filter(r => r.s === 0), u = (D.tr[i] || {}).u;
  openModal(`${bladKop(esc(n))}<div class="mzt"><span class="mzh gr${k === "ar" ? " o" : ""}">${art(k, i)}</span><div>${s ? `<p><b>${esc(s)}</b></p>` : ""}<p class="muted">Nummer ${N(rk)} aller tijden</p>${k === "tr" && /^spotify:track:\w+$/.test(u || "") ? `<a class="lk" href="https://open.spotify.com/track/${u.split(":")[2]}" target="_blank" rel="noopener">Open in Spotify</a>` : ""}</div></div>
    <div class="cd pd" style="margin-top:14px">${[["In totaal", dur(t.ms)], ["Streams", N(t.n)], ...(ex.length ? [["Overgeslagen", N1(ex.filter(r => r.f & 1).length / ex.length * 100) + "%"]] : []), ["Eerst gehoord", dt(rs[0].ts)], ["Laatst gehoord", dt(rs[rs.length - 1].ts)]].map(x => `<div class="mzf"><span>${x[0]}</span><b>${x[1]}</b></div>`).join("")}</div>
    ${sectie("Verloop", grafiek("cd", "Verloop", verloop(rs, rs[0].ts, R[R.length - 1].ts + 1), mf))}${k === "tr" ? "" : sectie("Meest gedraaid", lijst("tr", groep(rs, r => r.t).sort(op).slice(0, 10)))}`, sh => sh.querySelectorAll("[data-mzc]").forEach(tekenGr));
}

/* ---------- show ---------- */
let SH = [], si = 0;
function show(){
  kies(); if (!cur.length) return; halt(); const t = totaal(cur), a = groep(cur, r => r.a).sort(op), n = groep(cur, r => r.t).sort(op), d = groep(cur, r => r.d).sort((x, y) => y.ms - x.ms)[0], pl = plaat(true), h = hue(D.ar[a[0].k]), n1 = D.tr[n[0].k];
  const vijf = (l, k) => `<ol>${l.slice(0, 5).map((g, i) => `<li>${i + 1}. ${esc(naam(k, g.k)[0])}</li>`).join("")}</ol>`, dd = new Date(Math.floor(d.k / 1e4), Math.floor(d.k / 100) % 100 - 1, d.k % 100);
  SH = [[158, `<p>In ${Z.p === "all" ? "al die tijd" : esc(pnaam())} luisterde je</p><strong>${N(t.ms / 6e4)}</strong><p>minuten muziek, of ${N1(t.ms / DAG)} dagen non-stop</p>`], [h, `<span class="mzh o">${art("ar", a[0].k)}</span><strong>${esc(D.ar[a[0].k])}</strong><p>stond op 1, met ${val(a[0])}</p>`], [(h + 90) % 360, `<p>Dit nummer kreeg je niet uit je hoofd</p><span class="mzh">${art("tr", n[0].k)}</span><strong class="kl">${esc(n1.n)}</strong><p>${esc(D.ar[n1.a])}, ${str(n[0].n)}</p>`], [262, `${pl.svg}<p>${ucf(DN[pl.pw])} rond ${pl.ph} uur is jouw moment</p>`], [24, `<p>Je drukste dag was ${dt(dd)}</p><strong>${dur(d.ms)}</strong><p>op één dag</p>`], [h, `<div class="mz2"><div><p>Artiesten</p>${vijf(a, "ar")}</div><div><p>Nummers</p>${vijf(n, "tr")}</div></div>`]];
  let el = $("#mzshow"); if (!el) { el = document.createElement("dialog"); el.id = "mzshow"; el.setAttribute("aria-label", "Jouw show"); el.innerHTML = `<div class="pg"></div><div class="sl" aria-live="polite"></div><div class="bb"></div>`; document.body.append(el); el.addEventListener("animationend", e => { if (e.target.parentNode.classList.contains("pg") && si < SH.length - 1) blader(1); }); }
  si = 0; el.classList.remove("stil"); el.querySelector(".bb").innerHTML = [["-1","Vorige"],["p","Pauze"],["1","Volgende"],["x","Sluiten"]].map(([k, l]) => knop(`data-mz="show${k}"`, l)).join(""); el.showModal(); dia();
}
function dia(){ const el = $("#mzshow"); el.style.setProperty("--h", SH[si][0]); el.querySelector(".pg").innerHTML = SH.map((_, i) => `<i class="${i < si ? "d" : i === si ? "c" : ""}"></i>`).join(""); el.querySelector(".sl").innerHTML = SH[si][1]; }
function blader(k){ if (si + k >= SH.length) return $("#mzshow").close(); si = Math.max(0, si + k); dia(); }

/* ---------- pagina en instellingen ---------- */
let memo = {k:"", h:""};
const kopje = body => kop("Muziek", demo ? "Voorbeelddata, niet van jou" : spo && spo.lastOk ? "Bijgewerkt " + tijd(spo.lastOk) : "", icoKnop('data-inst="muziek"', "regel", "Muziek instellen"), ['data-nav="overzicht"', "Vandaag"]) + body;
const tijd = ms => dag(iso(new Date(ms))) + " om " + tm(ms);
function view(){
  if (!klaar && !demo) { if (fout) return kopje(`<div class="cd em"><p>${esc(fout)}</p>${knop('data-mz="opnieuw"', "Probeer opnieuw", "p")}</div>`); laad(); return kopje('<div aria-busy="true" aria-label="Laden"><div class="skel" style="height:260px;margin-bottom:16px"></div><div class="skel" style="height:180px"></div></div>'); }
  if (!R.length) return kopje(`<div class="nar"><section class="hero"><div class="hi"><p class="say" style="margin-top:0">Wat draai jij eigenlijk?</p><p class="lb">Zet je Spotify-geschiedenis in Life OS en zie je topnummers, artiesten, ritme en records van al je jaren.</p><div class="bb">${knop('data-inst="muziek"', "Instellen", "p")}${knop('data-mz="demo"', "Bekijk een voorbeeld", "p2")}</div></div></section></div>`);
  const key = JSON.stringify([ver, Z, demo, todayISO(), spo && [spo.lastOk, spo.error, dagenOver()]]); if (memo.k === key) return memo.h;
  kies(); GR = {}; if (Z.v !== "reis") halt();
  const js = [...new Set(R.map(r => r.y))].sort((a, b) => b - a), ps = [["28","4 weken"],["182","6 maanden"],["365","12 maanden"],["all","Alles"], ...js.map(y => ["y" + y, y]), ["c","Zelf kiezen"]], waarsch = !demo && gekoppeld() && (spo.error === "verlopen" || dagenOver() <= 14);
  const h = kopje(`${demo ? `<div class="cd bk-st mzw"><span class="mn"><b>Dit is verzonnen voorbeelddata</b></span>${knop('data-mz="demouit"', "Stoppen", "sm")}</div>` : ""}${waarsch ? `<div class="cd bk-st mzw"><span class="mn"><b>${spo.error === "verlopen" || dagenOver() < 0 ? "Je Spotify-koppeling is verlopen" : `Je Spotify-koppeling verloopt over ${inTotaal(dagenOver(), "dag", "dagen")}`}</b></span>${knop('data-inst="muziek"', "Vernieuwen", "p sm")}</div>` : ""}
    <div class="chs mzs" role="group" aria-label="Onderdelen">${SEC.map(([k, t]) => `<button type="button" class="ch" data-mz="sec" data-v="${k}" aria-pressed="${Z.v === k}">${t}</button>`).join("")}</div>
    <div class="mzk">${Z.v === "reis" ? "" : `<select data-mzper aria-label="Periode">${ps.map(([k, t]) => `<option value="${k}" ${Z.p === k ? "selected" : ""}>${t}</option>`).join("")}</select>`}${Z.v === "analyse" || Z.v === "log" ? "" : keuze('data-mz="meet" data-k', [["ms","Minuten"],["n","Streams"]], Z.m, "Meten in")}</div>${Z.p === "c" && Z.v !== "reis" ? `<div class="g2 mzdt">${veld("Van", 'type="date" data-mzd="d1"', Z.d1)}${veld("Tot en met", 'type="date" data-mzd="d2"', Z.d2)}</div>` : ""}<div class="mzv">${V[Z.v]()}</div>`);
  memo = {k:key, h}; return h;
}
/* na elke tekenbeurt: grafieken en tijdreis invullen */
function na(){
  if (UI.view !== "muziek") return halt(); document.querySelectorAll("#main [data-mzc]").forEach(tekenGr);
  const c = $(".mzs [aria-pressed=true]"); if (c) { const b = c.parentNode; b.scrollLeft = c.offsetLeft - b.offsetLeft - 18; }
  if ($("#mz-race") && !$("#mz-race").children.length) { els.clear(); beeldje(); if (T.on) $("#mz-play").textContent = "Pauze"; }
}
function inst(){
  if (!klaar && !demo && !laden && !fout) setTimeout(laad);
  if (!klaar && !demo) return fout ? `<div class="cd em"><p>${esc(fout)}</p>${knop('data-mz="opnieuw"', "Probeer opnieuw", "p")}</div>` : '<div class="skel" style="height:200px" aria-busy="true" aria-label="Laden"></div>';
  const g = gekoppeld(), slecht = g && (spo.error === "verlopen" || dagenOver() < 0), ex = demo ? 0 : D.s.filter(s => s !== 3).length, lv = demo ? 0 : D.s.length - ex;
  return `<p class="bk-msg" id="mz-msg" role="status">${esc(bezig)}</p>
  ${sectie("Je volledige geschiedenis", `<div class="cd pd"><p><b>${ex ? N(ex) + " rijen uit je export" : "Nog geen export geladen"}</b></p><p class="nt" style="margin-top:4px">${ex && hist && hist.cur ? `Geladen op ${dt(hist.cur.at)}. Een nieuwere export kan er gewoon bij, dubbels tellen niet mee.` : "Kies de zip die je van Spotify krijgt. Uitpakken hoeft niet."}</p><div class="bb"><label class="b p" style="cursor:pointer">${ex ? "Export bijladen" : "Export laden"}<input type="file" data-mzfile accept=".zip,.json,application/zip,application/json" multiple hidden></label></div>
    <details><summary>Zo vraag je je export aan</summary><ol class="mzo"><li>Open <a class="lk" href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener">spotify.com/account/privacy</a> en log in.</li><li>Vink <b>Uitgebreide streaminggeschiedenis</b> aan en vraag de gegevens aan.</li><li>Bevestig via de mail van Spotify en wacht op de downloadlink.</li><li>Kies de zip hier.</li></ol></details></div>`)}
  ${sectie("Spotify koppelen", `<div class="cd pd"><p><b>${slecht ? "De koppeling is verlopen" : g ? "Spotify is gekoppeld" : "Nog niet gekoppeld"}</b></p><p class="nt" style="margin-top:4px">${g ? `${spo.lastOk ? "Laatst bijgewerkt " + tijd(spo.lastOk) + ". " : ""}${lv ? N(lv) + " nummers opgehaald. " : ""}${slecht ? "Koppel opnieuw." : `Geldig tot ${dt(eind())}.`}` : "Dan komen je nieuwste nummers vanzelf binnen. Daar heb je Spotify Premium voor nodig."}</p>
    ${g && !slecht ? `<div class="bb">${knop('data-mz="sync"', "Nu bijwerken", "sm")}${knop('data-mz="hoezen"', "Hoezen ophalen", "sm")}${knop('data-mz="koppel"', "Opnieuw koppelen", "sm")}</div>` : ""}
    <details ${g ? "" : "open"}><summary>${g ? "Gegevens van de koppeling" : "Zo koppel je"}</summary><ol class="mzo"><li>Open <a class="lk" href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a>, kies <b>Create app</b> en vink <b>Web API</b> aan.</li><li>Zet dit adres bij <b>Redirect URIs</b>:<br><button type="button" class="lk" data-mz="kopieer">${esc(TERUG)}</button></li><li>Kopieer de <b>Client ID</b> en plak hem hieronder. De Client Secret heb je niet nodig.</li></ol><div class="wo" style="padding:0;margin-top:8px">${veld("Client ID", 'id="mz-cid" autocapitalize="off" spellcheck="false"', (spo || {}).cid || "")}</div>${knop('data-mz="koppel"', g ? "Opnieuw koppelen" : "Koppel Spotify", g ? "w" : "p w")}</details></div>
    <p class="nt">Spotify geeft enkel je laatste 50 nummers, zonder podcasts en zonder echte luisterduur. Die nummers tellen als volledig beluisterd tot je een nieuwe export laadt. Na 180 dagen vraagt Spotify opnieuw je toestemming.${isIOS() && isStandalone() ? " Tip: koppel liefst op je computer, in de browser waar je in Life OS bent aangemeld." : ""}</p>`)}
  ${!demo && D.ts.length || gekoppeld() ? sectie("Bewaren", `<div class="cd">${naar('data-mz="backup"', "doos", "Back-up van je muziek", "apart van de gewone back-up")}${naar('data-mz="csv"', "doos", "Alles als CSV", "voor Excel")}${hist && hist.prev ? naar('data-mz="vorige"', "doos", "Vorige export terugzetten", "zoals voor je laatste keer laden") : ""}${naar('data-mz="wis"', "wis", "Muziek wissen", "je andere gegevens blijven staan")}</div>`) : ""}
  <p class="nt">${backend === "cloud" ? "Je luistergeschiedenis staat in je eigen Firebase, zoals de rest van Life OS, en is dus op al je toestellen dezelfde." : "Je luistergeschiedenis staat alleen op dit toestel."} IP-adressen uit de export worden niet bewaard.</p>`;
}
/* rijtje op Vandaag */
function vandaag(){ const k = lees("kort"), ok = k && k.wie === wie() && Date.now() - k.at < 7 * DAG && k.ms; return naar('data-nav="muziek"', "muziek", "Muziek", ok ? `laatste 7 dagen, meest ${esc(k.top)}` : "je luisterstatistieken", ok ? `<b>${dur(k.ms)}</b>` : ""); }

/* ---------- bediening ---------- */
const ververs = () => { zet("ui", Z); render(); };
const acties = {
  sec(d){ Z.v = d.v; Z.lim = 30; halt(); ververs(); window.scrollTo(0, 0); }, top(d){ Z.v = "top"; Z.k = d.k; Z.lim = 30; ververs(); window.scrollTo(0, 0); }, soort(d){ Z.k = d.k; Z.lim = 30; ververs(); }, meet(d){ Z.m = d.k; ververs(); }, rm(d){ Z.rm = d.k; halt(); ververs(); },
  meer(){ Z.lim += 50; ververs(); }, detail(d){ detail(d.k, +d.i); }, pre(d){ Z.an = {...AN0(), ...PRE[+d.i][1]}; Z.lim = 30; ververs(); }, speel, snel(d, b){ T.sp = T.sp === 1 ? 2 : T.sp === 2 ? 4 : 1; b.textContent = T.sp + "×"; },
  show, "show-1"(){ blader(-1); }, show1(){ blader(1); }, showx(){ $("#mzshow").close(); }, showp(d, b){ b.textContent = $("#mzshow").classList.toggle("stil") ? "Verder" : "Pauze"; },
  demo(){ maakDemo(); Z.v = "over"; Z.p = "365"; render(); window.scrollTo(0, 0); }, demouit(){ stopDemo(); render(); }, opnieuw(){ fout = ""; laad(true); render(); }, koppel, sync(){ sync(true); }, hoezen(){ if (!bezig) hoezen(); },
  async kopieer(){ try { await navigator.clipboard.writeText(TERUG); toast("Adres gekopieerd"); } catch(e) { toast("Kopiëren lukte niet. Selecteer het adres zelf."); } },
  acsv(){ kies(); saveFile("LifeOS-muziekanalyse.csv", csvTekst([[G[Z.an.g][0], ME[Z.an.m][0]], ...reken().l.map(x => [x.l, x.v])])); },
  backup(){ saveFile("LifeOS-muziek-" + todayISO() + ".json", JSON.stringify({...D, s:D.s.map(s => s === 3 ? 2 : s)})); },
  csv(){ saveFile("LifeOS-luistergeschiedenis.csv", csvTekst([["Datum","Tijd","Titel","Artiest","Album","Seconden","Toestel","Land","Overgeslagen","Shuffle","Soort"], ...R.map(r => [G.dag[2](r.d), tm(r.ts), D.tr[r.t].n, D.ar[r.a], r.l < 0 ? "" : D.al[r.l].n, Math.round(r.ms / 1e3), D.pf[r.p], D.cc[r.c], r.f & 1 ? "ja" : "nee", r.f & 2 ? "ja" : "nee", r.k ? "podcast" : "muziek"])])); },
  vorige(){ confirmBox("De vorige export terugzetten? Wat je laatst laadde, blijft bewaard als vorige versie.", "Terugzetten", vorige); },
  wis(){ confirmBox("Al je muziekgegevens en de Spotify-koppeling wissen, op al je toestellen? Je taken, geld, kot en stage blijven staan.", "Wissen", wisAlles); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-mz]"); if (b && acties[b.dataset.mz]) acties[b.dataset.mz](b.dataset, b); });
let zoekT; const deelVers = () => { clearTimeout(zoekT); zoekT = setTimeout(() => { zet("ui", Z); const el = $("#mz-lijst"); if (!el || !deel[Z.v]) return; el.innerHTML = deel[Z.v](); el.querySelectorAll("[data-mzc]").forEach(tekenGr); }, 180); };
document.addEventListener("input", e => { const t = e.target; if (t.id === "mz-scrub") { halt(); T.i = +t.value; beeldje(); } else if (t.id === "mz-q") { Z.q = t.value; Z.lim = 30; deelVers(); } else if (t.id === "mz-lq") { Z.lq = t.value; Z.lim = 30; deelVers(); } else if (t.dataset.mza) { Z.an[t.dataset.mza] = t.value; Z.lim = 30; deelVers(); } });
document.addEventListener("change", e => { const t = e.target, d = t.dataset; if ("mzper" in d) { Z.p = t.value; Z.lim = 30; ververs(); } else if (d.mzd) { Z[d.mzd] = t.value; ververs(); } else if ("mzfile" in d) { const f = [...t.files]; t.value = ""; if (f.length) neem(f); } });

index();
return {view, na, inst, vandaag, naStart, vergeet, _:{rij, omzetten, mengLive, get D(){ return D; }, get R(){ return R; }, totaal}};
})();
render(true); if (S.ready) MZ.naStart();

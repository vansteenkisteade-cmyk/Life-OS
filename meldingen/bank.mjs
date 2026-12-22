/* Life OS bank – draait elke ±5 minuten via GitHub Actions (bank.yml).
   - ruilt een nieuwe goedkeuring van de bank in voor een koppeling
   - maakt op vraag een link klaar om (opnieuw) goed te keuren bij Fintro
   - haalt 4 keer per dag (07, 12, 17, 22 uur Brussel) nieuwe betalingen op, of meteen op vraag
   - zet ze in users/{uid}/docs/bankin en stuurt één melding

   Schrijft ALLEEN in docs/bankin en docs/bank. Leest docs/bankset (wat de app vraagt),
   docs/bankstatus (wat je al verwerkte) en docs/settings (meldingen aan of uit).
   Je taken, geld, kot en anderen raakt dit script nooit aan. */
import crypto from "node:crypto";
import admin from "firebase-admin";
import webpush from "web-push";

const API = "https://api.enablebanking.com";
const TZ = "Europe/Brussels";
const SLOTS = [7, 12, 17, 22];          // ophaaluren (banken laten ongeveer 4 keer per dag toe)
const ASPSP = { name: "BNP Paribas Fortis", country: "BE" }; // Fintro valt hieronder
const LINK_GELDIG_MIN = 50;              // een link om goed te keuren maken we na 50 minuten opnieuw
const VRAAG_GELDIG_U = 24;               // een vraag om te koppelen blijft 24 uur open
const BEWAAR_MAANDEN = 13;               // oudere betalingen uit de inbox verdwijnen

/* ---------- sleutels ---------- */
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
if (!sa.project_id) { console.error("FIREBASE_SERVICE_ACCOUNT ontbreekt"); process.exit(1); }
const APP_ID = String(process.env.ENABLEBANKING_APP_ID || "").trim();
const KEY = String(process.env.ENABLEBANKING_KEY || "").replace(/\\n/g, "\n").trim();
if (!APP_ID || !KEY.includes("PRIVATE KEY")) { console.log("Enable Banking is nog niet ingesteld (ENABLEBANKING_APP_ID en ENABLEBANKING_KEY). Niets te doen."); process.exit(0); }
// het adres van Life OS: hierheen stuurt Fintro je terug. Moet exact zo in Enable Banking staan (Redirect URLs).
let APP_URL = (process.env.APP_URL || "").trim().replace(/#.*$/, "").replace(/\/?$/, "/");
if (!/^https:\/\//.test(APP_URL)) APP_URL = "https://vansteenkisteade-cmyk.github.io/Life-OS/";
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const cleanKey = v => String(v || "").replace(/VAPID_(PUBLIC|PRIVATE)_KEY\s*[:=]?/gi, "").replace(/["'\s]/g, "").replace(/=+$/, "");
const PUBLIC_DEFAULT = "BHjt7DbrRjR13buDez81AXi79kjwVdsHNWxE0vVNfWCQyaSLmubzwH347mo-nr2lGnOoiXjWMm0YpY4FY6UEJ4A";
let pushOK = false;
try {
  let pub = cleanKey(process.env.VAPID_PUBLIC_KEY); if (pub.length < 80) pub = PUBLIC_DEFAULT;
  const priv = cleanKey(process.env.VAPID_PRIVATE_KEY);
  let subject = String(process.env.VAPID_SUBJECT || "").trim(); if (!/^(mailto:|https:)/.test(subject)) subject = subject.includes("@") ? "mailto:" + subject.replace(/^mailto:/, "") : "mailto:lifeos@example.com";
  if (priv.length === 43) { webpush.setVapidDetails(subject, pub, priv); pushOK = true; } else console.warn("Geen geldige VAPID_PRIVATE_KEY: meldingen worden overgeslagen.");
} catch (e) { console.warn("Meldingen niet beschikbaar:", e.message); }

/* ---------- tijd ---------- */
const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false });
function brussel(d = new Date()) { const p = Object.fromEntries(fmt.formatToParts(d).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour % 24 }; }
const addDays = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const eur = v => new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" }).format(v || 0);
const NU = brussel();

/* ---------- Enable Banking ---------- */
const b64u = b => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
function jwt() {
  const iat = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "RS256", kid: APP_ID }));
  const body = b64u(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat, exp: iat + 3600 }));
  const sig = crypto.createSign("RSA-SHA256").update(head + "." + body).sign(KEY);
  return head + "." + body + "." + b64u(sig);
}
class BankFout extends Error { constructor(status, body) { super(`${status} ${typeof body === "string" ? body : JSON.stringify(body)}`.slice(0, 400)); this.status = status; this.body = body; } }
async function eb(method, path, body) {
  const r = await fetch(API + path, { method, headers: { Authorization: "Bearer " + jwt(), "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text(); let data; try { data = JSON.parse(txt); } catch (e) { data = txt; }
  if (!r.ok) throw new BankFout(r.status, data);
  return data;
}
const foutCode = e => (e && e.body && (e.body.error || e.body.code || e.body.message)) || "";
const sessieWeg = e => e instanceof BankFout && (e.status === 401 || e.status === 403 || /EXPIRED|REVOKED|CLOSED|INVALID_SESSION|SESSION_DOES_NOT_EXIST|NOT_FOUND/i.test(String(foutCode(e))));

/* hoelang een goedkeuring maximaal mag duren, zoals de bank het zegt */
async function maxDagen() {
  try {
    const l = await eb("GET", "/aspsps?country=" + ASPSP.country);
    const a = (l.aspsps || []).find(x => x.name === ASPSP.name);
    const s = a && +a.maximum_consent_validity;
    if (s > 0) return Math.max(1, Math.floor(s / 86400) - 1);
  } catch (e) { console.warn("Banklijst niet gelezen:", e.message); }
  return 89; // veilig: elke bank aanvaardt minstens 90 dagen
}

/* ---------- betalingen omzetten ---------- */
const tekst = v => String(v || "").replace(/\s+/g, " ").trim();
function sleutel(t, b) {
  const ref = t.entry_reference || t.transaction_id;
  if (ref) return "r" + crypto.createHash("sha1").update(String(ref)).digest("hex").slice(0, 16);
  return "h" + crypto.createHash("sha1").update([b.date, b.amount, b.party, b.msg].join("|")).digest("hex").slice(0, 16);
}
function omzetten(t, acc) {
  const af = t.credit_debit_indicator === "DBIT";
  const bedrag = Math.round(Math.abs(parseFloat((t.transaction_amount || {}).amount || 0)) * 100) / 100;
  const ander = af ? t.creditor : t.debtor;
  const b = {
    date: t.booking_date || t.value_date || t.transaction_date || NU.date,
    amount: af ? -bedrag : bedrag,
    party: tekst(ander && ander.name) || tekst((t.bank_transaction_code || {}).description) || (af ? "Betaling" : "Ontvangen"),
    msg: tekst((t.remittance_information || []).join(" ")).slice(0, 140),
    acc: acc
  };
  return { ...b, id: sleutel(t, b) };
}

/* ---------- meldingen ---------- */
async function stuur(u, payload) {
  if (!pushOK) return 0;
  const subs = (await u.collection("push").get()).docs.filter(d => d.data() && d.data().sub);
  let ok = 0;
  for (const d of subs) {
    try { await webpush.sendNotification(d.data().sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "normal" }); ok++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await d.ref.delete(); else console.warn("push mislukt", e.statusCode || e.message); }
  }
  return ok;
}

/* ---------- per gebruiker ---------- */
async function gebruiker(u) {
  const docs = u.collection("docs");
  const [setD, bankD, inD, stD, settingsD] = await Promise.all(["bankset", "bank", "bankin", "bankstatus", "settings"].map(n => docs.doc(n).get()));
  const set = setD.data() || {};
  if (!set.enabled) return;
  const bank = Object.assign({ status: "geen", sent: {} }, bankD.data() || {});
  const items = ((inD.data() || {}).items || []);
  const verwerkt = ((stD.data() || {}).s) || {};
  const meld = Object.assign({ bank: true }, ((settingsD.data() || {}).notify) || {});
  const upd = {}; let ophalen = false; const nu = Date.now();
  const log = (...a) => console.log(u.id.slice(0, 6), ...a);

  // 1. een nieuwe goedkeuring van de bank inruilen
  if (set.code && set.code !== bank.usedCode) {
    upd.usedCode = set.code;
    try {
      const s = await eb("POST", "/sessions", { code: set.code });
      upd.sessionId = s.session_id;
      upd.accounts = (s.accounts || []).map(a => ({ uid: a.uid, name: a.name || "", iban4: String((a.account_id || {}).iban || "").slice(-4) }));
      upd.validUntil = (s.access || {}).valid_until || "";
      upd.status = "actief"; upd.error = ""; upd.authUrl = ""; upd.sent = {};
      ophalen = true; bank.status = "actief";
      log("gekoppeld,", upd.accounts.length, "rekening(en)");
      if (meld.bank !== false) await stuur(u, { title: "Fintro gekoppeld", body: "Je betalingen komen vanaf nu in de Inbox van Life OS.", tag: "bank", url: APP_URL + "#inbox" });
    } catch (e) {
      upd.status = bank.sessionId ? bank.status : "fout";
      upd.error = "De goedkeuring kon niet afgerond worden (" + (foutCode(e) || e.status || "fout") + "). Vraag een nieuwe link aan en probeer opnieuw.";
      log("sessie mislukt:", e.message);
    }
  }

  // 2. een link maken om goed te keuren, als de app erom vraagt
  const vraag = +set.want || 0;
  if (vraag && nu - vraag < VRAAG_GELDIG_U * 3600e3 && !upd.sessionId && (!bank.authAt || bank.authAt < vraag || nu - bank.authAt > LINK_GELDIG_MIN * 60e3)) {
    try {
      const dagen = await maxDagen(), state = crypto.randomBytes(12).toString("hex");
      const a = await eb("POST", "/auth", { access: { valid_until: new Date(nu + dagen * 86400e3).toISOString() }, aspsp: ASPSP, state, redirect_url: APP_URL, psu_type: "personal", language: "nl" });
      upd.authUrl = a.url; upd.authState = state; upd.authAt = nu; upd.error = "";
      log("link klaargezet,", dagen, "dagen");
      if (meld.bank !== false && (!bank.authAt || bank.authAt < vraag)) await stuur(u, { title: "Klaar om Fintro te koppelen", body: "Open Life OS en tik op ‘Ga naar Fintro’.", tag: "bank-link", url: APP_URL + "#instellingen" });
    } catch (e) { upd.error = "De link om te koppelen kon niet gemaakt worden (" + (foutCode(e) || e.status || "fout") + "). Kijk de sleutel en de redirect-URL na."; log("auth mislukt:", e.message); }
  }

  // 3. vervaldatum van de koppeling
  const sessie = upd.sessionId || bank.sessionId, tot = upd.validUntil || bank.validUntil;
  const sent = Object.assign({}, bank.sent || {}, upd.sent || {});
  if (sessie && tot && bank.status === "actief") {
    const rest = (Date.parse(tot) - nu) / 86400e3;
    if (rest <= 0) { upd.status = "verlopen"; ophalen = false; if (!sent.weg && meld.bank !== false) { await stuur(u, { title: "Bankkoppeling verlopen", body: "Keur opnieuw goed in Life OS, Instellingen, Bankkoppeling.", tag: "bank-weg", url: APP_URL + "#instellingen" }); sent.weg = 1; } }
    else for (const [k, d] of [["d7", 7], ["d1", 1]]) if (rest <= d && !sent[k]) { if (meld.bank !== false) await stuur(u, { title: "Bankkoppeling verloopt " + (d === 1 ? "morgen" : "over 7 dagen"), body: "Keur opnieuw goed via Instellingen, Bankkoppeling. Dat duurt 2 minuten.", tag: "bank-vervalt", url: APP_URL + "#instellingen" }); sent[k] = 1; break; }
  }
  upd.sent = sent;

  // 4. betalingen ophalen: op de vaste uren, net na het koppelen, of op vraag
  const slot = SLOTS.includes(NU.hour) ? NU.date + "-" + NU.hour : "";
  const opVraag = +set.fetchNow > (+bank.lastTry || 0);
  if ((upd.status || bank.status) === "actief" && sessie && (ophalen || opVraag || (slot && bank.lastSlot !== slot))) {
    if (slot) upd.lastSlot = slot;
    upd.lastTry = nu;
    const accounts = upd.accounts || bank.accounts || [];
    const start = /^\d{4}-\d{2}-\d{2}$/.test(set.start || "") ? set.start : NU.date;
    const vanaf = bank.lastOkDate && bank.lastOkDate > start ? addDays(bank.lastOkDate, -5) : start;
    const bekend = new Set(items.map(i => i.id)), nieuw = [];
    try {
      for (const a of accounts) {
        let ck = "", n = 0;
        do {
          const q = new URLSearchParams({ date_from: vanaf, transaction_status: "BOOK" }); if (ck) q.set("continuation_key", ck);
          const r = await eb("GET", `/accounts/${encodeURIComponent(a.uid)}/transactions?` + q);
          const telling = {};
          for (const t of r.transactions || []) {
            if (t.status && t.status !== "BOOK") continue;
            const b = omzetten(t, a.iban4 || "");
            telling[b.id] = (telling[b.id] || 0) + 1; if (telling[b.id] > 1) b.id += "-" + telling[b.id]; // twee keer exact hetzelfde op één dag
            if (b.date < start || bekend.has(b.id)) continue;
            bekend.add(b.id); nieuw.push(b);
          }
          ck = r.continuation_key || ""; n++;
        } while (ck && n < 20);
      }
      upd.lastOk = nu; upd.lastOkDate = NU.date; upd.error = "";
      log(nieuw.length, "nieuwe betaling(en)");
    } catch (e) {
      if (sessieWeg(e)) { upd.status = "verlopen"; upd.error = "Fintro aanvaardt de koppeling niet meer. Keur opnieuw goed."; }
      else if (e.status === 429) upd.error = "De bank laat even geen nieuwe ophaalbeurt toe. Volgende poging op het volgende vaste uur.";
      else upd.error = "Ophalen mislukte (" + (foutCode(e) || e.status || e.message) + "). Volgende poging op het volgende vaste uur.";
      log("ophalen mislukt:", e.message);
    }
    if (nieuw.length) {
      const grens = addDays(NU.date, -31 * BEWAAR_MAANDEN);
      // samenvoegen in een transactie, zodat niets verloren gaat als er twee runs tegelijk zijn
      await db.runTransaction(async tr => {
        const cur = ((await tr.get(docs.doc("bankin"))).data() || {}).items || [];
        const ids = new Set(cur.map(i => i.id));
        const alles = cur.concat(nieuw.filter(b => !ids.has(b.id))).filter(i => i.date >= grens || !verwerkt[i.id]);
        tr.set(docs.doc("bankin"), { items: alles, updated: new Date().toISOString() });
      });
      const open = nieuw.filter(b => !verwerkt[b.id]);
      if (open.length && meld.bank !== false) {
        const som = open.reduce((s, b) => s + Math.abs(b.amount), 0);
        const body = open.length === 1 ? `${open[0].party} · ${open[0].amount < 0 ? "−" : "+"}${eur(Math.abs(open[0].amount))}` : `${open.length} nieuwe betalingen · samen ${eur(som)}`;
        await stuur(u, { title: "Nieuw in je Inbox", body, tag: "bank-inbox", url: APP_URL + "#inbox" });
      }
    }
  }

  upd.lastRun = nu;
  await docs.doc("bank").set(upd, { mergeFields: Object.keys(upd) }); // velden in upd worden vervangen, de rest blijft
}

async function run() {
  const users = await db.collection("users").listDocuments();
  console.log(`Brussel ${NU.date} ${NU.hour}u · ${users.length} gebruiker(s)`);
  for (const u of users) {
    try { await gebruiker(u); } catch (e) { console.error(u.id.slice(0, 6), "fout:", e.message); }
  }
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });

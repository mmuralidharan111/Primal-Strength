// Weekly online look for races (run by .github/workflows/fetch-races.yml).
// Reads the race sources Manas has approved in tools/race-sources.json, and adds races that aren't listed yet
// to the app's race calendar (Firestore "races", src "auto"). No packages: Node 22's fetch and crypto only.
//
// Only add a source after checking its terms allow automated collection and showing the listings in an app.
// Never add a site that forbids scraping. Each source is either:
//   {"name": "...", "type": "ics", "url": "https://...ics", "kind": "10k", "country": "IN", "city": "Bengaluru", "terms": "where and when the terms were checked"}
//   {"name": "...", "type": "json", "url": "https://...json", "terms": "..."}   JSON = [{name, date: "YYYY-MM-DD", city, state, country, kind, url}]
//
// Needs the secret FIREBASE_SERVICE_ACCOUNT (the service-account key file's JSON). Without it, it does nothing.
// DRY_RUN=1 prints what it would add without writing.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const MAX_NEW = 200, MAX_BYTES = 2 * 1024 * 1024;

// Reuse the app's own place tables (city → state → region → country → part of continent → continent)
function appGeo(){
  const html = fs.readFileSync(path.join(ROOT, "www", "index.html"), "utf8");
  const a = html.indexOf("const GEO = "), b = html.indexOf("const RACE_KINDS = ");
  if (a < 0 || b < a) throw new Error("Couldn't find the place tables in www/index.html");
  const ctx = {};
  vm.runInNewContext(html.slice(a, b) + "\nthis.placeOf = placeOf; this.slug = slug;", ctx);
  const k = html.slice(b, html.indexOf("\n", b));
  ctx.KINDS = vm.runInNewContext(k.replace("const RACE_KINDS = ", "").replace(/;\s*$/, ""));
  return ctx;
}

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const clip = (v, n) => v == null ? "" : String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const httpsUrl = u => typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u) ? u.slice(0, 300) : null;

async function getText(url){
  if (!httpsUrl(url)) throw new Error("source URL must be https");
  const r = await fetch(url, {headers: {"User-Agent": "PrimalStrength-race-calendar/1.0"}, redirect: "follow", signal: AbortSignal.timeout(30000)});
  if (!r.ok) throw new Error("HTTP " + r.status);
  const t = await r.text(); if (t.length > MAX_BYTES) throw new Error("feed too large");
  return t;
}
// Minimal iCalendar reader: VEVENT SUMMARY, DTSTART, LOCATION, URL
function parseIcs(text){
  const lines = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/), out = []; let ev = null;
  const unesc = v => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
  for (const l of lines){
    if (l === "BEGIN:VEVENT") ev = {};
    else if (l === "END:VEVENT"){ if (ev) out.push(ev); ev = null; }
    else if (ev){ const i = l.indexOf(":"); if (i < 0) continue; const key = l.slice(0, i).split(";")[0].toUpperCase(), v = unesc(l.slice(i + 1));
      if (key === "SUMMARY") ev.name = v; else if (key === "LOCATION") ev.location = v; else if (key === "URL") ev.url = v;
      else if (key === "DTSTART"){ const m = v.match(/^(\d{4})(\d{2})(\d{2})/); if (m) ev.date = `${m[1]}-${m[2]}-${m[3]}`; } }
  }
  return out;
}
async function readSource(src){
  const t = await getText(src.url);
  if (src.type === "ics") return parseIcs(t).map(e => ({name: e.name, date: e.date, city: src.city || (e.location || "").split(",")[0], state: src.state, country: src.country, kind: src.kind, url: httpsUrl(e.url) || null}));
  if (src.type === "json"){ const j = JSON.parse(t); return (Array.isArray(j) ? j : j.races || []).map(e => ({...e, country: e.country || src.country, kind: e.kind || src.kind})); }
  throw new Error("unknown source type " + src.type);
}

// Firestore REST with a service-account token (scope: datastore)
async function token(sa){
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const body = b64({alg: "RS256", typ: "JWT"}) + "." + b64({iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600});
  const sig = crypto.createSign("RSA-SHA256").update(body).sign(sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + sig})});
  const j = await r.json(); if (!j.access_token) throw new Error("couldn't get a token: " + (j.error_description || j.error || r.status));
  return j.access_token;
}
const fv = v => v == null || v === "" ? {nullValue: null} : Array.isArray(v) ? {arrayValue: {values: v.map(fv)}} : typeof v === "number" ? {integerValue: String(v)} : {stringValue: String(v)};

async function main(){
  const sources = JSON.parse(fs.readFileSync(path.join(__dirname, "race-sources.json"), "utf8")).filter(s => s && s.enabled !== false);
  if (!sources.length){ console.log("No race sources approved yet (tools/race-sources.json is empty). Nothing to do."); return; }
  const dry = process.env.DRY_RUN === "1", raw = process.env.FIREBASE_SERVICE_ACCOUNT || "";
  if (!raw && !dry){ console.log("No FIREBASE_SERVICE_ACCOUNT secret set. Nothing to do."); return; }
  const G = appGeo(), sa = raw ? JSON.parse(raw) : null, tok = sa && !dry ? await token(sa) : null;
  const base = sa ? `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/races` : "";
  const t0 = today(), tEnd = addDays(t0, 366); let added = 0, seen = 0;
  for (const src of sources){
    let list = [];
    try { list = await readSource(src); } catch(e){ console.log(`::warning title=Race source ${clip(src.name, 60)}::${e.message}`); continue; }
    for (const e of list){
      const name = clip(e.name, 120), date = /^\d{4}-\d\d-\d\d$/.test(e.date || "") ? e.date : "";
      if (!name || !date || date < t0 || date > tEnd || added >= MAX_NEW) continue;
      const p = G.placeOf(clip(e.country, 4) || "XX", clip(e.city, 60), clip(e.state, 60)), ym = date.slice(0, 7);
      const gm = [p.country && p.country !== "XX" ? p.country : null, p.sub || null, p.cont || null, "W"].filter(Boolean).map(k => `${k}|${ym}`);
      const id = `${date}_${G.slug(p.ck) || "x"}_${G.slug(name) || "race"}`;
      const doc = {name, kind: G.KINDS.includes(e.kind) ? e.kind : "other", date, ym, gm, city: p.city, ck: p.ck, state: p.state, region: p.region, country: p.country, sub: p.sub, cont: p.cont,
        venue: null, url: httpsUrl(e.url), by: "auto", byName: "", src: "auto", source: clip(src.name, 60), created: t0, reports: []};
      seen++;
      if (dry){ console.log("would add", id); added++; continue; }
      const r = await fetch(`${base}?documentId=${encodeURIComponent(id)}`, {method: "POST", headers: {Authorization: "Bearer " + tok, "Content-Type": "application/json"},
        body: JSON.stringify({fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, fv(v)]))})});
      if (r.status === 409) continue;            // already listed (by a member or an earlier run)
      if (!r.ok){ console.log(`::warning title=Couldn't add a race::${id}: HTTP ${r.status}`); continue; }
      added++;
    }
  }
  console.log(`Checked ${seen} upcoming races; added ${added} new ones.`);
}
if (require.main === module) main().catch(e => { console.log("::error title=Weekly race look::" + (e && e.message || e)); process.exit(1); });
module.exports = {parseIcs, appGeo};

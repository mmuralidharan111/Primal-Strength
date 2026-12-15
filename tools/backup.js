/* Weekly backup of the whole database, and restore. No packages: Firestore's REST API with a service-account token.
     node tools/backup.js export backup.json [--clear-errors]   copy every document (all collections, all levels)
     node tools/backup.js restore backup.json [--to-live]        write a copy back (to the emulator; --to-live for the real one)
   Run weekly by .github/workflows/backup.yml, which then gzips and encrypts the file with the BACKUP_KEY secret before
   keeping it (the repository is public: an unencrypted copy must never be uploaded). Documents are kept exactly as
   Firestore stores them (typed values), so timestamps, numbers and nested maps come back unchanged.
   Error reports (`errors`, build 12) are summarised in the run summary; with --clear-errors those older than 28 days
   are deleted after the copy is made.
   Against the emulator (FIRESTORE_EMULATOR_HOST set) no key is needed; that is how test/backup.test.js checks a
   full export → restore round trip. */
const fs = require("fs"), crypto = require("crypto");
const EMU = process.env.FIRESTORE_EMULATOR_HOST || "";
const summary = line => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n"); };

function readKey(raw){
  let s = String(raw || "").trim();
  if (!s.startsWith("{")){ const d = Buffer.from(s, "base64").toString("utf8").trim(); if (d.startsWith("{")) s = d; }
  let sa; try { sa = JSON.parse(s); } catch(e){ sa = null; }
  if (!sa || sa.type !== "service_account" || !sa.client_email || !sa.private_key) throw new Error("the FIREBASE_SERVICE_ACCOUNT secret isn't the service-account key file (see docs/HANDBOOK.md section 3)");
  return sa;
}
async function token(sa){
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const body = b64({alg: "RS256", typ: "JWT"}) + "." + b64({iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600});
  const sig = crypto.createSign("RSA-SHA256").update(body).sign(sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + sig})});
  const j = await r.json(); if (!j.access_token) throw new Error("couldn't sign in with the service account: " + (j.error_description || j.error || r.status));
  return j.access_token;
}
async function connect(){
  if (EMU){ const project = process.env.FIREBASE_PROJECT || "demo-primal"; return {project, tok: "owner", base: `http://${EMU}/v1/projects/${project}/databases/(default)/documents`, live: false}; }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error("the FIREBASE_SERVICE_ACCOUNT secret isn't set, so there is nothing to back up from");
  const sa = readKey(process.env.FIREBASE_SERVICE_ACCOUNT), project = process.env.FIREBASE_PROJECT || sa.project_id;
  return {project, tok: await token(sa), base: `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`, live: true};
}
async function call(c, method, url, body){
  for (let i = 0; ; i++){
    const r = await fetch(url, {method, headers: {Authorization: "Bearer " + c.tok, "Content-Type": "application/json"}, body: body ? JSON.stringify(body) : undefined});
    if ((r.status === 429 || r.status >= 500) && i < 4){ await new Promise(res => setTimeout(res, 1000 * 2 ** i)); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok){
      const msg = (j.error && j.error.message) || r.status;
      if (r.status === 403) throw new Error(`permission refused (${msg}). The service account needs the "Cloud Datastore User" role (Google Cloud → IAM).`);
      throw new Error(`${method} ${url.replace(c.base, "")}: ${msg}`);
    }
    return j;
  }
}
const rel = (c, name) => name.slice(name.indexOf("/documents/") + "/documents/".length);

// Every collection under a document ("" = the root), then every document in it, including "missing" parents that
// exist only because they have subcollections (e.g. trainers/{id}).
async function walk(c, parent, out){
  let pageToken = "", ids = [];
  do {
    const j = await call(c, "POST", (parent ? `${c.base}/${parent}` : c.base) + ":listCollectionIds", {pageSize: 300, pageToken: pageToken || undefined});
    ids = ids.concat(j.collectionIds || []); pageToken = j.nextPageToken || "";
  } while (pageToken);
  for (const id of ids){
    const col = parent ? `${parent}/${id}` : id;
    let pt = "";
    do {
      const j = await call(c, "GET", `${c.base}/${col}?pageSize=300&showMissing=true${pt ? "&pageToken=" + encodeURIComponent(pt) : ""}`);
      for (const d of j.documents || []){
        const path = rel(c, d.name);
        if (d.createTime) out.push({path, fields: d.fields || {}});
        await walk(c, path, out);
      }
      pt = j.nextPageToken || "";
    } while (pt);
  }
  return out;
}

function errorSummary(docs){
  const errs = docs.filter(d => d.path.startsWith("errors/"));
  const s = f => (f && (f.stringValue != null ? f.stringValue : f.integerValue != null ? String(f.integerValue) : "")) || "";
  const groups = {};
  errs.forEach(d => { const k = `${s(d.fields.kind)} · ${s(d.fields.msg)}`; const g = groups[k] = groups[k] || {n: 0, builds: new Set(), clients: new Set(), where: new Set()};
    g.n++; g.builds.add(s(d.fields.build)); g.clients.add(s(d.fields.client)); g.where.add(s(d.fields.where)); });
  const rows = Object.entries(groups).sort((a, b) => b[1].n - a[1].n).slice(0, 25);
  summary(`\n### Error reports from phones: ${errs.length}`);
  if (!rows.length) return summary("No errors reported. 🎉");
  summary("| Times | What | Screen | Build | Phone |\n|---|---|---|---|---|");
  rows.forEach(([k, g]) => summary(`| ${g.n} | ${k.replace(/\|/g, "/").slice(0, 160)} | ${[...g.where].join(", ").slice(0, 60)} | ${[...g.builds].join(", ")} | ${[...g.clients].join(", ").slice(0, 60)} |`));
}
async function clearOldErrors(c, docs){
  const cut = Date.now() - 28 * 864e5, old = docs.filter(d => d.path.startsWith("errors/") && d.fields.at && Date.parse(d.fields.at.timestampValue) < cut);
  for (let i = 0; i < old.length; i += 400)
    await call(c, "POST", c.base.replace(/\/documents$/, "/documents:commit"), {writes: old.slice(i, i + 400).map(d => ({delete: `projects/${c.project}/databases/(default)/documents/${d.path}`}))});
  summary(`Old error reports cleared: ${old.length}`);
}

async function doExport(file, clear){
  const c = await connect(), docs = await walk(c, "", []);
  const counts = {}; docs.forEach(d => { const top = d.path.split("/")[0]; counts[top] = (counts[top] || 0) + 1; });
  const data = {format: "primal-backup-1", project: c.project, at: new Date().toISOString(), count: docs.length, counts, docs};
  fs.writeFileSync(file, JSON.stringify(data));
  const fp = crypto.createHash("sha256").update(JSON.stringify(docs)).digest("hex").slice(0, 12);
  summary(`Backup: **${docs.length} records copied** · ${Object.entries(counts).sort().map(([k, n]) => `${k} ${n}`).join(" · ")} · fingerprint ${fp}`);
  errorSummary(docs);
  if (clear && c.live) await clearOldErrors(c, docs);
}
async function doRestore(file, toLive){
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (data.format !== "primal-backup-1" || !Array.isArray(data.docs)) throw new Error("that file isn't a Primal Strength backup");
  if (!EMU && !toLive) throw new Error("refusing to write to the live database without --to-live (and only after a test restore into the emulator)");
  const c = await connect();
  for (let i = 0; i < data.docs.length; i += 400)
    await call(c, "POST", c.base.replace(/\/documents$/, "/documents:commit"), {writes: data.docs.slice(i, i + 400).map(d => ({update: {name: `projects/${c.project}/databases/(default)/documents/${d.path}`, fields: d.fields}}))});
  summary(`Restore: **${data.docs.length} records written** to ${c.live ? "the live database" : "the emulator"} (${c.project}) from the backup of ${data.at}`);
}

const [cmd, file] = process.argv.slice(2), flags = new Set(process.argv.slice(4));
(cmd === "export" && file ? doExport(file, flags.has("--clear-errors")) : cmd === "restore" && file ? doRestore(file, flags.has("--to-live")) : Promise.reject(new Error("usage: node tools/backup.js export|restore <file>")))
  .catch(e => { console.log(`::error title=Backup ${cmd || ""} failed::${e.message}`); process.exit(1); });

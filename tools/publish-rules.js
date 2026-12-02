/* Publishes firestore.rules to the live database on release, then reads the live rules back and checks they are
   exactly the file that was tested. No packages: Google's Firebase Rules REST API with a service-account token.
   Needs the repo secret FIREBASE_SERVICE_ACCOUNT (the JSON key from Firebase console → Project settings →
   Service accounts → Generate new private key). Without it, it does nothing and says so.
   Run by .github/workflows/build-apk.yml (job "rules") after the tests pass, only on main. */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const PROJECT = process.env.FIREBASE_PROJECT || "primal-strength-a9ddf";
const API = `https://firebaserules.googleapis.com/v1/projects/${PROJECT}`;
const summary = line => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n"); };

async function token(sa){
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const body = b64({alg: "RS256", typ: "JWT"}) + "." + b64({iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600});
  const sig = crypto.createSign("RSA-SHA256").update(body).sign(sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: body + "." + sig})});
  const j = await r.json(); if (!j.access_token) throw new Error("couldn't sign in with the service account: " + (j.error_description || j.error || r.status));
  return j.access_token;
}
/* The secret should be the whole .json key file. Accept it with stray spaces or base64-encoded; otherwise say what's
   wrong without ever printing any of it. */
function readKey(raw){
  let s = String(raw).trim();
  if (!s.startsWith("{")){ const d = Buffer.from(s, "base64").toString("utf8").trim(); if (d.startsWith("{")) s = d; }
  const bad = "the FIREBASE_SERVICE_ACCOUNT secret isn't the key file. It must be the whole contents of the .json file from Firebase → Project settings → Service accounts → Generate new private key (it starts with { and contains \"type\": \"service_account\").";
  let sa; try { sa = JSON.parse(s); } catch(e){ throw new Error(bad); }
  if (!sa || sa.type !== "service_account" || !sa.client_email || !sa.private_key) throw new Error(bad);
  return sa;
}
async function call(tok, method, url, body){
  const r = await fetch(url, {method, headers: {Authorization: "Bearer " + tok, "Content-Type": "application/json"}, body: body ? JSON.stringify(body) : undefined});
  const j = await r.json().catch(() => ({}));
  if (!r.ok){
    const msg = (j.error && j.error.message) || r.status;
    if (r.status === 403) throw new Error(`permission refused (${msg}). In Google Cloud → IAM, give the service account the role "Firebase Rules Admin".`);
    throw new Error(`${method} ${url.replace(API, "")}: ${msg}`);
  }
  return j;
}
const sha = s => crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);

async function main(){
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw){
    console.log("::warning title=Database rules not published::The FIREBASE_SERVICE_ACCOUNT secret isn't set, so the rules must be pasted into the Firebase console by hand.");
    summary("Rules: **not published automatically** (no FIREBASE_SERVICE_ACCOUNT secret). Paste firestore.rules into the Firebase console.");
    return;
  }
  const sa = readKey(raw), src = fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8");
  const tok = await token(sa);
  // 1. Upload the rules (Google checks they compile) 2. make them the live Firestore rules 3. read back and compare
  const rs = await call(tok, "POST", `${API}/rulesets`, {source: {files: [{name: "firestore.rules", content: src}]}});
  const relName = `projects/${PROJECT}/releases/cloud.firestore`;
  await call(tok, "PATCH", `${API}/releases/cloud.firestore`, {release: {name: relName, rulesetName: rs.name}});
  const live = await call(tok, "GET", `${API}/releases/cloud.firestore`);
  const liveRs = await call(tok, "GET", `https://firebaserules.googleapis.com/v1/${live.rulesetName}`);
  const liveSrc = ((liveRs.source && liveRs.source.files) || []).map(f => f.content).join("");
  if (live.rulesetName !== rs.name || liveSrc !== src) throw new Error("the live rules don't match firestore.rules after publishing");
  summary(`Rules: **published and checked** · ruleset ${rs.name.split("/").pop()} · file fingerprint ${sha(src)} · commit ${(process.env.GITHUB_SHA || "").slice(0, 7)}`);
}
main().catch(e => { console.log(`::error title=Publishing the database rules failed::${e.message}`); process.exit(1); });

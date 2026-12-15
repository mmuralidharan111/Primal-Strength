// Backup and restore check (build 12), on the Firestore emulator:
//   npx firebase emulators:exec --only firestore --project demo-primal "node test/backup.test.js"
// Seeds made-up records (nested collections, a parent that exists only through its subcollection, timestamps,
// maps, lists), exports them with tools/backup.js, encrypts and decrypts the file the way the weekly job does,
// wipes the database, restores, exports again and checks every record came back exactly.
const { execFileSync } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const EMU = process.env.FIRESTORE_EMULATOR_HOST, PROJECT = "demo-backup";
let passed = 0, failed = 0;
const ok = (label, cond, extra) => { if (cond){ passed++; console.log("  ✓ " + label); } else { failed++; console.log("  ✗ " + label + (extra ? " — " + extra : "")); } };
if (!EMU){ console.log("::error title=Backup test::FIRESTORE_EMULATOR_HOST isn't set (run it inside firebase emulators:exec)"); process.exit(1); }
const base = `http://${EMU}/v1/projects/${PROJECT}/databases/(default)/documents`;
const H = {Authorization: "Bearer owner", "Content-Type": "application/json"};
const put = (p, fields) => fetch(`${base}/${p}`, {method: "PATCH", headers: H, body: JSON.stringify({fields})}).then(r => { if (!r.ok) throw new Error("seed " + p + " " + r.status); });
const wipe = () => fetch(`http://${EMU}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {method: "DELETE"});
const run = (...a) => execFileSync(process.execPath, [path.join(__dirname, "..", "tools", "backup.js"), ...a], {env: {...process.env, FIREBASE_PROJECT: PROJECT, GITHUB_STEP_SUMMARY: ""}, encoding: "utf8"});
const sh = (cmd, args, env) => execFileSync(cmd, args, {env: {...process.env, ...env}, encoding: "utf8"});

(async () => {
  console.log("Backup and restore (build 12)");
  await wipe();
  const s = v => ({stringValue: v}), n = v => ({integerValue: String(v)}), d = v => ({doubleValue: v});
  await put("users/asha", {name: s("Asha"), role: s("client"), settings: {mapValue: {fields: {loc: s("IN"), units: s("metric")}}}, created: {timestampValue: "2026-11-02T08:15:00Z"}});
  for (let i = 0; i < 320; i++) await put(`users/asha/sessions/s${i}`, {date: s("2026-11-" + String(1 + i % 28).padStart(2, "0")), week: n(1 + i % 12), kg: d(62.5),
    exercises: {arrayValue: {values: [{mapValue: {fields: {performedAs: s("Back squat"), sets: {arrayValue: {values: [{mapValue: {fields: {kg: d(80), reps: s("5"), done: {booleanValue: true}}}}]}}}}}]}}});
  await put("trainers/coach/notes/n1", {clientId: s("asha"), text: s("Made-up note")});   // trainers/coach itself doesn't exist
  await put("gyms/gita", {name: s("Demo gym")});
  await put("gyms/gita/payments/p1", {amount: d(1770), receipt: s("PDG/2026-27/0001"), date: s("2026-12-01")});
  await put("errors/e1", {kind: s("error"), msg: s("TypeError: x is undefined"), build: n(80), where: s("today"), client: s("Android app"), at: {timestampValue: "2026-12-10T10:00:00Z"}});

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "psb-")), f1 = path.join(dir, "a.json"), f2 = path.join(dir, "b.json"), enc = path.join(dir, "a.json.gz.enc"), back = path.join(dir, "back.json");
  const out = run("export", f1);
  const a = JSON.parse(fs.readFileSync(f1, "utf8"));
  ok("export copies every record (5 + 320 workouts)", a.count === 325, `got ${a.count}`);
  ok("a parent that only has subcollections is still walked (trainer notes)", a.docs.some(x => x.path === "trainers/coach/notes/n1"));
  ok("more than one page of a collection is copied", a.docs.filter(x => x.path.startsWith("users/asha/sessions/")).length === 320);
  ok("error reports are summarised", /Error reports from phones: 1/.test(out) && /TypeError/.test(out));

  // Encrypt and decrypt exactly as .github/workflows/backup.yml does
  const KEY = "made-up test passphrase only";
  sh("bash", ["-c", `gzip -9 -c "${f1}" | openssl enc -aes-256-cbc -pbkdf2 -iter 250000 -salt -pass env:BACKUP_KEY -out "${enc}"`], {BACKUP_KEY: KEY});
  const raw = fs.readFileSync(enc);
  ok("the encrypted file doesn't contain the records in readable form", !raw.includes(Buffer.from("Asha")) && !raw.includes(Buffer.from("PDG/2026")));
  let wrong = false; try { sh("bash", ["-c", `openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 -pass env:BACKUP_KEY -in "${enc}" 2>/dev/null | gunzip > /dev/null 2>&1`], {BACKUP_KEY: "wrong"}); } catch(e){ wrong = true; }
  ok("the wrong password can't open it", wrong);
  sh("bash", ["-c", `openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 -pass env:BACKUP_KEY -in "${enc}" | gunzip > "${back}"`], {BACKUP_KEY: KEY});
  ok("the right password opens it unchanged", fs.readFileSync(back, "utf8") === fs.readFileSync(f1, "utf8"));

  // Wipe, restore, export again: same records, same values
  await wipe();
  run("restore", back);
  run("export", f2);
  const b = JSON.parse(fs.readFileSync(f2, "utf8")), key = x => JSON.stringify(x.docs.map(z => [z.path, z.fields]).sort((p, q) => p[0].localeCompare(q[0])));
  ok("restore brings back every record exactly (values, timestamps, nested lists and maps)", key(a) === key(b), `${a.count} before, ${b.count} after`);
  let live = false; try { execFileSync(process.execPath, [path.join(__dirname, "..", "tools", "backup.js"), "restore", back], {env: {...process.env, FIRESTORE_EMULATOR_HOST: "", FIREBASE_SERVICE_ACCOUNT: ""}, encoding: "utf8"}); } catch(e){ live = /refusing|isn't set/.test(String(e.stdout)); }
  ok("restore refuses the live database unless asked for by name", live);
  await wipe();
  fs.rmSync(dir, {recursive: true, force: true});
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed){ console.log(`::error title=Backup test::${failed} check(s) failed — see the log above`); process.exit(1); }
})().catch(e => { console.log("::error title=Backup test::" + (e && e.message || e)); process.exit(1); });

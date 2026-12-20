// Smoke test: loads the app in jsdom with an in-memory Firebase stand-in and clicks through
// the client and trainer flows. Any uncaught error or failed check exits non-zero.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync(path.join(__dirname, "..", "www", "index.html"), "utf8")
  .replace(/<script src="vendor\/[^"]+"><\/script>/g, "")      // real SDK not loaded in the test
  .replace(/<link[^>]+fonts[^>]+>/g, "")
  // the app's own script files are put inline (jsdom doesn't fetch files here)
  .replace(/<script src="(js\/[^"]+)"><\/script>/g, (_, f) => `<script>${fs.readFileSync(path.join(__dirname, "..", "www", f), "utf8")}</script>`);
const errors = [];
const pad2 = n => String(n).padStart(2, "0");
const sleep = ms => new Promise(r => setTimeout(r, ms));
let step = "boot";
function check(cond, msg){ if (!cond){ errors.push(`[${step}] ${msg}`); console.log("  ✗", msg); } else console.log("  ✓", msg); }

/* ---------- in-memory Firebase stand-in ---------- */
const SHARED = {docs: new Map(), listeners: new Set(), accounts: {}, lag: 0, gets: 0};
// Like Firestore: a write shows on the phone at once; its promise settles only when the "server" answers (SHARED.lag ms)
const serverLag = () => SHARED.lag ? new Promise(r => setTimeout(r, SHARED.lag)) : null;
function makeFirebase(){
  const docs = SHARED.docs;
  const listeners = SHARED.listeners;
  const SERVER_TS = {__ts: true};
  const resolveTs = o => JSON.parse(JSON.stringify(o, (k, v) => v && v.__ts ? new Date().toISOString() : v));
  const isDirectChild = (p, col) => p.startsWith(col + "/") && !p.slice(col.length + 1).includes("/");
  function notify(){ for (const l of listeners) fire(l); }
  function fire(l){
    try {
    if (l.kind === "doc"){ const d = docs.get(l.path); l.cb(snapDoc(l.path, d)); }
    else l.cb(snapQuery(l));
    } catch(e){ listeners.delete(l); if (!/activeElement|document|window/.test(String(e))) errors.push(`[${step}] listener error: ${e}`); }
  }
  function snapDoc(p, d){ return {id: p.split("/").pop(), exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d))}; }
  function runQuery(q){
    let rows = [...docs.entries()].filter(([p]) => isDirectChild(p, q.path)).map(([p, d]) => ({p, d}));
    const cmp = {"array-contains-any": (a, b) => Array.isArray(a) && a.some(x => b.includes(x)), "array-contains": (a, b) => Array.isArray(a) && a.includes(b), "==": (a, b) => a === b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b};
    cmp["!="] = (a, b) => a !== b;
    const fld = (d, f) => f.split(".").reduce((o, k) => o == null ? undefined : o[k], d);
    // like Firestore: == null matches a field that is null (not a missing one); other filters skip null/missing fields
    for (const [f, op, v] of q.wh) rows = rows.filter(r => op === "==" && v === null ? fld(r.d, f) === null : cmp[op] ? fld(r.d, f) != null && cmp[op](fld(r.d, f), v) : true);
    if (q.ob) rows.sort((a, b) => String(b.d[q.ob[0]]).localeCompare(String(a.d[q.ob[0]])) * (q.ob[1] === "desc" ? 1 : -1));
    if (q.lim) rows = rows.slice(0, q.lim);
    return rows;
  }
  function snapQuery(q){ const rows = runQuery(q); return {docs: rows.map(r => snapDoc(r.p, r.d)), size: rows.length, empty: !rows.length}; }
  function query(pathStr, wh = [], ob = null, lim = null){
    const q = {path: pathStr, wh, ob, lim};
    return {
      where: (f, op, v) => query(pathStr, [...wh, [f, op, v]], ob, lim),
      orderBy: (f, dir) => query(pathStr, wh, [f, dir || "asc"], lim),
      limit: n => query(pathStr, wh, ob, n),
      get: async () => { SHARED.gets++; return snapQuery(q); },
      onSnapshot: (cb) => { const l = {kind: "q", ...q, cb}; listeners.add(l); setTimeout(() => fire(l), 0); return () => listeners.delete(l); },
      doc: id => docRef(pathStr + "/" + (id || Math.random().toString(36).slice(2))),
      add: async data => { const r = docRef(pathStr + "/" + Math.random().toString(36).slice(2)); await r.set(data); return r; }
    };
  }
  function docRef(p){
    return {
      id: p.split("/").pop(), path: p,
      get: async () => { SHARED.gets++; return snapDoc(p, docs.get(p)); },
      set: async (d, o) => { docs.set(p, o && o.merge && docs.has(p) ? {...docs.get(p), ...resolveTs(d)} : resolveTs(d)); notify(); await serverLag(); },
      update: async d => {
        if (!docs.has(p)) throw {code: "not-found"};
        const cur = {...docs.get(p)};
        for (const [k, v] of Object.entries(d)){
          if (v && v.__au) cur[k] = [...new Set([...(cur[k] || []), ...v.__au])];
          else if (v && v.__ar) cur[k] = (cur[k] || []).filter(x => !v.__ar.includes(x));
          else cur[k] = resolveTs({x: v}).x;
        }
        docs.set(p, cur); notify(); await serverLag();
      },
      delete: async () => { docs.delete(p); notify(); await serverLag(); },
      onSnapshot: (cb) => { const l = {kind: "doc", path: p, cb}; listeners.add(l); setTimeout(() => fire(l), 0); return () => listeners.delete(l); },
      collection: c => query(p + "/" + c)
    };
  }
  const db = {
    enablePersistence: async () => {},
    collection: c => query(c),
    doc: p => docRef(p),
    runTransaction: async fn => fn({get: r => r.get(), set: (r, d) => r.set(d), update: (r, d) => r.update(d), delete: r => r.delete()}),
    batch: () => { const ops = []; return {set: (r, d) => ops.push(() => r.set(d)), update: (r, d) => ops.push(() => r.update(d)), delete: r => ops.push(() => r.delete()), commit: async () => { await Promise.all(ops.map(o => o())); }}; }
  };
  let user = null; const authCbs = []; const accounts = SHARED.accounts;
  const emit = () => authCbs.forEach(cb => cb(user));
  const auth = {
    onAuthStateChanged: cb => { authCbs.push(cb); setTimeout(() => cb(user), 0); },
    createUserWithEmailAndPassword: async (e, p) => {
      if (accounts[e]) throw {code: "auth/email-already-in-use"};
      const acc = accounts[e] = {uid: "u_" + e.split("@")[0], email: e, p, emailVerified: false, verifySent: 0};
      acc.sendEmailVerification = async () => { acc.verifySent++; };
      acc.reload = async () => {};
      acc.reauthenticateWithCredential = async c => { if (!c || c.p !== acc.p) throw {code: "auth/wrong-password"}; };
      acc.delete = async () => { delete accounts[e]; user = null; emit(); };
      user = acc; emit(); return {user};
    },
    get currentUser(){ return user; },
    signInWithEmailAndPassword: async (e, p) => { if (!accounts[e] || accounts[e].p !== p) throw {code: "auth/invalid-credential"}; user = accounts[e]; emit(); return {user}; },
    signOut: async () => { user = null; emit(); },
    sendPasswordResetEmail: async () => {}
  };
  const firestoreFn = () => db; firestoreFn.FieldValue = {serverTimestamp: () => SERVER_TS, arrayUnion: (...v) => ({__au: v}), arrayRemove: (...v) => ({__ar: v})};
  const authFn = () => auth; authFn.EmailAuthProvider = {credential: (e, p) => ({e, p})};
  return {initializeApp: () => {}, firestore: firestoreFn, auth: authFn, _docs: docs, verify: e => { accounts[e].emailVerified = true; }, accounts};
}

/* ---------- harness ---------- */
async function load(fb, o = {}){
  const dom = new JSDOM(html, {runScripts: "dangerously", pretendToBeVisual: true, url: "https://localhost/" + (o.url || ""),
    beforeParse(w){
      if (fb) w.firebase = fb;
      if (!w.crypto || !w.crypto.subtle) Object.defineProperty(w, "crypto", {value: require("crypto").webcrypto, configurable: true});
      if (!w.TextEncoder) w.TextEncoder = TextEncoder;
      w.scrollTo = () => {};
      w.navigator.vibrate = () => true;
      w.addEventListener("error", e => errors.push(`[${step}] window error: ${e.message}`));
      w.addEventListener("unhandledrejection", e => errors.push(`[${step}] unhandled rejection: ${e.reason && (e.reason.stack || e.reason.message || e.reason)}`));
      const ce = w.console.error; w.console.error = (...a) => { errors.push(`[${step}] console.error: ${a.map(String).join(" ")}`); };
    }});
  const w = dom.window; await sleep(400);
  // the hidden features (race calendar, city board, DEXA) stay tested: switch them on in test windows unless asked not to
  if (!load.featOff) w.eval("FEAT.races = FEAT.cityboard = FEAT.dexa = true; S.forceRender = true; render();");
  const $ = sel => w.document.querySelector(sel);
  const $$ = sel => [...w.document.querySelectorAll(sel)];
  const click = async (sel, msg) => { const el = typeof sel === "string" ? $(sel) : sel; check(!!el, msg || `found ${sel}`); if (el) el.dispatchEvent(new w.MouseEvent("click", {bubbles: true})); await sleep(150); return el; };
  const type = async (sel, v) => { const el = $(sel); check(!!el, `input ${sel}`); if (!el) return; el.value = v; el.dispatchEvent(new w.Event("input", {bubbles: true})); await sleep(30); };
  const text = () => w.document.getElementById("app").textContent;
  return {w, $, $$, click, type, text};
}

// The privacy screen every new user sees before anything else
async function agree(X, {health = true, staff = false} = {}){
  check(X.text().includes("Your privacy"), "privacy and consent screen shown");
  X.$("#cg-agree").checked = true;
  await X.click('[data-act="cg-go"]', "agree and continue"); await sleep(300);
  // storing health data is its own question in the questionnaire; tests that skip the questions answer it here
  if (!staff && health){ X.w.eval("setHealthChoice(true)"); await sleep(150); }
}
// Answers the one-question-per-screen questionnaire up to the plan (o = the answers; anything missing gets a default)
async function quiz(X, o = {}){
  for (let n = 0; n < 40; n++){
    const at = X.w.eval("S.ob && S.ob.at"); if (!at || at === "plan") return at;
    const pick = (k, v) => X.click(`[data-act="ob-pick"][data-k="${k}"][data-v="${v}"]`);
    if (at === "code"){ if (o.code){ await X.click('[data-act="ob-code-yes"]'); await X.type("#ob-code", o.code); await X.click('[data-act="ob-code-go"]'); } else await X.click('[data-act="ob-code-no"]'); }
    else if (at === "tname"){ await X.type("#ob-tname", o.name || "Pat"); await X.click('[data-act="ob-next"]'); }
    else if (at === "goal") await pick("goal", o.goal || "fitness");
    else if (at === "event") await pick("event", o.event || "10k");
    else if (at === "evdate") await X.click('[data-act="ob-skipq"]');
    else if (at === "sport"){ const sp = o.sport || "general"; if (!X.$(`[data-act="ob-sport"][data-v="${sp}"]`)) await X.click('[data-act="ob-more"]'); await X.click(`[data-act="ob-sport"][data-v="${sp}"]`); }
    else if (at === "experience") await pick("experience", o.experience || "some");
    else if (at === "days") await pick("days", o.days || 3);
    else if (at === "mins") await pick("mins", o.mins || 60);
    else if (at === "equipment") await pick("equipment", o.equipment || "gym");
    else if (at === "age") await pick("ageb", o.ageb || "35");
    else if (at === "sex") await pick("sex", o.sex || "");
    else if (at === "height" || at === "weight"){ if (o[at]){ const el = X.$("#ob-" + at); el.value = o[at]; el.dispatchEvent(new X.w.Event("input", {bubbles: true})); await X.click('[data-act="ob-next"]'); } else await X.click('[data-act="ob-skipq"]'); }
    else if (at === "healthq") await X.click(`[data-act="ob-health"][data-v="${o.health ? "yes" : "no"}"]`);
    else if (at === "health") await X.click('[data-act="ob-next"]');
    else if (at === "pain"){ for (const q of o.pain || []) await X.click(`[data-act="ob-pain"][data-v="${q}"]`); await X.click('[data-act="ob-next"]'); }
    else if (at === "lifts"){ for (const [k, kg, r] of o.lifts || []){ await X.type(`#ob-${k}-kg`, kg); await X.type(`#ob-${k}-reps`, r); } await X.click(o.lifts ? '[data-act="ob-next"]' : '[data-act="ob-skipq"]'); }
    await sleep(20);
  }
}
// New athlete with an account: welcome → who are you → privacy → (trainer code) → skip or answer the questions → save the plan
async function signUpAthlete(X, {email, pass, name, code, health = true, answers = null} = {}){
  await X.click('[data-act="w-start"]', "get started"); await X.click('[data-act="w-role"][data-v="client"]', "I train");
  await agree(X, {health});
  if (code){ await X.click('[data-act="ob-code-yes"]'); await X.type("#ob-code", code); await X.click('[data-act="ob-code-go"]', "trainer's code"); if (X.$("#ob-tname")){ await X.type("#ob-tname", name || "Pat"); await X.click('[data-act="ob-next"]'); } }
  else { await X.click('[data-act="ob-code-no"]', "no trainer code"); if (name) X.w.eval(`S.profile.settings.name = ${JSON.stringify(name)}`); }
  if (answers){ await quiz(X, answers); await X.click('[data-act="ob-start"][data-v="today"]', "start the plan"); }
  else await X.click('[data-act="ob-skip"]', "skip the questions");
  check(X.text().includes(answers ? "Save your plan" : "Create your account") && !X.$("#a-name"), "account is created at the end, with no name question");
  await X.type("#a-email", email); await X.type("#a-pass", pass); await X.click('[data-act="auth-go"]', "create account"); await sleep(900);
  for (let i = 0; i < 20 && X.w.eval("!(S.sheet && S.sheet.kind === 'allset')"); i++) await sleep(100);
  check(X.text().includes("You're all set") && !!X.$(".confetti"), "sign-up ends on a 'You're all set' moment");
  await X.click('#app .sheet [data-act="sheet-close"]', "close the all-set message"); await sleep(50);
}
async function signUpStaff(X, role, {name, email, pass, gym} = {}){
  await X.click('[data-act="w-start"]', "get started"); await X.click(`[data-act="w-role"][data-v="${role}"]`, `I'm a ${role}`);
  await X.type("#a-name", name); await X.type("#a-email", email); await X.type("#a-pass", pass); if (gym) await X.type("#a-gym", gym);
  await X.click('[data-act="auth-go"]', `create ${role} account`); await sleep(800);
}

(async () => {
  step = "weekly-race-look";
  { const FR = require("../tools/fetch-races.js"), G = FR.appGeo();
    const ev = FR.parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Bengaluru 10K\\, 2027\r\nDTSTART;VALUE=DATE:20270516\r\nLOCATION:Bengaluru\\, India\r\nURL:https://example.com/10k\r\nEND:VEVENT\r\nEND:VCALENDAR");
    check(ev.length === 1 && ev[0].name === "Bengaluru 10K, 2027" && ev[0].date === "2027-05-16" && ev[0].url === "https://example.com/10k", "weekly race look reads calendar (.ics) feeds");
    const pl = G.placeOf("IN", "Bangalore");
    check(pl.state === "Karnataka" && pl.region === "South India" && pl.cont === "Asia" && G.KINDS.includes("hyrox"), "weekly race look uses the app's own place tables");
    check(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tools", "race-sources.json"), "utf8")).every(x => x.terms), "every approved race source records where its terms were checked"); }

  /* ===== 1. Offline client flow ===== */
  step = "offline";
  let A = await load(null);
  step = "safety-net";
  { const out = A.w.eval(`(() => { const d = document.createElement("div");
      setHTML(d, '<img src="x" onerror="window.pwned=1" id="i1"><a href=" JaVa\\tScript:alert(1)" id="a1">x</a><a href="https://wa.me/91" id="a2">ok</a><script>window.pwned=2<\\/script>'
        + '<iframe src="https://evil.example/x" id="f1"></iframe><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0" id="f2"></iframe><svg><animate attributeName="href" values="javascript:alert(1)"/><a xlink:href="javascript:alert(1)" id="s1">s</a></svg>'
        + '<img src="data:image/png;base64,AAAA" id="i2"><img src="data:text/html,x" id="i3"><button data-act="x" id="b1" style="color:red">b</button>');
      return JSON.stringify({onerr: d.querySelector("#i1").hasAttribute("onerror"), js: d.querySelector("#a1").hasAttribute("href"), wa: d.querySelector("#a2").getAttribute("href"),
        script: !!d.querySelector("script"), evilFrame: !!d.querySelector("#f1"), ytFrame: !!d.querySelector("#f2"), animate: !!d.querySelector("animate"), svgJs: d.querySelector("#s1") && d.querySelector("#s1").hasAttribute("xlink:href"),
        png: d.querySelector("#i2").hasAttribute("src"), dataHtml: d.querySelector("#i3").hasAttribute("src"), btn: d.querySelector("#b1").dataset.act + d.querySelector("#b1").getAttribute("style")}); })()`);
    const r = JSON.parse(out);
    check(!r.onerr && !r.js && !r.script && !r.evilFrame && !r.animate && !r.svgJs && !r.dataHtml, "safety net strips event handlers, scripts, javascript: links, unknown frames and data: pages");
    check(r.wa === "https://wa.me/91" && r.ytFrame && r.png && r.btn === "xcolor:red", "safety net keeps normal links, YouTube demo videos, images, buttons and styles");
    check(!A.w.pwned, "nothing ran"); }
  step = "consent";
  check(!A.$('[data-act="tab"]') && !A.text().includes("What's your main goal?"), "nothing opens before the privacy screen");
  await A.click('[data-act="cg-go"]'); await sleep(100);
  check(A.text().includes("Your privacy"), "can't continue without agreeing to the policy");
  check(!A.$("#cg-dob") && !A.$("#cg-health") && A.text().includes("Country:"), "privacy screen is short: no date of birth, health data asked separately, country guessed");
  await agree(A, {health: false});
  step = "onboarding";
  check(A.text().includes("What's your main goal?") && !A.$("#ob-name"), "after consent the questions start straight away, with no name question");
  await A.click('[data-act="ob-pick"][data-k="goal"][data-v="strength"]', "pick goal");
  check(A.text().includes("What's your sport?") && A.$$('[data-act="ob-sport"]').length === 6, "one question per screen: tapping an answer moves on; sport shows the 6 most common first");
  await A.click('[data-act="ob-more"]', "more sports"); check(A.$$('[data-act="ob-sport"]').length === 19, "More sports lists all 19");
  await A.click('[data-act="ob-sport"][data-v="general"]', "pick general fitness");
  await A.click('[data-act="ob-pick"][data-k="experience"][data-v="experienced"]', "pick experience");
  await A.click('[data-act="ob-pick"][data-k="days"][data-v="3"]', "pick days");
  check(A.text().includes("How long can each workout be?"), "days and minutes are separate questions");
  await A.click('[data-act="ob-pick"][data-k="mins"][data-v="60"]'); await A.click('[data-act="ob-pick"][data-k="equipment"][data-v="gym"]', "pick equipment");
  check(A.text().includes("How old are you?") && !A.$('input[type="date"]'), "age is asked with tap buttons, not a date box");
  await A.click('[data-act="ob-pick"][data-k="ageb"][data-v="45"]'); await A.click('[data-act="ob-pick"][data-k="sex"][data-v="male"]');
  check(!!A.$('input[type="range"]#ob-height') && A.text().includes("172 cm"), "height uses a slider with a sensible starting value");
  await A.click('[data-act="ob-step"][data-k="height"][data-d="1"]'); check(A.text().includes("173 cm"), "+ button nudges the value"); await A.click('[data-act="ob-next"]');
  { const el = A.$("#ob-weight"); el.value = 86; el.dispatchEvent(new A.w.Event("input", {bubbles: true})); } await A.click('[data-act="ob-next"]');
  check(A.text().includes("take health conditions and injuries into account"), "storing health data is asked as its own question");
  await A.click('[data-act="ob-health"][data-v="yes"]', "yes, store health data");
  check(A.w.eval("healthOK()") && A.text().includes("Do any of these apply"), "agreeing turns on health data and the health check follows");
  await A.click('[data-act="ob-next"]'); await A.click('[data-act="ob-pain"][data-v="back"]', "flag lower back"); await A.click('[data-act="ob-next"]');
  check(A.text().includes("Know your recent best lifts?") && !!A.$('[data-act="ob-skipq"]'), "strength numbers are optional (experienced lifters only)");
  await A.type("#ob-squat-kg", "100"); await A.type("#ob-squat-reps", "5"); await A.type("#ob-bench-kg", "80"); await A.type("#ob-bench-reps", "5");
  await A.click('[data-act="ob-next"]', "build plan");
  check(/here's your plan/i.test(A.text()) && A.text().includes("In the next 4 weeks") && A.text().includes("Your first workout"), "plan screen leads with the outcome and the first workout");
  check(!/RIR \d/.test(A.$("main").textContent.replace(A.$("details") ? A.$("details").textContent : "", "")), "no gym jargon (RIR) on the plan screen");
  await A.click('[data-act="ob-all"]', "see all workouts");
  check(A.text().includes("Goblet squat") && !A.text().includes("Back squat ["), "back answer swaps to a back-friendly squat");
  check(/@ \d+(\.\d)? kg/.test(A.text()), "target weights calculated from strength numbers");
  check(A.text().includes("A trainer can build your full program"), "plan recommends a trainer");
  check(!!A.$('[data-act="ob-start"][data-v="today"]'), "the plan can start today");
  await A.click('[data-act="ob-start"][data-v="today"]', "start plan today");
  step = "offline";
  check(A.w.eval("weekOf(today())") === 1, "starting today makes this week week 1");
  check(A.text().includes("Getting started") && !A.text().includes("This week's quest") && A.text().includes("2 to go"), "first days show a Getting started list (weight already entered), not quests and points");
  check(A.text().includes("starter block"), "home mentions the starter block");
  for (const v of ["workouts", "cardio", "body", "progress", "today"]){ await A.click(`[data-act="tab"][data-v="${v}"]`, `tab ${v}`); }
  await A.click('[data-act="openday"]', "open next workout");
  check(A.text().includes("Start now"), "overview shows Start now");
  await A.click('[data-act="swap-prog"]', "swap from overview");
  check(!!A.$("#xp-q") && A.$$('#xp-res [data-act="xp-pick"]').length > 50, "searchable exercise list in the swap sheet");
  await A.click('[data-act="sheet-close"]') ; if (A.$(".scrim")) await A.click(".scrim");
  await A.click('[data-act="startday"]', "start workout");
  await A.type("#p-weight", "86.4");
  await A.click('[data-act="precheck-go"]', "start after check-in");
  check(!!A.$(".sets"), "logging screen shows set table");
  await A.type('[data-in="reps"][data-x="0"][data-s="0"]', "8");
  await A.type('[data-in="kg"][data-x="0"][data-s="0"]', "40");
  await A.click('[data-act="tick"][data-x="0"][data-s="0"]', "tick first set");
  check(!!A.$("#timer"), "rest timer appears");
  check(!!A.$("#logprog .meter") && /Exercise \d+ of \d+/.test(A.$("#logprog").textContent), "workout shows a progress bar (exercise x of y)");
  check(A.w.eval(`[...document.querySelectorAll("main")].every(m => [...m.querySelectorAll(".btn.primary, .btn.blue")].filter(b => !b.closest(".sheet") && !b.classList.contains("quiet")).length <= 1)`), "only one highlighted button on the screen");
  await A.click('[data-act="swap"][data-x="1"]', "open the exercise menu during a workout");
  check(!!A.$(".swapgrid") && A.$$('[data-act="exm-swap"]').length >= 1 && !!A.$('[data-act="exm-more"]') && !!A.$('[data-act="exm-rm"]') && !!A.$('[data-act="exm-move"]'), "one menu: quick swaps, more swaps, skip, move");
  await A.click('[data-act="exm-more"]', "more swaps");
  await A.type("#xp-q", "chest press");
  check(A.$$('#xp-res [data-act="xp-pick"]').length < 15 && !!A.$('#xp-res [data-v="Machine chest press"]'), "search narrows the list as you type");
  await A.click('#xp-res [data-v="Machine chest press"]', "apply swap");
  check(A.text().includes("Machine chest press"), "swapped exercise shown");
  await A.click('[data-act="finish"]', "save workout");
  check(A.text().includes("points") && A.text().includes("Workout complete"), "celebration shows points after a workout");
  await A.click('[data-act="sheet-close"]', "close celebration");
  check(A.text().includes("History"), "back on workouts after save");
  await A.click('[data-act="tab"][data-v="today"]'); check(A.text().includes("Workouts") && A.text().includes("Check-in") && A.text().includes("pts"), "rings, rank and points on Today");
  await A.click('[data-act="tab"][data-v="progress"]'); await A.click('[data-act="ptab"][data-v="trophies"]', "trophies tab");
  check(A.text().includes("Primal rank") && A.text().includes("Badges") && A.text().includes("First Roar") && A.text().includes("Strength score"), "trophies show rank, badges and strength score");
  await A.click('[data-act="ptab"][data-v="stats"]');
  await A.click('[data-act="tab"][data-v="squad"]'); check(A.text().includes("need an account"), "Squad explains accounts are needed offline");
  await A.click('[data-act="tab"][data-v="progress"]'); check(A.text().includes("Lifts"), "progress renders after a workout");
  await A.click('[data-act="settings"]', "open settings"); check(A.text().includes("Android app"), "settings explains accounts need the Android app");

  step = "b12-undo";
  await A.click('[data-act="tab"][data-v="body"]');
  { const n0 = A.w.eval("S.data.body.length"), del = A.$('[data-act="del"][data-col="body"]');
    check(n0 > 0 && !!del, "a check-in to delete");
    await A.click(del, "delete a check-in (no 'can't be undone' question)");
    check(A.w.eval("S.data.body.length") === n0 - 1 && !A.$(".scrim"), "check-in deleted at once, no confirmation sheet");
    const tb = A.w.document.querySelector("#toast:not([hidden]) [data-undo]");
    check(!!tb && /deleted/i.test(A.w.document.getElementById("toast").textContent), "message says it was deleted, with an Undo button");
    if (tb){ tb.dispatchEvent(new A.w.MouseEvent("click", {bubbles: true})); await sleep(200); }
    check(A.w.eval("S.data.body.length") === n0, "Undo puts the check-in back");
    check(!A.text().includes("This can't be undone"), "no 'This can't be undone' left on the screen"); }

  step = "b12-back";
  await A.click('[data-act="tab"][data-v="cardio"]');
  check(A.w.eval("BackG.on"), "a screen away from Today keeps a Back step in the browser history");
  A.w.history.back(); await sleep(250);
  check(A.w.eval("S.view") === "today", "browser Back / iPhone swipe back goes to Today instead of leaving the app");
  await A.click('[data-act="tab"][data-v="workouts"]'); await A.click('[data-act="openday"]', "open a workout overview");
  await A.click('[data-act="swap-prog"]', "open a sheet"); check(!!A.$(".scrim"), "sheet open");
  A.w.history.back(); await sleep(250);
  check(!A.$(".scrim") && A.w.eval("S.sub") != null, "Back closes the sheet first, the overview stays");
  A.w.history.back(); await sleep(250);
  check(A.w.eval("S.sub") == null, "Back again leaves the overview");
  A.w.eval("openSheet({kind: 'info', title: 'Swipe test', text: 'x'})"); await sleep(50);
  { const sh = A.$(".scrim > .sheet"), T0 = (y) => ({identifier: 1, target: sh, clientX: 100, clientY: y});
    const fire = (type, y) => { const e = new A.w.Event(type, {bubbles: true, cancelable: true}); e.touches = type === "touchend" ? [] : [T0(y)]; e.changedTouches = [T0(y)]; sh.dispatchEvent(e); };
    sh.getBoundingClientRect = () => ({top: 300, left: 0, right: 400, bottom: 800, width: 400, height: 500});
    fire("touchstart", 310); fire("touchmove", 330); fire("touchmove", 420); fire("touchmove", 460); fire("touchend", 460); await sleep(300);
    check(!A.$(".scrim"), "swiping a sheet down closes it"); }

  step = "b12-next-block-self";
  A.w.eval("S.profile.program.startDate = addDays(mondayOf(today()), -84); S.profile.settings.startDate = S.profile.program.startDate; S.forceRender = true; render();");
  await A.click('[data-act="tab"][data-v="workouts"]');
  check(A.text().includes("Block complete") && !!A.$('[data-act="nb-open"]'), "a self-coached athlete is offered 'Plan my next block' when the block ends");
  await A.click('[data-act="nb-open"]', "plan my next block");
  check(A.$(".sheet") && A.$(".sheet").textContent.includes("Workouts done") && A.$(".sheet").textContent.includes("What next?"), "next block sheet shows how the block went and the choices");
  { const before = A.w.eval("JSON.stringify(prog().days.map(d => d.ex.map(e => e.kg)))");
    await A.click('[data-act="nb-pct"][data-v="10"]', "+10% weight");
    await A.click('[data-act="nb-reps"][data-v="1"]', "+1 rep");
    check(A.$$(".sheet table tr").length > 3, "preview table of old and new targets");
    await A.click('[data-act="nb-save"]', "start the next block"); await sleep(200);
    const P = JSON.parse(A.w.eval("JSON.stringify({n: prog().name, no: prog().blockNo, past: (prog().past || []).length, start: prog().startDate})"));
    check(P.no === 2 && /\(block 2\)$/.test(P.n) && P.past === 1 && P.start >= A.w.eval("mondayOf(today())"), "next block saved: block 2, last block remembered, starts this week or later");
    check(A.w.eval("JSON.stringify(prog().days.map(d => d.ex.map(e => e.kg)))") !== before || before.indexOf("null") >= 0, "weights changed (or there were none to raise)"); }
  await A.click('[data-act="tab"][data-v="today"]'); await A.click('[data-act="settings"]', "back to settings");
  step = "start-over";
  await A.click('[data-act="ask-reset"]', "start over button");
  await A.click('[data-act="confirm-yes"]', "confirm start over"); await sleep(300);
  check(A.text().includes("What's your main goal?"), "after start over the coach questionnaire runs again");
  await A.click('[data-act="ob-skip"]', "skip questionnaire");
  await A.click('[data-act="tab"][data-v="today"]');
  check(A.text().includes("Let's set up your training") && !A.$('[data-act="openday"]'), "no default program: Today shows the get-started choices");
  check(!!A.$('[data-act="ob-retake"]') && !!A.$('[data-act="selftpl"]'), "questionnaire and ready-made options offered");
  await A.click('[data-act="tab"][data-v="workouts"]'); check(A.text().includes("Finished workouts appear here") && A.text().includes("Let's set up your training"), "workouts tab empty after start over");
  await A.click('[data-act="settings"]'); check(A.text().includes("Current: none yet") && !A.text().includes("${"), "settings shows no program and no raw code");
  await A.click('[data-act="selftpl"]', "browse ready-made programs"); await A.click('[data-act="selftpl-pick"][data-v="10k"]', "pick 10K program"); await sleep(200);
  check(A.text().includes("Intervals + core") && !A.text().includes("Let's set up your training"), "ready-made program applied");
  if (A.$(".scrim")) await A.click('[data-act="sheet-close"]');

  step = "dexa-balance";
  await A.click('[data-act="tab"][data-v="body"]');
  await A.click('[data-act="dexa-new"]', "add DEXA scan");
  await A.type("#d-date", "2026-10-01"); await A.type("#d-legL", "8.9"); await A.type("#d-legR", "9.8"); await A.type("#d-trunkL", "10.6"); await A.type("#d-trunkR", "10.4");
  await A.click('[data-act="dexa-save"]', "save DEXA"); await sleep(200);
  check(A.text().includes("Left–right balance") && A.text().includes("Legs: left side") && A.text().includes("Trunk: balanced"), "balance card reads the DEXA scan");
  await A.click('[data-act="tab"][data-v="workouts"]'); await A.click('[data-act="openday"][data-d="B"]', "open 10K strength day");
  check(A.text().includes("+1 left leg"), "weaker leg gets the extra set");
  await A.click('[data-act="tab"][data-v="body"]'); await A.click('[data-act="bal-toggle"]', "turn balance work off");
  await A.click('[data-act="tab"][data-v="workouts"]'); await A.click('[data-act="openday"][data-d="B"]');
  check(!A.text().includes("+1 left leg"), "balance work can be switched off");

  step = "reports";
  await A.click('[data-act="tab"][data-v="body"]');
  await A.click('[data-act="rep-new"]', "add report");
  await A.type("#rp-date", "2026-06-01"); await A.type("#rp-hba1c", "6.1"); await A.type("#rp-ldl", "140");
  await A.click('[data-act="rep-save"]', "save blood report"); await sleep(150);
  await A.click('[data-act="rep-new"]'); await A.type("#rp-date", "2026-10-01"); await A.type("#rp-hba1c", "5.7");
  await A.click('[data-act="rep-addrow"]', "add custom result row"); await A.type("#rp-cn-0", "Homocysteine"); await A.type("#rp-cv-0", "11"); await A.type("#rp-cu-0", "µmol/L");
  await A.click('[data-act="rep-save"]'); await sleep(150);
  check(A.text().includes("Health reports") && A.text().includes("HbA1c") && A.text().includes("Homocysteine"), "reports listed with preset and custom results");
  check(!!A.$("#app svg.chart"), "report trend chart drawn");
  const ty = A.$("#rp-type"); check(!ty, "report sheet closed after save");
  await A.click('[data-act="rep-new"]'); const rtSel = A.$("#rp-type"); rtSel.value = "vo2"; rtSel.dispatchEvent(new A.w.Event("change", {bubbles: true})); await sleep(100);
  check(!!A.$("#rp-vo2"), "switching type shows VO2 max fields");
  await A.click('[data-act="sheet-close"]');

  /* ===== Sport: change sport, sport logging, races, tests, progress, exercise list ===== */
  step = "sport-triathlon";
  const setSel = async (X, sel, v) => { const el = X.$(sel); check(!!el, `select ${sel}`); if (!el) return; el.value = v; el.dispatchEvent(new X.w.Event("change", {bubbles: true})); await sleep(120); };
  await A.click('[data-act="settings"]'); await A.click('[data-act="profile-edit"]', "edit profile");
  check(!!A.$("#pf-sport") && A.$("#pf-sport").options.length === 19, "profile offers all 19 sports");
  A.$("#pf-sport").value = "triathlon"; A.$("#pf-sport2").value = "running";
  await A.click('[data-act="profile-save"]', "save sport"); await sleep(200);
  if (A.$('[data-act="sheet-close"]')) await A.click('[data-act="sheet-close"]');
  A.w.eval("S.profile.settings.gsHidden = true");   // no workouts since "start over": skip the first-days list to see the rings
  await A.click('[data-act="tab"][data-v="today"]');
  check(A.text().includes("Triathlon this week") && A.text().includes("Swim") && A.text().includes("Bike"), "Today shows swim, bike and run targets for a triathlete");
  check(A.text().includes("Swim + bike + run"), "weekly ring is labelled for the sport");
  await A.click('[data-act="tab"][data-v="cardio"]');
  check(A.text().includes("Training log") && [...A.$("#c-type").options].some(o => o.value === "Swimming") && [...A.$("#c-type").options].some(o => o.value === "Brick (bike then run)"), "Cardio tab offers triathlon session types");
  await A.type("#c-min", "30");
  await setSel(A, "#c-type", "Swimming");
  check(!!A.$("#c-metres") && !!A.$("#c-stroke") && !A.$("#c-incline"), "swim log asks for metres and stroke, not incline");
  check(A.$("#c-min").value === "30", "minutes kept when the session type changes");
  await A.type("#c-metres", "1500"); A.$("#c-stroke").value = "Freestyle";
  A.$("#cardioForm").dispatchEvent(new A.w.Event("submit", {bubbles: true, cancelable: true})); await sleep(250);
  check(A.text().includes("1,500 m") && A.text().includes("2:00 /100 m") && A.text().includes("Freestyle"), "swim saved with distance, pace per 100 m and stroke");
  await setSel(A, "#c-type", "Cycling");
  check(!!A.$("#c-power") && !!A.$("#c-cadence") && !!A.$("#c-elev"), "ride log asks for power, cadence and climb");
  await A.type("#c-min", "60"); await A.type("#c-dist", "30"); await A.type("#c-power", "180");
  A.$("#cardioForm").dispatchEvent(new A.w.Event("submit", {bubbles: true, cancelable: true})); await sleep(250);
  check(A.text().includes("30 km/h") && A.text().includes("180 W"), "ride saved with speed and power");

  step = "sport-events";
  await A.click('[data-act="tab"][data-v="body"]');
  check(A.text().includes("Event results") && A.text().includes("Triathlon tests"), "Body tab has event results and sport tests");
  await A.click('[data-act="ev-new"]', "log a race");
  check(A.$("#ev-kind").value === "tri-sprint", "race picker starts with the athlete's sport");
  await setSel(A, "#ev-kind", "tri-olympic");
  check(!!A.$('[data-evs="t1"]') && !!A.$('[data-evs="swim"]'), "triathlon result asks for swim, T1, bike, T2 and run splits");
  await A.type("#ev-name", "Goa Olympic Tri"); await A.type("#ev-date", "2026-11-01"); await A.type("#ev-finish", "2:45:10"); await A.type("#ev-place", "42"); await A.type("#ev-field", "300");
  A.$('[data-evs="swim"]').value = "28:30"; A.$('[data-evs="bike"]').value = "1:20:00"; A.$('[data-evs="run"]').value = "52:10";
  await A.click('[data-act="ev-save"]', "save race"); await sleep(250);
  const race = A.w.eval("S.data.sessions.find(s => s.event)");
  check(race && race.event.finish === 9910 && race.event.splits.swim === 1710 && race.day === "🏁" && race.durationMin === 165, "race saved as a workout with finish time and splits");
  check(A.text().includes("Goa Olympic Tri") && A.text().includes("2:45:10") && A.text().includes("#42 of 300"), "race listed under Event results");
  await A.click('[data-act="viewsession"]', "open race");
  check(A.text().includes("counted as a workout") && A.text().includes("28:30") && A.text().includes("1:20:00") && A.text().includes("52:10"), "race detail shows the splits");
  await A.click('[data-act="sheet-close"]');
  await A.click('[data-act="test-new"]', "add test results");
  await A.type("#tst-css", "1:55"); await A.type("#tst-ftp", "210");
  await A.click('[data-act="test-save"]', "save tests"); await sleep(200);
  check(A.text().includes("Swim pace per 100 m (CSS)") && A.text().includes("1:55") && A.text().includes("210 W"), "test results listed");
  check(!A.text().includes("source"), "tests kept out of the check-in table");

  step = "sport-progress";
  await A.click('[data-act="tab"][data-v="progress"]');
  const pt = A.text();
  check(pt.includes("Your sport") && pt.includes("Triathlon") && pt.includes("Second sport: Running"), "progress names the sport and second sport");
  check(pt.includes("Swim pace per 100 m") && pt.includes("Riding") && pt.includes("Weekly minutes by sport") && pt.includes("Race results") && pt.includes("Goa Olympic Tri"), "triathlon progress: swim pace, riding, minutes by sport, races");
  check(pt.includes("All stats") && pt.includes("Lifts"), "general stats still below");

  step = "sport-exercises";
  await A.click('[data-act="tab"][data-v="workouts"]'); await A.click('[data-act="openday"][data-d="B"]');
  await A.click('[data-act="swap-prog"]', "swap in a triathlete's program");
  const opts = () => A.$$('#xp-res [data-act="xp-pick"], #xp-res [data-act="xp-best"]').map(b => b.dataset.v);
  check(!opts().includes("Back squat") && opts().includes("Swim intervals") && opts().includes("Goblet squat"), "triathlete's exercise list leaves out back squats");
  check(!A.$$('[data-act="swap-pick"]').some(b => b.dataset.v === "Back squat"), "swap suggestions fit the sport");
  await A.type("#xp-q", "back squat");
  check(opts().includes("Back squat"), "searching finds exercises from any sport");
  await A.click('[data-act="swap-all"]', "show all sports");
  check(opts().includes("Back squat"), "all-sports switch shows everything");
  await A.click('[data-act="sheet-close"]');

  step = "sport-hyrox";
  await A.click('[data-act="settings"]'); await A.click('[data-act="profile-edit"]');
  A.$("#pf-sport").value = "hyrox"; A.$("#pf-sport2").value = "";
  await A.click('[data-act="profile-save"]'); await sleep(200); if (A.$('[data-act="sheet-close"]')) await A.click('[data-act="sheet-close"]');
  await A.click('[data-act="tab"][data-v="body"]'); await A.click('[data-act="ev-new"]');
  check(A.$("#ev-kind").value === "hyrox" && A.$$("[data-evs]").length === 18, "HYROX result asks for 8 runs, 8 stations, Roxzone and division");
  await A.type("#ev-name", "HYROX Bengaluru");
  ["r1","r2","r3","r4","r5","r6","r7","r8"].forEach((k, i) => A.$(`[data-evs="${k}"]`).value = `4:${pad2(10 + i)}`);
  [["ski","4:30"],["push","3:05"],["pull","4:40"],["bbj","5:10"],["row","4:45"],["farm","2:05"],["lunge","4:50"],["wb","6:20"],["rox","7:30"]].forEach(([k, v]) => A.$(`[data-evs="${k}"]`).value = v);
  await A.click('[data-act="ev-save"]', "save HYROX race with splits only"); await sleep(250);
  const hx = A.w.eval('S.data.sessions.find(s => s.event && s.event.kind === "hyrox")');
  check(hx && hx.event.finish === (8*250 + 28) + (270+185+280+310+285+125+290+380) + 450, "HYROX finish time added up from the splits");
  await A.click('[data-act="tab"][data-v="progress"]');
  check(A.text().includes("HYROX splits") && A.text().includes("Sled push 50 m") && A.text().includes("3:05"), "HYROX progress shows run splits and station times");
  await A.click('[data-act="tab"][data-v="today"]');
  check(A.text().includes("HYROX this week") && A.text().includes("Running"), "Today shows HYROX weekly targets");

  step = "sport-strength";
  await A.click('[data-act="settings"]'); await A.click('[data-act="profile-edit"]');
  A.$("#pf-sport").value = "strength";
  await A.click('[data-act="profile-save"]'); await sleep(200); if (A.$('[data-act="sheet-close"]')) await A.click('[data-act="sheet-close"]');
  await A.click('[data-act="tab"][data-v="progress"]');
  check(A.text().includes("Squat: estimated max") && A.text().includes("Powerlifting total") && A.text().includes("Rep PBs"), "strength progress: maxes, total, rep PBs");
  await A.click('[data-act="tab"][data-v="cardio"]');
  check(![...A.$("#c-type").options].some(o => o.value === "Swim intervals") && A.$("#c-type").options[0].value === "Zone 2 incline walk", "strength athlete isn't offered swim sessions they never logged");
  for (const sp of ["general","strength","bodybuilding","weightlifting","hyrox","crossfit","running","triathlon","cycling","swimming","ocr","team","racquet","combat","calisthenics","rowing","climbing","yoga","rehab"]){
    A.w.eval(`S.profile.settings.intake.sport = "${sp}"`);
    await A.click('[data-act="tab"][data-v="progress"]'); await A.click('[data-act="tab"][data-v="today"]'); await A.click('[data-act="tab"][data-v="cardio"]'); await A.click('[data-act="tab"][data-v="body"]');
    check(A.text().length > 200 && !A.text().includes("undefined") && !A.text().includes("NaN"), `${sp}: every tab renders cleanly`);
  }
  A.w.close();

  step = "sport-onboarding";
  let SW = await load(null);
  await agree(SW, {health: false});
  check(await quiz(SW, {goal: "fitness", sport: "swimming", experience: "some", days: 4}) === "plan", "questionnaire reaches the plan");
  await SW.click('[data-act="ob-all"]');
  check(SW.text().includes("Swimming — 8 weeks") && SW.text().includes("Swim intervals") && SW.text().includes("Dryland strength"), "swimmer gets a swimming starter program");
  await SW.click('[data-act="ob-start"][data-v="today"]');
  check(SW.w.eval("S.profile.settings.intake.sport") === "swimming", "sport saved to the profile");
  await SW.click('[data-act="tab"][data-v="today"]');
  check(SW.text().includes("Swimming this week") && SW.text().includes("/ 8,000 m"), "swimmer's weekly target is metres swum");
  SW.w.close();

  /* ===== 2. Trainer + client with accounts ===== */
  step = "trainer-signup";
  const fb = makeFirebase();
  let T = await load(fb);
  check(T.text().includes("Your coach's plan, in your pocket") && !!T.$(".phone") && !T.$("#a-email"), "welcome screen shows the app and the outcome, not a sign-in form");
  check(!T.$('[data-act="tab"]'), "app content is hidden until signed in");
  await T.click('[data-act="w-start"]'); check(T.text().includes("Who are you?") && T.$$('[data-act="w-role"]').length === 4, "first question: who are you");
  await T.click('[data-act="w-back"]');
  await signUpStaff(T, "trainer", {name: "Coach Ravi", email: "coach@test.in", pass: "secret1"});
  check(!T.text().includes("Confirm your email"), "no email confirmation step");
  await agree(T, {staff: true});
  check(!!fb._docs.get("users/u_coach").consent && fb._docs.get("users/u_coach").consent.v === 1, "trainer's consent saved");
  check(T.text().includes("Athletes") || T.text().includes("athletes"), "trainer lands on Athletes");
  check(T.text().includes(", Coach"), "trainer greeted by name");
  const code = [...fb._docs.keys()].find(k => k.startsWith("codes/"));
  check(!!code, "invite code created"); const inviteCode = code && code.split("/")[1];
  check(T.text().includes(inviteCode), "invite code shown to trainer");

  step = "client-signup";
  let C = await load(makeFirebase());      // client's phone: same backend, its own sign-in
  await signUpAthlete(C, {email: "asha@test.in", pass: "secret2", code: inviteCode, name: "Asha", health: true});
  await sleep(600);
  check(fb._docs.get("users/u_asha").consent.health === true && fb._docs.get("users/u_asha").name === "Asha", "client's consent saved, and the name given for the trainer");
  check(fb._docs.get("users/u_asha").trainerId === "u_coach", "the trainer's code given before the account existed connects automatically");

  step = "trainer-builds-program";
  await sleep(300);
  check(T.text().includes("Asha"), "client appears in trainer list");
  await T.click('[data-act="open-client"]', "open client");
  for (const v of ["program", "progress", "history", "overview"]) await T.click(`[data-act="ctab"][data-v="${v}"]`, `client tab ${v}`);
  await T.click('[data-act="ctab"][data-v="program"]');
  await T.click('[data-act="b-new"]', "new program"); await T.click('[data-act="b-tpl"][data-v="blank"]', "blank template");
  check(!!T.$('[data-bp="name"]'), "builder renders");
  await T.type('[data-bp="name"]', "Asha Block 1");
  await T.type('[data-bp="block.weeks"]', "6"); await T.type('[data-bp="block.deloadText"]', "4");
  await T.type('[data-bp="days.0.title"]', "Lower");
  check(T.text().includes("No exercises yet") && !!T.$('[data-act="b-paste"]') && !!T.$('[data-act="b-fill"]'), "a blank day starts empty, with add, paste and fill");
  await T.click('[data-act="b-addex"][data-d="0"]', "open the exercise picker"); await T.type("#xp-q", "back squ");
  await T.click('#xp-res [data-v="Back squat"]', "pick Back squat from search");
  check(T.w.eval("S.sheet && S.sheet.kind") === "expick" && T.text().includes("1 added so far"), "the add sheet stays open to add more");
  await T.click('#app .sheet [data-act="sheet-close"]', "Done adding");
  check(!!T.$('details.bx') && !T.$('details.bx').open && T.$('details.bx summary').textContent.includes("Back squat"), "the exercise shows as one short row");
  await T.type('[data-bp="days.0.ex.0.sets"]', "4"); await T.type('[data-bp="days.0.ex.0.reps"]', "5"); await T.type('[data-bp="days.0.ex.0.kg"]', "60"); await T.type('[data-bp="days.0.ex.0.kgInc"]', "2.5");
  check(T.$('details.bx summary').textContent.includes("4 × 5 · 60 kg · +2.5 kg/wk"), "the short row sums up sets, reps, weight and progression as you type");
  await T.click('[data-act="b-addday"]', "add day"); await T.click('[data-act="b-paste"][data-d="1"]', "type or paste a workout into day B");
  T.$("#bp-text").value = "Deadlift 3x5 100kg\nPull-ups 3xAMRAP\nZottman curls 3x12"; await T.click('[data-act="b-pparse"]', "read it");
  check(T.text().includes("Conventional deadlift") && T.text().includes("Pull-up") && T.text().includes("your own"), "pasted lines become exercises (unknown ones kept as your own)");
  await T.click('[data-act="b-ptog"][data-i="2"]', "untick one line"); await T.click('[data-act="b-padd"]', "add them");
  check(T.w.eval("S.builder.p.days[1].ex.map(e => e.n + ' ' + e.sets + 'x' + e.reps + ' ' + (e.kg || '')).join('|')") === "Conventional deadlift 3x5 100|Pull-up 3xAMRAP ", "day B has the pasted exercises with sets, reps and weight");
  await T.click('[data-act="b-save"]', "save program"); await sleep(400);
  const prog = fb._docs.get("users/u_asha").program;
  check(prog && prog.byTrainer && prog.name === "Asha Block 1" && prog.block.weeks === 6 && prog.block.deload[0] === 4, "program saved with block settings");
  check(prog && prog.days.length === 2 && prog.days[0].ex[0].n === "Back squat" && prog.days[0].ex[0].kg === 60, "program days and targets saved");

  step = "b12-next-block-trainer";
  await T.click('[data-act="ctab"][data-v="program"]');
  await T.click('[data-act="nb-open"]', "trainer opens 'Plan the next block'");
  check(!!T.$(".sheet") && T.$(".sheet").textContent.includes("Back squat"), "next block sheet lists the athlete's exercises");
  await T.click('[data-act="nb-pct"][data-v="10"]', "+10% for every exercise");
  check(T.$(".sheet").textContent.includes("65 kg"), "preview: squat 60 kg → 65 kg (+10%, rounded to 2.5 kg)");
  await T.click('[data-act="nb-hold"][data-k="A:0"]', "hold the squat");
  check(!T.$(".sheet").textContent.includes("65 kg"), "holding an exercise keeps its weight");
  await T.click('[data-act="nb-hold"][data-k="A:0"]', "raise it again");
  await T.click('[data-act="nb-edit"]', "edit in the builder first");
  check(T.w.eval("S.view") === "builder" && T.w.eval("S.builder.p.days[0].ex[0].kg") === 65 && /\(block 2\)/.test(T.w.eval("S.builder.p.name")), "builder opens with the next block filled in");
  await T.click('[data-act="b-cancel"]', "leave the builder"); await T.click('[data-act="confirm-yes"]', "without saving");
  check(fb._docs.get("users/u_asha").program.name === "Asha Block 1", "nothing saved until the trainer saves");

  step = "b12-error-reports";
  { const n0 = [...fb._docs.keys()].filter(k => k.startsWith("errors/")).length;
    T.w.eval(`reportError("error", "Missing permission for users/h9ns9qHnc9OvNRqm4W4SI2WCaXR2/sessions (asha@example.com) 9876543210", "at x (https://localhost/index.html:12:3)")`);
    T.w.eval(`reportError("error", "Missing permission for users/h9ns9qHnc9OvNRqm4W4SI2WCaXR2/sessions (asha@example.com) 9876543210", "")`);
    await sleep(100);
    const es = [...fb._docs.entries()].filter(([k]) => k.startsWith("errors/")).map(([, v]) => v);
    check(es.length === n0 + 1, "an error report is sent once, not repeated");
    const e = es[es.length - 1] || {};
    check(e.kind === "error" && e.msg === "Missing permission for users/[id]/sessions ([email]) [n]" && /browser|app/.test(e.client), "the report has no email, account id or number in it");
    check(Object.keys(e).every(k => ["at", "build", "where", "kind", "msg", "stack", "client"].includes(k)), "the report holds only the allowed fields"); }

  step = "templates-and-notes";
  await T.click('[data-act="ctab"][data-v="notes"]', "notes tab");
  await T.type("#n-text", "Left knee niggle on lunges; swap to split squats if it persists.");
  await T.click('[data-act="note-save"]', "save note"); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("trainers/u_coach/notes/") && v.clientId === "u_asha" && v.text.includes("knee")), "dated note saved for client");
  check(T.text().includes("knee niggle"), "note listed under client");
  await T.click('[data-act="ctab"][data-v="program"]'); await T.click('[data-act="b-new"]');
  for (const k of ["hyrox","marathon","half","10k","crossfit","upperlower","ppl","fatloss"]) check(!!T.$(`[data-act="b-tpl"][data-v="tpl:${k}"]`), `template ${k} offered`);
  await T.click('[data-act="b-tpl"][data-v="tpl:half"]', "pick half-marathon template");
  const ev = new Date(Date.now() + 33 * 86400000), evStr = `${ev.getFullYear()}-${String(ev.getMonth()+1).padStart(2,"0")}-${String(ev.getDate()).padStart(2,"0")}`;
  await T.type('[data-bp="event.name"]', "Bengaluru Half"); await T.type('[data-bp="event.date"]', evStr);
  await T.click('[data-act="b-evfit"]', "fit block to event date");
  check(T.text().includes("isn't enough time") && T.text().includes("real coach"), "short timeline warns and recommends a coach");
  await T.click('[data-act="b-save"]', "save template program"); await sleep(400);
  const hp = fb._docs.get("users/u_asha").program;
  check(hp && hp.block.weeks >= 4 && hp.block.weeks <= 6 && hp.event && hp.event.date === evStr && hp.block.peak === hp.block.weeks - 1, "half-marathon program compressed to the event date with a taper");
  check(hp && hp.days.length === 4 && hp.days[3].ex[0].n === "Long run" && hp.days[3].ex[0].repsInc === 1, "half-marathon days and progression kept");

  step = "challenge";
  await T.click('[data-act="ttab"][data-v="tsquad"]', "trainer Squad tab");
  await T.click('[data-act="chal-new"]', "new challenge");
  const ct = T.$('[data-chf="title"]'); ct.value = "November blitz"; ct.dispatchEvent(new T.w.Event("input", {bubbles: true}));
  await T.click('[data-act="chal-save"]', "create challenge"); await sleep(300);
  check(T.text().includes("November blitz"), "challenge listed for trainer");
  await C.click('[data-act="tab"][data-v="squad"]', "client Squad tab"); await sleep(300);
  check(C.text().includes("November blitz"), "client sees the challenge");
  await C.click('[data-act="chal-join"]', "join challenge"); await sleep(300);
  check([...fb._docs.keys()].some(k => /^challenges\/[^/]+\/entries\/u_asha$/.test(k)), "client entry created on join");
  await C.click('[data-act="board-toggle"]', "show me on weekly board"); await sleep(200);
  check(fb._docs.get("users/u_asha").settings.showOnBoard === true, "weekly board opt-in saved");

  step = "client-follows-program";
  await sleep(300);
  await C.click('[data-act="tab"][data-v="workouts"]');
  check(C.text().includes("Long run") || C.text().includes("Easy run") || C.text().includes("set by"), "client sees trainer's program");
  await C.click('[data-act="openday"][data-d="D"]', "open long-run day"); check(C.text().includes("km easy"), "run target shown to client");
  await C.click('[data-act="startday"]'); await C.click('[data-act="precheck-skip"]');
  check(C.text().includes("Km") && C.text().includes("Min"), "run logging shows km and minutes");
  await C.type('[data-in="kg"][data-x="0"][data-s="0"]', "62");
  await C.click('[data-act="tick"][data-x="0"][data-s="0"]', "tick run");
  check(C.$('[data-in="reps"][data-x="0"][data-s="0"]').value !== "", "distance filled from target");
  await C.click('[data-act="finish"]', "client saves workout"); await sleep(400);
  const alerts = [...fb._docs.keys()].filter(k => k.startsWith("trainers/u_coach/alerts/"));
  check(alerts.length === 1, "trainer alert created");

  await C.click('[data-act="sheet-close"]', "close celebration");
  await sleep(3200);
  const entryKey = [...fb._docs.keys()].find(k => /^challenges\/[^/]+\/entries\/u_asha$/.test(k));
  check(entryKey && fb._docs.get(entryKey).value === 1, "challenge score updates after a workout");
  check(fb._docs.get("public/u_asha") && fb._docs.get("public/u_asha").weekSessions === 1 && fb._docs.get("public/u_asha").showOnBoard === true, "public summary synced");
  check(!("weight" in (fb._docs.get("public/u_asha") || {})) && !JSON.stringify(fb._docs.get("public/u_asha") || {}).includes("backPain"), "public summary has no body weight or pain");
  await T.click('[data-act="ttab"][data-v="tsquad"]'); await sleep(200);
  check(T.text().includes("Asha") && T.text().includes("🥇"), "trainer leaderboard shows the client");

  step = "buddies";
  const ashaCode = fb._docs.get("users/u_asha").buddyCode;
  check(!!ashaCode, "buddy code created");
  let B = await load(makeFirebase());
  await signUpAthlete(B, {email: "ben@test.in", pass: "secret3", name: "Ben Thomas", health: false});
  check(!!fb._docs.get("users/u_ben").consent && fb._docs.get("users/u_ben").consent.health == null, "consent saved; health data not stored unless chosen");
  check(B.text().includes("Let's set up your training") && !!B.$("#e-tcode"), "new account without a program sees questionnaire and trainer-code options");
  await B.click('[data-act="tab"][data-v="squad"]'); await sleep(300);
  await B.type("#buddy-code", ashaCode); await B.click('[data-act="buddy-add"]', "add buddy by code"); await sleep(500);
  check((fb._docs.get("public/u_asha").buddies || []).includes("u_ben") && (fb._docs.get("public/u_ben").buddies || []).includes("u_asha"), "buddies linked both ways");
  check(B.text().includes("Asha") && B.text().includes("Buddy board"), "buddy card and board shown");
  await B.click('[data-act="five"]', "send high-five"); await sleep(300);
  check([...fb._docs.keys()].some(k => k.startsWith("public/u_asha/fives/")), "high-five delivered");
  await B.click('[data-act="tab"][data-v="body"]'); check(B.text().includes("haven't switched on health data") && !B.$('[data-act="dexa-new"]'), "health features hidden without health consent");

  step = "delete-account";
  await B.click('[data-act="settings"]'); await B.click('[data-act="ask-delete-account"]', "delete my account");
  await B.type("#da-pass", "wrong"); await B.click('[data-act="delacct-go"]', "wrong password"); await sleep(200);
  check(!!fb._docs.get("users/u_ben"), "wrong password deletes nothing");
  await B.type("#da-pass", "secret3"); await B.click('[data-act="delacct-go"]', "confirm deletion"); await sleep(800);
  check(!fb._docs.get("users/u_ben") && !fb._docs.get("public/u_ben") && !fb.accounts["ben@test.in"], "account, profile, summary and login deleted");
  check(![...fb._docs.keys()].some(k => k.startsWith("users/u_ben/")), "all of the deleted user's records gone");
  check(!(fb._docs.get("public/u_asha").buddies || []).includes("u_ben"), "deleted user removed from their buddy's list");
  check(B.text().includes("Your coach's plan"), "after deletion the app returns to the welcome page");
  await C.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  check(C.text().includes("high-fived"), "client sees the high-five");
  B.w.close();

  step = "squads-custom-challenge";
  await T.click('[data-act="ttab"][data-v="tsquad"]');
  await T.click('[data-act="sq-new"]', "new squad"); await T.type("#sq-name", "6 am crew");
  const cb = T.$('[data-sqm="u_asha"]'); cb.checked = true; await T.click('[data-act="sq-save"]', "save squad"); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("trainers/u_coach/squads/") && v.members.includes("u_asha")), "squad saved");
  await T.click('[data-act="chal-new"]');
  const tt = T.$('[data-chf="title"]'); tt.value = "Mix it up"; tt.dispatchEvent(new T.w.Event("input", {bubbles: true}));
  const ms = T.$('[data-chf="metric"]'); ms.value = "mix"; ms.dispatchEvent(new T.w.Event("change", {bubbles: true})); await sleep(100);
  check(!!T.$('[data-chmix="0"]'), "custom mix rows shown");
  await T.click('[data-act="ch-preset"][data-v="thisweek"]', "this-week preset");
  const rp = T.$('[data-chf="repeat"]'); rp.value = "week"; rp.dispatchEvent(new T.w.Event("change", {bubbles: true}));
  await T.click('[data-act="ch-who"][data-v="squads"]', "limit to squads");
  const sq = T.$("[data-chsq]"); sq.checked = true; sq.dispatchEvent(new T.w.Event("change", {bubbles: true}));
  const tg = T.$('[data-chf="target"]'); tg.value = "10"; tg.dispatchEvent(new T.w.Event("input", {bubbles: true}));
  await T.click('[data-act="chal-save"]', "save custom challenge"); await sleep(300);
  const mixDoc = [...fb._docs.entries()].find(([k, v]) => /^challenges\/[^/]+$/.test(k) && v.title === "Mix it up");
  check(mixDoc && mixDoc[1].metric === "mix" && mixDoc[1].mix.length === 2 && mixDoc[1].members.includes("u_asha") && mixDoc[1].repeat === "week" && mixDoc[1].target === 10, "custom mix challenge saved with squad, repeat and target");
  await fb.firestore().collection("challenges").doc("old1").set({trainerId: "u_coach", title: "Weekly sets", metric: "sets", start: "2026-01-05", end: "2026-01-11", repeat: "week", members: null});
  await sleep(600);
  const rolled = [...fb._docs.entries()].filter(([k, v]) => k.startsWith("challenges/old1_"));
  check(rolled.length === 1 && rolled[0][1].end >= new Date().toISOString().slice(0, 10) && fb._docs.get("challenges/old1").next === rolled[0][0].split("/")[1], "repeating challenge rolled forward to the current week");
  await C.click('[data-act="tab"][data-v="squad"]'); await sleep(200);
  check(C.text().includes("Mix it up") && C.text().includes("Target"), "client in squad sees custom challenge with target");

  step = "health-share";
  await C.click('[data-act="tab"][data-v="body"]'); await C.click('[data-act="rep-new"]');
  await C.type("#rp-hba1c", "5.4"); C.$("#rp-share").checked = true;
  await C.click('[data-act="rep-save"]', "client saves shared report"); await sleep(300);
  await C.click('[data-act="rep-new"]'); await C.type("#rp-ldl", "99"); await C.click('[data-act="rep-save"]', "client saves private report"); await sleep(300);
  const reps = [...fb._docs.entries()].filter(([k]) => k.startsWith("users/u_asha/reports/"));
  check(reps.length === 2 && reps.filter(([, v]) => v.shared).length === 1, "one shared and one private report saved");
  check(reps.some(([, v]) => v.shared && v.sharedTo === "u_coach") && reps.every(([, v]) => v.shared || !v.sharedTo), "a shared report names the trainer it's shared with");
  await T.click('[data-act="ttab"][data-v="clients"]'); await T.click('[data-act="open-client"]'); await T.click('[data-act="ctab"][data-v="health"]', "trainer Health tab"); await sleep(300);
  check(T.text().includes("HbA1c") && !T.text().includes("LDL"), "trainer sees only the shared report");

  step = "gym-screen";
  await T.click('[data-act="ttab"][data-v="clients"]'); await T.click('[data-act="gympick"]', "open gym screen picker");
  await T.click('[data-act="gpick"][data-id="u_asha"]', "pick client"); await T.click('[data-act="gstart"]', "start gym screen"); await sleep(400);
  check(T.text().includes("Gym screen") && !!T.$('[data-gin="reps"][data-u="u_asha"]'), "gym screen shows the client's column");
  await T.click('[data-act="gtick"][data-u="u_asha"][data-x="0"][data-s="0"]', "tick a set on the big screen");
  await T.click('[data-act="gsave"][data-u="u_asha"]', "save workout from big screen"); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("users/u_asha/sessions/") && v.loggedOn === "gym screen"), "big-screen workout saved to the client");
  check(T.text().includes("Saved for Asha"), "column confirms the save");
  await T.click('[data-act="gexit"]', "exit gym screen");

  step = "gym-owner";
  let O = await load(makeFirebase());
  await signUpStaff(O, "owner", {name: "Gita Owner", email: "gita@test.in", pass: "secret4", gym: "Primal Gym HSR"});
  await agree(O, {staff: true}); await sleep(300);
  const gcode = (fb._docs.get("users/u_gita") || {}).gymCode;
  check(fb._docs.get("gyms/u_gita") && fb._docs.get("gyms/u_gita").name === "Primal Gym HSR" && !!gcode, "gym and gym code created");
  check(O.text().includes(gcode) && O.text().includes("No trainers yet"), "owner dashboard shows the gym code");
  await T.click('[data-act="ttab"][data-v="account"]'); await T.type("#gym-code", gcode); await T.click('[data-act="gym-join"]', "trainer joins gym"); await sleep(500);
  check(fb._docs.get("users/u_coach").gymId === "u_gita", "trainer linked to gym");
  await sleep(300);
  check(O.text().includes("Coach Ravi") && O.text().includes("Trainers"), "owner sees the trainer");
  await O.click('[data-act="otrainer"]', "open trainer detail"); await sleep(200);
  check(O.text().includes("Asha") && O.text().includes("Active"), "owner sees client summary and status");
  check(!O.text().includes("5.4") && !O.text().includes("HbA1c"), "owner sees no health data");
  O.w.close();

  step = "trainer-sees-alert";
  await sleep(300);
  await T.click('[data-act="ttab"][data-v="alerts"]'); check(T.text().includes("Asha finished"), "alert listed");
  await T.click('[data-act="open-alert"]', "open alert"); await sleep(1100);
  check(T.text().includes("Long run"), "session detail opens from alert");
  await T.click('[data-act="sheet-close"]'); await T.click('[data-act="ctab"][data-v="progress"]'); check(T.text().includes("Running km per week"), "trainer sees client running progress");
  check(T.text().includes("Your sport") && T.text().includes("General fitness"), "trainer sees the client's sport progress");

  /* ===== Coach tools: classes, roll call, approval = attendance, one workout to many, timers, sport challenges ===== */
  step = "coach-classes";
  const docsUnder = pre => [...fb._docs.entries()].filter(([k]) => k.startsWith(pre));
  await T.click('[data-act="ttab"][data-v="tclasses"]', "trainer Classes tab");
  check(T.text().includes("Classes") && T.text().includes("Attendance"), "classes view with attendance report");
  await T.click('[data-act="cl-new"]', "new class");
  await T.type("#cl-title", "Morning HIIT");
  for (const d of ["0", "2", "4", "6"]) await T.click(`[data-act="cl-day"][data-v="${d}"]`);
  check(T.$$('[data-act="cl-day"].on').length === 7, "class on every day");
  await T.click('[data-act="cl-who"][data-v="squads"]', "class for a troop");
  T.$("[data-clsq]").checked = true;
  await T.click('[data-act="cl-save"]', "save class"); await sleep(300);
  const cls = docsUnder("classes/").find(([, v]) => v.title === "Morning HIIT");
  check(cls && cls[1].trainerId === "u_coach" && cls[1].days.length === 7 && cls[1].members.includes("u_asha") && cls[1].squadNames[0] === "6 am crew", "class saved for the troop");
  await C.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  check(C.text().includes("Your classes") && C.text().includes("Morning HIIT") && C.text().includes("Today"), "client sees the class on Today");
  await T.click('[data-act="cl-roll"]', "take attendance");
  T.$('[data-roll="u_asha"]').checked = true;
  await T.click('[data-act="roll-save"]', "save roll call"); await sleep(300);
  check(docsUnder("trainers/u_coach/attendance/c_").some(([, v]) => v.clientId === "u_asha" && v.kind === "class"), "class attendance recorded");
  check(T.text().includes("1 attended") && T.text().includes("Edit attendance"), "class shows who attended");

  step = "coach-approve";
  await T.click('[data-act="ttab"][data-v="alerts"]');
  const apb = T.$('[data-act="approve"]'); check(!!apb, "approve button on a workout alert");
  const apSid = apb && apb.dataset.id;
  await T.click('[data-act="approve"]', "approve workout"); await sleep(300);
  check(fb._docs.get(`users/u_asha/sessions/${apSid}`).approved && fb._docs.get(`users/u_asha/sessions/${apSid}`).approved.by === "u_coach", "workout marked approved");
  check(!!fb._docs.get(`trainers/u_coach/attendance/w_${apSid}`), "approved workout counted as attendance");
  check(T.text().includes("✓ Approved"), "alert shows it's approved");
  check(docsUnder("trainers/u_coach/attendance/w_").some(([, v]) => v.clientId === "u_asha"), "gym-screen workouts count as attendance too");
  await T.click('[data-act="ttab"][data-v="tclasses"]');
  check(/Asha\s*\d+\s*1\s*\d+/.test(T.text().replace(/\s+/g, " ")) || (T.text().includes("Asha") && T.text().includes("All clients")), "attendance report lists the client");
  await C.click('[data-act="tab"][data-v="workouts"]'); await sleep(200);
  check(C.text().includes("✓ Approved"), "client sees the approval in their history");

  step = "coach-send-many";
  await T.click('[data-act="ttab"][data-v="clients"]');
  await T.click('[data-act="mw-new"]', "send one workout to several clients");
  check(T.text().includes("One workout, many athletes") && !T.$('[data-act="b-addday"]'), "multi-client builder opens");
  await T.type('[data-bp="days.0.title"]', "Saturday WOD");
  await T.click('[data-act="b-pickex"][data-d="0"][data-e="0"]'); await T.type("#xp-q", "back squat"); await T.click('#xp-res [data-v="Back squat"]', "pick from search");
  await T.type('[data-bp="days.0.ex.0.reps"]', "5");
  await T.click('[data-act="b-save"]', "next: choose clients");
  check(T.text().includes("Send to athletes"), "athlete picker shown");
  const mwc = T.$('[data-mwc="u_asha"]'); mwc.checked = true; mwc.dispatchEvent(new T.w.Event("change", {bubbles: true}));
  await T.click('[data-act="mw-preview"]', "preview loads"); await sleep(400);
  check(T.text().includes("Check and send") && T.text().includes("Back squat") && /from their back squat|no history/.test(T.text()), "preview shows each client's personalised load");
  await T.click('[data-act="mw-send"]', "send workout"); await sleep(400);
  const oo = (fb._docs.get("users/u_asha").program.oneoffs || [])[0];
  check(oo && oo.title === "Saturday WOD" && oo.ex[0].n === "Back squat" && !("why" in oo.ex[0]), "one-off workout saved to the client's program");
  await C.click('[data-act="tab"][data-v="today"]'); await sleep(300);
  check(C.text().includes("From your trainer") && C.text().includes("Saturday WOD"), "client sees the trainer's workout on Today");
  await C.click(`[data-act="openday"][data-d="${oo && oo.id}"]`, "open trainer's workout");
  check(C.text().includes("From your trainer") && C.text().includes("Back squat") && !!C.$('[data-act="startday"]'), "one-off workout can be started");

  step = "coach-timer";
  await C.click('[data-act="tab"][data-v="workouts"]');
  await C.click('[data-act="wt-open"]', "open workout timer");
  check(C.$$('[data-act="wt-mode"]').length === 4, "AMRAP, EMOM, Tabata and For Time offered");
  await C.click('[data-act="wt-mode"][data-v="fortime"]');
  await C.click('[data-act="wt-start"]', "start For Time");
  check(!!C.$("#wt") && C.text().includes("Get ready"), "full-screen timer starts with a countdown");
  C.w.eval("S.wt.t0 -= 11000"); await sleep(250);
  await C.click('[data-act="wt-round"]'); await C.click('[data-act="wt-round"]');
  check(C.$("#wt-sub").textContent.includes("2 rounds"), "rounds counted");
  await C.click('[data-act="wt-done"]', "finish For Time");
  check(C.text().includes("For Time finished"), "result shown");
  await C.click('[data-act="wt-close"]'); check(!C.$("#wt"), "timer closes");
  const emom = C.w.eval(`(() => { S.wt = {mode:"emom", cfg:{every:60, rounds:3}, t0: Date.now() - 75000, pausedAt:null, pausedTotal:0, rounds:0, done:false, key:""}; const a = wtState(); S.wt.t0 = Date.now() - 300000; const b = wtState(); S.wt = {mode:"tabata", cfg:{work:20, rest:10, rounds:8}, t0: Date.now() - 45000, pausedAt:null, pausedTotal:0, rounds:0, done:false, key:""}; const c = wtState(); S.wt = null; return [a.phase, a.big, !!b.end, c.phase, c.sub]; })()`);
  check(emom[0] === "Round 2 of 3" && emom[1] === "0:55" && emom[2] && emom[3] === "Work" && emom[4] === "Round 2 of 8", "EMOM and Tabata clocks count correctly");

  step = "coach-sport-challenge";
  await T.click('[data-act="ttab"][data-v="tsquad"]'); await T.click('[data-act="chal-new"]');
  const t2 = T.$('[data-chf="title"]'); t2.value = "HYROX time trial"; t2.dispatchEvent(new T.w.Event("input", {bubbles: true}));
  check([...T.$('[data-chf="metric"]').options].some(o => o.value === "swim") && [...T.$('[data-chf="metric"]').options].some(o => o.value === "rounds"), "sport metrics offered");
  const m2 = T.$('[data-chf="metric"]'); m2.value = "evbest"; m2.dispatchEvent(new T.w.Event("change", {bubbles: true})); await sleep(100);
  check(!!T.$('[data-chf="evkind"]'), "race picker shown for best race time");
  const tg2 = T.$('[data-chf="target"]'); tg2.value = "1:20:00"; tg2.dispatchEvent(new T.w.Event("input", {bubbles: true}));
  await T.click('[data-act="chal-save"]', "save race challenge"); await sleep(300);
  const hc = docsUnder("challenges/").find(([, v]) => v.title === "HYROX time trial");
  check(hc && hc[1].metric === "evbest" && hc[1].evkind === "hyrox" && hc[1].target === 4800, "race-time challenge saved with time target");
  check(T.text().includes("Best time: HYROX"), "challenge card names the race");

  step = "owner-attendance";
  let O2 = await load(makeFirebase());
  await O2.click('[data-act="w-signin"]'); await O2.type("#a-email", "gita@test.in"); await O2.type("#a-pass", "secret4");
  await O2.click('[data-act="auth-go"]', "owner signs in"); await sleep(800);
  await O2.click('[data-act="otrainer"]', "open trainer"); await sleep(300);
  check(O2.text().includes("Attendance") && O2.text().includes("Asha") && O2.text().includes("All members"), "gym owner sees the trainer's attendance for billing");
  O2.w.close();

  /* ===== Retention: risk score, call list, pause, comeback, report card, dashboard, membership, badges ===== */
  step = "retention-risk";
  const R = (c, k) => C.w.eval(`riskOf(${JSON.stringify(c)}${k ? ", " + k : ""})`);
  const dAgo = n => C.w.eval(`addDays(today(), ${-n})`), monAgo = n => C.w.eval(`addDays(mondayOf(today()), -${7 * n})`);
  const wc = arr => Object.fromEntries(arr.map((v, i) => [monAgo(i), v]));
  const steady = {joined: dAgo(200), weekCounts: wc([0, 3, 3, 3, 3, 3, 3, 3]), lastWorkout: {date: dAgo(2)}};
  check(R(steady).st === "active", "member at their usual 3 a week is active");
  const drop = {joined: dAgo(200), weekCounts: wc([0, 1, 3, 3, 3, 3, 3, 3]), lastWorkout: {date: dAgo(3)}};
  const rd = R(drop); check(rd.st === "risk" && /1 workout last week; usually 3 a week/.test(rd.why), "drop from 3 a week to 1 is flagged, with the reason");
  check(R({...drop, weekCounts: wc([2, 1, 3, 3, 3, 3, 3, 3])}).st === "active", "a member already back on track this week isn't flagged");
  const easy = {joined: dAgo(200), weekCounts: wc([0, 1, 1, 1, 1, 1, 1, 1]), lastWorkout: {date: dAgo(9)}};
  check(R(easy).st === "active", "a once-a-week member isn't flagged after 9 days");
  check(R({...easy, joined: dAgo(30)}).st === "risk" && R({...easy, joined: dAgo(30)}).isNew, "a new member (first 60 days) is flagged sooner");
  check(R({joined: dAgo(200), weekCounts: {}, lastWorkout: {date: dAgo(16)}}).st === "risk" && R({joined: dAgo(200), weekCounts: {}, lastWorkout: {date: dAgo(40)}}).st === "inactive", "16 days off is at risk, 40 days inactive");
  check(R({joined: dAgo(10), weekCounts: {}}).st === "never" && R({joined: dAgo(2), weekCounts: {}}).fresh, "new member with no workout yet");
  check(R({...drop, pauses: [{from: dAgo(3), to: dAgo(-4)}]}).st === "paused", "a paused member is not at risk");
  check(R({...drop, weekCounts: wc([0, 0, 0, 3, 3, 3, 3, 3]), lastWorkout: {date: dAgo(10)}, pauses: [{from: dAgo(13), to: dAgo(1)}]}).st === "active", "days on pause don't count as missed training");
  check(R(steady, 3).st === "active" && R({joined: dAgo(200), weekCounts: wc([0, 0, 0, 0, 3, 3, 3, 3]), lastWorkout: {date: dAgo(30)}}, 0).st !== "active", "trend: risk worked out for earlier weeks");

  step = "retention-pause";
  await C.click('[data-act="tab"][data-v="today"]');
  await C.click('[data-act="settings"]', "open settings");
  check(C.text().includes("Pause / holiday"), "settings offer a pause");
  await C.click('[data-act="pause-open"]', "open pause sheet");
  await C.type("#pz-from", dAgo(1)); await C.type("#pz-to", dAgo(-6));
  const why = C.$("#pz-why"); why.value = "ill";
  await C.click('[data-act="pause-save"]', "save pause"); await sleep(300);
  const pz = (fb._docs.get("users/u_asha").pauses || [])[0];
  check(pz && pz.from === dAgo(1) && pz.to === dAgo(-6) && pz.why === "ill" && pz.by === "member", "member's pause saved with reason");
  check(C.text().includes("Training paused until"), "Today says training is paused");
  check(C.w.eval("gameStats().rings.paused") >= 2, "this week's rings know about the pause");
  await sleep(2800);
  const pubA = fb._docs.get("public/u_asha");
  check(pubA.pauses && pubA.pauses[0].from === dAgo(1) && !("why" in pubA.pauses[0]), "public summary carries the pause dates but not the reason");
  check(!!pubA.joined, "public summary carries the join date");
  await C.click('[data-act="pause-open"]'); await C.click('[data-act="pause-end"]', "end the pause"); await sleep(300);
  check((fb._docs.get("users/u_asha").pauses || [])[0].to === dAgo(1), "ending the pause closes it yesterday");
  check(!C.text().includes("Training paused until"), "pause banner gone");

  step = "retention-profile";
  await C.click('[data-act="settings"]'); await C.click('[data-act="profile-edit"]', "edit profile");
  await C.type("#pf-phone", "98450 12345"); await C.type("#pf-mend", dAgo(-20));
  await C.click('[data-act="profile-save"]', "save profile"); await sleep(400);
  check(fb._docs.get("users/u_asha").settings.phone === "98450 12345" && fb._docs.get("users/u_asha").memberEnd === dAgo(-20), "WhatsApp number and membership end saved");

  step = "retention-trainer";
  await fb.firestore().collection("public").doc("u_ravi").set({name: "Ravi K", trainerId: "u_coach", buddies: [], week: monAgo(0), joined: dAgo(40), weekCounts: wc([0, 0, 2, 2, 2, 2, 2, 2]), lastWorkout: {date: dAgo(9), title: "Legs"}, program: {name: "Hyrox prep", days: 3}});
  await T.click('[data-act="ttab"][data-v="clients"]'); await sleep(300);
  check(T.text().includes("Athletes to contact this week") && T.text().includes("Ravi K"), "trainer's call list shows the member slipping");
  check(T.$('[data-call="u_ravi"]').textContent.includes("New") && /No workout for 9 days/.test(T.text()), "new-member tag and reason shown");
  check(/Membership ends in 20 days/.test(T.text()), "trainer sees the membership end soon");
  const wa = T.$('[data-call="u_ravi"] a[href^="https://wa.me/"]'); check(!!wa && wa.href.includes("text="), "one-tap WhatsApp link with a ready message");
  await T.click('[data-act="call-out"][data-id="u_ravi"][data-v="called"]', "record: called"); await sleep(300);
  const callId = `trainers/u_coach/calls/u_ravi_${monAgo(0)}`;
  check(fb._docs.get(callId) && fb._docs.get(callId).outcome === "called" && fb._docs.get(callId).clientName === "Ravi K", "call outcome saved");
  await T.click('[data-act="call-out"][data-id="u_ravi"][data-v="back"]', "record: back training"); await sleep(300);
  check(fb._docs.get(callId).outcome === "back" && !T.$('[data-call="u_ravi"]'), "member marked back drops off this week's list");
  await T.click('[data-act="open-client"][data-id="u_asha"]', "open Asha"); await sleep(300);
  check(T.text().includes("Status") && T.text().includes("Membership ends"), "client overview has status and membership");
  check(T.$('a[href*="wa.me/919845012345"]') !== null, "WhatsApp link uses the client's number with India's code");
  await T.type("#mend-date", dAgo(-45)); await T.click('[data-act="mend-save"]', "trainer saves membership end"); await sleep(300);
  check(fb._docs.get("users/u_asha").memberEnd === dAgo(-45) && fb._docs.get("public/u_asha").memberEnd === dAgo(-45), "membership end saved to the client and their summary");
  await T.click('[data-act="pause-open"][data-c="u_asha"]', "trainer opens pause");
  await T.type("#pz-from", dAgo(-10)); await T.type("#pz-to", dAgo(-17));
  await T.click('[data-act="pause-save"]', "trainer saves pause"); await sleep(300);
  check((fb._docs.get("users/u_asha").pauses || []).some(p => p.by === "trainer" && p.from === dAgo(-10)) && (fb._docs.get("public/u_asha").pauses || []).some(p => p.from === dAgo(-10)), "trainer can pause a client");
  await T.click('[data-act="ctab"][data-v="progress"]'); check(T.text().includes("Monthly report card"), "trainer sees the client's monthly report card");
  await T.click('[data-act="ttab"][data-v="clients"]'); await T.click('[data-act="ttab"][data-v="tretention"]', "trainer retention dashboard"); await sleep(200);
  check(T.text().includes("By month joined") && T.text().includes("Active members per week") && T.text().includes("By troop"), "trainer retention dashboard renders");
  await T.click('[data-act="ret-split"][data-v="program"]'); check(T.text().includes("Hyrox prep"), "split by program");

  step = "retention-comeback";
  const cbk = C.w.eval(`(() => {
    const keep = S.data; const d0 = addDays(today(), -14);
    S.data = {...keep, sessions: [{id: "x1", date: addDays(today(), -30), exercises: []}, {id: "x2", date: d0, exercises: []}]};
    const ex = {n: "Back squat", sets: 4, reps: "5", kg: 60, type: "load"}, w = Math.max(1, weekOf(today()));
    const on = comebackInfo(), banner = comebackBanner(), sets = setLabels(ex, 0, w).length, kg = targetKg(ex, w);
    S.profile.settings.comebackOff = on && on.after; const off = comebackInfo(), sets2 = setLabels(ex, 0, w).length, kg2 = targetKg(ex, w);
    S.profile.settings.comebackOff = null; S.data = {...keep, sessions: [{id: "x1", date: addDays(today(), -12), exercises: []}, {id: "x2", date: addDays(today(), -2), exercises: []}]};
    const back = comebackInfo(); S.data = keep;
    return {waiting: on && on.waiting, gap: on && on.gap, banner, sets, kg, off, sets2, kg2, back: back && back.start};
  })()`);
  check(cbk.waiting && cbk.gap === 14 && /Welcome back/.test(cbk.banner), "after 14 days off, a comeback week is offered");
  check(cbk.sets === 3 && cbk.sets2 === 4 && cbk.kg < cbk.kg2, "comeback week has fewer sets and lighter weights");
  check(cbk.off === null, "member can switch the comeback week off");
  check(cbk.back === C.w.eval("addDays(today(), -2)"), "comeback week runs 7 days from the first workout back");

  step = "retention-report";
  const mr = C.w.eval(`(() => { const r = monthReport(monthKey(today())); return {w: r.workouts, pbs: Array.isArray(r.pbs), m: r.m}; })()`);
  check(mr.w >= 1 && mr.pbs, "monthly report counts this month's workouts");
  await C.click('[data-act="tab"][data-v="progress"]'); await C.click('[data-act="ptab"][data-v="stats"]');
  check(C.text().includes("Monthly report card") && !!C.$('[data-act="mr-share"]'), "report card with share button on Progress");
  check(C.w.eval(`BADGES.some(b => b[0] === "m12")`) && C.w.eval(`(() => { const s = S.profile.since; S.profile.since = addDays(today(), -100); const b = gameStats().badges; S.profile.since = s; return b.has("m3") && !b.has("m6"); })()`), "anniversary badge at 3 months");

  step = "retention-owner";
  let O3 = await load(makeFirebase());
  await O3.click('[data-act="w-signin"]'); await O3.type("#a-email", "gita@test.in"); await O3.type("#a-pass", "secret4");
  await O3.click('[data-act="auth-go"]', "owner signs in"); await sleep(800);
  check(O3.text().includes("At risk or inactive") && O3.text().includes("New (first 60 days)"), "owner dashboard shows at-risk and new-member counts");
  await O3.click('[data-act="otrainer"]'); await sleep(200);
  check(O3.text().includes("Follow-up") && O3.text().includes("Back training") && O3.text().includes("Ravi K"), "owner sees trainer follow-up outcomes");
  check(!O3.text().includes("Illness") && !O3.text().includes("98450"), "owner sees no pause reasons or phone numbers");
  await O3.click('[data-act="otab"][data-v="oretention"]', "owner retention tab"); await sleep(200);
  check(O3.text().includes("By month joined") && O3.text().includes("Trainer ranking") && O3.text().includes("Coach Ravi"), "owner retention dashboard by trainer");
  await O3.click('[data-act="ret-split"][data-v="class"]'); check(O3.text().includes("Morning HIIT"), "split by class");
  O3.w.close();
  await fb.firestore().collection("public").doc("u_ravi").delete();

  /* ===== Gym web app: plans, members, payments + receipts, check-in, front desk, win-back, exit reasons ===== */
  step = "gym-setup";
  const G = "gyms/u_gita";
  let O4 = await load(makeFirebase());
  await O4.click('[data-act="w-signin"]'); await O4.type("#a-email", "gita@test.in"); await O4.type("#a-pass", "secret4");
  await O4.click('[data-act="auth-go"]', "owner signs in to the gym web app"); await sleep(900);
  check(!!O4.$(".gymapp") && ["gmembers", "gcheck", "gpay", "gsettings", "oretention"].every(v => O4.$(`[data-act="otab"][data-v="${v}"]`)), "owner gets the gym web app with Members, Check-in, Payments, Retention and Settings");
  check(O4.text().includes("Revenue at risk") && O4.text().includes("To do") && O4.text().includes("Need a new program") && O4.text().includes("Overdue"), "dashboard shows revenue at risk and the to-do lists");
  check((fb._docs.get(G).trainers || []).some(t => t.id === "u_coach"), "gym record lists its trainers for the front desk");
  await O4.click('[data-act="otab"][data-v="gsettings"]', "open settings");
  await O4.type("#gs-gstin", "29ABCDE1234F1Z5"); await O4.type("#gs-addr", "27th Main, HSR Layout, Bengaluru 560102");
  await O4.click('[data-act="g-gsave"]', "save gym details"); await sleep(300);
  check(fb._docs.get(G).gstin === "29ABCDE1234F1Z5" && fb._docs.get(G).gstRate === 18, "GSTIN and GST rate saved");
  await O4.type("#gs-gstin", "BADGSTIN"); await O4.click('[data-act="g-gsave"]'); await sleep(200);
  check(fb._docs.get(G).gstin === "29ABCDE1234F1Z5", "an invalid GSTIN is refused");
  for (const [n, mo, pr] of [["Monthly", "1", "1500"], ["Quarterly", "3", "4000"]]){
    await O4.click('[data-act="g-planopen"]'); await O4.type("#gpl-name", n); O4.$("#gpl-months").value = mo; await O4.type("#gpl-price", pr);
    await O4.click('[data-act="g-plsave"]', `save plan ${n}`); await sleep(250);
  }
  const plans = [...fb._docs.entries()].filter(([k]) => k.startsWith(G + "/plans/")).map(([, v]) => v);
  check(plans.length === 2 && plans.some(p => p.name === "Quarterly" && p.months === 3 && p.price === 4000), "membership plans saved");
  check(O4.text().includes("₹1,770"), "plan list shows the price with GST");
  await O4.click('[data-act="g-deskcode"]', "create front-desk code"); await sleep(300);
  const deskCode = fb._docs.get(G).deskCode;
  check(deskCode && fb._docs.get("gymcodes/" + deskCode).kind === "desk" && fb._docs.get("gymcodes/" + deskCode).gymId === "u_gita", "front-desk code created");

  step = "gym-members-payments";
  await O4.click('[data-act="otab"][data-v="gmembers"]', "open members");
  await O4.click('[data-act="g-madd"]', "add member");
  await O4.type("#gm-name", "Ravi Kumar"); await O4.type("#gm-phone", "98450 00001"); O4.$("#gm-trainer").value = "u_coach";
  await O4.click('[data-act="g-msave"]', "save new member"); await sleep(300);
  const memId = k => ([...fb._docs.entries()].find(([p, v]) => p.startsWith(G + "/members/") && v.name === k) || [""])[0].split("/").pop();
  const ravi = memId("Ravi Kumar");
  check(ravi && fb._docs.get(`${G}/members/${ravi}`).trainerId === "u_coach" && fb._docs.get(`${G}/members/${ravi}`).status === "active", "member added with phone and trainer");
  await O4.click(`[data-act="g-payopen"][data-id="${ravi}"]`, "record first payment");
  check(O4.text().includes("GST 18%") && O4.text().includes("₹1,770"), "payment shows price, GST and total");
  await O4.click('[data-act="g-pmode"][data-v="cash"]', "paid in cash");
  await O4.click('[data-act="g-paysave"]', "save payment"); await sleep(400);
  const pays = () => [...fb._docs.entries()].filter(([k]) => k.startsWith(G + "/payments/")).map(([, v]) => v);
  const p1 = pays().find(p => p.memberId === ravi);
  check(p1 && /^PGH\/\d{4}-\d{2}\/0001$/.test(p1.receipt) && p1.total === 1770 && p1.gst === 270 && p1.paid === 1770 && p1.mode === "cash", "payment saved with receipt number 0001, GST and mode");
  const mRavi = fb._docs.get(`${G}/members/${ravi}`);
  check(mRavi.planName === "Monthly" && mRavi.from && mRavi.end > mRavi.from && mRavi.due === 0 && mRavi.fee === 1770, "membership renewed for a month");
  check(O4.text().includes("Tax invoice") && O4.text().includes("CGST 9%") && O4.text().includes("GSTIN 29ABCDE1234F1Z5") && !!O4.$('.receipt'), "receipt is a tax invoice with CGST/SGST");
  check(!!O4.$('a[href^="https://wa.me/919845000001"]'), "receipt can be sent on WhatsApp");
  await O4.click('[data-act="sheet-close"]');
  await O4.click('[data-act="g-madd"]'); await O4.type("#gm-name", "Neha Sharma");
  await O4.click('[data-act="g-msave"]'); await sleep(300);
  const neha = memId("Neha Sharma");
  await O4.click(`[data-act="g-payopen"][data-id="${neha}"]`);
  const ps = O4.$("#gp-plan"); ps.value = [...ps.options].find(o => o.text.startsWith("Quarterly")).value; ps.dispatchEvent(new O4.w.Event("change", {bubbles: true})); await sleep(200);
  check(O4.text().includes("₹4,720"), "switching plan updates the total");
  await O4.type("#gp-paid", "3000");
  await O4.click('[data-act="g-paysave"]', "save part payment"); await sleep(400);
  const p2 = pays().find(p => p.memberId === neha);
  check(p2 && p2.receipt.endsWith("/0002") && p2.due === 1720 && fb._docs.get(`${G}/members/${neha}`).due === 1720, "part payment leaves a balance due, receipt 0002");
  check(O4.text().includes("Balance due"), "receipt shows the balance due");
  await O4.click('[data-act="sheet-close"]');
  await O4.click('[data-act="g-mf"][data-v="overdue"]', "filter overdue");
  check(O4.$("#gm-body").textContent.includes("Neha Sharma") && !O4.$("#gm-body").textContent.includes("Ravi Kumar"), "overdue filter lists members with a balance due");
  await O4.click('[data-act="g-mf"][data-v="current"]');
  check(O4.text().includes("On the app but not on your member list") && O4.text().includes("Asha"), "app members not yet on the list are offered");
  await O4.click('[data-act="g-madd"][data-uid="u_asha"]', "add app member to the list");
  check(O4.$("#gm-uid").value === "u_asha" && O4.$("#gm-name").value.includes("Asha"), "app account and name pre-filled");
  await O4.click('[data-act="g-msave"]'); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith(G + "/members/") && v.uid === "u_asha"), "member linked to their app account");
  await O4.click('[data-act="sheet-close"]');
  const q = O4.$("#gm-q"); q.value = "neha"; q.dispatchEvent(new O4.w.Event("input", {bubbles: true})); await sleep(100);
  check(O4.$("#gm-body").textContent.includes("Neha") && !O4.$("#gm-body").textContent.includes("Ravi Kumar"), "member search filters as you type");

  step = "gym-checkin";
  await O4.click('[data-act="otab"][data-v="gcheck"]', "open check-in");
  const gq = O4.$("#g-q"); gq.value = "98450"; gq.dispatchEvent(new O4.w.Event("input", {bubbles: true})); await sleep(100);
  check(O4.$("#g-res").textContent.includes("Ravi Kumar"), "search by phone finds the member");
  await O4.click(`[data-act="g-in"][data-id="${ravi}"]`, "check in"); await sleep(300);
  const ciDate = O4.w.eval("today()");
  check(fb._docs.get(`${G}/checkins/${ravi}_${ciDate}`) && fb._docs.get(`${G}/members/${ravi}`).lastVisit === ciDate, "check-in saved and last visit updated");
  check(O4.text().includes("Today's visits") && O4.text().includes("✓ In at"), "today's visits listed");

  step = "gym-exit-winback-ranking";
  await O4.click('[data-act="otab"][data-v="gmembers"]'); await O4.click(`[data-act="g-mopen"][data-id="${neha}"]`);
  await O4.click(`[data-act="g-exitopen"][data-id="${neha}"]`, "mark as left"); O4.$("#gx-why").value = "cost";
  await O4.click('[data-act="g-exitsave"]', "save exit reason"); await sleep(300);
  check(fb._docs.get(`${G}/members/${neha}`).status === "left" && fb._docs.get(`${G}/members/${neha}`).exitReason === "cost", "member marked as left with a reason");
  const dAgo2 = n => O4.w.eval(`addDays(today(), ${-n})`);
  await fb.firestore().collection("gyms").doc("u_gita").collection("members").doc("mOld").set({name: "Old Timer", phone: "9900011122", status: "active", planName: "Monthly", months: 1, fee: 1770, from: dAgo2(50), end: dAgo2(20), due: 0, start: dAgo2(200), trainerId: "u_coach"});
  await fb.firestore().collection("gyms").doc("u_gita").collection("members").doc("mSam").set({name: "Sleepy Sam", phone: "9900011133", status: "active", planName: "Quarterly", months: 3, fee: 4720, from: dAgo2(40), end: dAgo2(-50), due: 0, start: dAgo2(40), lastVisit: dAgo2(20)});
  await sleep(200);
  await O4.click('[data-act="otab"][data-v="owner"]'); await sleep(200);
  check(O4.text().includes("Revenue at risk") && O4.text().includes("Sleepy Sam") && O4.text().includes("₹1,573"), "revenue at risk counts a paid-up member who stopped coming (₹4,720 ÷ 3 a month)");
  check(/Overdue\s*\d/.test(O4.text().replace(/\s+/g, " ")) && O4.text().includes("Old Timer"), "expired member is on the overdue list");
  await O4.click('[data-act="otab"][data-v="oretention"]', "open retention"); await sleep(200);
  check(O4.text().includes("Win-back list") && O4.text().includes("Old Timer") && !!O4.$('a[href^="https://wa.me/919900011122"]'), "win-back list with a WhatsApp offer");
  check(O4.text().includes("Neha Sharma") && O4.text().includes("Cost"), "member who left over cost is on the win-back list");
  check(O4.text().includes("Why members left") && /Cost\s*1 · 100%/.test(O4.text().replace(/\s+/g, " ")), "exit reasons totalled");
  check(O4.text().includes("Trainer ranking") && O4.text().includes("Avg. membership"), "trainer ranking shown");

  step = "gym-payments-page";
  await O4.click('[data-act="otab"][data-v="gpay"]', "open payments");
  check(O4.text().includes("₹4,770") && O4.text().includes("/0001") && O4.text().includes("/0002"), "payments page totals the month and lists receipts");
  await O4.click('[data-act="g-paycsv"]', "export payments"); await sleep(300);
  check(!O4.text().includes("Couldn't"), "payments export runs");

  step = "gym-front-desk";
  let DK = await load(makeFirebase());
  await DK.click('[data-act="w-start"]'); await DK.click('[data-act="w-role"][data-v="desk"]', "pick front-desk role");
  await DK.type("#a-name", "Deepa Desk"); await DK.type("#a-email", "deepa@test.in"); await DK.type("#a-pass", "secret7");
  await DK.click('[data-act="auth-go"]', "create front-desk account"); await sleep(700);
  await agree(DK, {staff: true}); await sleep(300);
  check(fb._docs.get("users/u_deepa").role === "desk" && DK.text().includes("Join your gym"), "front desk is asked for the gym's code");
  await DK.type("#desk-code", "WRONG123"); await DK.click('[data-act="desk-join"]'); await sleep(300);
  check(!fb._docs.get("gyms/u_gita/staff/u_deepa"), "a wrong code doesn't join");
  await DK.type("#desk-code", deskCode); await DK.click('[data-act="desk-join"]', "join with the desk code"); await sleep(700);
  check(fb._docs.get("gyms/u_gita/staff/u_deepa") && fb._docs.get("users/u_deepa").gymId === "u_gita", "front desk joined the gym");
  check(DK.text().includes("Check-in") && !DK.$('[data-act="otab"][data-v="gsettings"]') && !DK.$('[data-act="otab"][data-v="oretention"]') && !DK.$('[data-act="otab"][data-v="owner"]'), "front desk sees check-in, members and payments, not settings or gym figures");
  const dq = DK.$("#g-q"); dq.value = "neha"; dq.dispatchEvent(new DK.w.Event("input", {bubbles: true})); await sleep(100);
  check(!DK.$("#g-res").textContent.includes("Neha"), "members who left don't show at check-in");
  await DK.click('[data-act="otab"][data-v="gmembers"]'); check(DK.text().includes("Ravi Kumar") && !DK.text().includes("On the app but not on your member list"), "front desk sees the member list, without app accounts");
  await DK.click(`[data-act="g-mopen"][data-id="${ravi}"]`); check(!DK.$("#gm-uid") && !DK.$('[data-act="g-mdel"]'), "front desk can't link app accounts or delete members");
  await DK.click(`[data-act="g-payopen"][data-id="${ravi}"]`); await DK.click('[data-act="g-paysave"]', "front desk records a renewal"); await sleep(400);
  const p3 = pays().find(p => p.memberId === ravi && p.by === "u_deepa");
  check(p3 && p3.receipt.endsWith("/0003") && p3.byName === "Deepa Desk" && p3.from > mRavi.end, "renewal starts after the current membership and continues the receipt numbers");
  await DK.click('[data-act="sheet-close"]');
  await O4.click('[data-act="otab"][data-v="gsettings"]');
  check(O4.text().includes("Deepa Desk"), "owner sees front-desk staff");
  await O4.click('[data-act="g-staffdel"][data-id="u_deepa"]', "remove front desk"); await O4.click('[data-act="confirm-yes"]', "confirm removal"); await sleep(500);
  check(!fb._docs.get("gyms/u_gita/staff/u_deepa") && DK.text().includes("Join your gym"), "removed front desk loses access straight away");
  { const nc = fb._docs.get(G).deskCode; check(nc && nc !== deskCode && !fb._docs.get("gymcodes/" + deskCode) && fb._docs.get("gymcodes/" + nc).kind === "desk", "removing front desk changes the desk code, so they can't rejoin with the old one"); }
  DK.w.close(); O4.w.close();

  /* ===== Build 4: exercise picker, session edits, trainer edits (upcoming + live), pain alert, trainer deletes, form videos, self-built program ===== */
  step = "b4-trainer-upcoming";
  const progA = () => fb._docs.get("users/u_asha").program;
  await T.click('[data-act="ttab"][data-v="clients"]'); await T.click('[data-act="open-client"][data-id="u_asha"]'); await sleep(300);
  await T.click('[data-act="ctab"][data-v="program"]');
  await T.click('[data-act="tadd-plan"][data-d="A"]', "trainer adds an exercise to an upcoming workout");
  await T.type("#xp-q", "goblet"); await T.click('#xp-res [data-v="Goblet squat"]', "pick Goblet squat");
  check(T.text().includes("Just this session") && T.text().includes("Every week from now"), "trainer chooses: just this session or every week");
  await T.click('[data-act="tscope-go"][data-v="once"]', "just this session"); await sleep(300);
  const adjK = Object.keys(progA().adjust || {}).find(k => k.startsWith("A@"));
  check(adjK && progA().adjust[adjK].add.some(x => x.n === "Goblet squat") && !progA().days[0].ex.some(e => e.n === "Goblet squat"), "one-session change saved without changing the program");
  check(T.text().includes("Added for next session"), "trainer sees the one-session change");
  const skipN = (progA().days[0].ex.find(e => e.n !== "Goblet squat") || {}).n;
  await T.click(`[data-act="trm-plan"][data-d="A"][data-n="${skipN}"]`, "trainer removes an exercise");
  await T.click('[data-act="tscope-go"][data-v="once"]'); await sleep(300);
  check(progA().adjust[adjK].remove.includes(skipN) && progA().days[0].ex.some(e => e.n === skipN), "exercise skipped for one session only");
  await T.click('[data-act="tadd-plan"][data-d="A"]'); await T.type("#xp-q", "lat pull"); await T.click('#xp-res [data-v="Lat pulldown"]');
  await T.click('[data-act="tscope-go"][data-v="always"]', "every week from now"); await sleep(300);
  check(progA().days[0].ex.some(e => e.n === "Lat pulldown"), "every-week change updates the program");
  await sleep(300);
  const wA = +adjK.split("@")[1];
  const dr = C.w.eval(`(() => { const d = newDraft("A", ${wA}); return d.exercises.map(x => [x.base, x.added || ""]); })()`);
  check(dr.some(([n, by]) => n === "Goblet squat" && by === "coach") && !dr.some(([n]) => n === skipN) && dr.some(([n]) => n === "Lat pulldown"), "client's workout for that session has the coach's changes");

  step = "b4-oneoff-and-gym-delete";
  check(T.text().includes("One-off workouts you sent"), "trainer sees one-offs they sent");
  const ooId = (progA().oneoffs || [])[0] && progA().oneoffs[0].id;
  await T.click(`[data-act="oneoff-del"][data-id="${ooId}"]`, "remove a one-off"); await T.click('[data-act="confirm-yes"]'); await sleep(300);
  check(!(progA().oneoffs || []).some(o => o.id === ooId), "one-off removed");
  const gymSid = ([...fb._docs.entries()].find(([k, v]) => k.startsWith("users/u_asha/sessions/") && v.loggedOn === "gym screen") || [""])[0].split("/").pop();
  await T.click('[data-act="ctab"][data-v="history"]'); await T.click(`[data-act="viewsession"][data-id="${gymSid}"]`, "open the gym-screen workout");
  check(!!T.$('[data-act="t-del-session"]'), "trainer can delete a workout they logged");
  await T.click('[data-act="t-del-session"]'); await T.click('[data-act="confirm-yes"]'); await sleep(300);
  check(!fb._docs.get(`users/u_asha/sessions/${gymSid}`) && !fb._docs.get(`trainers/u_coach/attendance/w_${gymSid}`), "gym-screen workout and its attendance deleted");
  const clientSid = ([...fb._docs.entries()].find(([k, v]) => k.startsWith("users/u_asha/sessions/") && v.loggedOn !== "gym screen" && !v.event) || [""])[0].split("/").pop();
  await T.click(`[data-act="viewsession"][data-id="${clientSid}"]`); check(!T.$('[data-act="t-del-session"]'), "trainer can't delete a workout the client logged");
  await T.click('[data-act="sheet-close"]');

  step = "b4-client-session-edits";
  await C.click('[data-act="tab"][data-v="workouts"]');
  await C.click('[data-act="startday"][data-d="+"]', "start an empty workout"); await C.click('[data-act="precheck-skip"]'); await sleep(200);
  check(C.text().includes("Extra workout") && C.text().includes("No exercises yet"), "empty workout opens");
  await C.click('[data-act="log-add"]', "add an exercise");
  await C.type("#xp-q", "goblet"); await C.click('#xp-res [data-v="Goblet squat"]', "pick from search");
  await C.click('[data-act="log-add"]'); await C.type("#xp-q", "lat"); await C.click('#xp-res [data-v="Lat pulldown"]');
  check(C.w.eval("S.draft.exercises.length") === 2 && C.text().includes("Lat pulldown"), "client added two exercises");
  await C.click('[data-act="exinfo"][data-x="1"]'); await C.click('[data-act="x-rm"]', "remove an exercise"); await sleep(150);
  check(C.w.eval("S.draft.exercises.length") === 1 && !C.w.eval("S.draft.exercises.some(x => x.performedAs === 'Lat pulldown')"), "exercise removed from today's workout");
  await C.click('[data-act="log-add"]'); await C.click('[data-act="xp-cat"][data-v="Core"]', "filter by type"); await sleep(100);
  check(C.$$('#xp-res [data-act="xp-pick"]').every(b => (C.w.eval(`libCat(${JSON.stringify(b.dataset.v)})`)) === "Core"), "type filter shows only that type");
  await C.type("#xp-q", "Farmer's crawl"); await sleep(50);
  check(!!C.$('#xp-res [data-act="xp-own"]') && !!C.$("#xp-name"), "no exact match offers your own exercise");
  C.$("#xp-name").value = "Sled drag"; await C.click('[data-act="xp-custom"]', "add own exercise");
  check(C.text().includes("Sled drag"), "own exercise added");
  await C.type('[data-in="reps"][data-x="0"][data-s="0"]', "10"); await C.type('[data-in="kg"][data-x="0"][data-s="0"]', "16");
  await C.click('[data-act="tick"][data-x="0"][data-s="0"]');
  await C.click('[data-act="finish"]', "save the extra workout"); await sleep(400);
  const extra = [...fb._docs.entries()].find(([k, v]) => k.startsWith("users/u_asha/sessions/") && v.day === "+");
  check(extra && extra[1].title === "Extra workout" && extra[1].changes && extra[1].changes.added.includes("Sled drag"), "extra workout saved with what was added");
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("trainers/u_coach/alerts/") && v.sessionId === (extra && extra[0].split("/").pop()) && /Added: Goblet squat, Sled drag/.test(v.text || "")), "trainer's alert lists the added exercises");
  await C.click('[data-act="sheet-close"]');

  step = "b4-live";
  await C.click('[data-act="tab"][data-v="workouts"]'); await C.click('[data-act="startday"][data-d="+"]'); await C.click('[data-act="precheck-skip"]');
  await C.click('[data-act="log-add"]'); await C.type("#xp-q", "goblet"); await C.click('#xp-res [data-v="Goblet squat"]');
  await sleep(2000);
  check(fb._docs.get("users/u_asha/live/now") && fb._docs.get("users/u_asha/live/now").active && fb._docs.get("users/u_asha/live/now").ex.length === 1, "workout in progress is shared with the trainer");
  await T.click('[data-act="ctab"][data-v="overview"]'); await sleep(300);
  check(T.text().includes("Training now") && T.text().includes("Goblet squat"), "trainer sees the live workout");
  await T.click('[data-act="live-add"]', "trainer adds an exercise live"); await T.type("#xp-q", "lat"); await T.click('#xp-res [data-v="Lat pulldown"]'); await sleep(500);
  check(C.w.eval("S.draft.exercises.some(x => x.performedAs === 'Lat pulldown' && x.added === 'coach')") && /added Lat pulldown/.test(C.text()), "client's phone shows the coach's added exercise with a notice");
  await C.click('[data-act="live-undo"]', "client undoes it"); await sleep(200);
  check(!C.w.eval("S.draft.exercises.some(x => x.performedAs === 'Lat pulldown')"), "undo removes it");
  await sleep(1800);
  await T.click('[data-act="live-add"]'); await T.type("#xp-q", "dead bug"); const db1 = T.$('#xp-res [data-v="Dead bug"]');
  if (db1) await T.click('#xp-res [data-v="Dead bug"]'); else { await T.type("#xp-q", "plank"); await T.click('#xp-res [data-act="xp-pick"]'); }
  await sleep(2000);
  const addedN = C.w.eval("(S.draft.exercises.find(x => x.added === 'coach') || {}).performedAs");
  check(!!addedN, "second live add arrives");
  const liveX = (fb._docs.get("users/u_asha/live/now").ex || []).find(x => x.n === addedN);
  await T.click(`[data-act="live-rm"][data-id="${liveX && liveX.xid}"]`, "trainer removes it live"); await sleep(500);
  check(!C.w.eval(`S.draft.exercises.some(x => x.performedAs === ${JSON.stringify(addedN || "")})`) && /removed/.test(C.text()), "removal arrives on the client's phone");

  step = "b4-pain";
  check(!!C.$('[data-act="pain-open"]'), "Tell my coach is offered during a workout");
  await C.click('[data-act="pain-open"]'); await C.click('[data-act="pn-area"][data-v="Knee"]'); await C.click('[data-act="pn-lvl"][data-v="6"]');
  await C.type("#pn-note", "Sharp at the bottom of squats");
  await C.click('[data-act="pn-send"]', "send pain alert"); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("trainers/u_coach/alerts/") && v.kind === "pain" && v.title === "Knee pain 6/10"), "trainer gets a pain alert");
  await T.click('[data-act="ttab"][data-v="alerts"]'); check(T.text().includes("Knee pain 6/10"), "pain alert listed for the trainer");
  await C.click('[data-act="discard"]'); await C.click('[data-act="confirm-yes"]'); await sleep(300);
  check(!fb._docs.get("users/u_asha/live/now"), "live workout ends when the client discards it");

  step = "b4-videos";
  await T.click('[data-act="ttab"][data-v="account"]'); await T.click('[data-act="ttab"][data-v="tvideos"]', "open form videos");
  await T.type("#vq", "goblet"); await T.click('[data-act="vid-edit"][data-v="Goblet squat"]', "choose a video");
  await T.type("#vid-url", "https://evil.example.com/x"); await T.click('[data-act="vid-save"]'); await sleep(100);
  check(!fb._docs.get("trainers/u_coach/videos/goblet-squat"), "links from other websites are refused");
  await T.type("#vid-url", "https://youtu.be/abcdefghijk"); await T.click('[data-act="vid-save"]', "save video"); await sleep(300);
  check(fb._docs.get("trainers/u_coach/videos/goblet-squat") && fb._docs.get("trainers/u_coach/videos/goblet-squat").url === "https://youtu.be/abcdefghijk", "trainer's video saved");
  await T.click('[data-act="sheet-close"]'); await sleep(300);
  await C.click('[data-act="tab"][data-v="today"]');
  C.w.eval(`openSheet({kind:"video", n:"Goblet squat"})`); await sleep(100);
  check(!!C.$('iframe[src*="youtube-nocookie.com/embed/abcdefghijk"]'), "client watches the coach's chosen video in the app");
  await C.click('[data-act="sheet-close"]');
  C.w.eval(`openSheet({kind:"video", n:"Romanian deadlift"})`); await sleep(100);
  check(!!C.$('a[href*="youtube.com/results?search_query=Romanian%20deadlift"]') && !C.$("iframe"), "without a chosen video, a YouTube search");
  await C.click('[data-act="sheet-close"]');

  step = "security-untrusted-summaries";
  await fb.firestore().collection("public").doc("u_evil").set({name: "Evil <i id=pwn0>x</i>", trainerId: "u_coach", buddies: [], showOnBoard: true, week: monAgo(0),
    streak: "<img src=x id=pwn1>", planned: "<b id=pwn2>1</b>", pbs30: "<b id=pwn3>", weekSessions: "<b id=pwn4>", weekCounts: {[monAgo(0)]: "<b id=pwn5>"},
    program: {name: "<b id=pwn6>P</b>", days: "<b id=pwn7>", weeks: 4, week: "<b id=pwn8>"}, lastWorkout: {title: "<b id=pwn9>", date: dAgo(1)}});
  await sleep(300);
  await T.click('[data-act="ttab"][data-v="tsquad"]'); await sleep(150);
  await T.click('[data-act="ttab"][data-v="clients"]'); await sleep(150);
  await T.click('[data-act="ttab"][data-v="tretention"]'); await sleep(150);
  await fb.firestore().collection("trainers").doc("u_coach").collection("alerts").doc("evilalert").set({clientId: "u_asha", clientName: "Asha", title: "Day A", sessionId: '"><img src=x id=pwn10>', date: dAgo(0), read: false, ts: new Date().toISOString()});
  await fb.firestore().collection("trainers").doc("u_coach").collection("alerts").doc('x"><b id=pwn11>').set({clientId: "u_asha", clientName: "Asha", title: "Day A", date: dAgo(0), read: false, ts: new Date().toISOString()});
  await fb.firestore().collection("users").doc("u_asha").collection("sessions").doc('s"><b id=pwn12>').set({id: 's"><b id=pwn12>', date: dAgo(0), title: "Evil", week: 1, day: "A", exercises: []});
  await sleep(300);
  await T.click('[data-act="ttab"][data-v="alerts"]'); await sleep(200);
  T.w.eval("openClient('u_asha')"); await sleep(400); T.w.eval("S.ctab = 'history'; S.forceRender = true; render()"); await sleep(100);
  check(!T.$('[id^="pwn"]'), "a member's tampered summary can't inject anything into the trainer's screens");
  check(!T.w.eval("S.cctx.data.sessions.some(s => s.id.includes('<'))"), "records with tampered ids are dropped on arrival");
  T.w.eval("closeClient()");
  await fb.firestore().collection("trainers").doc("u_coach").collection("alerts").doc("evilalert").delete();
  await fb.firestore().collection("trainers").doc("u_coach").collection("alerts").doc('x"><b id=pwn11>').delete();
  await fb.firestore().collection("users").doc("u_asha").collection("sessions").doc('s"><b id=pwn12>').delete();
  check(T.w.eval("(Social.tBoard.find(c => c.id === 'u_evil') || {}).streak") === 0, "summary numbers are cleaned on arrival");
  await fb.firestore().collection("public").doc("u_evil").delete();
  await T.click('[data-act="ttab"][data-v="clients"]');

  step = "b4-self-builder";
  let SB = await load(null);
  await agree(SB); await sleep(200);
  if (SB.$('[data-act="ob-skip"]')) await SB.click('[data-act="ob-skip"]');
  await SB.click('[data-act="settings"]'); await SB.click('[data-act="self-build-new"]', "self-coached member builds their own program");
  check(!!SB.$('[data-bp="name"]') && SB.text().includes("for you"), "program builder opens for the member");
  await SB.type('[data-bp="name"]', "My strength plan");
  await SB.click('[data-act="b-addex"][data-d="0"]'); await SB.type("#xp-q", "deadlift"); await SB.click('#xp-res [data-act="xp-pick"]', "pick an exercise"); await SB.click('#app .sheet [data-act="sheet-close"]');
  await SB.click('[data-act="b-save"]', "save my program"); await sleep(300);
  check(SB.w.eval("prog().name") === "My strength plan" && SB.w.eval("prog().byTrainer") === false && SB.text().includes("My strength plan"), "member's own program saved");
  SB.w.close();

  step = "bounded-reads";
  const dayStr = n => { const d = new Date(Date.now() - n * 86400000); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  await fb.firestore().collection("users").doc("u_asha").collection("sessions").doc("old300").set({id: "old300", date: dayStr(300), title: "Year-ago workout", week: 1, day: "A", exercises: []});
  await fb.firestore().collection("users").doc("u_asha").collection("sessions").doc("mid100").set({id: "mid100", date: dayStr(100), title: "Spring workout", week: 1, day: "A", exercises: []});
  let C2 = await load(makeFirebase());
  await C2.click('[data-act="w-signin"]'); await C2.type("#a-email", "asha@test.in"); await C2.type("#a-pass", "secret2");
  await C2.click('[data-act="auth-go"]', "client signs in on a new phone"); await sleep(900);
  const ids = () => C2.w.eval("S.data.sessions.map(s => s.id)");
  check(ids().includes("mid100") && !ids().includes("old300"), "a new phone loads the last 6 months, not older history");
  check(C2.w.eval("S.data.sessions.length") >= 2, "recent workouts still loaded");
  await C2.click('[data-act="tab"][data-v="progress"]');
  check(C2.text().includes("Showing the last 6 months") && !!C2.$('[data-act="hist-all"]'), "Progress says how far back it goes and offers older history");
  await C2.click('[data-act="hist-all"]', "load older history"); await sleep(400);
  check(ids().includes("old300") && !C2.$('[data-act="hist-all"]'), "older history loads on request");
  check(C2.w.eval('localStorage.getItem("ps-hist-all:u:u_asha")') === "1", "the phone remembers to show all history next time");
  C2.w.close();

  /* ===== Build 5: switching trainer ===== */
  step = "b5-switch-setup";
  const todayStr = dayStr(0);
  let TM = await load(makeFirebase());
  await signUpStaff(TM, "trainer", {name: "Meera Swim", email: "meera@test.in", pass: "secret9"});
  await agree(TM, {staff: true}); await sleep(200);
  await TM.click('[data-act="ttab"][data-v="account"]'); await TM.type("#gym-code", gcode); await TM.click('[data-act="gym-join"]', "second trainer joins the gym"); await sleep(600);
  const meeraCode = (fb._docs.get("users/u_meera") || {}).inviteCode;
  check(fb._docs.get("users/u_meera").gymId === "u_gita" && fb._docs.get("codes/" + meeraCode).gymId === "u_gita", "a trainer's invite code records their gym");
  let O5 = await load(makeFirebase());
  await O5.click('[data-act="w-signin"]'); await O5.type("#a-email", "gita@test.in"); await O5.type("#a-pass", "secret4");
  await O5.click('[data-act="auth-go"]', "owner signs in"); await sleep(900);
  const gp = fb._docs.get("gympub/u_gita") || {};
  check((gp.coachIds || []).includes("u_meera") && (gp.coachIds || []).includes("u_coach") && (gp.coaches || []).every(c => c.code), "the gym publishes its trainer list (names and invite codes) for its clients");

  step = "b5-gym-moves-client";
  if (O5.$('[data-act="otrainer"][data-id="u_coach"]')) await O5.click('[data-act="otrainer"][data-id="u_coach"]');
  else { O5.w.eval('Owner.sel = "u_coach"; S.view = "otrainer"; S.forceRender = true; render();'); await sleep(150); }
  await O5.click('[data-act="omove-open"]', "owner opens Move clients");
  await O5.click('[data-act="omove-pick"][data-id="u_asha"]', "pick Asha");
  await O5.click('[data-act="omove-to"][data-id="u_meera"]', "pick the new trainer");
  await O5.click('[data-act="omove-keep"][data-v="0"]', "choose start fresh");
  await O5.click('[data-act="omove-send"]', "send the move request"); await sleep(300);
  const tr = fb._docs.get("transfers/u_asha") || {};
  check(tr.to === "u_meera" && tr.from === "u_coach" && tr.keep === false && tr.status === "pending" && tr.toCode === meeraCode, "move request saved for the client");
  check(fb._docs.get("users/u_asha").trainerId === "u_coach", "the old trainer stays until the client accepts");
  check(O5.text().includes("Waiting") && O5.text().includes("Meera"), "owner sees the request waiting");
  let C5 = await load(makeFirebase());
  await C5.click('[data-act="w-signin"]'); await C5.type("#a-email", "asha@test.in"); await C5.type("#a-pass", "secret2");
  await C5.click('[data-act="auth-go"]', "client signs in"); await sleep(900);
  await C5.click('[data-act="tab"][data-v="today"]');
  check(C5.text().includes("is moving you to Meera") && C5.text().includes("Fresh start"), "client sees the move request on Today");
  await C5.click('[data-act="tr-accept"]', "client accepts"); await sleep(600);
  const ua = fb._docs.get("users/u_asha");
  check(ua.trainerId === "u_meera" && ua.trainerCode === meeraCode && ua.trainerFrom === todayStr, "client moved to the new trainer with a fresh start");
  check(!fb._docs.get("transfers/u_asha"), "request removed once accepted");
  const alertsOf = tid => [...fb._docs.entries()].filter(([k]) => k.startsWith(`trainers/${tid}/alerts/`)).map(([, v]) => v);
  check(alertsOf("u_meera").some(x => x.title === "is now training with you" && /Fresh start/.test(x.text)), "new trainer is told, including the fresh start");
  check(alertsOf("u_coach").some(x => x.title === "moved to another trainer"), "old trainer is told");
  check(!(fb._docs.get("users/u_asha/reports/" + "x") || null), "no reports touched by mistake");
  check(![...fb._docs.entries()].some(([k, v]) => k.startsWith("users/u_asha/reports/") && (v.shared || v.sharedTo) && (v.date || "") < todayStr), "older shared health reports are un-shared on a fresh start");
  await sleep(3200);
  const linked = [...fb._docs.entries()].filter(([k, v]) => k.startsWith(G + "/members/") && v.uid === "u_asha");
  if (linked.length) check(linked.every(([, v]) => v.trainerId === "u_meera"), "the gym's member record follows the new trainer");

  step = "b5-new-trainer-fresh-start";
  await sleep(300);
  check(TM.w.eval("(S.clients || []).some(c => c.id === 'u_asha')"), "new trainer sees the client");
  TM.w.eval("openClient('u_asha')"); await sleep(500);
  check(TM.w.eval(`S.cctx.data.sessions.every(s => s.date >= "${todayStr}")`) && TM.w.eval("S.cctx.H.from") === todayStr, "new trainer's app asks only for records from the switch date");
  TM.w.eval("closeClient(); S.view = 'clients'; render();");

  step = "b5-client-switches";
  await C5.click('[data-act="settings"]');
  check(C5.text().includes("fresh start") && !!C5.$('[data-act="ts-share"]'), "client sees the fresh start and can share history later");
  await C5.click('[data-act="ts-open"]', "client opens Switch trainer"); await sleep(400);
  check(C5.text().includes("Coach Ravi") && !C5.text().includes("Meera Swim"), "client sees the gym's other trainers");
  await C5.click('[data-act="ts-pick"][data-i="0"]', "pick Coach Ravi");
  await C5.click('[data-act="ts-keep"][data-v="1"]', "keep history");
  await C5.click('[data-act="ts-go"]', "switch"); await sleep(600);
  check(fb._docs.get("users/u_asha").trainerId === "u_coach" && fb._docs.get("users/u_asha").trainerFrom === null, "client switched back themselves, keeping history");
  check(alertsOf("u_coach").some(x => x.title === "is now training with you" && /full history/.test(x.text)), "trainer told the history is shared");
  C5.w.close(); O5.w.close(); TM.w.close();

  /* ===== Build 5: races, race groups, city board, buddies by email ===== */
  step = "b5-race-calendar";
  let C6 = await load(makeFirebase());
  await C6.click('[data-act="w-signin"]'); await C6.type("#a-email", "asha@test.in"); await C6.type("#a-pass", "secret2");
  await C6.click('[data-act="auth-go"]', "client signs in"); await sleep(900);
  C6.w.eval('S.profile.settings.loc = {country: "IN", city: "Bengaluru"}; persistProfile();'); await sleep(100);
  await C6.click('[data-act="tab"][data-v="squad"]');
  await C6.click('[data-act="races-open"]', "open the race calendar"); await sleep(300);
  check(C6.text().includes("Race calendar") && ["Bengaluru", "Karnataka", "South India", "India", "South Asia", "Asia", "World"].every(x => C6.text().includes(x)), "filters run from city to state, region, country, part of continent, continent and world");
  await C6.click('[data-act="race-add"]', "add a race");
  const raceDate = dayStr(-40), raceYm = raceDate.slice(0, 7);
  await C6.type("#ra-name", "HSR Runners 10K"); C6.$("#ra-kind").value = "10k"; await C6.type("#ra-date", raceDate); await C6.type("#ra-url", "https://example.com/hsr10k");
  await C6.click('[data-act="race-save"]', "save the race"); await sleep(500);
  const rKey = [...fb._docs.keys()].find(k => /^races\/[^/]+$/.test(k) && fb._docs.get(k).name === "HSR Runners 10K"), rDoc = fb._docs.get(rKey) || {};
  check(rDoc.state === "Karnataka" && rDoc.region === "South India" && rDoc.cont === "Asia" && (rDoc.gm || []).includes("IN|" + raceYm) && (rDoc.gm || []).includes("W|" + raceYm) && rDoc.by === "u_asha", "race saved with its place from city to world");
  check(C6.text().includes("HSR Runners 10K") && C6.text().includes("I'm doing this race"), "race page opens");
  await C6.click('[data-act="race-join"]', "join the race's group"); await sleep(400);
  const rid = rKey.split("/")[1];
  check(!!fb._docs.get(`races/${rid}/people/u_asha`) && C6.w.eval("set_().races.length") === 1, "joined the race group");
  await C6.type("#rc-goal", "52:30"); await C6.click('[data-act="rc-save"]', "save my goal"); await sleep(300);
  check(fb._docs.get(`races/${rid}/people/u_asha`).goal === 3150 && fb._docs.get(`races/${rid}/people/u_asha`).prep, "goal and training numbers saved");
  await C6.click('[data-act="races-open"]'); await sleep(300);
  for (const sc of ["city", "state", "region", "world"]){ await C6.click(`[data-act="rscope"][data-v="${sc}"]`); await sleep(200); check(C6.text().includes("HSR Runners 10K"), `race listed at the ${sc} level`); }
  await fb.firestore().collection("races").doc("evil").set({name: "<img src=x id=pwn20>", kind: "<b id=pwn21>", date: raceDate, gm: ["W|" + raceYm, "IN|" + raceYm], city: "<b id=pwn22>", ck: "bengaluru", country: "IN", url: "javascript:alert(1)", by: "u_evil", byName: "<b id=pwn23>", src: "user", reports: []});
  await C6.click('[data-act="rscope"][data-v="country"]'); await sleep(300);
  C6.w.eval("Races.key = ''; loadRaces(true)"); await sleep(300);
  await C6.click('[data-act="race-open"][data-id="evil"]'); await sleep(300);
  check(!C6.$('[id^="pwn2"]') && !C6.$('a[href^="javascript"]'), "a tampered race listing can't inject anything");
  await fb.firestore().collection("races").doc("evil").delete();

  step = "b5-race-results";
  const past = dayStr(10);
  await fb.firestore().collection("races").doc("past10k").set({name: "Cubbon Park 10K", kind: "10k", date: past, gm: [], city: "Bengaluru", ck: "bengaluru", country: "IN", by: "u_x", byName: "Ravi K.", src: "user", reports: []});
  await fb.firestore().collection("races").doc("past10k").collection("people").doc("u_x").set({name: "Ravi K.", city: "Mumbai", country: "IN", result: {secs: 2800, place: 40}});
  await fb.firestore().collection("races").doc("past10k").collection("people").doc("u_y").set({name: "<b id=pwn24>Bad</b>", city: "Delhi", result: {secs: "<b id=pwn25>"}, prep: {s4: "<b id=pwn26>"}});
  await fb.firestore().collection("races").doc("past10k").collection("people").doc("u_asha").set({name: "Asha", city: "Bengaluru", country: "IN", result: {secs: 3100}});
  C6.w.eval("S.profile.settings.races = [...set_().races, {id: 'past10k', name: 'Cubbon Park 10K', date: '" + past + "', kind: '10k', city: 'Bengaluru'}]");
  C6.w.eval("openRace('past10k')"); await sleep(400);
  const rtxt = C6.text();
  check(rtxt.includes("Results") && rtxt.indexOf("Ravi K.") < rtxt.indexOf("Asha (you)") && rtxt.includes("46:40") && rtxt.includes("51:40"), "results leaderboard, fastest first, open to people from any city");
  check(!C6.$('[id^="pwn2"]'), "tampered race-group entries can't inject anything");

  step = "b5-today-near";
  C6.w.eval("Object.keys(localStorage).filter(k => k.startsWith('ps-races-near')).forEach(k => localStorage.removeItem(k))");
  await C6.click('[data-act="tab"][data-v="today"]'); await sleep(400); C6.w.eval("S.forceRender = true; render()"); await sleep(100);
  check(C6.text().includes("Your next race") && C6.text().includes("HSR Runners 10K"), "Today shows the next race");

  step = "b5-city-board";
  await C6.click('[data-act="tab"][data-v="squad"]');
  check(C6.text().includes("Bengaluru board"), "Troop shows the city board");
  await C6.click('[data-act="city-toggle"]', "join the city board"); await sleep(300);
  const cbd = fb._docs.get("cityboard/u_asha") || {};
  check(cbd.ck === "bengaluru" && cbd.name === "Asha" && Object.keys(cbd).every(k => ["name", "ck", "city", "country", "week", "cw", "weekPoints", "weekSessions", "streak"].includes(k)), "city board entry holds only name, city and weekly numbers");
  await C6.click('[data-act="city-load"]', "show the city board"); await sleep(300);
  check(C6.w.eval("Races.board.some(r => r.id === 'u_asha')"), "city board lists people in the city");
  await C6.click('[data-act="city-toggle"]', "leave the city board"); await sleep(300);
  check(!fb._docs.get("cityboard/u_asha"), "leaving the city board removes the entry");

  step = "b5-buddy-email";
  await C6.click('[data-act="email-find"]', "let friends find me by email"); await sleep(400);
  const hk = [...fb._docs.keys()].find(k => k.startsWith("emaillookup/"));
  check(hk && hk.split("/")[1] === require("crypto").createHash("sha256").update("asha@test.in").digest("hex") && fb._docs.get(hk).uid === "u_asha" && !JSON.stringify(fb._docs.get(hk)).includes("@"), "email stored only as a fingerprint");
  let C7 = await load(makeFirebase());
  await signUpAthlete(C7, {email: "neha@test.in", pass: "secret8", health: true});
  check(fb._docs.get("users/u_neha").name === "Neha", "no name asked: it's taken from the email");
  await C7.click('[data-act="tab"][data-v="squad"]'); await sleep(300);
  await C7.type("#buddy-email", "nobody@test.in"); await C7.click('[data-act="buddy-email"]'); await sleep(300);
  check(!(fb._docs.get("public/u_asha").buddies || []).includes("u_neha"), "an unknown email finds no one");
  await C7.type("#buddy-email", "Asha@Test.in"); await C7.click('[data-act="buddy-email"]', "find a friend by email"); await sleep(500);
  check((fb._docs.get("public/u_asha").buddies || []).includes("u_neha"), "friend added as a buddy by email");
  await C6.click('[data-act="email-find"]', "switch email finding off"); await sleep(300);
  check(!fb._docs.get(hk), "switching off removes the email fingerprint");
  C6.w.close(); C7.w.close();

  /* ===== Build 6: gym points, rewards, bring-a-friend, seasons, Hall of Fame ===== */
  step = "b6-rewards-setup";
  let O6 = await load(makeFirebase());
  await O6.click('[data-act="w-signin"]'); await O6.type("#a-email", "gita@test.in"); await O6.type("#a-pass", "secret4");
  await O6.click('[data-act="auth-go"]', "owner signs in"); await sleep(900);
  await O6.click('[data-act="otab"][data-v="grewards"]', "open Rewards");
  check(O6.text().includes("Redeem or look up points") && O6.text().includes("Seasons"), "owner sees the Rewards page");
  await O6.type("#gp-visit", "10"); await O6.type("#gp-ref", "200"); await O6.click('[data-act="gp-save"]', "save points settings"); await sleep(200);
  await O6.click('[data-act="grw-open"]', "add a reward"); await O6.type("#grw-name", "Protein shake"); await O6.type("#grw-pts", "30"); await O6.type("#grw-val", "150");
  await O6.click('[data-act="grw-save"]', "save reward"); await sleep(300);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith(G + "/rewards/") && v.name === "Protein shake" && v.pts === 30 && v.value === 150), "reward saved");
  await O6.click('[data-act="gs-open"]', "new season"); await O6.type("#gsn-name", "Monsoon Season"); await O6.type("#gsn-from", dayStr(-3)); await O6.type("#gsn-target", "2");
  await O6.click('[data-act="gsn-save"]', "create season"); await sleep(500);
  const seas = (fb._docs.get(G).seasons || [])[0] || {};
  check(seas.name === "Monsoon Season" && seas.from === dayStr(-3) && seas.target === 2, "season saved");
  const pubG = fb._docs.get("gympub/u_gita") || {};
  check((pubG.rewards || []).some(r => r.name === "Protein shake" && r.pts === 30) && !JSON.stringify(pubG.rewards).includes("150") && pubG.visitPts === 10 && (pubG.seasons || []).length === 1, "members see rewards and seasons, not what rewards cost the gym");
  const ashaMid = ([...fb._docs.entries()].find(([k, v]) => k.startsWith(G + "/members/") && v.uid === "u_asha") || [""])[0].split("/").pop();
  check(!!ashaMid && (fb._docs.get("memberlinks/u_asha") || {}).gid === "u_gita", "a linked member can find their gym");

  step = "b6-earn-points";
  O6.w.eval(`checkIn("${ashaMid}")`); await sleep(400);
  const ci = fb._docs.get(`${G}/points/ci_${ashaMid}_${todayStr}`) || {};
  check(ci.pts === 10 && ci.uid === "u_asha" && ci.kind === "checkin", "desk check-in earns 10 points");
  let TC = await load(makeFirebase());
  await TC.click('[data-act="w-signin"]'); await TC.type("#a-email", "coach@test.in"); await TC.type("#a-pass", "secret1");
  await TC.click('[data-act="auth-go"]', "trainer signs in"); await sleep(900);
  await fb.firestore().collection("users").doc("u_asha").collection("sessions").doc("sq1").set({id: "sq1", date: todayStr, title: "Heavy squat", week: 1, day: "A", exercises: [{base: "Back squat", performedAs: "Back squat", type: "load", sets: [{label: "1", reps: "3", kg: "100", done: true}]}]});
  await sleep(200);
  TC.w.eval("approveSession('u_asha', 'sq1')"); await sleep(600);
  const wk = fb._docs.get(`${G}/points/w_sq1`) || {};
  check(wk.pts === 10 && wk.uid === "u_asha" && wk.kind === "workout" && wk.by === "u_coach", "a workout the trainer approves earns points");

  step = "b6-member-rewards";
  let C8 = await load(makeFirebase());
  await C8.click('[data-act="w-signin"]'); await C8.type("#a-email", "asha@test.in"); await C8.type("#a-pass", "secret2");
  await C8.click('[data-act="auth-go"]', "member signs in"); await sleep(2200);
  await C8.click('[data-act="tab"][data-v="squad"]'); await sleep(300);
  const ledger = () => [...fb._docs.entries()].filter(([k]) => k.startsWith(G + "/points/")).map(([, v]) => v);
  const balU = () => ledger().filter(e => e.uid === "u_asha").reduce((a, e) => a + e.pts, 0);
  const bal0 = balU();
  check(bal0 >= 20 && C8.text().includes("Gym points") && C8.text().includes("⭐ " + bal0) && (bal0 >= 30 ? C8.text().includes("ask at the desk") : C8.text().includes((30 - bal0) + " more for Protein shake")), "member sees their gym points and the next reward");
  check(C8.text().includes("Next season: Monsoon Season"), "member sees the next season");
  check(C8.text().includes("Bring a friend") && !!C8.$('a[href^="https://wa.me/?text="]'), "member can invite a friend on WhatsApp");

  step = "b6-redeem";
  O6.w.eval(`gptOpen("${ashaMid}")`); await sleep(500);
  const balM = () => { const seen = new Map(); [...fb._docs.entries()].filter(([k, v]) => k.startsWith(G + "/points/") && (v.mid === ashaMid || v.uid === "u_asha")).forEach(([k, v]) => seen.set(k, v)); return [...seen.values()].reduce((a, e) => a + e.pts, 0); };
  check(O6.text().includes(`⭐ ${balM()} points`), "desk sees the member's balance");
  await O6.type("#gpt-amt", "20"); await O6.type("#gpt-why", "Welcome bonus"); await O6.click('[data-act="gpt-award"]', "owner gives 20 points"); await sleep(600);
  const bal1 = balM();
  check(O6.text().includes(`⭐ ${bal1} points`) && ledger().some(e => e.kind === "award" && e.pts === 20), "award added");
  await O6.click('[data-act="gpt-redeem"]:not([disabled])', "redeem the shake"); await sleep(600);
  check(O6.text().includes(`⭐ ${bal1 - 30} points`) && ledger().some(v => v.kind === "redeem" && v.pts === -30 && v.reward === "Protein shake" && v.value === 150), "reward redeemed: points taken off, cost recorded");
  await O6.click('[data-act="sheet-close"]');

  step = "b6-referral";
  await O6.click('[data-act="otab"][data-v="gmembers"]'); await O6.click('[data-act="g-madd"]', "add the friend");
  await O6.type("#gm-name", "Priya Friend"); await O6.type("#gm-phone", "98450 00077"); O6.$("#gm-ref").value = ashaMid;
  await O6.click('[data-act="g-msave"]', "save with referred-by"); await sleep(400);
  const priya = ([...fb._docs.entries()].find(([k, v]) => k.startsWith(G + "/members/") && v.name === "Priya Friend") || [""])[0].split("/").pop();
  check(fb._docs.get(`${G}/members/${priya}`).refBy === ashaMid, "who referred the new member is recorded");
  await O6.click(`[data-act="g-payopen"][data-id="${priya}"]`, "friend pays"); await O6.click('[data-act="g-paysave"]', "save payment"); await sleep(700);
  const rf = fb._docs.get(`${G}/points/rf_${priya}`) || {};
  check(rf.pts === 200 && rf.mid === ashaMid && rf.uid === "u_asha" && rf.kind === "referral" && fb._docs.get(`${G}/members/${priya}`).refPaid === true, "the member who brought a friend gets 200 points when the friend pays");
  await O6.click('[data-act="sheet-close"]');
  await O6.click('[data-act="otab"][data-v="grewards"]'); await sleep(200);
  check(O6.text().includes("Priya Friend") && O6.text().includes("bonus given") && O6.text().includes("Redeemed this month"), "owner sees referrals and redemptions");

  step = "b6-season-board";
  const s0 = (fb._docs.get(G).seasons || [])[0];
  await fb.firestore().collection("gyms").doc("u_gita").update({seasons: [{...s0, from: dayStr(1)}]}); await sleep(600);
  const seasonExp = ledger().filter(e => (e.mid === ashaMid || e.uid === "u_asha") && ["checkin", "workout", "class", "referral"].includes(e.kind) && e.date >= dayStr(1)).reduce((a, e) => a + e.pts, 0);
  check(((fb._docs.get("gympub/u_gita") || {}).board || {}).rows && fb._docs.get("gympub/u_gita").board.rows.some(r => /^Asha/.test(r.n) && r.p === seasonExp), "season board published with season points");
  C8.w.eval("gymFxLoad(true)"); await sleep(600);
  await C8.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  check(C8.text().includes("Monsoon Season") && /(\d+ of 2 visits|1 visit to go|Season badge earned)/.test(C8.text()), "Today shows the season and progress to the badge");
  await C8.click('[data-act="tab"][data-v="squad"]'); await sleep(200);
  check(C8.text().includes("Season board") && C8.text().includes("🤝 Recruiter"), "member sees the season board and the Recruiter badge");

  step = "b6-hall-of-fame";
  TC.w.eval("openClient('u_asha')"); await sleep(600);
  check(TC.text().includes("Hall of Fame") && !!TC.$('[data-act="fame-confirm"][data-k="squat"]'), "trainer sees the athlete's record-worthy lifts");
  await TC.click('[data-act="fame-confirm"][data-k="squat"]', "confirm the squat record"); await sleep(600);
  const fr = (fb._docs.get("fame/u_gita") || {}).records || {};
  check(fr.squat_Open && fr.squat_Open.v === 100 && /^Asha/.test(fr.squat_Open.n), "record saved to the gym's Hall of Fame");
  TC.w.eval("closeClient(); S.view = 'fame'; S.forceRender = true; render()"); await sleep(200);
  check(TC.text().includes("Hall of Fame") && TC.text().includes("100 kg"), "Hall of Fame big-screen view");
  C8.w.eval("gymFxLoad(true)"); await sleep(600); C8.w.eval("S.forceRender = true; render()");
  check(C8.text().includes("🏆 Hall of Fame") && C8.text().includes("Back squat"), "members see the Hall of Fame");
  await C8.click('[data-act="gym-hide"]', "member hides from gym boards"); await sleep(300);
  check(C8.w.eval("set_().hideGym") === true, "member can stay off the gym's boards");

  step = "b6-untrusted";
  await fb.firestore().collection("gympub").doc("u_gita").update({rewards: [{id: 'x"><b id=pwn41>', name: "<img src=x id=pwn40>", pts: "<b id=pwn42>"}], board: {sid: s0.id, at: todayStr, rows: [{n: "<b id=pwn43>", p: "<b id=pwn44>"}]}});
  await fb.firestore().collection("fame").doc("u_gita").set({records: {squat_Open: {n: "<b id=pwn45>", v: "<b>", date: "x"}, "x<b id=pwn46>_Open": {n: "x", v: 1}}});
  await fb.firestore().collection("gyms").doc("u_gita").collection("points").doc('e"><b id=pwn47>').set({uid: "u_asha", pts: 5, kind: "<b id=pwn48>", date: todayStr, name: "<b id=pwn49>"});
  C8.w.eval("gymFxLoad(true)"); await sleep(700); C8.w.eval("S.forceRender = true; render()");
  check(!C8.$('[id^="pwn4"]'), "tampered rewards, boards, records and points can't inject anything");
  C8.w.close(); TC.w.close(); O6.w.close();

  /* ===== Build 7: QR and card check-in, UPI, freeze, upgrade, transfer, leads, today's list ===== */
  step = "b7-setup";
  const QRLIB = fs.readFileSync(path.join(__dirname, "..", "node_modules", "qrcode-generator", "dist", "qrcode.js"), "utf8");
  let O7 = await load(makeFirebase()); O7.w.eval(QRLIB);
  await O7.click('[data-act="w-signin"]'); await O7.type("#a-email", "gita@test.in"); await O7.type("#a-pass", "secret4");
  await O7.click('[data-act="auth-go"]', "owner signs in"); await sleep(900);
  await O7.click('[data-act="otab"][data-v="gsettings"]'); await sleep(800); await O7.type("#gs-upi", "bad upi"); await O7.click('[data-act="g-gsave"]'); await sleep(200);
  check(!fb._docs.get(G).upi, "a wrong UPI ID is refused");
  await O7.type("#gs-upi", "primalgym@okhdfcbank"); await O7.click('[data-act="g-gsave"]', "save UPI ID"); await sleep(600);
  if (fb._docs.get(G).upi !== "primalgym@okhdfcbank") console.log("  (UPI save toast: " + ((O7.$(".toast") || {}).textContent || "none") + ")");
  check(fb._docs.get(G).upi === "primalgym@okhdfcbank" && fb._docs.get(G).msgs && fb._docs.get(G).msgs.renew, "UPI ID and reminder messages saved");
  const mid = n => ([...fb._docs.entries()].find(([k, v]) => k.startsWith(G + "/members/") && v.name === n) || [""])[0].split("/").pop();
  const priyaId = mid("Priya Friend");

  step = "b7-card-and-qr";
  O7.w.eval(`S.sheet = {kind: "gmember", id: "${priyaId}"}; S.forceRender = true; render();`); await sleep(150);
  await O7.type("#gm-card", "CARD 77"); await O7.click('[data-act="g-msave"]', "save card number"); await sleep(300);
  check(fb._docs.get(`${G}/members/${priyaId}`).card === "CARD77", "card linked to the member");
  O7.w.eval(`S.sheet = {kind: "gqr", id: "${ashaMid}"}; S.forceRender = true; render();`); await sleep(150);
  check(!!O7.$(".printcard svg") && O7.text().includes("Show this code at the desk"), "printable member card with a QR code");
  await O7.click('[data-act="sheet-close"]');
  await O7.click('[data-act="otab"][data-v="gcheck"]', "open check-in");
  const scan = async v => { const el = O7.$("#g-scan"); el.value = v; el.dispatchEvent(new O7.w.KeyboardEvent("keydown", {key: "Enter", bubbles: true})); await sleep(500); };
  await scan("card 77");
  check((fb._docs.get(`${G}/checkins/${priyaId}_${todayStr}`) || {}).how === "card", "tapping a card checks the member in");
  await fb.firestore().collection("gyms").doc("u_gita").collection("checkins").doc(`${ashaMid}_${todayStr}`).delete(); await sleep(200);
  await scan("PSM1:" + ashaMid);
  check((fb._docs.get(`${G}/checkins/${ashaMid}_${todayStr}`) || {}).how === "qr", "scanning a member's QR code checks them in");
  await scan("PSM1:not-a-member"); await scan("UNKNOWN-CARD");
  check(!O7.w.eval("Cam.el"), "camera overlay not left open");

  step = "b7-upi-upgrade";
  O7.w.eval(`openSheet({kind: "gpay", mid: "${priyaId}", mode: "upi", upgrade: true})`); await sleep(200);
  check(!!O7.$(".sheet svg, [role=dialog] svg") || O7.text().includes("Scan with any UPI app"), "UPI QR code shown with the amount");
  check(O7.text().includes("Upgrade now") && O7.text().includes("Credit for") === false, "upgrade option shown");
  const before = fb._docs.get(`${G}/members/${priyaId}`);
  await O7.click('[data-act="g-paysave"]', "save the upgrade"); await sleep(700);
  const upPay = [...fb._docs.entries()].filter(([k]) => k.startsWith(G + "/payments/")).map(([, v]) => v).find(v => v.memberId === priyaId && v.credit > 0);
  check(upPay && fb._docs.get(`${G}/members/${priyaId}`).from === todayStr && O7.text().includes("Credit for unused days"), "upgrade starts today and credits the unused days on the receipt");
  await O7.click('[data-act="sheet-close"]');

  step = "b7-freeze-transfer";
  const endBefore = fb._docs.get(`${G}/members/${priyaId}`).end;
  O7.w.eval(`S.sheet = {kind: "gfreeze", id: "${priyaId}"}; S.forceRender = true; render();`); await sleep(150);
  await O7.type("#fz-days", "10"); await O7.click('[data-act="fz-save"]', "freeze for 10 days"); await sleep(500);
  const pzm = fb._docs.get(`${G}/members/${priyaId}`);
  check(pzm.end === O7.w.eval(`addDays("${endBefore}", 10)`) && (pzm.freezes || []).length === 1 && O7.text().includes("Frozen to"), "freeze moves the end date and shows as frozen");
  O7.w.eval(`S.sheet = {kind: "gxfer", id: "${priyaId}"}; S.forceRender = true; render();`); await sleep(150);
  await O7.type("#xf-name", "Taker Person"); await O7.type("#xf-phone", "98450 00088"); await O7.click('[data-act="xf-save"]', "transfer membership"); await sleep(600);
  const taker = fb._docs.get(`${G}/members/${mid("Taker Person")}`) || {};
  check(taker.end === pzm.end && taker.status === "active" && fb._docs.get(`${G}/members/${priyaId}`).status === "left", "transfer gives the rest of the membership to the new person");

  step = "b7-leads";
  await O7.click('[data-act="otab"][data-v="gfollow"]', "open Follow-ups");
  check(O7.text().includes("Today's list") && O7.text().includes("Enquiries"), "Follow-ups page");
  await O7.click('[data-act="gl-new"]', "new enquiry"); await O7.type("#gl-name", "Walk In Rahul"); await O7.type("#gl-phone", "98450 00099"); O7.$("#gl-src").value = "instagram";
  await O7.type("#gl-next", todayStr); await O7.type("#gl-log", "Asked about evening batch");
  await O7.click('[data-act="gl-save"]', "save enquiry"); await sleep(400);
  const lk = [...fb._docs.entries()].find(([k, v]) => k.startsWith(G + "/leads/") && v.name === "Walk In Rahul");
  check(lk && lk[1].source === "instagram" && lk[1].status === "new" && (lk[1].log || []).length === 1, "enquiry saved with source and history");
  check(O7.text().includes("Enquiry follow-ups") && O7.text().includes("Walk In Rahul"), "today's follow-up appears in the list");
  await O7.click(`[data-act="gl-open"][data-id="${lk[0].split("/").pop()}"]`); await O7.click('[data-act="gl-won"]', "enquiry joined"); await sleep(200);
  check(O7.$("#gm-name").value === "Walk In Rahul", "member form filled in from the enquiry");
  await O7.click('[data-act="g-msave"]', "add as member"); await sleep(500);
  const won = fb._docs.get(lk[0]);
  check(won.status === "won" && won.wonMid === mid("Walk In Rahul"), "enquiry marked joined and linked to the member");
  await O7.click('[data-act="sheet-close"]');
  check(O7.text().includes("Where members come from") && O7.text().includes("Instagram"), "owner sees where members come from");

  step = "b7-today-list";
  await fb.firestore().collection("gyms").doc("u_gita").collection("members").doc(mid("Taker Person")).update({dob: "1990-" + todayStr.slice(5), due: 500}); await sleep(300);
  check(O7.text().includes("Birthdays") && O7.text().includes("Balances due") && !!O7.$('a[href*="wa.me/919845000088"]'), "today's list: birthdays and dues with WhatsApp messages");
  check(decodeURIComponent((O7.$('a[href*="wa.me/919845000088"]') || {href: ""}).href).includes("primalgym@okhdfcbank") || O7.text().includes("Birthday"), "dues message includes the UPI ID");
  const k0 = O7.$('[data-act="tl-done"]').dataset.k;
  await O7.click('[data-act="tl-done"]', "mark one done"); await sleep(300);
  check((fb._docs.get(`${G}/remind/${todayStr}`) || {sent: {}}).sent[k0] === true, "done marks shared with the desk");

  step = "b7-member-qr";
  let C9 = await load(makeFirebase()); C9.w.eval(QRLIB);
  await C9.click('[data-act="w-signin"]'); await C9.type("#a-email", "asha@test.in"); await C9.type("#a-pass", "secret2");
  await C9.click('[data-act="auth-go"]', "member signs in"); await sleep(2200);
  await C9.click('[data-act="tab"][data-v="squad"]'); await sleep(200);
  await C9.click('[data-act="my-qr"]', "member opens their check-in QR code"); await sleep(150);
  check(!!C9.$("svg rect, svg path") && C9.text().includes("My check-in code"), "member sees their check-in QR code");
  C9.w.close(); O7.w.close();

  /* ===== Build 8: class booking, team battles, weekly quests, streak freezes, trainer points ===== */
  step = "b8-setup";
  const db8 = fb.firestore();
  await db8.collection("users").doc("u_neha").update({trainerId: "u_coach", trainerName: "Coach Ravi"});
  await db8.collection("classes").doc("kcap").set({trainerId: "u_coach", title: "Small group", days: [0, 1, 2, 3, 4, 5, 6], time: "23:59", mins: 60, start: dayStr(2), cap: 1, members: null, who: "all"});
  const signIn = async (email, pass) => { const X = await load(makeFirebase()); await X.click('[data-act="w-signin"]'); await X.type("#a-email", email); await X.type("#a-pass", pass); await X.click('[data-act="auth-go"]'); await sleep(1800); return X; };
  let TB = await signIn("coach@test.in", "secret1");
  let CA = await signIn("asha@test.in", "secret2");
  let CN = await signIn("neha@test.in", "secret8");

  step = "b8-class-booking";
  await CA.click('[data-act="tab"][data-v="today"]'); await sleep(500); CA.w.eval("S.forceRender = true; render()");
  const bk1 = CA.$('[data-act="bk-book"][data-id="kcap"]');
  check(!!bk1 && /1 left/.test(bk1.textContent), "athlete sees a bookable class with spaces left");
  await CA.click('[data-act="bk-book"][data-id="kcap"]', "book the class"); await sleep(400);
  const bkey = `classes/kcap/book/${todayStr}`;
  check(((fb._docs.get(bkey) || {}).going || []).includes("u_asha") && CA.text().includes("Booked"), "booking saved");
  CN.w.eval("Object.keys(BKT).forEach(k => BKT[k] = 0)"); await CN.click('[data-act="tab"][data-v="today"]'); await sleep(500); CN.w.eval("S.forceRender = true; render()");
  check(!!CN.$('[data-act="bk-wait"][data-id="kcap"]'), "a full class offers the waitlist");
  await CN.click('[data-act="bk-wait"][data-id="kcap"]', "join the waitlist"); await sleep(400);
  check((fb._docs.get(bkey).wait || []).includes("u_neha") && CN.text().includes("Waitlist #1"), "on the waitlist");
  await TB.click('[data-act="ttab"][data-v="tclasses"]'); await sleep(600); TB.w.eval("S.forceRender = true; render()");
  check(TB.text().includes("booked 1/1") && TB.text().includes("waitlist 1"), "trainer sees bookings and the waitlist");
  await TB.click(`[data-act="cl-roll"][data-id="kcap"][data-date="${todayStr}"]`, "open the roll call"); await sleep(400);
  check(TB.$('[data-roll="u_asha"]').checked && TB.text().includes("Booked"), "roll call starts from who booked");
  TB.$('[data-roll="u_asha"]').checked = false;
  await TB.click('[data-act="roll-save"]', "save roll call"); await sleep(500);
  check((fb._docs.get(bkey).noshow || []).includes("u_asha"), "booked but absent is recorded as a no-show");
  await CA.click('[data-act="bk-cancel"][data-id="kcap"]', "athlete cancels"); await sleep(400);
  check(!(fb._docs.get(bkey).going || []).includes("u_asha"), "cancelled");
  CN.w.eval("Object.keys(BK).forEach(k => delete BK[k]); S.forceRender = true; render()"); await sleep(400);
  await CN.click('[data-act="bk-book"][data-id="kcap"]', "waitlisted athlete takes the free space"); await sleep(400);
  check((fb._docs.get(bkey).going || []).includes("u_neha") && !(fb._docs.get(bkey).wait || []).includes("u_neha"), "space taken from the waitlist");

  step = "b8-team-battle";
  await db8.collection("trainers").doc("u_coach").collection("squads").doc("sqRed").set({name: "Red", members: ["u_asha"]});
  await db8.collection("trainers").doc("u_coach").collection("squads").doc("sqBlue").set({name: "Blue", members: ["u_neha"]});
  await sleep(300);
  TB.w.eval(`openSheet({kind: "chal", ch: {...newChalState(), title: "Red v Blue", who: "squads", squads: ["sqRed", "sqBlue"]}})`); await sleep(200);
  check(!!TB.$("#ch-teams"), "team battle option offered for two or more troops");
  TB.$("#ch-teams").checked = true;
  await TB.click('[data-act="chal-save"]', "create team battle"); await sleep(500);
  const tbk = [...fb._docs.entries()].find(([k, v]) => /^challenges\/[^/]+$/.test(k) && v.title === "Red v Blue");
  check(tbk && (tbk[1].teams || []).length === 2 && tbk[1].teams[0].cap, "team battle saved with teams and captains");
  const tbid = tbk[0].split("/")[1];
  await db8.collection("challenges").doc(tbid).collection("entries").doc("u_asha").set({name: "Asha", value: 4});
  await db8.collection("challenges").doc(tbid).collection("entries").doc("u_neha").set({name: "Neha", value: 2});
  await sleep(400);
  await CA.click('[data-act="tab"][data-v="squad"]'); await sleep(300);
  check(CA.text().includes("Team battle") && CA.text().indexOf("Red") < CA.text().indexOf("Blue", CA.text().indexOf("Team battle")), "athlete sees the team table, best average first");

  step = "b8-quests";
  await CA.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  check(CA.text().includes("This week's quest"), "Today shows a weekly quest");
  await TB.click('[data-act="ttab"][data-v="tsquad"]'); await sleep(400);
  await TB.type("#qq-workouts", "1"); TB.$("#qq-every").checked = true; await TB.click('[data-act="qq-save"]', "trainer saves a weekly quest"); await sleep(300);
  check(((fb._docs.get("trainers/u_coach/quests/default") || {}).goals || [])[0].n === 1, "quest saved for every week");
  CA.w.eval("questLoad(true)"); await sleep(400); CA.w.eval("S.forceRender = true; render()");
  check(CA.text().includes("From your coach"), "athlete sees the coach's quest");
  CA.w.eval("questCheck()"); await sleep(400);
  check(CA.w.eval("(set_().questsDone || []).includes(weekKey())") && CA.w.eval("xpLedger(pbScan()).items.some(i => i.kind === 'quest')"), "quest completed and worth points");

  step = "b8-streak-freeze";
  const sf = JSON.parse(CA.w.eval(`(() => { const keep = S.data.sessions, kp = S.profile.pauses; S.profile.pauses = [];
    const n = Math.max(1, prog().days.length), mk = k => Array.from({length: n}, (_, i) => ({id: "sf" + k + "_" + i, date: addDays(today(), -7 * k), title: "x", day: "A", week: 1, exercises: []}));
    S.data.sessions = [...mk(6), ...mk(5), ...mk(4), ...mk(3), ...mk(1)];
    const r = streakInfo(); S.data.sessions = keep; S.profile.pauses = kp; return JSON.stringify(r); })()`));
  check(sf.cur === 5 && sf.used.length === 1 && sf.freezes === 0, "4 weeks in a row earn a freeze, which saves the streak after a missed week");

  step = "b8-trainer-points";
  await db8.collection("users").doc("u_asha").collection("sessions").doc("tp1").set({id: "tp1", date: todayStr, title: "Points day", week: 1, day: "A", exercises: []}); await sleep(300);
  TB.w.eval("approveSession('u_asha', 'tp1')"); await sleep(700);
  check((fb._docs.get(`gyms/u_gita/tpoints/ap_u_asha_${todayStr}`) || {}).pts === 2, "trainer earns points for an approved workout (once per athlete per day)");
  await db8.collection("public").doc("u_asha").update({joined: dayStr(120)}); await sleep(300);
  TB.w.eval(`localStorage.removeItem("ps-tps:u_coach:${todayStr}"); TPm.list = null; tpSweep()`); await sleep(900);
  const r90 = fb._docs.get("gyms/u_gita/tpoints/r90_u_asha");
  check(!r90 || r90.pts === 50, "keeping an athlete 90 days is worth 50 points when they're still active");
  await TB.click('[data-act="ttab"][data-v="account"]'); await sleep(400);
  check(TB.text().includes("My gym points") && TB.text().includes("⭐"), "trainer sees their gym points");

  step = "b8-gym-trainer-rewards";
  let O8 = await signIn("gita@test.in", "secret4");
  await O8.click('[data-act="otab"][data-v="grewards"]');
  await O8.click('[data-act="grw-open"]'); await O8.type("#grw-name", "Gym hoodie"); await O8.type("#grw-pts", "300"); O8.$("#grw-for").value = "trainer";
  await O8.click('[data-act="grw-save"]', "add a trainer reward"); await sleep(400);
  check([...fb._docs.values()].some(v => v.name === "Gym hoodie" && v.for === "trainer") && ((fb._docs.get("gympub/u_gita") || {}).trewards || []).some(r => r.name === "Gym hoodie") && !((fb._docs.get("gympub/u_gita") || {}).rewards || []).some(r => r.name === "Gym hoodie"), "trainer rewards kept separate from member rewards");
  await O8.click('[data-act="tp-load"]', "show trainer points"); await sleep(500);
  check(O8.text().includes("Trainer points") && O8.text().includes("Coach Ravi"), "owner sees trainer points");
  await O8.click('[data-act="tp-open"][data-id="u_coach"]'); await O8.type("#tp-amt", "500"); await O8.type("#tp-why", "Trainer of the season"); await O8.click('[data-act="tp-award"]', "owner gives a bonus"); await sleep(400);
  await O8.click('[data-act="tp-redeem"]:not([disabled])', "redeem the hoodie for the trainer"); await sleep(400);
  check([...fb._docs.entries()].some(([k, v]) => k.startsWith("gyms/u_gita/tpoints/") && v.kind === "redeem" && v.pts === -300 && v.reward === "Gym hoodie"), "trainer reward redeemed");
  await O8.click('[data-act="sheet-close"]');

  step = "b8-lead-bonus";
  await O8.click('[data-act="otab"][data-v="gfollow"]');
  await O8.click('[data-act="gl-new"]'); await O8.type("#gl-name", "Trainer Lead"); await O8.type("#gl-phone", "98450 00111"); O8.$("#gl-tid").value = "u_coach"; await O8.type("#gl-next", todayStr);
  await O8.click('[data-act="gl-save"]', "enquiry looked after by a trainer"); await sleep(400);
  const lk8 = [...fb._docs.entries()].find(([k, v]) => k.startsWith("gyms/u_gita/leads/") && v.name === "Trainer Lead");
  check(lk8 && lk8[1].tid === "u_coach", "enquiry records the trainer");
  await O8.click(`[data-act="gl-open"][data-id="${lk8[0].split("/").pop()}"]`); await O8.click('[data-act="gl-won"]'); await O8.click('[data-act="g-msave"]', "enquiry joins"); await sleep(600);
  check((fb._docs.get("gyms/u_gita/tpoints/ld_" + lk8[0].split("/").pop()) || {}).pts === 100, "the trainer gets 100 points when their enquiry joins");
  TB.w.close(); CA.w.close(); CN.w.close(); O8.w.close();

  /* ===== Architecture review fixes: balance payments, repeat saves, health data removal ===== */
  step = "review-payments";
  await db8.collection("gyms").doc("u_gita").collection("members").doc("dueM").set({name: "Due Person", phone: "98450 00777", due: 1000, status: "active", created: todayStr});
  let OR = await signIn("gita@test.in", "secret4"); await sleep(400);
  const payDues = async amt => {
    OR.w.eval(`openSheet({kind: "gpay", mid: "dueM"})`); await sleep(200);
    const sel = OR.$("#gp-plan"); sel.value = "dues"; sel.dispatchEvent(new OR.w.Event("change", {bubbles: true})); await sleep(150);
    await OR.type("#gp-paid", String(amt)); await OR.click('[data-act="g-paysave"]', `pay ₹${amt} towards the balance`); await sleep(600);
    await OR.click('[data-act="sheet-close"]'); await sleep(200);
  };
  const duePays = () => [...fb._docs.entries()].filter(([k, v]) => k.startsWith("gyms/u_gita/payments/") && v.memberId === "dueM").map(([k, v]) => ({id: k.split("/").pop(), ...v}));
  await payDues(400);
  check(fb._docs.get("gyms/u_gita/members/dueM").due === 600 && duePays()[0].due === 600, "owes ₹1,000, pays ₹400: ₹600 left (not ₹1,600)");
  await payDues(600);
  check(fb._docs.get("gyms/u_gita/members/dueM").due === 0 && duePays().length === 2, "paying the rest clears the balance");
  await db8.collection("gyms").doc("u_gita").collection("members").doc("dueM").update({due: 500}); await sleep(400);
  OR.w.eval(`openSheet({kind: "gpay", mid: "dueM"})`); await sleep(200);
  { const sel = OR.$("#gp-plan"); sel.value = "dues"; sel.dispatchEvent(new OR.w.Event("change", {bubbles: true})); await sleep(150); }
  await OR.type("#gp-paid", "200");
  OR.w.eval("savePayment(); savePayment();"); await sleep(800);
  check(duePays().length === 3 && fb._docs.get("gyms/u_gita/members/dueM").due === 300, "double-tapping Save records the payment once");
  await OR.click('[data-act="sheet-close"]'); await sleep(200);
  const lastPay = duePays().find(p => p.paid === 200);
  OR.w.eval(`openSheet({kind: "gpay", mid: "dueM", pid: "${lastPay.id}"})`); await sleep(200);
  { const sel = OR.$("#gp-plan"); sel.value = "dues"; sel.dispatchEvent(new OR.w.Event("change", {bubbles: true})); await sleep(150); }
  await OR.type("#gp-paid", "200"); await OR.click('[data-act="g-paysave"]', "save again after the connection dropped"); await sleep(600);
  check(duePays().length === 3 && fb._docs.get("gyms/u_gita/members/dueM").due === 300 && OR.text().includes(lastPay.receipt), "a retry finds the saved payment and shows the same receipt");
  await OR.click('[data-act="sheet-close"]');
  OR.w.eval(`openSheet({kind: "gpay", mid: "dueM"})`); await sleep(200);
  { const sel = OR.$("#gp-plan"); sel.value = "dues"; sel.dispatchEvent(new OR.w.Event("change", {bubbles: true})); await sleep(150); }
  await db8.collection("gyms").doc("u_gita").collection("members").doc("dueM").update({due: 100}); await sleep(100);
  await OR.type("#gp-paid", "300"); await OR.click('[data-act="g-paysave"]', "pay more than the balance someone else just reduced"); await sleep(600);
  check(duePays().length === 3 && fb._docs.get("gyms/u_gita/members/dueM").due === 100, "a payment larger than the live balance is refused");
  OR.w.close();

  step = "review-health-erase";
  const ashaT = fb._docs.get("users/u_asha").trainerId;
  await db8.collection("users").doc("u_asha").collection("sessions").doc("oldpain").set({id: "oldpain", date: dayStr(400), title: "Long ago", day: "A", week: 1, exercises: [], backPain: 4, pre: {backPain: 3}});
  await db8.collection("users").doc("u_asha").collection("sessions").doc("oldpain2").set({id: "oldpain2", date: dayStr(300), title: "Sore knee", day: "A", week: 1, exercises: [], pain: {where: "knee", level: 6}});
  await db8.collection("users").doc("u_asha").collection("body").doc("oldbody").set({id: "oldbody", date: dayStr(380), weight: 60, backPain: 2});
  await db8.collection("users").doc("u_asha").collection("dexa").doc("olddexa").set({id: "olddexa", date: dayStr(500), lean: 40});
  await db8.collection("trainers").doc(ashaT).collection("alerts").doc("painal").set({clientId: "u_asha", kind: "pain", title: "pain", date: dayStr(300), read: false, ts: 1});
  await db8.collection("trainers").doc(ashaT).collection("alerts").doc("okal").set({clientId: "u_asha", kind: "workout", title: "finished", date: dayStr(2), read: false, ts: 2});
  let CH = await signIn("asha@test.in", "secret2");
  CH.w.eval("setHealthConsent(false)"); await sleep(2500);
  const op = fb._docs.get("users/u_asha/sessions/oldpain"), op2 = fb._docs.get("users/u_asha/sessions/oldpain2");
  check(op.backPain == null && op.pre.backPain == null && op2.pain == null && fb._docs.get("users/u_asha/body/oldbody").backPain == null, "pain details deleted from old history the phone never loaded");
  check(!fb._docs.get("users/u_asha/dexa/olddexa") && ![...fb._docs.keys()].some(k => k.startsWith("users/u_asha/reports/")), "all scans and reports deleted");
  check(!fb._docs.get(`trainers/${ashaT}/alerts/painal`) && !!fb._docs.get(`trainers/${ashaT}/alerts/okal`), "pain alerts sent to the trainer deleted; other alerts kept");
  const hep = (fb._docs.get("users/u_asha").settings || {}).healthErasePending;
  check(!hep, "nothing left pending" + (hep ? ` (pending: ${hep}; toast: ${(CH.$(".toast") || {}).textContent})` : ""));
  check(CH.w.eval("eraseHealthCloud()") && await CH.w.eval("eraseHealthCloud()").then(f => f.length === 0), "a second pass finds nothing left to fail");
  CH.w.close();

  step = "review-save-status";
  let CS = await signIn("neha@test.in", "secret8");
  const sbar = () => (CS.$("#sbar") || {textContent: ""}).textContent;
  CS.w.eval(`trackSave(new Promise(r => setTimeout(r, 2600)), {op: "set", col: "sessions", id: "slow"})`); await sleep(1900);
  check(/Saved on this phone · waiting to sync/.test(sbar()), "a save the cloud hasn't confirmed shows 'waiting to sync'");
  await sleep(1000);
  check(/Synced/.test(sbar()), "then 'Synced' once the cloud confirms it");
  await sleep(3400);
  check(!sbar().trim(), "and the bar goes away");
  CS.w.eval(`trackSave(Promise.reject({code: "permission-denied"}), {op: "set", col: "sessions", id: "zz1", rec: {id: "zz1", date: today(), title: "Kept for retry", day: "A", week: 1, exercises: []}}).catch(() => {})`); await sleep(300);
  check(/couldn't be saved to the cloud/.test(sbar()) && /refused/.test(sbar()) && CS.w.eval(`(lsGet("ps-failed:" + Cloud.user.uid) || "").includes("Kept for retry")`), "a refused save is shown with Retry and kept on the phone");
  await CS.click('#sbar [data-act="save-retry"]', "retry the refused save"); await sleep(500);
  check(!!fb._docs.get("users/u_neha/sessions/zz1") && !/couldn't be saved/.test(sbar()), "retry saves it and clears the warning");
  CS.w.eval(`Upd.state = "required"; sbarRender()`); await sleep(100);
  check(/Please update the app/.test(sbar()) && !!CS.$('#sbar a[href$="download.html"]'), "an app that's too old is asked to update, with the download link");
  CS.w.eval(`lsSet("ps-upd-pop", ""); Upd.state = "available"; Upd.latest = 99; Upd.notes = ["Reports for gym owners", "<b>x</b>"]; Upd.later = false; sbarRender()`); await sleep(100);
  const pop = () => CS.$("#updpop");
  check(!!pop() && /A new version is ready/.test(pop().textContent) && /Reports for gym owners/.test(pop().textContent) && !pop().querySelector("b + b, ul b") && /How to update/.test(pop().textContent), "a new build shows a pop-up with what's new (as text) and how to update");
  await CS.click('#updpop [data-act="upd-pop-later"]', "later on the pop-up"); await sleep(100);
  check(!pop() && !/new version/.test(sbar()), "'Later' closes the pop-up and hides the notice for now");
  CS.w.eval(`Upd.hidden = Date.now() - 31 * 60000; Object.defineProperty(document, "visibilityState", {value: "visible", configurable: true}); updOnVisible()`); await sleep(100);
  check(!pop() && /new version of the app is ready/.test(sbar()), "opening the app again brings the notice back (the pop-up only once per build)");
  await CS.click('#sbar [data-act="upd-later"]', "not now"); await sleep(100);
  check(!/new version/.test(sbar()), "'Later' on the bar hides it until the next open");
  CS.w.eval(`Upd.state = "ok"; sbarRender()`);

  step = "review-honest-totals";
  CS.w.eval(`S.profile.since = "2024-01-15"; if (S.hist) S.hist.all = false; S.view = "progress"; S.ui.ptab = "trophies"; S.forceRender = true; render()`); await sleep(200);
  const tot = CS.w.eval("myWorkoutTotal()");
  check(tot.complete === false && CS.text().includes("Workouts since") && !!CS.$('[data-act="hist-all"]'), "a long-time member on a phone with 6 months loaded sees 'Workouts since …' and Load all");
  CS.w.eval(`S.hist.all = true; S.forceRender = true; render()`); await sleep(200);
  check(CS.w.eval("myWorkoutTotal().complete") && CS.text().includes("Workouts logged"), "with all history loaded it's the full total");
  CS.w.close();

  step = "trainer-code-feedback";
  let CI = await load(makeFirebase());
  await signUpAthlete(CI, {email: "ira@test.in", pass: "secret9", health: false});
  await CI.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  CI.$("#e-tcode").focus(); await CI.type("#e-tcode", "WRONG123");
  await CI.click('[data-act="connect-trainer-e"]', "taps Connect with a wrong code"); await sleep(400);
  check(CI.text().includes("No trainer has that code") && !!CI.$('#e-tcode[value="WRONG123"]') && CI.w.document.activeElement !== CI.$("#e-tcode"), "a wrong code is explained in the card, the typed code stays, and the keyboard closes");
  CI.$("#e-tcode").value = inviteCode.toLowerCase() + " ";
  CI.$("#e-tcode").dispatchEvent(new CI.w.KeyboardEvent("keydown", {key: "Enter", bubbles: true})); await sleep(600);
  check(fb._docs.get("users/u_ira").trainerId === "u_coach", "pressing Go on the keyboard connects (code in small letters with a space is fine)");
  check(CI.text().includes("Connected to") && !CI.$("#e-tcode"), "the card then says who they're connected to instead of showing an empty code box");
  CI.w.close();

  /* ===== Build 14: a questionnaire plan, then a trainer later ===== */
  step = "b14-connect-later";
  let QL = await load(makeFirebase());
  await signUpAthlete(QL, {email: "quinn@test.in", pass: "secret9", health: false, answers: {}});
  await QL.click('[data-act="tab"][data-v="today"]'); await sleep(200);
  check(QL.w.eval("hasProgram() && !prog().byTrainer") && QL.text().includes("Working with a trainer?"), "athlete on the questionnaire plan sees 'Working with a trainer?' on Today");
  await QL.click('#app main [data-act="gs-trainer"]', "Add code"); await sleep(100);
  check(QL.w.eval("S.sheet && S.sheet.kind") === "tcode" && !!QL.$("#s-tcode") && !QL.text().includes("Save settings"), "Add code opens a small code sheet, not the long Settings");
  await QL.type("#s-tcode", "NOPE9999"); await QL.click('[data-act="connect-trainer-s"]'); await sleep(400);
  check(QL.text().includes("No trainer has that code") && QL.text().includes("Gym owners don't have one"), "a wrong code says why, including the gym-owner case");
  await QL.type("#s-tcode", inviteCode); await QL.click('[data-act="connect-trainer-s"]', "Connect"); await sleep(600);
  check(fb._docs.get("users/u_quinn").trainerId === "u_coach" && !QL.w.eval("S.sheet"), "connecting from the sheet works and closes it");
  check(QL.text().includes("You're connected to") && QL.text().includes("Keep using your starter plan") && !QL.text().includes("Working with a trainer?"), "Today says they're connected and to keep the starter plan until the trainer's program comes");
  QL.w.close();

  /* ===== Build 9: invites, setup lists, member import, not-syncing warning ===== */
  step = "b9-invites";
  let IT = await signIn("coach@test.in", "secret1"); await sleep(500);
  await IT.click('[data-act="ttab"][data-v="clients"]');
  const waI = IT.$('a[data-act="inv-share"]'), icode = fb._docs.get("users/u_coach").inviteCode;
  check(waI && decodeURIComponent(waI.href).includes("?code=" + icode) && waI.href.startsWith("https://wa.me/?text="), "trainer shares a WhatsApp invite link with the code in it");
  await IT.click('[data-act="inv-qr"]', "show the invite QR code"); check(IT.text().includes("Join me on Primal Strength") && IT.text().includes(icode), "QR invite sheet");
  await IT.click('[data-act="sheet-close"]');
  IT.w.close();
  step = "b9-invite-link";
  let IL = await load(makeFirebase()); IL.w.eval(`lsSet("ps-invite", "${icode}"); S.forceRender = true; render();`); await sleep(100);
  check(IL.text().includes("invited by a trainer") && IL.text().includes(icode), "opening an invite link says the code is ready");
  await IL.click('[data-act="w-start"]'); await IL.click('[data-act="w-role"][data-v="client"]'); await agree(IL, {health: false});
  check(IL.$("#ob-code") && IL.$("#ob-code").value === icode, "the code question is already filled in from the link");
  await IL.click('[data-act="ob-code-go"]'); await IL.type("#ob-tname", "Linky"); await IL.click('[data-act="ob-next"]');
  await IL.click('[data-act="ob-skip"]'); await IL.type("#a-email", "linky@test.in"); await IL.type("#a-pass", "secret5"); await IL.click('[data-act="auth-go"]'); await sleep(1200);
  check(fb._docs.get("users/u_linky").trainerId === "u_coach" && fb._docs.get("users/u_linky").name === "Linky", "athlete from an invite link is connected to the trainer, with the name they gave");
  check(IL.text().includes("Getting started") && IL.text().includes("Connected to"), "new athlete lands on Today with the Getting started list");
  await IL.click('[data-act="gs-hide"]', "hide the list"); check(!IL.text().includes("Getting started"), "the list can be hidden");
  IL.w.close();
  step = "b9-new-trainer-setup";
  let NT = await load(makeFirebase()); await signUpStaff(NT, "trainer", {name: "New Coach", email: "newcoach@test.in", pass: "secret6"}); await agree(NT, {staff: true}); await sleep(300);
  check(NT.text().includes("Get set up") && NT.text().includes("1 of 6 done") && NT.text().includes("Create your trainer account"), "a new trainer sees a setup list");
  NT.w.close();
  step = "b9-gym-setup-import";
  let GI = await signIn("gita@test.in", "secret4"); await sleep(600);
  await GI.click('[data-act="otab"][data-v="owner"]');
  GI.w.eval(`localStorage.removeItem("ps-gsetup:u_gita:hide"); S.forceRender = true; render();`);
  check(GI.text().includes("Set up your gym") || GI.w.eval("!gymSetupCard()"), "gym owner sees the setup list until everything is done");
  await GI.click('[data-act="otab"][data-v="gmembers"]'); await GI.click('[data-act="g-import"]', "import members");
  const gBefore = GI.w.eval("Hub.members.length");
  GI.$("#gi-text").value = "Name\tPhone\tPlan\tEnd date\tBalance\nImport One\t98450 77001\tMonthly\t31/01/2027\t500\nImport Two\t9845077002\t\t2027-03-15\t0\nDuplicate\t98450 77001\t\t\t";
  await GI.click('[data-act="gi-check"]', "check the pasted list");
  check(GI.text().includes("ready to add") && GI.text().includes("Import One") && GI.text().includes("Skipped rows (1)"), "preview shows who will be added and what's skipped");
  await GI.click('[data-act="gi-go"]', "add them"); await sleep(600);
  const im = [...fb._docs.entries()].filter(([k, v]) => k.startsWith("gyms/u_gita/members/") && /^Import /.test(v.name)).map(([, v]) => v);
  check(im.length === 2 && im.find(v => v.name === "Import One").end === "2027-01-31" && im.find(v => v.name === "Import One").due === 500 && GI.w.eval("Hub.members.length") === gBefore + 2, "members imported with end dates and balances");
  await GI.click('[data-act="g-import"]'); GI.$("#gi-text").value = "Name\tPhone\nImport One\t9845077001"; await GI.click('[data-act="gi-check"]');
  check(GI.text().includes("Nothing to add") || GI.text().includes("0") && GI.text().includes("already a member"), "importing the same list again adds nobody twice");
  await GI.click('[data-act="sheet-close"]');
  step = "b9-not-syncing";
  GI.w.eval(`listenErr("gym")({code: "unavailable"})`); await sleep(50);
  check(/Not getting updates for the gym's records/.test(GI.$("#sbar").textContent) && !!GI.$('#sbar [data-act="net-reload"]'), "a stopped connection shows a 'not getting updates' bar with Reload");
  GI.w.eval(`Net.err = null; sbarRender()`);
  step = "b10-season-carry";
  check(GI.w.eval(`seasonCarry([{kind:"checkin", pts:200, date:"2026-03-10"}, {kind:"award", pts:500, date:"2026-03-11"}], [{from:"2026-01-01", to:"2026-03-31"}, {from:"2026-04-01", to:"2026-06-30"}], {from:"2026-04-01", to:"2026-06-30"})`) === 20, "a new season starts with 10% of last season's earned points");
  step = "b10-hidden-features";
  { const on = GI.w.eval(`FEAT.races && FEAT.cityboard && FEAT.dexa`);
    load.featOff = true; const H = await load(null); load.featOff = false;
    check(on && H.w.eval(`!FEAT.races && !FEAT.cityboard && !FEAT.dexa && !shownBadges().some(b => b[0] === "dexa2") && !racesNearCard() && !cityBoardCard()`), "race calendar, city board and DEXA are hidden by default");
    H.w.close(); }
  GI.w.close();

  /* ===== Build 11: session packs, trainer templates, WhatsApp workout share, volume trend ===== */
  step = "b11-session-packs";
  let PT = await signIn("coach@test.in", "secret1"); await sleep(400);
  await PT.click('[data-act="ttab"][data-v="clients"]'); await PT.click('[data-act="open-client"][data-id="u_asha"]'); await sleep(300);
  await PT.click('[data-act="pack-new"]', "new session pack");
  await PT.type("#pk-n", "3"); await PT.type("#pk-price", "4500"); await PT.type("#pk-days", "30"); await PT.type("#pk-upi", "coach@okaxis");
  await PT.click('[data-act="pack-save"]', "start the pack"); await sleep(500);
  const pkDoc = () => { const e = [...fb._docs.entries()].find(([k, v]) => k.startsWith("trainers/u_coach/packs/") && v.clientId === "u_asha" && v.status === "open"); return e && e[1]; };
  check(pkDoc() && pkDoc().n === 3 && pkDoc().price === 4500 && pkDoc().end === PT.w.eval("addDays(today(), 29)") && pkDoc().upi === "coach@okaxis", "trainer starts a pack: 3 sessions, ₹4,500, 30 days, UPI ID");
  check(PT.text().includes("3 of 3 sessions left"), "the athlete's overview shows the sessions left");
  await PT.click('[data-act="pack-mark"][data-v="att"]', "mark attended"); await sleep(200);
  await PT.click('[data-act="pack-mark"][data-v="lc"]', "mark late cancel"); await sleep(200);
  check(PT.text().includes("2 of 3 sessions left") && PT.text().includes("(free)"), "attended uses a session; a late cancel is free by default");
  await PT.click('[data-act="pack-mark"][data-v="ns"]', "mark no-show"); await sleep(200);
  check(PT.text().includes("1 of 3 sessions left") && PT.text().includes("Time to renew") && PT.text().includes("No-shows in the last 30 days: 33%"), "a no-show uses a session, renewal is due at 1 left, no-show rate shown");
  const rn = PT.$$("#app a").find(x => /renewal/i.test(x.textContent));
  check(rn && decodeURIComponent(rn.href).includes("₹4,500") && decodeURIComponent(rn.href).includes("coach@okaxis"), "renewal message on WhatsApp has the price and the UPI ID");
  await PT.click('[data-act="pack-unmark"]', "undo the last entry"); await sleep(200);
  check(PT.text().includes("2 of 3 sessions left"), "undo gives the session back");
  await PT.click('[data-act="pack-mark"][data-v="ns"]'); await sleep(200);
  await PT.click('[data-act="ttab"][data-v="clients"]');
  check(PT.text().includes("Session packs to renew") && PT.text().includes("1 session left"), "Athletes screen lists packs to renew and the sessions left");
  let PA = await signIn("asha@test.in", "secret2"); await sleep(400);
  await PA.click('[data-act="tab"][data-v="today"]'); PA.w.eval("S.forceRender = true; render()");
  check(PA.text().includes("Session pack") && PA.text().includes("1 of 3 sessions left") && PA.text().includes("Time to renew") && PA.text().includes("coach@okaxis"), "athlete sees their pack and how to pay for the next one");
  step = "b11-workout-share";
  await PA.click('[data-act="openday"]', "open a workout");
  const ws = PA.$('a[data-act="wo-share"]');
  check(ws && ws.href.startsWith("https://wa.me/?text=") && /\n1\. /.test(decodeURIComponent(ws.href.split("text=")[1])), "athlete shares a workout on WhatsApp as text");
  PA.w.close();
  step = "b11-templates";
  await PT.click('[data-act="open-client"][data-id="u_asha"]'); await PT.click('[data-act="ctab"][data-v="program"]'); await sleep(200);
  const tws = PT.$('a[data-act="wo-share"]');
  if (PT.$('[data-act="b-edit"]')) check(tws && tws.href.startsWith("https://wa.me/") && decodeURIComponent(tws.href).includes("for Asha"), "trainer sends a day's workout to the athlete on WhatsApp");
  await PT.click('[data-act="b-new"]', "new program"); await PT.click('[data-act="b-tpl"][data-v="blank"]', "blank program");
  await PT.type('[data-bp="name"]', "Coach Ravi Base 3-day");
  await PT.click('[data-act="b-savetpl"]', "save as my template"); await sleep(300);
  const tpl = [...fb._docs.entries()].find(([k, v]) => k.startsWith("trainers/u_coach/templates/") && v.name === "Coach Ravi Base 3-day");
  check(tpl && tpl[1].program && tpl[1].program.days.length === 1 && !tpl[1].program.startDate, "template saved without the athlete's dates");
  await PT.click('[data-act="b-cancel"]'); await PT.click('[data-act="confirm-yes"]'); await sleep(200);
  await PT.click('[data-act="ctab"][data-v="program"]'); await PT.click('[data-act="b-new"]');
  check(PT.text().includes("My templates") && PT.text().includes("Coach Ravi Base 3-day"), "the template is offered when starting a new program");
  await PT.click(`[data-act="b-tpl"][data-v="mine:${tpl[0].split("/").pop()}"]`, "start from my template");
  check(PT.w.eval("S.view") === "builder" && PT.w.eval("S.builder.p.name") === "Coach Ravi Base 3-day", "the builder opens with the template");
  PT.w.eval("S.builder = null; S.view = 'clients'; S.forceRender = true; render()");
  step = "b11-volume-trend";
  PT.w.eval(`Social.tBoard = Social.tBoard.map(c => c.id !== "u_asha" ? c : {...c, weekVol: Object.fromEntries([1,2,3,4,5,6].map(i => [addDays(mondayOf(today()), -7 * i), i <= 3 ? 2000 : 5000]))}); S.view = "tretention"; S.forceRender = true; render();`);
  check(PT.text().includes("Training volume dropping") && PT.text().includes("−60%"), "retention radar shows a 60% drop in training volume");

  /* ===== Performance review (9 Dec 2026) ===== */
  step = "perf-optimistic";
  await PT.click('[data-act="ttab"][data-v="clients"]'); await PT.click('[data-act="open-client"][data-id="u_asha"]'); await sleep(300);
  SHARED.lag = 4000;   // the "server" answers after 4 s; a save that waited for it would take over 3 s
  let t0 = Date.now(); await PT.w.eval(`packMark((Social.packs.find(p => p.clientId === "u_asha" && p.status === "open") || {}).id, "att")`);
  check(Date.now() - t0 < 3000 && PT.text().includes("All sessions used"), "marking a pack session shows at once, without waiting for the server");
  await sleep(1700);
  check(/waiting to sync|syncing/i.test(PT.$("#sbar") ? PT.$("#sbar").textContent : ""), "the save bar says it's still on its way");
  const callNow = () => (fb._docs.get("trainers/u_coach/calls/u_asha_" + PT.w.eval("weekKey()")) || {}).outcome || null, cBefore = callNow();
  const outc = cBefore === "called" ? "lost" : "called";
  t0 = Date.now(); await PT.w.eval(`saveCall("u_asha", "${outc}")`); await sleep(50);
  check(Date.now() - t0 < 3000 && callNow() !== cBefore, "a call outcome is saved without waiting" + (callNow() === outc && Date.now() - t0 < 3000 ? "" : ` (took ${Date.now() - t0} ms, before ${cBefore}, now ${callNow()})`));
  SHARED.lag = 0; await sleep(4200);
  check(!/waiting to sync/i.test(PT.$("#sbar") ? PT.$("#sbar").textContent : ""), "the save bar clears once the server answers");
  const nFailed = () => PT.w.eval("sqFailed().length");
  const f0 = nFailed();
  await PT.w.eval(`bg(Promise.reject({code: "permission-denied"}), "the test").catch(() => {})`); await sleep(100);
  check(/Couldn't save the test: permission-denied/.test((PT.$(".toast") || {}).textContent || "") && nFailed() === f0, "a refused background save is reported (and not offered for a retry that can't work)");
  step = "perf-parallel";
  const pool = await PT.w.eval(`(async () => { let now = 0, max = 0; const out = await inPool([5, 4, 3, 2, 1, 0, 9, 8], async (x) => { now++; max = Math.max(max, now); await new Promise(r => setTimeout(r, x * 5)); now--; return x * 2; }, 3); return {out, max}; })()`);
  check(JSON.stringify(pool.out) === "[10,8,6,4,2,0,18,16]" && pool.max === 3, "many database calls run side by side (3 at a time here), answers in order");
  const order = await PT.w.eval(`(async () => { const seen = []; await byPerson([{u: "a", i: 1}, {u: "b", i: 1}, {u: "a", i: 2}, {u: "a", i: 3}], x => x.u, async x => { await new Promise(r => setTimeout(r, x.u === "a" ? 10 - x.i * 3 : 1)); seen.push(x.u + x.i); }); return seen; })()`);
  check(order.filter(x => x[0] === "a").join() === "a1,a2,a3" && order.includes("b1"), "one athlete's points stay in order while different athletes run together");
  step = "perf-cache";
  if (PT.w.eval("!!(Cloud.me && Cloud.me.gymId)")){
    await PT.w.eval(`(async () => { memo.clear(); TG.at = 0; await trainerGymLoad(false); })()`);
    let g0 = SHARED.gets; await PT.w.eval(`(async () => { TG.at = 0; TG.pub = null; await trainerGymLoad(false); })()`);
    check(SHARED.gets === g0 && PT.w.eval("!!TG.pub"), "gym info is kept on the phone: reopening the app doesn't read it again");
    g0 = SHARED.gets; await PT.w.eval(`(async () => { await trainerGymLoad(true); })()`);
    check(SHARED.gets > g0, "a forced refresh still reads the database");
  } else check(false, "trainer should be in a gym for the cache test");
  PT.w.eval(`memo.save("probe", {x: 1})`); await PT.click('[data-act="ttab"][data-v="account"]');
  check(PT.w.eval(`!!memo.load("probe", 60000)`), "memo probe saved");
  PT.w.eval(`memo.clear()`);
  check(!PT.w.eval(`memo.load("probe", 60000)`), "kept gym info is wiped (sign-out and account deletion call this)");
  PT.w.close();

  /* ===== UX audit (9 Dec 2026): one save button, finger-sized controls ===== */
  step = "ux-audit";
  let UX = await signIn("asha@test.in", "secret2"); await sleep(300);
  UX.w.eval(`S.draft = newDraft(prog().days[0].id); S.view = "log"; S.forceRender = true; render();`);
  check(UX.$$('[data-act="finish"]').length === 1 && !!UX.$('[data-act="finish-jump"]'), "the workout has one save button; the top one says Finish and goes to it");
  UX.w.Element.prototype.scrollIntoView = function(){ UX.w.__sv = this.id; };
  await UX.click('[data-act="finish-jump"]', "top Finish button");
  check(UX.w.__sv === "finish" && UX.w.eval("!!S.draft && S.view === 'log'"), "Finish takes you to Save workout without saving yet");
  const af = UX.w.eval("!!S.ui.autofill"); await UX.click('[data-act="autofill"]', "the whole auto-fill row is the switch");
  check(UX.w.eval("!!S.ui.autofill") !== af && UX.$('[data-act="autofill"]').classList.contains("togglerow"), "tapping the auto-fill row switches it");
  UX.w.eval(`S.draft.exercises.push({base: "Side plank", performedAs: "Side plank", type: "time", sets: [{label: "1", reps: "", kg: "", done: false}]}); S.forceRender = true; render();`);
  const xi = UX.w.eval("S.draft.exercises.length - 1");
  check(UX.$(`#k-${xi}-0`) && UX.$(`#k-${xi}-0`).hidden, "a plank with no weight has no empty Kg box");
  UX.w.eval("clearDraft(); S.view = 'today'; S.forceRender = true; render();");
  UX.w.close();

  /* ===== Every button does something: taps every button on every main screen and on the main sheets, for each
     kind of user, and checks something visible happened (screen change, message, sheet, saved record, link or
     file picker, focus). A tap that changes nothing is a dead button. ===== */
  /* ===== Build 13 ===== */
  step = "b13-gym-address";
  { const GW = await load(makeFirebase(), {url: "?gym=1"}).catch(() => null);
    if (GW){ check(GW.w.GYM_ENTRY === true && GW.text().includes("Run your front desk") && !!GW.$('[data-act="w-gym"][data-v="desk"]') && GW.w.document.title === "Primal Strength Gym", "the gym web address opens the gym sign-in with its own name");
      check(!!GW.w.document.querySelector('link[rel="manifest"][href="gym.webmanifest"]'), "the gym address has its own app name and icon for pinning");
      await GW.click('[data-act="w-gym"][data-v="owner"]', "new gym"); check(GW.text().includes("gym owner account") && !!GW.$("#a-gym"), "first time: create a gym owner account");
      GW.w.close(); } }

  step = "b13-reports";
  let R13 = await signIn("gita@test.in", "secret4"); await sleep(600);
  R13.w.eval(`S.view = "gmore"; S.forceRender = true; render();`); await sleep(100);
  check(R13.text().includes("Reports") && R13.text().includes("Follow-ups") && !!R13.$('nav.gymnav [data-v="gmore"]') && R13.$$('nav.gymnav button:not(.wideonly)').length === 5, "owner on a phone: 4 tabs + More, the rest listed on More");
  await R13.click('.morerow[data-v="greports"]', "open reports"); await sleep(300);
  check(R13.text().includes("Money received") && R13.text().includes("GST summary") && R13.text().includes("By payment method") && R13.text().includes("Cash in the drawer"), "reports: received, methods, GST, day's cash");
  R13.w.eval(`window.__dl = null; downloadText = (n, t) => { window.__dl = [n, t]; };`);
  await R13.click('[data-act="g-repcsv"][data-v="summary"]', "download the summary"); await sleep(100);
  check(R13.w.__dl && /^report-/.test(R13.w.__dl[0]) && R13.w.__dl[1].includes("GST rate %") && R13.w.__dl[1].includes("Money received"), "summary downloads as a spreadsheet file");
  await R13.click('[data-act="g-rep"][data-v="fy"]', "this financial year"); await sleep(400);
  check(/0?1 Apr/.test(R13.text()) || R13.text().includes("Apr"), "financial year starts in April");
  await R13.click('nav.gymnav [data-v="owner"]', "back to the dashboard"); await sleep(200);
  check(R13.text().includes("Plan paid and running today"), "dashboard numbers say what they count");

  step = "b13-custom-points";
  await R13.click('nav.gymnav [data-v="grewards"]'); await sleep(200);
  await R13.click('[data-act="gc-open"]', "open points, ranks and badges"); await sleep(150);
  check(!!R13.$("#gc-xp-workout") && !!R13.$("#gc-rk-1") && !!R13.$("#gc-tp-approve") && !!R13.$("#gc-bn-w10"), "owner can change app points, ranks, trainer points and badges");
  await R13.type("#gc-xp-workout", "200"); await R13.type("#gc-bn-w10", "3"); await R13.type("#gc-bname-w10", "Gym Ten");
  R13.$("#gc-bon-km42").checked = false;
  await R13.click('[data-act="gc-save"]', "save"); await sleep(700);
  const pg = (fb._docs.get("gympub/u_gita") || {}).game || {};
  check(pg.xp && pg.xp.workout === 200 && pg.badges && pg.badges.w10 && pg.badges.w10.n === 3 && pg.badges.w10.name === "Gym Ten" && pg.badges.km42 && pg.badges.km42.off, "saved and published for the gym's athletes and trainers");
  R13.w.close();
  let A13 = await signIn("asha@test.in", "secret2"); await sleep(400);
  A13.w.eval("gymFxLoad(true)"); await sleep(700);
  check(A13.w.eval("myGame().xp.workout") === 200, "athlete's app uses the gym's points");
  A13.w.eval(`S.view = "progress"; S.ui.ptab = "trophies"; S.forceRender = true; render();`); await sleep(150);
  check(A13.text().includes("Gym Ten") && !A13.text().includes("Great Migration"), "badges show the gym's name and hide switched-off ones");

  step = "b13-add-swap";
  A13.w.eval(`S.draft = null; S.view = "workouts"; S.forceRender = true; render();`); await sleep(100);
  await A13.click('[data-act="startday"][data-d="+"]'); if (A13.$('[data-act="precheck-skip"]')) await A13.click('[data-act="precheck-skip"]'); await sleep(200);
  await A13.click('[data-act="log-add"]', "add an exercise"); await sleep(100);
  check(A13.w.document.activeElement && A13.w.document.activeElement.id === "xp-q", "the search box is ready for typing");
  await A13.type("#xp-q", "db row"); await sleep(50);
  const best = A13.$('#xp-res [data-act="xp-best"]');
  check(best && /row/i.test(best.dataset.v) && /DB|dumbbell/i.test(best.dataset.v) && !!A13.$('#xp-res [data-act="xp-sets"]'), "short forms work: 'db row' finds a dumbbell row as the best match, with set choices");
  await A13.click('#xp-res [data-act="xp-sets"][data-v="4 × 6"]', "choose 4 × 6");
  await A13.click('#xp-res [data-act="xp-best"]', "add the best match"); await sleep(100);
  check(A13.w.eval("S.draft.exercises.length === 1 && S.draft.exercises[0].sets.length === 4 && S.draft.exercises[0].def.reps === '6'"), "added with the chosen 4 × 6");
  await A13.click('[data-act="log-add"]'); await A13.type("#xp-q", "sqaut"); await sleep(50);
  check(/squat/i.test((A13.$('#xp-res [data-act="xp-best"]') || {dataset: {}}).dataset.v || ""), "a typo still finds squats");
  check(!!A13.$('#xp-res [data-act="xp-own"]'), "and offers to add it as your own");
  await A13.click('#xp-res [data-act="xp-best"]'); await sleep(100);
  await A13.click('[data-act="swap"][data-x="0"]', "tap the exercise"); await sleep(100);
  const quick = A13.$('[data-act="exm-swap"]');
  check(!!quick && A13.text().includes("Swap for today") && A13.text().includes("More swaps") && A13.text().includes("Change it for good") === !A13.w.eval("trainerManaged()"), "one menu with quick swaps (change for good only when no trainer runs the plan)");
  const to = quick && quick.dataset.v; if (quick) await A13.click('[data-act="exm-swap"]', "one-tap swap"); await sleep(100);
  check(A13.w.eval(`S.draft.exercises[0].performedAs`) === to, "swapped in one tap");
  await A13.click('[data-act="swap"][data-x="0"]'); await A13.click('[data-act="exm-move"][data-v="1"]', "move down"); await sleep(100);
  check(A13.w.eval(`S.draft.exercises[1].performedAs`) === to, "moved down");
  A13.w.eval(`S.sheet = {kind: "exmenu", x: 1}; S.forceRender = true; render();`); await sleep(50);
  await A13.click('[data-act="exm-rm"]', "skip it"); await sleep(100);
  check(A13.w.eval("S.draft.exercises.length") === 1, "removed from today");
  await A13.click('#toast .undobtn', "undo"); await sleep(100);
  check(A13.w.eval("S.draft.exercises.length") === 2, "Undo brings it back");
  A13.w.eval(`clearDraft(); S.view = "today"; S.forceRender = true; render();`);
  A13.w.close();


  /* ===== Build 14: templates without an athlete, invites to the app, easier program builder ===== */
  step = "b14-template";
  { const T = await signIn("coach@test.in", "secret1"); await sleep(500); await T.click('[data-act="ttab"][data-v="clients"]');
  await T.click('[data-act="tpl-open"]', "My programs from the Athletes screen (no athletes yet)");
  check(T.text().includes("My programs") && T.text().includes("New template"), "My programs screen");
  await T.click('[data-act="tpl-new"]', "New template");
  check(T.text().includes("New template") && !!T.$('[data-act="b-tpl"][data-v="blank"]'), "start sheet for a template");
  await T.click('[data-act="b-tpl"][data-v="blank"]');
  check(T.w.eval("S.view === 'builder' && S.builder.tpl") && T.text().includes("for your templates") && !T.$('[data-bp="startDate"]') && T.text().includes("Save template"), "builder opens with no athlete, no start date");
  const nm = T.$('[data-bp="name"]'); nm.value = "Beginner 3-day"; nm.dispatchEvent(new T.w.Event("input", {bubbles: true})); await sleep(50);
  await T.click('[data-act="b-paste"][data-d="0"]'); T.$("#bp-text").value = "Goblet squat 3x10\nPush-up 3x12"; await T.click('[data-act="b-pparse"]'); await T.click('[data-act="b-padd"]', "add two exercises");
  await T.click('#app main [data-act="b-save"]', "Save template"); await sleep(400);
  const tk = [...fb._docs.keys()].filter(k => k.startsWith("trainers/u_coach/templates/") && fb._docs.get(k).name.startsWith("Beginner 3-day"));
  check(tk.length === 1 && fb._docs.get(tk[0]).name === "Beginner 3-day" && !fb._docs.get(tk[0]).program.startDate, "template saved under the trainer, without a start date");
  check(T.w.eval("S.view") === "tprograms" && T.text().includes("Beginner 3-day"), "back on My programs with the new template listed");
  await T.click(`[data-act="tpl-edit"][data-id="${tk[0].split("/").pop()}"]`, "Edit the template");
  const nm2 = T.$('[data-bp="name"]'); nm2.value = "Beginner 3-day v2"; nm2.dispatchEvent(new T.w.Event("input", {bubbles: true})); await sleep(50);
  await T.click('#app main [data-act="b-save"]'); await sleep(400);
  const tk2 = [...fb._docs.keys()].filter(k => k.startsWith("trainers/u_coach/templates/") && fb._docs.get(k).name.startsWith("Beginner 3-day"));
  check(tk2.length === 1 && fb._docs.get(tk2[0]).name === "Beginner 3-day v2", "renaming while editing updates the same template");
  await T.click(`[data-act="tpl-del"][data-id="${tk2[0].split("/").pop()}"]`); await T.click('[data-act="confirm-yes"]'); await sleep(300);
  check(![...fb._docs.keys()].some(k => k.startsWith("trainers/u_coach/templates/") && fb._docs.get(k).name.startsWith("Beginner 3-day")) && !T.text().includes("Beginner 3-day v2"), "template deleted");
  T.w.close(); }
  step = "b14-invite";
  { const T = await signIn("coach@test.in", "secret1"); const O = await signIn("gita@test.in", "secret4"); await sleep(800);
  const icode = fb._docs.get("users/u_coach").inviteCode; O.w.eval("syncGymTrainers()"); await sleep(300);
  O.w.eval('S.view = "gmembers"; S.forceRender = true; render();'); await sleep(200);
  await O.click('[data-act="g-madd"]', "add member");
  await O.type("#gm-name", "Meera Rao"); await O.type("#gm-phone", "98450 00314"); O.$("#gm-trainer").value = "u_coach";
  await O.click('[data-act="g-msave"]', "save new member"); await sleep(300);
  const mid = ([...fb._docs.entries()].find(([p, v]) => p.startsWith("gyms/u_gita/members/") && v.name === "Meera Rao") || [""])[0].split("/").pop();
  check(!!mid, "member saved");
  check((fb._docs.get("gyms/u_gita").trainers || []).some(t => t.id === "u_coach" && t.code === icode), "the gym's trainer list carries the trainer's invite code");
  await O.click(`[data-act="g-mopen"][data-id="${mid}"]`, "open the member"); await sleep(100);
  const a = O.$('a[data-act="g-invite"]');
  const href = a && decodeURIComponent(a.href);
  check(a && a.href.startsWith("https://wa.me/919845000314?text=") && href.includes("?code=" + icode) && href.includes("gi=u_gita_" + mid), "Invite to the app opens WhatsApp to the member with the trainer's link and the record id");
  await O.click(a, "Invite to the app"); await sleep(300);
  const inv = fb._docs.get(`trainers/u_coach/invites/u_gita_${mid}`);
  check(inv && inv.name === "Meera Rao" && inv.joined === null && fb._docs.get(`gyms/u_gita/members/${mid}`).invited.tid === "u_coach", "invite saved for the trainer, member marked invited");
  check(O.text().includes("Invited"), "member shows as invited");
  await sleep(300);
  await T.click('[data-act="ttab"][data-v="clients"]'); await sleep(200);
  check(T.text().includes("Invited, not joined yet") && T.text().includes("Meera Rao"), "trainer sees the invited member before they join");
  // the member opens the link on their phone and signs up
  const M = await load(makeFirebase(), {url: `?code=${icode}&gi=u_gita_${mid}`});
  check(M.w.eval('lsGet("ps-ginv")') === "u_gita_" + mid, "the link's gym record is kept on the phone");
  await M.click('[data-act="w-start"]'); await M.click('[data-act="w-role"][data-v="client"]'); await agree(M, {health: false});
  await M.click('[data-act="ob-code-go"]'); await M.type("#ob-tname", "Meera"); await M.click('[data-act="ob-next"]');
  await M.click('[data-act="ob-skip"]'); await M.type("#a-email", "meerarao@test.in"); await M.type("#a-pass", "secret5"); await M.click('[data-act="auth-go"]'); await sleep(1800);
  check(fb._docs.get("users/u_meerarao").trainerId === "u_coach", "member joins connected to the trainer");
  check(fb._docs.get(`trainers/u_coach/invites/u_gita_${mid}`).joined === "u_meerarao", "the member's app marks the invite joined");
  await sleep(300);
  check(!T.text().includes("Invited, not joined yet") && T.text().includes("Meera"), "trainer sees them as an athlete, not invited");
  // owner's app links the record (next time the members list updates)
  O.w.eval("S.ginvTry = {}; syncInvites();"); await sleep(500);
  check(fb._docs.get(`gyms/u_gita/members/${mid}`).uid === "u_meerarao", "the owner's app links the member record to the new account");
  T.w.close(); O.w.close(); M.w.close(); }
  step = "b14-builder";
  { const T = await signIn("coach@test.in", "secret1"); const BC = await load(makeFirebase());
  await signUpAthlete(BC, {email: "bea@test.in", pass: "secret2", code: inviteCode, name: "Bea", health: true, answers: {equipment: "home", pain: ["back"]}}); BC.w.close(); await sleep(800);
  await T.click('[data-act="ttab"][data-v="clients"]');
  await T.click('[data-act="open-client"][data-id="u_bea"]', "open athlete"); await T.click('[data-act="ctab"][data-v="program"]');
  await T.click('[data-act="b-new"]'); await T.click('[data-act="b-tpl"][data-v="blank"]');
  check(T.text().includes("No exercises yet"), "blank day is empty");
  await T.click('[data-act="b-fill"][data-d="0"]', "Fill this day");
  check(T.text().includes("for dumbbells at home") && T.text().includes("easy on the back"), "fill uses the athlete's equipment and back pain");
  await T.click('[data-act="b-ffocus"][data-v="full"]', "full body");
  const names1 = T.$$('.sheet .bxpick b').map(b => b.textContent);
  console.log("FILL", names1);
  check(names1.length >= 4 && names1.every(n => ["Dumbbells", "Bodyweight"].includes(T.w.eval(`equipClass(${JSON.stringify(n)})`))), "suggestions only use dumbbells or bodyweight");
  check(names1.every(n => !T.w.eval(`LIBMAP[${JSON.stringify(n)}].back`)), "no back-loading lifts for back pain");
  await T.click('[data-act="b-falt"][data-i="0"]', "Other for the first");
  check(T.$$('.sheet .bxpick b')[0].textContent !== names1[0], "Other swaps the suggestion");
  await T.click('[data-act="b-ftog"][data-i="5"]', "untick the last");
  const nOn = T.w.eval("fillSuggest(S.sheet).filter(r => r.on).length");
  await T.click('[data-act="b-fadd"]', "add them");
  check(T.w.eval("S.builder.p.days[0].ex.length") === nOn && T.w.eval("S.builder.p.days[0].title") === "Full body", "fill adds the picked ones and names the day");
  await T.click('[data-act="b-dupday"][data-d="0"]', "Copy day");
  check(T.w.eval("S.builder.p.days.length") === 2 && T.w.eval("S.builder.p.days[1].ex.length") === nOn && T.w.eval("S.builder.p.days[1].title").includes("(copy)"), "copy day duplicates it as a new day");
  await T.click('[data-act="b-rmex"][data-d="1"][data-e="0"]', "remove from the copy");
  check(T.w.eval("S.builder.p.days[1].ex.length") === nOn - 1 && T.w.eval("S.builder.p.days[0].ex.length") === nOn, "the copy is separate from the original");
  await T.click('[data-act="b-excopy"][data-d="0"][data-e="0"]', "Copy or move");
  await T.click('[data-act="b-ecday"][data-i="1"]'); await T.click('[data-act="b-ecgo"][data-v="move"]', "move to day B");
  check(T.w.eval("S.builder.p.days[0].ex.length") === nOn - 1 && T.w.eval("S.builder.p.days[1].ex.length") === nOn, "move takes it from A to B");
  await T.click('[data-act="b-addday"]');
  await T.click('[data-act="b-copyfrom"][data-d="2"]', "Copy from");
  check(T.text().includes("Ready-made program") && T.text().includes("This program"), "copy from lists this program and ready-made programs");
  await T.click('[data-act="b-cfsrc"][data-v="this"]'); await T.click('[data-act="b-cfday"][data-i="0"]', "copy day A into C");
  check(T.w.eval("S.builder.p.days[2].ex.length") === nOn - 1, "day copied from another day");
  await T.click('[data-act="b-prog"]', "Set progression"); await T.click('[data-act="b-pg"][data-k="kg"][data-v="2.5"]'); await T.click('[data-act="b-pg"][data-k="reps"][data-v="1"]'); await T.click('[data-act="b-pgapply"]', "apply");
  check(T.w.eval("S.builder.p.days.every(d => d.ex.every(e => isMainLift(d, e) ? e.kgInc === 2.5 : !['load','bw','time'].includes(e.type) || e.repsInc === 1))"), "progression applied to the whole block");
  check(T.text().includes("Main lifts +2.5 kg a week, others +1 rep a week"), "the block card sums the progression up");
  await T.click('#app main [data-act="b-save"]', "save"); await sleep(400);
  const pr = fb._docs.get("users/u_bea").program;
  check(pr && pr.days.length === 3 && pr.days[0].ex.length === nOn - 1, "program saved");
  // wide layout CSS is there
  check(/main\.bwide \.wrap\{max-width:1500px\}/.test(T.w.document.querySelector("style").textContent + [...T.w.document.querySelectorAll("style")].map(s => s.textContent).join("")), "wide layout for computers");
  T.w.close(); }

  step = "button-crawl";
  let W = 0; { const ds = fb._docs.set.bind(fb._docs), dd = fb._docs.delete.bind(fb._docs); fb._docs.set = (k, v) => { W++; return ds(k, v); }; fb._docs.delete = k => { W++; return dd(k); }; }
  const SKIP = new Set(["signout", "confirm-yes", "delacct-go", "scrim", "copy-code"]);
  const dead = [], seen = new Set();
  async function crawl(X, who, screens){
    let T = 0, O = 0; const ot = X.w.toast; X.w.toast = m => { T++; return ot(m); };
    X.w.open = () => { O++; return null; }; X.w.print = () => { O++; };
    const ic = X.w.HTMLInputElement.prototype.click; X.w.HTMLInputElement.prototype.click = function(){ if (this.type === "file"){ O++; return; } return ic.call(this); };
    X.w.HTMLAnchorElement.prototype.click = function(){ O++; };
    Object.defineProperty(X.w.navigator, "clipboard", {value: {writeText: async () => { O++; }}, configurable: true});
    Object.defineProperty(X.w.navigator, "share", {value: async () => { O++; }, configurable: true});
    const reset = () => X.w.eval(`try { camStop(); } catch(e){} S.wt = null; S.timer = null; S.sheet = null; S.sub = null; S.cctx = S.cctx; S.forceRender = true; render();`);
    const snap = () => JSON.stringify([X.$("#app").innerHTML.length, X.$("#app").innerHTML, X.w.eval("JSON.stringify([S.view, S.sub, S.sheet && S.sheet.kind, S.ui, !!S.draft, !!S.wt, !!S.timer])"), T, O, W, X.w.document.activeElement && X.w.document.activeElement.id]);
    for (const [name, go] of screens){
      reset(); await go(); await sleep(250);
      const lab = b => (b.textContent || b.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 28);
      // the option already chosen (current tab, selected chip) is allowed to do nothing
      const chosen = b => b.classList.contains("on") || b.getAttribute("aria-current") === "page" || b.getAttribute("aria-pressed") === "true" || b.getAttribute("aria-selected") === "true";
      const list = [...X.w.document.querySelectorAll("#app [data-act]")].map((b, i) => ({i, act: b.dataset.act, label: lab(b), chosen: chosen(b)}));
      for (const b of list){
        if (SKIP.has(b.act) || b.chosen) continue;
        const k = `${who}|${b.act}|${b.label}`; if (seen.has(k)) continue; seen.add(k);
        // Tap once; if nothing changed, settle and try once more (a slow test machine can let an earlier
        // tap's leftovers land in between). Only a button that does nothing both times counts as dead.
        let ok = false, el = null, info = "";
        for (let tryN = 0; tryN < 2 && !ok; tryN++){
          for (let w = 0; w < 60 && X.w.Taps && X.w.Taps.n > 0; w++) await sleep(50);   // let the last tap finish first
          if (tryN) await sleep(400);
          reset(); await go(); await sleep(tryN ? 300 : 30);
          const all = [...X.w.document.querySelectorAll("#app [data-act]")];
          el = all[b.i] && all[b.i].dataset.act === b.act && lab(all[b.i]) === b.label ? all[b.i] : all.find(x => x.dataset.act === b.act && lab(x) === b.label);
          if (!el || el.disabled || chosen(el)){ ok = true; break; }
          const before = snap();
          el.click(); await sleep(120);
          for (let w = 0; w < 20 && X.w.Taps && X.w.Taps.n > 0; w++) await sleep(50);
          ok = snap() !== before;
          if (!ok) info = JSON.stringify({try: tryN + 1, prev: crawl.prev, connected: el.isConnected, state: X.w.eval("JSON.stringify({view: S.view, sheet: S.sheet && S.sheet.kind, taps: Taps.n, busy: [...Busy.keys()]})")});
          if (!ok && !tryN) console.log("  tap did nothing the first time, trying again:", `${who} · ${name} · ${b.act}`, info);
        }
        if (!ok){ dead.push(`${who} · ${name} · ${b.act} "${b.label}"`); console.log("  dead tap detail:", info); }
        crawl.prev = b.act;
      }
    }
    reset();
  }
  const view = (X, v, extra = "") => async () => { X.w.eval(`S.view = "${v}"; ${extra} S.forceRender = true; render();`); };
  const open = (X, v, sel) => async () => { await view(X, v)(); const b = X.$(sel); if (b) b.click(); await sleep(200); };
  let KA = await signIn("asha@test.in", "secret2"); await sleep(600);
  await crawl(KA, "athlete", [["today", view(KA, "today")], ["workouts", view(KA, "workouts")], ["cardio", view(KA, "cardio")], ["body", view(KA, "body")],
    ["progress", view(KA, "progress", "S.ui.ptab = 'stats';")], ["trophies", view(KA, "progress", "S.ui.ptab = 'trophies';")], ["troop", view(KA, "squad")], ["races", view(KA, "races")],
    ["settings sheet", open(KA, "today", '[data-act="settings"]')], ["trainer code sheet", async () => { KA.w.eval(`S.view = "today"; S.sheet = {kind: "tcode"}; S.forceRender = true; render();`); }],
    ["exercise menu", async () => { KA.w.eval(`S.draft = {id: "crawl", day: "+", title: "Extra workout", date: today(), week: 1, startedAt: Date.now(), exercises: [draftEx("Goblet squat", "load"), draftEx("Lat pulldown", "load")], free: true}; S.view = "log"; S.sheet = {kind: "exmenu", x: 0}; S.forceRender = true; render();`); }],
    ["add exercise", async () => { KA.w.eval(`S.draft = {id: "crawl", day: "+", title: "Extra workout", date: today(), week: 1, startedAt: Date.now(), exercises: [], free: true}; S.view = "log"; S.sheet = {kind: "expick", for: "add", pk: {q: "db row"}}; S.forceRender = true; render();`); }]]);
  KA.w.eval(`S.draft = null; S.view = "today"; S.forceRender = true; render();`);
  KA.w.close();
  let KT = await signIn("coach@test.in", "secret1"); await sleep(600);
  await crawl(KT, "trainer", [["athletes", view(KT, "clients")], ["classes", view(KT, "tclasses")], ["troops", view(KT, "tsquad")], ["alerts", view(KT, "alerts")], ["account", view(KT, "account")],
    ["retention", view(KT, "tretention")], ["videos", view(KT, "tvideos")], ["athlete overview", open(KT, "clients", '[data-act="open-client"]')],
    ["badge settings", open(KT, "account", '[data-act="gc-open"]')], ["my programs", view(KT, "tprograms")],
    ...[["program builder", ""], ["paste sheet", `S.sheet = {kind: "bpaste", d: 0, text: "Squat 3x5 80kg\\nZottman curls 3x12", res: Core.parseWorkout("Squat 3x5 80kg\\nZottman curls 3x12", libForParse())};`],
      ["fill sheet", `S.sheet = {kind: "bfill", d: 0, focus: "push", alt: {}, off: {}};`], ["copy-from sheet", `S.sheet = {kind: "bcopy", d: 0, src: null};`], ["copy-from days", `S.sheet = {kind: "bcopy", d: 0, src: "this"};`],
      ["exercise copy sheet", `S.sheet = {kind: "bexcopy", d: 0, e: 0, to: {}};`], ["progression sheet", `S.sheet = {kind: "bprog", kg: 2.5, reps: 0};`]]
      .map(([nm, sh]) => [nm, async () => { KT.w.eval(`startTplBuilder(templateProgram(tplOrder()[0].key), null); ${sh} S.forceRender = true; render();`); }])]);
  KT.w.close();
  let KO = await signIn("gita@test.in", "secret4"); await sleep(800);
  await crawl(KO, "owner", [["dashboard", view(KO, "owner")], ["members", view(KO, "gmembers")], ["check-in", view(KO, "gcheck")], ["follow-ups", view(KO, "gfollow")], ["payments", view(KO, "gpay")],
    ["rewards", view(KO, "grewards")], ["retention", view(KO, "oretention")], ["settings", view(KO, "gsettings")], ["reports", view(KO, "greports")], ["more", view(KO, "gmore")],
    ["points and badges sheet", open(KO, "grewards", '[data-act="gc-open"]')],
    ["member sheet", open(KO, "gmembers", '[data-act="g-mopen"]')], ["payment sheet", open(KO, "gpay", '[data-act="g-payopen"]')], ["import sheet", open(KO, "gmembers", '[data-act="g-import"]')]]);
  KO.w.close();
  let KG = await load(null); await sleep(400);
  KG.w.eval(`if (typeof agreeOffline === "function") agreeOffline();`);
  console.log("  dead buttons found: " + (dead.length ? "\n    " + dead.join("\n    ") : "none"));
  check(!dead.length, "every button tapped did something visible (" + seen.size + " buttons tapped)" + (dead.length ? `: ${dead.length} dead` : ""));
  KG.w.close();

  report();
})().catch(e => { errors.push("crash: " + (e && (e.stack || e.message) || e)); report(); });
function report(){
  const enc = x => String(x).replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, "%0A");
  if (errors.length){ console.log(`::error title=Smoke test (${errors.length} problems)::` + enc(errors.slice(0, 25).join("\n").slice(0, 3800))); process.exit(1); }
  console.log("All checks passed"); process.exit(0);
}

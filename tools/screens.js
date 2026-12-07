/* Takes the pictures shown on the welcome screen: the real app, running with made-up demo people (never real data).
   Run by the release build before the web version is packaged (and by hand: node tools/screens.js), so the
   welcome screen always shows the current app. Writes www/img/welcome-1..4.jpg.
   Uses playwright-core (no browser download) with the Chrome already on the machine: CHROME_PATH, or the usual
   places on GitHub's Ubuntu machines and in Claude's cloud sessions. */
const fs = require("fs"), path = require("path");
const {chromium} = (() => { try { return require("playwright-core"); } catch(e){ return require("playwright"); } })();
const ROOT = path.join(__dirname, ".."), OUT = path.join(ROOT, "www", "img");
const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/opt/pw-browsers/chromium/chrome-linux/chrome", "/opt/pw-browsers/chromium/chrome-linux64/chrome"].find(p => p && fs.existsSync(p));

// Made-up demo athlete: a 4-week starter block, three weeks of workouts with steady progress, weekly check-ins.
function demoAthlete(){
  /* runs inside the page */
  const a = {goal: "strength", sport: "general", experience: "some", equipment: "gym", days: 3, mins: 60, pain: [], health: {}, lifts: {}};
  const r = coachPlan(a), p = r.program; p.startDate = mondayOf(addDays(today(), -21)); p.starter = false; p.byTrainer = true; p.name = "Strength Block 1";
  S.profile.program = p; Object.assign(S.profile.settings, {intake: {...a, completed: addDays(today(), -24)}, intakeDone: true, startDate: p.startDate, name: "Priya",
    consent: {v: CONSENT_V, policy: POLICY_V, at: new Date().toISOString(), health: false}, lastBackup: today(), gsHidden: true, reportSeen: prevMonth()});
  S.data = emptyData();
  for (let w = 0; w < 4; w++) p.days.forEach((d, di) => {
    const date = addDays(p.startDate, 7 * w + [0, 2, 4][di % 3]); if (date >= today()) return;
    S.data.sessions.push({id: `demo-${w}-${di}`, date, title: d.title, day: d.id, week: w + 1, durationMin: 52 + di * 3,
      exercises: d.ex.map((e, i) => ({name: e.n, performedAs: e.n, base: e.n, type: e.type || "load",
        sets: Array.from({length: 3}, () => ({label: "", reps: "8", kg: String(Math.round((i === 0 ? 40 : 20) + w * 2.5 + di * 5)), done: true}))}))});
  });
  for (let w = 0; w < 4; w++){ const d = addDays(p.startDate, 7 * w + 6); if (d < today()) S.data.body.push({id: "demo-b" + w, date: d, weight: 68.4 - w * 0.4, waist: 81 - w * 0.5, source: "check-in"}); }
  S.data.cardio.push({id: "demo-c1", date: addDays(today(), -2), type: "Zone 2 incline walk", minutes: 35});
  S.ready = true; S.view = "today"; S.forceRender = true; render();
}

(async () => {
  if (!exe){ console.log("::warning title=Welcome screenshots::No Chrome found, keeping the pictures already in www/img."); return; }
  fs.mkdirSync(OUT, {recursive: true});
  const b = await chromium.launch({executablePath: exe, args: ["--no-sandbox"]});
  const ctx = await b.newContext({viewport: {width: 390, height: 760}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light"});
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  // No Firebase: the app runs on its own (offline mode) with only the demo data below, never touching real accounts
  await p.route(/vendor\/firebase-/, r => r.abort());
  await p.goto("file://" + path.join(ROOT, "www", "index.html")); await p.waitForTimeout(1200);
  const shot = async (n, keepY) => { await p.evaluate(k => { const t = document.getElementById("toast"); if (t) t.hidden = true; window.scrollTo(0, k && window.__y ? window.__y : 0); window.__y = 0; }, !!keepY); await p.waitForTimeout(250);
    await p.screenshot({path: path.join(OUT, `welcome-${n}.jpg`), type: "jpeg", quality: 70}); };
  await p.evaluate(demoAthlete); await p.waitForTimeout(400);
  await shot(1);                                                    // Today: the plan and next workout
  await p.evaluate(() => { const nw = nextWorkout(); S.draft = newDraft(nw.next || prog().days[0].id); S.draft.startedAt = Date.now() - 14 * 60000;
    S.draft.exercises[0].sets.forEach((z, i) => { if (i < 2){ z.reps = "8"; z.kg = "47.5"; z.done = true; } }); S.view = "log"; S.forceRender = true; render(); startTimer(90); });
  await p.waitForTimeout(400); await shot(2);                       // logging a set, rest timer running
  await p.evaluate(() => { S.timer = null; const el = document.getElementById("timer"); if (el) el.remove(); S.draft = null; S.view = "progress"; S.ui.ptab = "stats"; S.forceRender = true; render(); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const h = [...document.querySelectorAll("main h2, main h3")].find(x => /All stats|Lifts|Strength/.test(x.textContent)); if (h) window.__y = h.getBoundingClientRect().top + window.scrollY - 70; });
  await shot(3, true);                                              // progress charts
  // The coach's view: a trainer and made-up athletes (rendered straight from the app's trainer screen)
  await p.evaluate(() => {
    Cloud.user = {uid: "demo-coach", email: "coach@example.com"}; Cloud.me = {id: "demo-coach", role: "trainer", name: "Coach Ravi", inviteCode: "RAVI2345"};
    const wk = n => Object.fromEntries(Array.from({length: 8}, (_, i) => [addDays(weekKey(), -7 * i), n[i] || 0]));
    const mk = (id, name, w, last) => ({id, name, trainerId: "demo-coach", program: {name: "Strength Block 1", byTrainer: true, days: [{}, {}, {}]}, settings: {}});
    S.clients = [mk("d1", "Priya Sharma"), mk("d2", "Arjun Rao"), mk("d3", "Meera Iyer"), mk("d4", "Kabir Singh")];
    Social.tBoard = [["d1", "Priya Sharma", [3, 3, 3, 2, 3]], ["d2", "Arjun Rao", [0, 1, 3, 3, 3]], ["d3", "Meera Iyer", [2, 2, 3, 2, 2]], ["d4", "Kabir Singh", [3, 3, 2, 3, 3]]]
      .map(([id, name, w]) => cleanPub({id, name, trainerId: "demo-coach", week: weekKey(), weekSessions: w[0], weekCounts: wk(w), streak: 4, xp: 4200, joined: addDays(today(), -60),
        lastWorkout: w[0] ? {title: "Full body A", date: addDays(today(), -1)} : {title: "Full body B", date: addDays(today(), -9)}, planned: 3}));
    lsSet("ps-tsetup:demo-coach:hide", "1"); S.view = "clients"; S.forceRender = true; render();
  });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const r = document.querySelector('[data-act="open-client"]'); if (r) window.__y = r.getBoundingClientRect().top + window.scrollY - 150; });
  await shot(4, true);                                              // the coach sees every athlete
  await b.close();
  if (errs.length) console.log("::warning title=Welcome screenshots::" + errs.slice(0, 3).join(" | "));
  console.log("Welcome screenshots:", fs.readdirSync(OUT).filter(f => f.startsWith("welcome-")).map(f => `${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`).join(", "));
})().catch(e => { console.log("::warning title=Welcome screenshots failed::" + e.message + " (keeping the pictures already in www/img)"); process.exit(0); });

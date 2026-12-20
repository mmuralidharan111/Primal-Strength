/* Primal Strength: business rules.
   Plain functions of their inputs: no screens, no database, no "current person on screen". Everything the rule
   needs is passed in (including today's date), and the result is returned. That lets test/unit.test.js check each
   rule on its own, in milliseconds, and lets a developer change one rule without touching the screens.
   The app (www/index.html) loads this file first and uses window.Core. Add rules here when they decide money,
   membership, sharing, deletion or reporting. */
(function(root){
  "use strict";
  const Core = {};

  /* ---------- dates ("YYYY-MM-DD", counted in whole days, no time zones) ---------- */
  const RX_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const dayNum = s => { const [y, m, d] = String(s).split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
  Core.isDate = s => RX_DATE.test(String(s || ""));
  Core.daysBetween = (a, b) => dayNum(b) - dayNum(a);
  Core.addDays = (s, n) => new Date((dayNum(s) + n) * 864e5).toISOString().slice(0, 10);

  /* ---------- money (rupees, rounded to paise) ---------- */
  Core.round2 = x => Math.round((+x || 0) * 100) / 100;

  // Price of a plan with GST added (rate in %, e.g. 18).
  Core.planTotal = (price, rate) => {
    const base = +price || 0, gst = Math.round(base * (+rate || 0)) / 100;
    return {base, gst, total: Core.round2(base + gst)};
  };

  // Credit for the unused days of the current plan when upgrading today.
  Core.upgradeCredit = (m, today) => {
    if (!m || !m.end || !m.from || m.end < today || !(+m.fee > 0)) return 0;
    const total = Core.daysBetween(m.from, m.end) + 1, left = Core.daysBetween(today, m.end);
    return total > 0 && left > 0 ? Math.round(+m.fee * left / total) : 0;
  };

  /* Balance after a payment. A payment towards the balance ("dues only") takes it down; a plan payment adds the
     plan's total to what was already owed, then takes off what was paid. Never below zero. */
  Core.balanceAfter = ({oldDue, total, paid, duesOnly}) =>
    Math.max(0, Core.round2((+oldDue || 0) + (duesOnly ? 0 : +total || 0) - (+paid || 0)));

  // Why a payment can't be saved (or null when it's fine). oldDue is the balance in the database right now.
  Core.paymentProblem = ({paid, total, oldDue, duesOnly}) => {
    if (!(+paid > 0)) return "amount";
    if (+paid > (+total || 0) + 0.5) return "over-total";
    if (duesOnly && +paid > (+oldDue || 0) + 0.5) return "over-balance";
    return null;
  };

  /* ---------- membership ---------- */
  const freezes = m => Array.isArray(m && m.freezes) ? m.freezes.filter(f => f && Core.isDate(f.from) && Core.isDate(f.to)) : [];
  Core.frozenOn = (m, day) => freezes(m).find(f => f.from <= day && f.to >= day) || null;
  // left | none (never paid) | frozen | expired | ending (30 days or less) | active
  Core.memState = (m, today) => {
    if (m.status === "left") return "left";
    if (!m.end) return "none";
    if (Core.frozenOn(m, today)) return "frozen";
    if (m.end < today) return "expired";
    return Core.daysBetween(today, m.end) <= 30 ? "ending" : "active";
  };

  /* ---------- sharing health reports ---------- */
  /* Who a report should be shared with: the current trainer, by name, if the athlete chose to share it, and it isn't
     older than a "fresh start" with that trainer. Otherwise nobody (null). The database only lets the trainer named
     here read the report. */
  Core.reportShareTarget = (report, trainerId, trainerFrom) => {
    if (!report || !report.shared || !trainerId) return null;
    if (trainerFrom && (report.date || "") < trainerFrom) return null;
    return trainerId;
  };

  /* ---------- health data ---------- */
  // The same record with every pain field emptied (used when someone switches health data off).
  Core.stripHealth = rec => {
    const out = {...rec, backPain: null, pain: null};
    if (rec && rec.pre) out.pre = {...rec.pre, backPain: null};
    return out;
  };
  Core.hasHealth = rec => !!rec && (rec.backPain != null || rec.pain != null || !!(rec.pre && rec.pre.backPain != null));

  /* ---------- reporting ---------- */
  /* Workout total, honestly labelled. A phone only loads recent history (about 6 months) unless asked for more, so
     the count is the whole history only when everything since the person started is loaded. */
  Core.workoutTotal = ({count, loadedFrom, startedOn, allLoaded}) => {
    const complete = !!allLoaded || !loadedFrom || (!!startedOn && startedOn >= loadedFrom);
    return {total: +count || 0, complete, since: complete ? null : loadedFrom};
  };

  /* ---------- app versions ---------- */
  // "required" (too old to keep using), "available" (newer one out) or "ok". info = {latest, min} from version.json.
  Core.updateState = (mine, info) => {
    const me = +mine || 0, latest = +(info && info.latest) || 0, min = +(info && info.min) || 0;
    if (!me) return "ok";
    if (min && me < min) return "required";
    if (latest && me < latest) return "available";
    return "ok";
  };

  /* ---------- importing members (pasted from Excel / Google Sheets, or a CSV file) ---------- */
  // Rows of cells. Pasted spreadsheet cells are tab-separated; CSV files use commas (or semicolons); quotes allowed.
  Core.parseTable = text => {
    const t = String(text || "").replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "").trim(); if (!t) return [];
    const first = t.split("\n")[0], sep = first.includes("\t") ? "\t" : (first.split(";").length > first.split(",").length ? ";" : ",");
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < t.length; i++){
      const ch = t[i];
      if (q){ if (ch === '"'){ if (t[i + 1] === '"'){ cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell === "") q = true;
      else if (ch === sep){ row.push(cell.trim()); cell = ""; }
      else if (ch === "\n"){ row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    row.push(cell.trim()); rows.push(row);
    return rows.filter(r => r.some(c => c !== ""));
  };
  const COLS = {name: /^(name|member|member name|full name|customer|client)$/, phone: /(phone|mobile|contact|whatsapp|\bcell)|^(number|no\.?)$/, email: /e-?mail/,
    plan: /(plan|package|scheme)|^membership( type)?$/, end: /\b(end|expir|valid|till|until|renew)|due date/, start: /\b(start|join|from|admission|since)/,
    due: /(due|balance|pending|outstanding|unpaid)/, fee: /(fee|amount|price|paid)/, notes: /(note|remark|comment)/};
  // Which column holds what, from the header row. Without a recognisable header: name, phone, plan, end date, balance due.
  Core.mapColumns = header => {
    const h = (header || []).map(x => String(x).toLowerCase().trim()), m = {};
    for (const k of Object.keys(COLS)) for (let i = 0; i < h.length; i++) if (m[k] == null && !Object.values(m).includes(i) && COLS[k].test(h[i])) m[k] = i;
    if (m.name == null){ const i = h.findIndex(x => /name/.test(x)); if (i >= 0 && !Object.values(m).includes(i)) m.name = i; }
    return m.name != null ? {map: m, header: true} : {map: {name: 0, phone: 1, plan: 2, end: 3, due: 4}, header: false};
  };
  const MON = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
  // Dates as Indian spreadsheets write them: 31/01/2027, 31-01-27, 31 Jan 2027, 2027-01-31, or an Excel day number
  Core.parseDate = v => {
    const s = String(v == null ? "" : v).trim(); if (!s) return null;
    const ok = (y, m, d) => { if (y < 100) y += 2000; if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null; const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; return Core.addDays(iso, 0) === iso ? iso : null; };
    let x;
    if ((x = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ok(+x[1], +x[2], +x[3]);
    if ((x = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/))) return ok(+x[3], +x[2], +x[1]);
    if ((x = s.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s,-]+(\d{2,4})$/i)) && MON[x[2].toLowerCase()]) return ok(+x[3], MON[x[2].toLowerCase()], +x[1]);
    if (/^\d{5}$/.test(s) && +s > 30000 && +s < 80000) return Core.addDays("1899-12-30", +s);
    return null;
  };
  const money = v => { const n = parseFloat(String(v == null ? "" : v).replace(/[₹,\s]|rs\.?|inr/gi, "")); return isFinite(n) && n >= 0 ? Core.round2(n) : 0; };
  /* Rows → member records ready to save, and the rows skipped with the reason. Duplicates are found by the last 10
     digits of the phone number, against the gym's existing members and earlier rows in the same file. */
  Core.importMembers = (rows, {existingPhones = [], plans = [], today} = {}) => {
    if (!rows.length) return {ok: [], skipped: [], header: false};
    const {map, header} = Core.mapColumns(rows[0]), body = header ? rows.slice(1) : rows;
    const seen = new Set(existingPhones.map(p => String(p || "").replace(/\D/g, "").slice(-10)).filter(p => p.length === 10));
    const ok = [], skipped = [], get = (r, k) => map[k] != null ? String(r[map[k]] == null ? "" : r[map[k]]).trim() : "";
    body.forEach((r, i) => {
      const line = i + (header ? 2 : 1), name = get(r, "name").replace(/\s+/g, " ").slice(0, 120);
      if (!name) return skipped.push({line, why: "no name"});
      const d = get(r, "phone").replace(/\D/g, ""), ph = d.length >= 10 ? d.slice(-10) : "";
      if (d && !ph) return skipped.push({line, name, why: "phone number too short"});
      if (ph && seen.has(ph)) return skipped.push({line, name, why: "this phone number is already a member"});
      if (ph) seen.add(ph);
      const planName = get(r, "plan").slice(0, 60), pl = plans.find(p => p.name && p.name.toLowerCase() === planName.toLowerCase());
      const end = Core.parseDate(get(r, "end")), start = Core.parseDate(get(r, "start"));
      if (get(r, "end") && !end) return skipped.push({line, name, why: `couldn't read the end date "${get(r, "end").slice(0, 20)}"`});
      ok.push({line, data: {name, phone: ph || null, email: get(r, "email").slice(0, 120) || null, planName: planName || (pl && pl.name) || null, planId: pl ? pl.id : null,
        months: pl ? +pl.months || null : null, fee: money(get(r, "fee")) || (pl ? +pl.price || 0 : 0), from: start || null, start: start || today || null, end: end || null,
        due: money(get(r, "due")), notes: get(r, "notes").slice(0, 300) || null, status: "active"}});
    });
    return {ok, skipped, header};
  };

  /* ---- Session packs (build 11): a trainer sells an athlete N sessions for ₹X, valid D days.
     log entries {d: "YYYY-MM-DD", st: "att" | "ns" | "lc"}: attended, no-show, late cancel.
     Attended always uses a session; no-shows and late cancels only when the pack's policy says so. ---- */
  const days = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
  Core.packUses = (p, e) => e.st === "att" || (e.st === "ns" && p.nsCounts !== false) || (e.st === "lc" && p.lcCounts === true);
  Core.packState = (p, today) => {
    const log = Array.isArray(p.log) ? p.log : [], n = Math.max(0, +p.n || 0);
    const used = log.filter(e => Core.packUses(p, e)).length, left = Math.max(0, n - used);
    const count = st => log.filter(e => e.st === st).length;
    const endsIn = p.end ? days(today, p.end) : null, expired = endsIn != null && endsIn < 0;
    const done = left === 0 || expired || p.status === "closed";
    return {n, used, left, att: count("att"), ns: count("ns"), lc: count("lc"), endsIn, expired, done,
      renew: !done ? left <= 2 || (endsIn != null && endsIn <= 7) : p.status !== "closed"};
  };
  // No-shows as a share of booked sessions (attended + no-show + late cancel) over the last `span` days, from all packs
  Core.noShowRate = (packs, today, span = 30) => {
    const L = [].concat(...(packs || []).map(p => Array.isArray(p.log) ? p.log : [])).filter(e => e && e.d && days(today, e.d) > -span && e.d <= today);
    return L.length ? {rate: L.filter(e => e.st === "ns").length / L.length, ns: L.filter(e => e.st === "ns").length, of: L.length} : null;
  };
  /* ---- Training volume trend: weekVol = {monday: kg lifted}. Compares the last 3 finished weeks with the 3 before.
     Weeks with no volume at all count (stopping lifting is the signal); returns null without enough history. ---- */
  Core.volTrend = (weekVol, monday) => {
    const wv = weekVol || {}, wk = i => { const d = new Date(Date.parse(monday + "T00:00:00Z") - 7 * i * 864e5).toISOString().slice(0, 10); return +wv[d] || 0; };
    const recent = (wk(1) + wk(2) + wk(3)) / 3, before = (wk(4) + wk(5) + wk(6)) / 3;
    if (!(before > 0)) return null;
    return {pct: Math.round((recent - before) / before * 100), recent, before};
  };

  /* ---- Next block (build 12). A program = {name, startDate, block:{weeks, deload}, days:[{id, title, ex:[{n, sets, reps, kg, kgInc, type}]}]}.
     Sessions = logged workouts {date, day, exercises:[{base, performedAs, type, sets:[{kg, reps, done}]}]}. ---- */
  const LOADED = t => !["cardio", "run", "dist", "bw", "time"].includes(t);
  const e1 = (kg, reps) => kg > 0 && reps > 0 && reps <= 12 ? kg * (1 + reps / 30) : null;
  Core.blockWindow = (program, start) => {
    const weeks = Math.max(1, Math.round(+((program || {}).block || {}).weeks || 12)), from = start || (program || {}).startDate;
    return Core.isDate(from) ? {from, to: Core.addDays(from, weeks * 7), weeks} : null;
  };
  /* What happened in the block, per exercise of the program: how often it was done, swapped or skipped, the best
     working set of the last 2 weeks of training, and whether it stalled (no better estimated max in the last 3 weeks
     trained than in the weeks before, needs 4+ weeks with data). */
  Core.blockReview = (program, sessions, start, today) => {
    const win = Core.blockWindow(program, start), days = (program && program.days) || [];
    if (!win) return null;
    const end = today && today < win.to ? Core.addDays(today, 1) : win.to;
    const ids = new Set(days.map(d => d.id));
    const ss = (sessions || []).filter(s => s && Core.isDate(s.date) && s.date >= win.from && s.date < end && ids.has(s.day)).sort((a, b) => a.date.localeCompare(b.date));
    const planned = days.length * win.weeks, last = ss.length ? ss[ss.length - 1].date : null;
    const rows = [];
    days.forEach((d, di) => (d.ex || []).forEach((e, ei) => {
      const mine = ss.filter(s => s.day === d.id), r = {d: di, e: ei, key: d.id + ":" + ei, n: e.n, type: e.type, of: mine.length, done: 0, swapped: 0, skipped: 0, first: null, top: null, stalled: false, weeks: 0};
      const wk = {};
      mine.forEach(s => {
        const x = (s.exercises || []).find(z => z && (z.base === e.n || z.performedAs === e.n));
        const sets = x ? (x.sets || []).filter(z => z && z.done) : [];
        if (!x || !sets.length){ r.skipped++; return; }
        if (x.performedAs && x.performedAs !== e.n){ r.swapped++; return; }
        r.done++;
        const w = Math.floor(Core.daysBetween(win.from, s.date) / 7);
        if (!r.first) sets.forEach(z => { const kg = +z.kg, reps = parseInt(z.reps, 10); if (kg > 0 && reps > 0 && (!r.first || kg > r.first.kg)) r.first = {kg, reps, date: s.date}; });
        sets.forEach(z => {
          const kg = +z.kg, reps = parseInt(z.reps, 10);
          const v = e1(kg, reps); if (v && (!wk[w] || v > wk[w])) wk[w] = v;
          if (last && Core.daysBetween(s.date, last) < 14 && kg > 0 && reps > 0 && (!r.top || kg > r.top.kg || (kg === r.top.kg && reps > r.top.reps))) r.top = {kg, reps, date: s.date};
        });
      });
      const ws = Object.keys(wk).map(Number).sort((a, b) => a - b); r.weeks = ws.length;
      if (LOADED(e.type) && ws.length >= 4){
        const lastW = ws.slice(-3), early = ws.slice(0, -3);
        r.stalled = Math.max(...lastW.map(w => wk[w])) <= Math.max(...early.map(w => wk[w])) + 0.01;
      }
      rows.push(r);
    }));
    return {from: win.from, to: win.to, weeks: win.weeks, planned, done: ss.length, rows};
  };
  // Round a weight to what's on a gym floor: 2.5 kg steps from 20 kg up, 1 kg below (dumbbells, light cables).
  Core.roundKg = kg => { const st = kg >= 20 ? 2.5 : 1; return Math.round(Math.round(kg / st) * st * 100) / 100; };
  Core.raiseKg = (base, pct, add) => {
    if (!(base > 0)) return base == null ? null : base;
    const raw = base * (1 + (+pct || 0) / 100) + (+add || 0);
    let k = Core.roundKg(raw);
    if ((+pct > 0 || +add > 0) && k <= base) k = Core.roundKg(base + (base >= 20 ? 2.5 : 1));
    return Math.max(0, k);
  };
  // "8" → "9", "8-10" → "9-11"; anything else (time, "AMRAP", "max") stays as it is.
  Core.raiseReps = (reps, n) => {
    const s = String(reps == null ? "" : reps).trim(); if (!(+n)) return s;
    return /^\d+(\s*[-–]\s*\d+)?$/.test(s) ? s.replace(/\d+/g, x => String(Math.max(1, +x + +n))) : s;
  };
  /* The next block. o = {pct, add, fromLogs, reps, sets, weeks, deload: [weeks], start, hold: [keys not raised],
     per: {key: {n, type, hold, raise}}, add: [{d, def}]}. Exercises that stalled are held unless per[key].raise.
     A swapped exercise starts without a weight (the trainer or the first week finds it). Returns the new program. */
  Core.nextBlock = (program, review, o) => {
    o = o || {};
    const p = JSON.parse(JSON.stringify(program || {})), rows = (review && review.rows) || [], byKey = {};
    rows.forEach(r => { byKey[r.key] = r; });
    const per = o.per || {};
    (p.days || []).forEach((d, di) => {
      d.ex = (d.ex || []).map((e, ei) => {
        const key = d.id + ":" + ei, r = byKey[key] || {}, x = per[key] || {};
        if (x.n && x.n !== e.n){ const sw = {...e, n: x.n, type: x.type || e.type, kg: null, kgInc: e.kgInc || null, alts: [], swappedFrom: e.n}; delete sw.main; delete sw.side; return sw; }
        const held = x.hold || (r.stalled && !x.raise);
        const base = o.fromLogs && r.top && LOADED(e.type) ? r.top.kg : (e.kg == null || e.kg === "" ? null : +e.kg);
        const out = {...e};
        out.kg = base == null ? null : held ? base : Core.raiseKg(base, o.pct, o.add);
        if (!held && o.reps) out.reps = Core.raiseReps(e.reps, o.reps);
        if (!held && o.sets) out.sets = Math.max(1, Math.round((+e.sets || 1) + +o.sets));
        return JSON.parse(JSON.stringify(out));
      });
    });
    (o.addEx || []).forEach(a => { const d = (p.days || [])[a.d]; if (d && a.def) d.ex.push({...a.def}); });
    const weeks = Math.max(1, Math.min(52, Math.round(+o.weeks || +((p.block || {}).weeks) || 12)));
    p.block = {...(p.block || {}), weeks, builtin: false, deload: (o.deload || ((p.block || {}).deload) || []).filter(w => w >= 1 && w <= weeks), extra: ((p.block || {}).extra || []).filter(w => w <= weeks)};
    if (p.block.peak != null && p.block.peak > weeks) delete p.block.peak;
    const no = (+p.blockNo || 1) + 1, nm = String(p.name || "Program").replace(/\s*\(block \d+\)$/, "");
    p.blockNo = no; p.name = `${nm} (block ${no})`;
    const was = program || {};
    p.past = [...(Array.isArray(was.past) ? was.past : []).slice(-3), {name: String(was.name || "Program").slice(0, 80), start: (review && review.from) || was.startDate || null,
      weeks: (review && review.weeks) || null, done: review ? review.done : null, planned: review ? review.planned : null, ex: [...new Set((was.days || []).flatMap(d => (d.ex || []).map(e => e.n)))].slice(0, 40)}];
    p.adjust = {};
    if (o.start) p.startDate = o.start;
    return p;
  };
  // How many blocks in a row an exercise has been in the program (this one counts as 1).
  Core.blocksInARow = (program, name) => { let n = 1; const past = Array.isArray((program || {}).past) ? program.past : []; for (let i = past.length - 1; i >= 0 && (past[i].ex || []).includes(name); i--) n++; return n; };

  /* ---------- gym reports (from recorded payments; nothing new is stored) ---------- */
  // Money received in a period, by month, payment method, plan and person; plus the GST summary of the
  // receipts (tax invoices) dated in the period. A balance payment is money received but not a new invoice:
  // its GST was on the original receipt, so it only counts in "received".
  Core.payReport = (pays, from, to) => {
    const r2 = n => Math.round((+n || 0) * 100) / 100, add = (o, k, v) => { o[k] = r2((o[k] || 0) + v); };
    const L = (pays || []).filter(p => p && typeof p.date === "string" && p.date >= from && p.date <= to);
    const out = {from, to, count: L.length, received: 0, byMonth: {}, byMode: {}, byPlan: {}, byPerson: {}, gst: {invoices: 0, taxable: 0, gst: 0, total: 0, byRate: {}}};
    L.forEach(p => {
      const paid = +p.paid || 0; out.received = r2(out.received + paid);
      add(out.byMonth, p.date.slice(0, 7), paid); add(out.byMode, p.mode || "other", paid);
      add(out.byPlan, p.kind === "dues" ? "Balance payments" : String(p.planName || "Other").slice(0, 80), paid); add(out.byPerson, String(p.byName || "Unknown").slice(0, 80), paid);
      if (p.kind !== "dues"){
        const g = out.gst, base = +p.base || 0, gst = +p.gst || 0, tot = +p.total || base + gst, rate = String(+p.gstRate || 0);
        g.invoices++; g.taxable = r2(g.taxable + base); g.gst = r2(g.gst + gst); g.total = r2(g.total + tot);
        const b = g.byRate[rate] || (g.byRate[rate] = {invoices: 0, taxable: 0, gst: 0}); b.invoices++; b.taxable = r2(b.taxable + base); b.gst = r2(b.gst + gst);
      }
    });
    return out;
  };
  // The desk's closing count for one day: each person's total, split by method.
  Core.dayCash = (pays, day) => {
    const by = {}; let total = 0, cash = 0;
    (pays || []).filter(p => p && p.date === day).forEach(p => { const n = String(p.byName || "Unknown").slice(0, 80), v = +p.paid || 0, b = by[n] || (by[n] = {total: 0, n: 0, modes: {}});
      b.total = Math.round((b.total + v) * 100) / 100; b.n++; b.modes[p.mode || "other"] = Math.round(((b.modes[p.mode || "other"] || 0) + v) * 100) / 100; total += v; if (p.mode === "cash") cash += v; });
    return {day, total: Math.round(total * 100) / 100, cash: Math.round(cash * 100) / 100, people: Object.entries(by).map(([name, b]) => ({name, ...b})).sort((a, b) => b.total - a.total)};
  };
  // Report periods. Indian financial year starts 1 April.
  Core.reportRange = (kind, today, from, to) => {
    const y = +today.slice(0, 4), m = +today.slice(5, 7), pad = n => String(n).padStart(2, "0");
    const mEnd = (yy, mm) => { const d = new Date(Date.UTC(yy, mm, 0)); return `${yy}-${pad(mm)}-${pad(d.getUTCDate())}`; };
    if (kind === "lastmonth"){ const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return {from: `${yy}-${pad(mm)}-01`, to: mEnd(yy, mm)}; }
    if (kind === "3m"){ let yy = y, mm = m - 2; if (mm < 1){ mm += 12; yy--; } return {from: `${yy}-${pad(mm)}-01`, to: today}; }
    if (kind === "fy"){ const fy = m >= 4 ? y : y - 1; return {from: `${fy}-04-01`, to: today}; }
    if (kind === "lastfy"){ const fy = (m >= 4 ? y : y - 1) - 1; return {from: `${fy}-04-01`, to: `${fy + 1}-03-31`}; }
    if (kind === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(from || "") && /^\d{4}-\d{2}-\d{2}$/.test(to || "")) return from <= to ? {from, to} : {from: to, to: from};
    return {from: `${y}-${pad(m)}-01`, to: today};
  };

  /* ---------- custom points, ranks and badge milestones (build 13) ----------
     A gym can change the app's points (XP), rank levels, its trainer points and the badges; a trainer can change the
     badges for their own athletes. Who wins: the trainer (badges), then the gym, then these defaults. */
  Core.GAME_DEF = {
    xp: {workout: 100, set: 2, setMax: 60, pb: 50, cardioMax: 90, checkin: 20, quest: 100, fullweek: 150},
    ranks: [0, 1500, 5000, 12000, 25000],
    tp: {approve: 2, class: 2, followup: 5, back: 25, r90: 50, r180: 100, fame: 20, lead: 100, progress: 15, consistent: 20, classes8: 10, race: 20, challenge: 10},
    tpCap: 100
  };
  // Badges whose number can be changed: [id, default, unit, lowest, highest]
  Core.BADGE_MS = [["w10", 10, "workouts", 2, 1000], ["w25", 25, "workouts", 2, 1000], ["w50", 50, "workouts", 2, 2000], ["w100", 100, "workouts", 2, 5000],
    ["streak4", 4, "weeks", 2, 104], ["streak12", 12, "weeks", 2, 104], ["pb25", 25, "PBs", 2, 500], ["checkin4", 4, "weeks", 2, 52],
    ["t10", 10, "tonnes", 1, 10000], ["t100", 100, "tonnes", 1, 10000], ["km5", 5, "km", 1, 100], ["km10", 10, "km", 1, 100], ["km21", 21.1, "km", 1, 200],
    ["km42", 42.2, "km", 1, 300], ["run100", 100, "km", 1, 20000], ["m3", 3, "months", 1, 120], ["m6", 6, "months", 1, 120], ["m12", 12, "months", 1, 240]];
  const clampNum = (v, lo, hi, dec) => { const n = +v; if (!isFinite(n) || v === "" || v == null) return null; const f = Math.pow(10, dec || 0); return Math.max(lo, Math.min(hi, Math.round(n * f) / f)); };
  const cleanText = (v, n) => typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n) : "";
  // Badge settings: {id: {n, name, off}} for known badge ids only
  Core.cleanBadges = (b, ids) => {
    const out = {}; if (!b || typeof b !== "object") return out;
    Object.keys(b).slice(0, 60).forEach(id => {
      if (!/^[a-z0-9]{1,12}$/.test(id) || (ids && !ids.includes(id))) return;
      const x = b[id] || {}, ms = Core.BADGE_MS.find(m => m[0] === id), o = {};
      if (ms){ const n = clampNum(x.n, ms[3], ms[4], 1); if (n != null && n !== ms[1]) o.n = n; }
      const nm = cleanText(x.name, 40); if (nm) o.name = nm;
      if (x.off === true) o.off = true; else if (x.on === true) o.on = true;   // "on" lets a trainer bring back a badge the gym switched off
      if (Object.keys(o).length) out[id] = o;
    });
    return out;
  };
  // A gym's settings, kept to sensible ranges. Anything missing or unchanged is left out (the default applies).
  Core.cleanGame = (g, ids) => {
    const out = {}; if (!g || typeof g !== "object") return out;
    const D = Core.GAME_DEF;
    if (g.xp && typeof g.xp === "object"){ const x = {}; Object.keys(D.xp).forEach(k => { const v = clampNum(g.xp[k], 0, 1000); if (v != null && v !== D.xp[k]) x[k] = v; }); if (Object.keys(x).length) out.xp = x; }
    if (Array.isArray(g.ranks) && g.ranks.length === D.ranks.length){
      const r = g.ranks.map((v, i) => i === 0 ? 0 : clampNum(v, 1, 10000000)); if (r.every((v, i) => v != null && (i === 0 || v > r[i - 1])) && r.some((v, i) => v !== D.ranks[i])) out.ranks = r;
    }
    if (g.tp && typeof g.tp === "object"){ const t = {}; Object.keys(D.tp).forEach(k => { const v = clampNum(g.tp[k], 0, 500); if (v != null && v !== D.tp[k]) t[k] = v; }); if (Object.keys(t).length) out.tp = t; }
    const cap = clampNum(g.tpCap, 0, 1000); if (cap != null && cap !== D.tpCap) out.tpCap = cap;
    const b = Core.cleanBadges(g.badges, ids); if (Object.keys(b).length) out.badges = b;
    return out;
  };
  // What applies to one athlete: the app defaults, then their gym's settings, then (badges only) their trainer's.
  Core.gameFor = (gym, trainer) => {
    const D = Core.GAME_DEF, g = gym || {}, t = trainer || {}, badges = {};
    [g.badges || {}, t.badges || {}].forEach(src => Object.entries(src).forEach(([id, o]) => { const m = {...(badges[id] || {}), ...o}; if (o.on){ delete m.off; } delete m.on; badges[id] = m; }));
    return {xp: {...D.xp, ...(g.xp || {})}, ranks: g.ranks || D.ranks, tp: {...D.tp, ...(g.tp || {})}, tpCap: g.tpCap != null ? g.tpCap : D.tpCap, badges,
      from: {gym: !!(g.xp || g.ranks || g.badges), trainer: !!(t.badges && Object.keys(t.badges).length)}};
  };
  // A badge's number for this athlete
  Core.badgeN = (game, id) => { const ms = Core.BADGE_MS.find(m => m[0] === id); const o = (game && game.badges && game.badges[id]) || {}; return o.n != null ? o.n : ms ? ms[1] : null; };

  /* ---------- exercise search that forgives short forms and small typos (build 13) ---------- */
  Core.SHORT = {db: ["db", "dumbbell"], dbs: ["db", "dumbbell"], bb: ["barbell"], kb: ["kettlebell"], kbs: ["kettlebell"], ohp: ["overhead press"], rdl: ["romanian deadlift"],
    dl: ["deadlift"], sq: ["squat"], bp: ["bench press"], bw: ["bodyweight"], pu: ["pull-up", "push-up"], chin: ["chin-up"], lat: ["lat"], tri: ["tricep"], bi: ["bicep", "curl"],
    abs: ["core", "ab"], hams: ["hamstring"], quad: ["quad"], quads: ["quad"], glute: ["glute"], glutes: ["glute"], cable: ["cable"], mach: ["machine"], ez: ["ez"], trx: ["trx", "suspension"],
    pullup: ["pull-up"], pushup: ["push-up"], chinup: ["chin-up"], situp: ["sit-up"], erg: ["erg", "row"], row: ["row"], hiit: ["interval", "conditioning"]};
  const edit1 = (a, b) => {   // true when a and b differ by at most one letter (added, missing, changed or two swapped)
    if (a === b) return true; const la = a.length, lb = b.length; if (Math.abs(la - lb) > 1) return false;
    let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  };
  const words = t => String(t || "").toLowerCase().replace(/[^a-z0-9\- ]+/g, " ").split(/[\s]+/).filter(Boolean);
  // How well one exercise matches what was typed: 0 = no match. name = the exercise's name, more = muscles, equipment, type.
  Core.matchScore = (q, name, more) => {
    const qs = words(q); if (!qs.length) return 0;
    const nm = String(name || "").toLowerCase(), nw = words(nm), all = nm + " " + String(more || "").toLowerCase(), aw = words(all);
    let score = 0;
    for (const w of qs){
      const alts = Core.SHORT[w] ? [w, ...Core.SHORT[w]] : [w];
      let best = 0;
      for (const a of alts){
        if (nw.some(x => x === a)) best = Math.max(best, 10);
        else if (nw.some(x => x.startsWith(a)) || (a.includes(" ") && nm.includes(a))) best = Math.max(best, 8);
        else if (nm.includes(a)) best = Math.max(best, 6);
        else if (aw.some(x => x.startsWith(a)) || all.includes(a)) best = Math.max(best, 4);
        else if (a.length >= 4 && nw.some(x => edit1(a, x) || (x.length > a.length && edit1(a, x.slice(0, a.length))))) best = Math.max(best, 5);
        else if (a.length >= 4 && aw.some(x => edit1(a, x))) best = Math.max(best, 3);
      }
      if (!best) return 0;
      score += best;
    }
    if (nm.startsWith(qs[0]) || (Core.SHORT[qs[0]] || []).some(a => nm.startsWith(a))) score += 4;
    return score - nm.length / 100;
  };
  // Which typed words appear in a name, for showing them in bold: [[start, end], …]
  Core.matchSpans = (q, name) => {
    const nm = String(name || "").toLowerCase(), out = [];
    words(q).forEach(w => (Core.SHORT[w] ? [w, ...Core.SHORT[w]] : [w]).forEach(a => { const i = nm.indexOf(a); if (i >= 0 && (i === 0 || /[^a-z0-9]/.test(nm[i - 1]))) out.push([i, i + a.length]); }));
    return out.sort((a, b) => a[0] - b[0]).reduce((m, r) => { const l = m[m.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else m.push(r); return m; }, []);
  };

  /* ---------- type or paste a workout (build 14) ----------
     One exercise per line: "Squat 4x6 80kg", "Bench press 3 x 8-10 @ 60", "Pull-ups 3xAMRAP", "Plank 3x45s",
     "Deadlift 5/5/5 100 kg", "4 sets of 6 reps squat", "Run 5 km", "Bike 20 min", "Squat 4x6 rest 2 min".
     lib = [{n, type, more}] (the exercise library). Returns {rows: [{line, q, n (library name or null), type, sets, reps, kg, rest}], skipped: [lines]}. */
  const num1 = x => +String(x).replace(",", ".");
  Core.parseWorkoutLine = line => {
    let t = String(line || "").replace(/[\u2013\u2014]/g, "-").replace(/×/g, "x").trim();
    t = t.replace(/^\s*(?:[-*•·>]+|\(?\d{1,2}[.)]|[a-z][.)])\s+/i, "").trim();      // bullets and numbering
    if (!t || !/[a-z]/i.test(t)) return null;
    const out = {line: String(line).trim(), sets: null, reps: null, kg: null, rest: null, km: null, min: null, secs: false};
    const take = (re, fn) => { const m = t.match(re); if (m){ fn(m); t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim(); } return !!m; };
    take(/\brest\s*:?\s*(\d+(?:[.,]\d+)?)\s*(seconds|secs|sec|s|minutes|mins|min|m|')?(?![a-z])/i, m => { const v = num1(m[1]); out.rest = Math.round(/^(m|min|mins|minutes|')$/i.test(m[2] || "") || (!m[2] && v <= 5) ? v * 60 : v); });
    take(/@?\s*(\d+(?:[.,]\d+)?)\s*(kg|kgs|kilos?)\b/i, m => { out.kg = num1(m[1]); });
    take(/(\d+(?:[.,]\d+)?)\s*(km|k)\b/i, m => { out.km = num1(m[1]); });
    take(/(\d+)\s*(min|mins|minutes)\b/i, m => { out.min = +m[1]; });
    const reps = r => String(r).replace(/\s+/g, "").replace(/-/g, "–").replace(/^(amrap|max)$/i, "AMRAP");
    take(/(\d{1,2})\s*x\s*(\d{1,3}(?:\s*-\s*\d{1,3})?|amrap|max)\s*(s|sec|secs|seconds|"|m(?![a-z]))?(?![a-z0-9])/i, m => { out.sets = +m[1]; out.reps = reps(m[2]); if (m[3]) { if (/^m$/i.test(m[3])) out.metres = true; else out.secs = true; } })
      || take(/(\d{1,2})\s*sets?\s*(?:of|x)?\s*(\d{1,3}(?:\s*-\s*\d{1,3})?|amrap|max)\s*(reps?|s|sec|secs|seconds)?\b/i, m => { out.sets = +m[1]; out.reps = reps(m[2]); if (m[3] && !/^rep/i.test(m[3])) out.secs = true; })
      || take(/\b(\d{1,3}(?:\s*\/\s*\d{1,3}){1,9})\b/, m => { const p = m[1].split("/").map(x => +x.trim()); out.sets = p.length; out.reps = p.every(x => x === p[0]) ? String(p[0]) : p.join("/"); });
    if (out.kg == null) take(/@\s*(\d+(?:[.,]\d+)?)\b/, m => { out.kg = num1(m[1]); });
    if (out.kg == null && out.sets != null) take(/\s(\d+(?:[.,]\d+)?)\s*$/, m => { out.kg = num1(m[1]); });   // "Squat 4x6 80"
    out.q = t.replace(/\b(reps?|sets?|of|at|for|each|side|per)\b/gi, " ").replace(/[@:,;()\[\]]+/g, " ").replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim().replace(/^[-.\s]+|[-.\s]+$/g, "");
    return out.q && /[a-z]/i.test(out.q) ? out : null;
  };
  // What coaches usually mean by a short name (the search alone would pick the shortest name, e.g. "Box squat")
  Core.COMMON = {squat: "Back squat", "back squat": "Back squat", deadlift: "Conventional deadlift", dl: "Conventional deadlift", bench: "Barbell bench press", "bench press": "Barbell bench press",
    bp: "Barbell bench press", plank: "Front plank", pullup: "Pull-up", "pull up": "Pull-up", "pull-up": "Pull-up", chinup: "Chin-up", "chin up": "Chin-up", "chin-up": "Chin-up",
    pushup: "Push-up", "push up": "Push-up", "push-up": "Push-up", lunge: "Walking lunge", run: "Easy run", jog: "Easy run", running: "Easy run", bike: "Easy ride", cycle: "Easy ride",
    cycling: "Easy ride", ride: "Easy ride", rowing: "Row erg", row: "Row erg", ski: "Ski erg", skipping: "Jump rope", burpee: "Burpee", "hip thrust": "Hip thrust", "leg press": "Leg press"};
  const commonName = (q, lib, cardio) => {
    const k = String(q).toLowerCase().trim(), n = Core.COMMON[k] || Core.COMMON[k.replace(/e?s$/, "")] || Core.COMMON[k.replace(/s$/, "")];
    if (!n || (n === "Row erg" && !cardio)) return null;
    return (lib || []).find(e => e.n === n) || null;
  };
  Core.parseWorkout = (text, lib) => {
    const rows = [], skipped = [];
    String(text || "").split(/\r?\n/).forEach(line => {
      if (!line.trim()) return;
      const r = Core.parseWorkoutLine(line); if (!r){ skipped.push(line.trim()); return; }
      const cardio = r.km != null || (r.min != null && r.sets == null), pool = (lib || []).filter(e => !cardio || ["run", "cardio", "dist"].includes(e.type));
      let best = commonName(r.q, pool, cardio), bs = best ? 99 : 0;
      if (!best) pool.forEach(e => { const sc = Core.matchScore(r.q, e.n, e.more || ""); if (sc > bs){ bs = sc; best = e; } });
      // a library match must be a real one: every typed word found (matchScore), and mostly in the name itself
      const nWords = String(r.q).split(/\s+/).length, ok = best && bs >= nWords * 4.5;
      const n = ok ? best.n : null;
      let type = ok ? best.type : r.km != null ? "run" : r.min != null && r.sets == null ? "cardio" : r.secs ? "time" : r.kg != null ? "load" : r.reps === "AMRAP" ? "bw" : "load";
      let sets = r.sets, reps = r.reps;
      if (type === "run"){ sets = sets || 1; reps = r.km != null ? String(r.km) : reps || ""; }
      else if (type === "cardio"){ sets = sets || 1; reps = r.min != null ? String(r.min) : reps || ""; }
      else if (type === "dist"){ sets = sets || 1; reps = r.km != null ? String(Math.round(r.km * 1000)) : reps || ""; }
      else if (type === "time"){ sets = sets || 3; reps = reps || (r.min != null ? String(r.min * 60) : "30"); }
      else { sets = sets || 3; reps = reps || "8–10"; }
      rows.push({line: r.line, q: r.q, n, own: ok ? null : r.q.replace(/^./, c => c.toUpperCase()).slice(0, 80), type, sets: Math.max(1, Math.min(20, sets)), reps: String(reps).slice(0, 30), kg: r.kg, rest: r.rest});
    });
    return {rows: rows.slice(0, 40), skipped};
  };

  root.Core = Core;
  if (typeof module !== "undefined" && module.exports) module.exports = Core;
})(typeof window !== "undefined" ? window : globalThis);

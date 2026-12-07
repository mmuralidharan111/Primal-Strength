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

  root.Core = Core;
  if (typeof module !== "undefined" && module.exports) module.exports = Core;
})(typeof window !== "undefined" ? window : globalThis);

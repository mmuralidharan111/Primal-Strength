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

  root.Core = Core;
  if (typeof module !== "undefined" && module.exports) module.exports = Core;
})(typeof window !== "undefined" ? window : globalThis);

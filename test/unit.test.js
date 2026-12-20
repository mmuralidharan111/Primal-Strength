/* Unit tests for the business rules in www/js/core.js. No browser, no database: each rule is checked with plain
   inputs and expected outputs. Run: node test/unit.test.js  (takes well under a second). */
const Core = require("../www/js/core.js");
let pass = 0; const fails = [];
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w){ pass++; console.log("  ✓ " + name); } else { fails.push(name); console.log(`  ✗ ${name}\n      got ${g}\n      want ${w}`); }
};

console.log("Dates");
eq("days between", Core.daysBetween("2026-12-01", "2026-12-31"), 30);
eq("across a year", Core.daysBetween("2026-12-31", "2027-01-01"), 1);
eq("add days", Core.addDays("2026-02-27", 3), "2026-03-02");

console.log("Money: balance after a payment (architecture review F01)");
eq("owes ₹1,000, pays ₹400 towards it: ₹600 left", Core.balanceAfter({oldDue: 1000, total: 1000, paid: 400, duesOnly: true}), 600);
eq("pays the full ₹1,000: nothing left", Core.balanceAfter({oldDue: 1000, total: 1000, paid: 1000, duesOnly: true}), 0);
eq("two payments of ₹400 and ₹300 against ₹1,000: ₹300 left",
  Core.balanceAfter({oldDue: Core.balanceAfter({oldDue: 1000, paid: 400, duesOnly: true}), paid: 300, duesOnly: true}), 300);
eq("new plan ₹1,770, pays ₹1,000, owed nothing before: ₹770", Core.balanceAfter({oldDue: 0, total: 1770, paid: 1000}), 770);
eq("new plan ₹1,770 fully paid, ₹200 owed from before: ₹200 still owed", Core.balanceAfter({oldDue: 200, total: 1770, paid: 1770}), 200);
eq("never below zero", Core.balanceAfter({oldDue: 100, paid: 150, duesOnly: true}), 0);
eq("paise rounding", Core.balanceAfter({oldDue: 100.105, paid: 0.1, duesOnly: true}), 100.01);
eq("no amount is a problem", Core.paymentProblem({paid: 0, total: 100}), "amount");
eq("more than the total is a problem", Core.paymentProblem({paid: 200, total: 100}), "over-total");
eq("more than the balance right now is a problem", Core.paymentProblem({paid: 300, total: 500, oldDue: 100, duesOnly: true}), "over-balance");
eq("a normal payment is fine", Core.paymentProblem({paid: 400, total: 1000, oldDue: 1000, duesOnly: true}), null);
eq("plan price with 18% GST", Core.planTotal(1500, 18), {base: 1500, gst: 270, total: 1770});
eq("upgrade credit: half the plan left", Core.upgradeCredit({from: "2026-12-01", end: "2026-12-30", fee: 3000}, "2026-12-16"), 1400);
eq("no credit for an expired plan", Core.upgradeCredit({from: "2026-10-01", end: "2026-10-31", fee: 3000}, "2026-12-01"), 0);

console.log("Membership state");
const T = "2026-12-02";
eq("left", Core.memState({status: "left", end: "2027-01-01"}, T), "left");
eq("never paid", Core.memState({}, T), "none");
eq("expired", Core.memState({end: "2026-11-30"}, T), "expired");
eq("ending within 30 days", Core.memState({end: "2026-12-20"}, T), "ending");
eq("active", Core.memState({end: "2027-03-01"}, T), "active");
eq("frozen today", Core.memState({end: "2027-03-01", freezes: [{from: "2026-12-01", to: "2026-12-10"}]}, T), "frozen");
eq("a freeze in the past doesn't count", Core.memState({end: "2027-03-01", freezes: [{from: "2026-11-01", to: "2026-11-10"}]}, T), "active");

console.log("Sharing health reports (architecture review F03)");
eq("shared report goes to the current trainer", Core.reportShareTarget({shared: true, date: "2026-11-01"}, "coachB", null), "coachB");
eq("private report goes to nobody", Core.reportShareTarget({shared: false, date: "2026-11-01"}, "coachB", null), null);
eq("fresh start: an older report isn't shared with the new trainer", Core.reportShareTarget({shared: true, date: "2026-11-01"}, "coachB", "2026-12-01"), null);
eq("fresh start: a newer report is", Core.reportShareTarget({shared: true, date: "2026-12-02"}, "coachB", "2026-12-01"), "coachB");
eq("no trainer: nobody", Core.reportShareTarget({shared: true}, null, null), null);

console.log("Health data removal (architecture review F04)");
eq("pain fields emptied, the rest kept", Core.stripHealth({id: "s1", title: "Legs", backPain: 4, pain: {where: "knee"}, pre: {backPain: 3, sleep: 7}}),
  {id: "s1", title: "Legs", backPain: null, pain: null, pre: {backPain: null, sleep: 7}});
eq("finds pain in a workout", Core.hasHealth({pre: {backPain: 0}}), true);
eq("no pain, nothing to do", Core.hasHealth({title: "x", backPain: null}), false);

console.log("Honest workout totals (architecture review F05)");
eq("new member: everything is loaded", Core.workoutTotal({count: 12, loadedFrom: "2026-06-02", startedOn: "2026-09-01"}), {total: 12, complete: true, since: null});
eq("long-time member on a new phone: count is since the loaded date", Core.workoutTotal({count: 80, loadedFrom: "2026-06-02", startedOn: "2024-01-10"}), {total: 80, complete: false, since: "2026-06-02"});
eq("all history loaded: complete", Core.workoutTotal({count: 300, loadedFrom: "2026-06-02", startedOn: "2024-01-10", allLoaded: true}), {total: 300, complete: true, since: null});
eq("on-device only (no cloud): complete", Core.workoutTotal({count: 5, loadedFrom: null}), {total: 5, complete: true, since: null});

console.log("App versions (please-update notice)");
eq("too old", Core.updateState(60, {latest: 66, min: 62}), "required");
eq("newer available", Core.updateState(63, {latest: 66, min: 62}), "available");
eq("up to date", Core.updateState(66, {latest: 66, min: 62}), "ok");
eq("web version (no build number) never nags", Core.updateState(0, {latest: 66, min: 62}), "ok");

console.log("Importing members (pasted from Excel or a CSV file)");
{
  const rows = Core.parseTable("Member Name\tMobile\tPackage\tExpiry Date\tBalance\nRavi Kumar\t+91 98450 00001\tMonthly\t31/01/2027\t₹1,000\nSita\t9845000002\tQuarterly\t15 Mar 2027\t0\nRavi again\t98450 00001\t\t\t\nNo phone\t\t\t2027-02-01\t\n\tx\t\t\t\nShort\t12345\t\t\t\nBad date\t9845000009\t\tsoon\t");
  eq("pasted cells are split on tabs", rows[1], ["Ravi Kumar", "+91 98450 00001", "Monthly", "31/01/2027", "₹1,000"]);
  eq("CSV with a quoted comma", Core.parseTable('name,phone\n"Kumar, Ravi",9845000001')[1], ["Kumar, Ravi", "9845000001"]);
  eq("columns found from the header", Core.mapColumns(["Name", "Gender", "Membership number", "Mobile", "Membership", "Due date", "Amount due", "Joined on"]).map, {name: 0, phone: 3, plan: 4, end: 5, start: 7, due: 6});
  const R = Core.importMembers(rows, {existingPhones: ["98450 00002"], plans: [{id: "p1", name: "Monthly", months: 1, price: 1500}], today: "2026-12-04"});
  eq("members ready to add", R.ok.map(x => x.data.name), ["Ravi Kumar", "No phone"]);
  eq("phone, plan, end date and balance read", (({phone, planId, end, due, fee}) => ({phone, planId, end, due, fee}))(R.ok[0].data), {phone: "9845000001", planId: "p1", end: "2027-01-31", due: 1000, fee: 1500});
  eq("skipped rows say why", R.skipped.map(x => x.why), ["this phone number is already a member", "this phone number is already a member", "no name", "phone number too short", 'couldn\'t read the end date "soon"']);
  eq("Indian date formats", [Core.parseDate("31-01-27"), Core.parseDate("5 Feb 2027"), Core.parseDate("2027-02-05"), Core.parseDate("31/02/2027"), Core.parseDate("45678")], ["2027-01-31", "2027-02-05", "2027-02-05", null, "2025-01-21"]);
  eq("no header row: name, phone, plan, end, balance", Core.importMembers([["Asha", "9845000011", "Monthly", "01/03/2027", "200"]], {}).ok[0].data.due, 200);
}

// Session packs and training volume (build 11)
{
  const P = {n: 12, price: 6000, start: "2026-12-01", end: "2027-01-14", log: [{d: "2026-12-02", st: "att"}, {d: "2026-12-04", st: "ns"}, {d: "2026-12-05", st: "lc"}]};
  const s = Core.packState(P, "2026-12-07");
  eq("attended and no-show use a session, late cancel doesn't by default", [s.used, s.left, s.att, s.ns, s.lc], [2, 10, 1, 1, 1]);
  eq("late cancel counts when the policy says so", Core.packState({...P, lcCounts: true}, "2026-12-07").left, 9);
  eq("no-show free when the policy says so", Core.packState({...P, nsCounts: false}, "2026-12-07").left, 11);
  eq("not due for renewal with 10 left and weeks to go", s.renew, false);
  eq("renewal due at 2 sessions left", Core.packState({...P, n: 4}, "2026-12-07").renew, true);
  eq("renewal due 7 days before the end", Core.packState(P, "2027-01-07").renew, true);
  eq("an ended pack is done and still needs renewing", (x => [x.done, x.expired, x.renew])(Core.packState(P, "2027-01-20")), [true, true, true]);
  eq("a closed pack asks for nothing", Core.packState({...P, status: "closed"}, "2027-01-20").renew, false);
  eq("no-show rate over 30 days", Core.noShowRate([P, {log: [{d: "2026-10-01", st: "ns"}, {d: "2026-12-06", st: "att"}]}], "2026-12-07"), {rate: 0.25, ns: 1, of: 4});
  eq("no bookings, no rate", Core.noShowRate([], "2026-12-07"), null);
  const wv = {"2026-11-30": 3000, "2026-11-23": 3000, "2026-11-16": 3900, "2026-11-09": 6000, "2026-11-02": 6000, "2026-10-26": 6000};
  eq("volume down 45% over 3 weeks", Core.volTrend(wv, "2026-12-07").pct, -45);
  eq("not enough history, no trend", Core.volTrend({"2026-11-30": 3000}, "2026-12-07"), null);
}

console.log("Database queries need no extra indexes (performance review, 9 Dec 2026)");
{
  /* Firestore answers a query without a hand-made ("composite") index only if it filters by equality on any number of
     fields, OR uses a range / not-equal / array filter or a sort on just one field with nothing else. The app is built
     to stay inside that (no index file to keep in step). This reads every query chain in the app and the weekly job. */
  const fs = require("fs");
  const needsIndex = src => {
    const bad = [], re = /\.(where|orderBy)\(/g; let m, chainEnd = -1, chain = null;
    const close = i => { let d = 0; for (let k = i; k < src.length; k++){ if (src[k] === "(") d++; else if (src[k] === ")" && --d === 0) return k; } return src.length; };
    const flush = () => { if (!chain) return; const E = new Set(), N = new Set();
      chain.parts.forEach(([kind, f, op]) => { if (kind === "where" && (op === "==" || op === "in")) E.add(f); else N.add(f); });
      if (N.size > 1 || (N.size === 1 && [...E].some(f => !N.has(f)))) bad.push(chain.text.replace(/\s+/g, " ").slice(0, 160)); chain = null; };
    while ((m = re.exec(src))){
      const open = m.index + m[0].length - 1, end = close(open), args = src.slice(open + 1, end);
      const a = args.match(/^\s*["'`]([^"'`]+)["'`]\s*(?:,\s*["']([^"']+)["'])?/);
      if (!a){ continue; }
      const between = chainEnd >= 0 ? src.slice(chainEnd + 1, m.index) : null;
      if (!chain || !/^\s*(\.limit\([^)]*\)\s*)?$/.test(between)) { flush(); chain = {parts: [], text: ""}; }
      chain.parts.push([m[1], a[1], a[2]]); chain.text += src.slice(m.index, end + 1); chainEnd = end;
    }
    flush(); return bad;
  };
  eq("a query with equality on one field and a range on another is caught", needsIndex(`x.where("a", "==", 1).where("date", ">=", d)`).length, 1);
  eq("a sort on a different field from the range is caught", needsIndex(`x.where("date", ">=", d).orderBy("ts", "desc")`).length, 1);
  eq("two equalities are fine", needsIndex(`x.where("a", "==", 1).where("b", "==", true)`), []);
  eq("a range on one field with its own sort is fine", needsIndex(`x.where("date", ">=", a).where("date", "<", b).orderBy("date")`), []);
  eq("every query in the app works without a composite index", needsIndex(fs.readFileSync(__dirname + "/../www/index.html", "utf8")), []);
  eq("the weekly race job's queries too", needsIndex(fs.readFileSync(__dirname + "/../tools/fetch-races.js", "utf8")), []);
}

console.log("Next block (build 12)");
{
  const prog = {name: "Strength", startDate: "2026-10-05", block: {weeks: 4, deload: [4]}, days: [
    {id: "A", title: "Day A", ex: [{n: "Back squat", sets: 3, reps: "5", kg: 80, type: "load"}, {n: "Plank", sets: 3, reps: "30s", kg: null, type: "time"}, {n: "Leg extension", sets: 3, reps: "10-12", kg: 30, type: "load"}]}]};
  const ses = (date, sq, ext) => ({date, day: "A", exercises: [
    {base: "Back squat", performedAs: "Back squat", type: "load", sets: sq.map(([kg, reps]) => ({kg, reps, done: true}))},
    {base: "Plank", performedAs: "Plank", type: "time", sets: [{kg: "", reps: "30", done: true}]},
    ...(ext ? [{base: "Leg extension", performedAs: ext, type: "load", sets: [{kg: 30, reps: 10, done: true}]}] : [])]});
  const sessions = [ses("2026-10-05", [[80, 5]], "Leg extension"), ses("2026-10-12", [[85, 5]], "Leg curl"), ses("2026-10-19", [[85, 5]]), ses("2026-10-26", [[90, 5], [92.5, 3]], "Leg curl"), ses("2026-11-20", [[200, 5]])];
  const r = Core.blockReview(prog, sessions, null, "2026-12-15");
  eq("block window is 4 weeks from the start", [r.from, r.to], ["2026-10-05", "2026-11-02"]);
  eq("only workouts inside the block count", [r.done, r.planned], [4, 4]);
  eq("squat: best working set of the last 2 weeks", r.rows[0].top, {kg: 92.5, reps: 3, date: "2026-10-26"});
  eq("leg extension: swapped twice, skipped once", [r.rows[2].swapped, r.rows[2].skipped, r.rows[2].done], [2, 1, 1]);
  eq("squat kept improving, so not stalled", r.rows[0].stalled, false);
  const flat = [0, 7, 14, 21, 28].map(d => ses(Core.addDays("2026-10-05", d), [[80, 5]], "Leg extension"));
  eq("same weight 5 weeks running: stalled", Core.blockReview({...prog, block: {weeks: 6}}, flat, null, "2026-12-15").rows[0].stalled, true);
  eq("round weights to 2.5 kg from 20 kg", [Core.roundKg(88), Core.roundKg(86.4), Core.roundKg(13.4)], [87.5, 87.5, 13]);
  eq("+10% on 80 kg = 87.5 kg", Core.raiseKg(80, 10, 0), 87.5);
  eq("+2.5% on 20 kg still goes up one step", Core.raiseKg(20, 2.5, 0), 22.5);
  eq("+2.5 kg on 80 kg", Core.raiseKg(80, 0, 2.5), 82.5);
  eq("no weight stays no weight", Core.raiseKg(null, 10, 0), null);
  eq("reps +1: 8 → 9, 10-12 → 11-13, 30s unchanged", [Core.raiseReps("8", 1), Core.raiseReps("10-12", 1), Core.raiseReps("30s", 1)], ["9", "11-13", "30s"]);
  const n1 = Core.nextBlock(prog, r, {pct: 10, reps: 1, sets: 1, start: "2026-11-02"});
  eq("next block: squat 80 → 87.5, reps 6, sets 4", [n1.days[0].ex[0].kg, n1.days[0].ex[0].reps, n1.days[0].ex[0].sets], [87.5, "6", 4]);
  eq("next block: plank keeps no weight, reps unchanged", [n1.days[0].ex[1].kg, n1.days[0].ex[1].reps], [null, "30s"]);
  eq("next block: name, number, start", [n1.name, n1.blockNo, n1.startDate], ["Strength (block 2)", 2, "2026-11-02"]);
  eq("next block remembers the last block", [n1.past.length, n1.past[0].done, n1.past[0].ex], [1, 4, ["Back squat", "Plank", "Leg extension"]]);
  eq("the old program is not changed", prog.days[0].ex[0].kg, 80);
  const n2 = Core.nextBlock(prog, r, {fromLogs: true, add: 2.5});
  eq("from what they lifted: 92.5 + 2.5 = 95", n2.days[0].ex[0].kg, 95);
  const n3 = Core.nextBlock(prog, r, {pct: 10, per: {"A:0": {hold: true}, "A:2": {n: "Leg press", type: "load"}}});
  eq("held exercise keeps its weight", n3.days[0].ex[0].kg, 80);
  eq("swapped exercise starts with no weight", [n3.days[0].ex[2].n, n3.days[0].ex[2].kg, n3.days[0].ex[2].swappedFrom], ["Leg press", null, "Leg extension"]);
  const stall = Core.blockReview({...prog, block: {weeks: 6}}, flat, null, "2026-12-15");
  eq("a stalled exercise isn't raised unless asked", [Core.nextBlock({...prog, block: {weeks: 6}}, stall, {pct: 10}).days[0].ex[0].kg, Core.nextBlock({...prog, block: {weeks: 6}}, stall, {pct: 10, per: {"A:0": {raise: true}}}).days[0].ex[0].kg], [80, 87.5]);
  eq("block length and deload weeks", (b => [b.weeks, b.deload])(Core.nextBlock(prog, r, {weeks: 6, deload: [3, 6, 9]}).block), [6, [3, 6]]);
  eq("blocks in a row", [Core.blocksInARow(n1, "Back squat"), Core.blocksInARow(n1, "Leg press"), Core.blocksInARow(Core.nextBlock(n1, null, {}), "Back squat")], [2, 1, 3]);
}

console.log("Gym reports");
{
  const P = [
    {date: "2026-11-30", kind: "plan", planName: "Monthly", base: 1000, gst: 180, total: 1180, gstRate: 18, paid: 1180, mode: "upi", byName: "Asha"},
    {date: "2026-12-01", kind: "plan", planName: "Quarterly", base: 2500, gst: 450, total: 2950, gstRate: 18, paid: 2000, mode: "cash", byName: "Asha"},
    {date: "2026-12-05", kind: "dues", planName: "Balance payment", base: 0, gst: 0, total: 950, gstRate: 0, paid: 950, mode: "cash", byName: "Ravi"},
    {date: "2026-12-05", kind: "plan", planName: "Monthly", base: 1000, gst: 0, total: 1000, gstRate: 0, paid: 1000, mode: "card", byName: "Ravi"}];
  const r = Core.payReport(P, "2026-12-01", "2026-12-31");
  eq("received in December, 3 payments", [r.received, r.count], [3950, 3]);
  eq("by method", r.byMode, {cash: 2950, card: 1000});
  eq("by plan; balance payments on their own", r.byPlan, {Quarterly: 2000, "Balance payments": 950, Monthly: 1000});
  eq("GST: only receipts with a plan count as invoices", [r.gst.invoices, r.gst.taxable, r.gst.gst, r.gst.total], [2, 3500, 450, 3950]);
  eq("GST split by rate", Object.keys(r.gst.byRate).sort(), ["0", "18"]);
  eq("by month across a period", Core.payReport(P, "2026-11-01", "2026-12-31").byMonth, {"2026-11": 1180, "2026-12": 3950});
  const d = Core.dayCash(P, "2026-12-05");
  eq("day's cash: total, cash only, by person", [d.total, d.cash, d.people[0].name, d.people[0].modes], [1950, 950, "Ravi", {cash: 950, card: 1000}]);
  eq("periods: this month, last month (January → December)", [Core.reportRange("month", "2026-12-16"), Core.reportRange("lastmonth", "2027-01-10")], [{from: "2026-12-01", to: "2026-12-16"}, {from: "2026-12-01", to: "2026-12-31"}]);
  eq("financial year starts in April", [Core.reportRange("fy", "2027-02-01").from, Core.reportRange("fy", "2026-04-01").from, Core.reportRange("lastfy", "2026-12-16")], ["2026-04-01", "2026-04-01", {from: "2025-04-01", to: "2026-03-31"}]);
  eq("last 3 months over a year end; custom dates the wrong way round", [Core.reportRange("3m", "2027-01-20").from, Core.reportRange("custom", "2026-12-16", "2026-12-31", "2026-12-01")], ["2026-11-01", {from: "2026-12-01", to: "2026-12-31"}]);
}

console.log("Custom points, ranks and badges");
{
  const ids = ["w10", "km5", "km10", "first"];
  const g = Core.cleanGame({xp: {workout: "150", set: 2, bad: 5}, ranks: [0, 1000, 3000, 8000, 20000], tp: {approve: 5, lead: 0}, tpCap: 100,
    badges: {w10: {n: 15, name: "Ten <b>"}, km5: {off: true}, km10: {off: true}, zz: {n: 1}, first: {n: 3}}}, ids);
  eq("only changed values are kept", [g.xp, g.tp, g.tpCap], [{workout: 150}, {approve: 5, lead: 0}, undefined]);
  eq("ranks kept when each is higher than the last", g.ranks, [0, 1000, 3000, 8000, 20000]);
  eq("ranks that go down are ignored", Core.cleanGame({ranks: [0, 5000, 3000, 8000, 20000]}).ranks, undefined);
  eq("badges: unknown ids dropped, text cleaned, no number for 'first'", g.badges, {w10: {n: 15, name: "Ten b"}, km5: {off: true}, km10: {off: true}});
  eq("numbers kept in range", Core.cleanBadges({w10: {n: 0}, km5: {n: 99999}}).w10, {n: 2});
  const t = {badges: Core.cleanBadges({w10: {n: 12}, km5: {on: true}}, ids)};
  const m = Core.gameFor(g, t);
  eq("trainer wins for badges, gym for the rest", [m.badges.w10, m.xp.workout, m.xp.checkin, m.ranks[1], m.tp.approve, m.tp.class], [{n: 12, name: "Ten b"}, 150, 20, 1000, 5, 2]);
  eq("trainer can bring back a badge the gym hid; others stay hidden", [m.badges.km5, m.badges.km10], [{}, {off: true}]);
  eq("badge numbers: trainer's, gym's, app's", [Core.badgeN(m, "w10"), Core.badgeN(Core.gameFor(g), "w10"), Core.badgeN(Core.gameFor(), "w10"), Core.badgeN(m, "first")], [12, 15, 10, null]);
  eq("nothing set: the app's defaults", [Core.gameFor().xp.workout, Core.gameFor().ranks[4], Core.gameFor().tp.lead, Core.gameFor().tpCap], [100, 25000, 100, 100]);
}

console.log("Exercise search (build 13)");
{
  const L = [["One-arm DB row", "lats upper back dumbbell"], ["Barbell row", "lats upper back barbell"], ["DB bench press", "chest triceps dumbbell"], ["Romanian deadlift", "hamstrings glutes barbell"],
    ["Back squat", "quads glutes barbell"], ["Seated cable row", "lats upper back cable"], ["Pull-up", "lats biceps bodyweight"]];
  const top = q => L.map(([n, m]) => [n, Core.matchScore(q, n, m)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  eq("'db row' finds the dumbbell row first", top("db row")[0], "One-arm DB row");
  eq("'rdl' finds Romanian deadlift", top("rdl")[0], "Romanian deadlift");
  eq("a typo still works: 'sqaut'", top("sqaut")[0], "Back squat");
  eq("a typo still works: 'romainan'", top("romainan")[0], "Romanian deadlift");
  eq("muscles count too: 'hamstrings'", top("hamstrings"), ["Romanian deadlift"]);
  eq("'pullup' without a hyphen", top("pullup")[0], "Pull-up");
  eq("no match", top("zzz"), []);
  eq("words to show in bold", Core.matchSpans("db row", "One-arm DB row"), [[8, 10], [11, 14]]);
}

console.log("Type or paste a workout (build 14)");
{ const lib = [["Back squat", "load", "Squat Barbell"], ["Box squat", "load", "Squat Barbell"], ["Barbell bench press", "load", "Chest Barbell"], ["DB bench press", "load", "Chest Dumbbell"],
    ["Pull-up", "bw", "Back Bodyweight"], ["Front plank", "time", "Core Bodyweight"], ["Side plank", "time", "Core Bodyweight"], ["Conventional deadlift", "load", "Hinge Barbell"],
    ["Romanian deadlift", "load", "Hinge Barbell"], ["Easy run", "run", "Running"], ["Run intervals", "dist", "Running"], ["Easy ride", "cardio", "Cycling Bike"], ["Lat pulldown", "load", "Back Cable"],
    ["Single-arm DB row", "load", "Back Dumbbell"], ["Walking lunge", "load", "Single leg Dumbbell"], ["Row erg", "dist", "Conditioning Machine"]].map(([n, type, more]) => ({n, type, more}));
  const one = l => { const r = Core.parseWorkout(l, lib).rows[0]; return r && [r.n || r.own, r.type, r.sets, r.reps, r.kg, r.rest]; };
  eq("'Squat 4x6 80kg' is back squat, 4 × 6 at 80", one("Squat 4x6 80kg"), ["Back squat", "load", 4, "6", 80, null]);
  eq("numbered, spaces and a range: '1. Bench press 3 x 8-10 @ 60'", one("1. Bench press 3 x 8-10 @ 60"), ["Barbell bench press", "load", 3, "8–10", 60, null]);
  eq("'×' and a plain weight at the end: 'Lat pulldown 3×10 50'", one("Lat pulldown 3×10 50"), ["Lat pulldown", "load", 3, "10", 50, null]);
  eq("bullet and AMRAP: '- Pull-ups 3xAMRAP'", one("- Pull-ups 3xAMRAP"), ["Pull-up", "bw", 3, "AMRAP", null, null]);
  eq("seconds: 'Plank 3x45s'", one("Plank 3x45s"), ["Front plank", "time", 3, "45", null, null]);
  eq("sets written out: 'Deadlift 5/5/5 100 kg'", one("Deadlift 5/5/5 100 kg"), ["Conventional deadlift", "load", 3, "5", 100, null]);
  eq("words: '4 sets of 6 reps romanian deadlift'", one("4 sets of 6 reps romanian deadlift"), ["Romanian deadlift", "load", 4, "6", null, null]);
  eq("distance: 'Run 5 km' is an easy run of 5 km", one("Run 5 km"), ["Easy run", "run", 1, "5", null, null]);
  eq("minutes: 'Bike 20 min'", one("Bike 20 min"), ["Easy ride", "cardio", 1, "20", null, null]);
  eq("rest: 'DB row 3x12 rest 90s'", one("DB row 3x12 rest 90s"), ["Single-arm DB row", "load", 3, "12", null, 90]);
  eq("rest in minutes: 'Squat 5x5 rest 3 min'", one("Squat 5x5 rest 3 min"), ["Back squat", "load", 5, "5", null, 180]);
  eq("sets first: '3x10 lunges'", one("3x10 lunges"), ["Walking lunge", "load", 3, "10", null, null]);
  eq("unknown exercise is kept as their own", one("Zottman curls 3x12"), ["Zottman curls", "load", 3, "12", null, null]);
  eq("blank lines and number-only lines are skipped", Core.parseWorkout("\n\n3x10\nSquat 3x5\n", lib), {rows: [Core.parseWorkout("Squat 3x5", lib).rows[0]], skipped: ["3x10"]});
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length){ console.log(`::error title=Unit tests (${fails.length} failed)::${fails.join("%0A")}`); process.exit(1); }

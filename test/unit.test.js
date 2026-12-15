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

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length){ console.log(`::error title=Unit tests (${fails.length} failed)::${fails.join("%0A")}`); process.exit(1); }

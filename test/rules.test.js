// Firestore security rules tests. Runs against Google's official Firestore emulator in CI:
//   npx firebase-tools emulators:exec --only firestore --project demo-primal "node test/rules.test.js"
// Each check names who is acting and what they try; any unexpected allow or deny fails the build.
const fs = require("fs");
const path = require("path");
const { initializeTestEnvironment, assertSucceeds, assertFails } = require("@firebase/rules-unit-testing");
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc, limit } = require("firebase/firestore");

let failed = 0, passed = 0;
async function expect(kind, label, fn){
  try { await (kind === "allow" ? assertSucceeds(fn()) : assertFails(fn())); passed++; console.log(`  ✓ ${kind === "allow" ? "allowed" : "blocked"}: ${label}`); }
  catch(e){ failed++; console.log(`  ✗ expected ${kind === "allow" ? "ALLOWED" : "BLOCKED"}: ${label} — ${e && e.message ? e.message.split("\n")[0] : e}`); }
}
const allow = (l, f) => expect("allow", l, f), deny = (l, f) => expect("deny", l, f);

(async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-primal",
    firestore: { rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8"), host: "127.0.0.1", port: 8080 }
  });

  // ---- seed data (rules switched off) ----
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/gita"), {role: "owner", name: "Gita", trainerId: null, gymId: "gita"});
    await setDoc(doc(db, "gyms/gita"), {ownerId: "gita", name: "Primal Gym"});
    await setDoc(doc(db, "gymcodes/GYM123"), {gymId: "gita", name: "Primal Gym"});
    await setDoc(doc(db, "users/coach"), {role: "trainer", name: "Ravi", trainerId: null, gymId: "gita"});
    await setDoc(doc(db, "users/coach2"), {role: "trainer", name: "Other coach", trainerId: null, gymId: null});
    await setDoc(doc(db, "codes/ABC123"), {trainerId: "coach", name: "Ravi"});
    await setDoc(doc(db, "users/asha"), {role: "client", name: "Asha", trainerId: "coach", trainerCode: "ABC123", gymId: null, settings: {}, program: {days: []}});
    await setDoc(doc(db, "users/bob"), {role: "client", name: "Bob", trainerId: null, gymId: null, settings: {}, program: {days: []}});
    await setDoc(doc(db, "users/asha/sessions/s1"), {date: "2026-11-02", title: "Day A"});
    await setDoc(doc(db, "users/asha/reports/private"), {type: "blood", shared: false});
    await setDoc(doc(db, "users/asha/reports/shared"), {type: "blood", shared: true});
    await setDoc(doc(db, "users/asha/dexa/d1"), {date: "2026-10-01"});
    await setDoc(doc(db, "public/asha"), {name: "Asha", trainerId: "coach", buddies: [], showOnBoard: false});
    await setDoc(doc(db, "public/bob"), {name: "Bob", trainerId: null, buddies: [], showOnBoard: false});
    await setDoc(doc(db, "buddycodes/ASHA77"), {uid: "asha"});
    await setDoc(doc(db, "challenges/c1"), {trainerId: "coach", title: "November blitz", members: null});
    await setDoc(doc(db, "trainers/coach/notes/n1"), {clientId: "asha", text: "Knee niggle"});
    await setDoc(doc(db, "trainers/coach/alerts/a1"), {clientId: "asha", title: "Day A"});
    await setDoc(doc(db, "users/asha/sessions/ok1"), {date: "2026-11-04", title: "Day B", approved: {by: "coach", at: "2026-11-04"}});
    await setDoc(doc(db, "users/asha/sessions/s9"), {date: "2026-11-05", title: "Day C"});
    await setDoc(doc(db, "classes/k1"), {trainerId: "coach", title: "Morning HIIT", days: [1, 3, 5], members: null});
    await setDoc(doc(db, "trainers/coach/attendance/w_ok1"), {clientId: "asha", date: "2026-11-04", kind: "workout"});
    // security audit: a second client of the same trainer, a stranger, and an owner of a different gym
    await setDoc(doc(db, "users/ravi2"), {role: "client", name: "Second client", trainerId: "coach", gymId: null, settings: {}, program: {days: []}});
    await setDoc(doc(db, "users/ravi2/sessions/r1"), {date: "2026-11-02", title: "Day A"});
    await setDoc(doc(db, "users/ravi2/body/b1"), {date: "2026-11-02", weight: 80});
    await setDoc(doc(db, "users/mallory"), {role: "client", name: "Mallory", trainerId: null, gymId: null, settings: {}, program: {days: []}});
    await setDoc(doc(db, "users/olga"), {role: "owner", name: "Other gym owner", trainerId: null, gymId: "olga"});
    await setDoc(doc(db, "users/asha/body/b1"), {date: "2026-11-02", weight: 61, tests: {rhr: 58}});
    await setDoc(doc(db, "trainers/coach2/notes/n9"), {clientId: "x", text: "Other trainer's note"});
    // gym web app: front desk (deepa), a front desk whose access was removed (dan), gym records
    await setDoc(doc(db, "users/deepa"), {role: "desk", name: "Deepa", trainerId: null, gymId: "gita"});
    await setDoc(doc(db, "users/dan"), {role: "desk", name: "Dan", trainerId: null, gymId: "gita"});
    await setDoc(doc(db, "users/newdesk"), {role: "desk", name: "New desk", trainerId: null, gymId: null});
    await setDoc(doc(db, "gyms/gita/staff/deepa"), {name: "Deepa", email: "d@x.in", code: "DESK1234", added: "2026-11-01"});
    await setDoc(doc(db, "gymcodes/DESK1234"), {gymId: "gita", name: "Primal Gym", kind: "desk"});
    await setDoc(doc(db, "gyms/gita/plans/monthly"), {name: "Monthly", months: 1, price: 1500});
    await setDoc(doc(db, "gyms/gita/members/m1"), {name: "Ravi Kumar", phone: "9845000001", status: "active", due: 0, uid: null});
    await setDoc(doc(db, "gyms/gita/payments/p1"), {memberId: "m1", memberName: "Ravi Kumar", total: 1770, paid: 1770, mode: "cash", receipt: "PG/2026-27/0001", by: "gita", date: "2026-11-02"});
    await setDoc(doc(db, "gyms/gita/counters/receipt-2026-27"), {n: 1});
    // build 4: live workout, a gym-screen workout logged by the coach, a coach's form video
    await setDoc(doc(db, "users/asha/live/now"), {sid: "s50", title: "Day A", active: true, ex: [], cmds: []});
    await setDoc(doc(db, "users/asha/sessions/gym1"), {date: "2026-11-20", title: "Day A", loggedOn: "gym screen", loggedBy: "coach", approved: {by: "coach", at: "2026-11-20"}});
    await setDoc(doc(db, "trainers/coach/videos/goblet-squat"), {n: "Goblet squat", url: "https://youtu.be/abcdefghijk", at: "2026-11-29"});
    // build 5: a second trainer at the gym (coach3) and a client (kiran) who moves from coach to coach3
    await setDoc(doc(db, "users/coach3"), {role: "trainer", name: "Meera", trainerId: null, gymId: "gita", inviteCode: "MEERA333"});
    await setDoc(doc(db, "codes/MEERA333"), {trainerId: "coach3", name: "Meera", gymId: "gita"});
    await setDoc(doc(db, "codes/OTHER999"), {trainerId: "coach2", name: "Other coach"});
    await setDoc(doc(db, "users/kiran"), {role: "client", name: "Kiran", trainerId: "coach", trainerCode: "ABC123", gymId: null, settings: {}, program: {days: []}});
    await setDoc(doc(db, "users/kiran/sessions/old"), {date: "2026-11-01", title: "Before the move"});
    await setDoc(doc(db, "users/kiran/sessions/new"), {date: "2026-11-12", title: "After the move"});
    await setDoc(doc(db, "users/kiran/dexa/d1"), {date: "2026-10-01"});
  });
  const as = uid => env.authenticatedContext(uid).firestore();
  const anon = env.unauthenticatedContext().firestore();
  const asha = as("asha"), bob = as("bob"), coach = as("coach"), coach2 = as("coach2"), gita = as("gita");

  console.log("Profiles");
  await deny("signed-out visitor reads a client's profile", () => getDoc(doc(anon, "users/asha")));
  await allow("client reads own profile", () => getDoc(doc(asha, "users/asha")));
  await deny("stranger reads a client's profile", () => getDoc(doc(bob, "users/asha")));
  await allow("trainer reads their client's profile", () => getDoc(doc(coach, "users/asha")));
  await deny("another trainer reads the client's profile", () => getDoc(doc(coach2, "users/asha")));
  await deny("gym owner reads a client's full profile", () => getDoc(doc(gita, "users/asha")));
  await allow("gym owner reads their trainer's profile", () => getDoc(doc(gita, "users/coach")));
  await deny("client makes themselves a trainer", () => updateDoc(doc(asha, "users/asha"), {role: "trainer"}));
  await deny("client links to a trainer without a valid code", () => updateDoc(doc(bob, "users/bob"), {trainerId: "coach", trainerCode: "WRONG1"}));
  await allow("client links to a trainer with a valid code", () => updateDoc(doc(bob, "users/bob"), {trainerId: "coach", trainerCode: "ABC123"}));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "users/bob"), {trainerId: null, trainerCode: null}));
  await deny("new account created already linked to a trainer", () => setDoc(doc(as("eve"), "users/eve"), {role: "client", trainerId: "coach", gymId: null}));
  await allow("trainer updates their client's program", () => updateDoc(doc(coach, "users/asha"), {program: {days: [], name: "Block 2"}}));
  await deny("trainer changes their client's settings", () => updateDoc(doc(coach, "users/asha"), {settings: {consent: null}}));

  console.log("Workouts and health data");
  await allow("client logs own workout", () => setDoc(doc(asha, "users/asha/sessions/s2"), {date: "2026-11-03"}));
  await deny("stranger reads a client's workouts", () => getDoc(doc(bob, "users/asha/sessions/s1")));
  await allow("trainer reads their client's workouts", () => getDoc(doc(coach, "users/asha/sessions/s1")));
  await allow("trainer logs a session on the gym screen", () => setDoc(doc(coach, "users/asha/sessions/g1"), {date: "2026-11-03", loggedOn: "gym screen"}));
  await deny("trainer writes their client's DEXA scan", () => setDoc(doc(coach, "users/asha/dexa/d2"), {date: "2026-11-01"}));
  await allow("trainer reads their client's DEXA scan", () => getDoc(doc(coach, "users/asha/dexa/d1")));
  await deny("trainer reads a private health report", () => getDoc(doc(coach, "users/asha/reports/private")));
  await allow("trainer reads a shared health report", () => getDoc(doc(coach, "users/asha/reports/shared")));
  await deny("gym owner reads a client's workouts", () => getDoc(doc(gita, "users/asha/sessions/s1")));
  await deny("gym owner reads a shared health report", () => getDoc(doc(gita, "users/asha/reports/shared")));
  await deny("client writes to an unknown collection", () => setDoc(doc(asha, "users/asha/secrets/x"), {a: 1}));

  console.log("Codes");
  await allow("signed-in user looks up one invite code", () => getDoc(doc(bob, "codes/ABC123")));
  await deny("trainer hands their invite code over to another trainer", () => updateDoc(doc(coach, "codes/ABC123"), {trainerId: "coach2"}));
  await allow("trainer records their gym on their invite code", () => updateDoc(doc(coach, "codes/ABC123"), {gymId: "gita"}));
  await deny("signed-in user lists all invite codes", () => getDocs(collection(bob, "codes")));
  await deny("signed-in user lists all buddy codes", () => getDocs(collection(bob, "buddycodes")));
  await deny("signed-in user lists all gym codes", () => getDocs(collection(bob, "gymcodes")));
  await deny("client creates a trainer invite code", () => setDoc(doc(bob, "codes/FAKE01"), {trainerId: "bob"}));

  console.log("Boards, buddies and the gym owner");
  await deny("stranger reads a hidden public summary", () => getDoc(doc(bob, "public/asha")));
  await allow("trainer reads their client's public summary", () => getDoc(doc(coach, "public/asha")));
  await allow("gym owner reads a client summary of their trainer", () => getDoc(doc(gita, "public/asha")));
  await deny("stranger adds themselves as a buddy without the code", () => updateDoc(doc(bob, "public/asha"), {buddies: ["bob"], joinCode: "WRONG1"}));
  await allow("user adds themselves as a buddy with the buddy code", () => updateDoc(doc(bob, "public/asha"), {buddies: ["bob"], joinCode: "ASHA77"}));
  await deny("buddy adds someone else as a buddy", () => updateDoc(doc(bob, "public/asha"), {buddies: ["bob", "eve"], joinCode: "ASHA77"}));
  await allow("buddy removes themselves", () => updateDoc(doc(bob, "public/asha"), {buddies: [], joinCode: "ASHA77"}));
  await allow("gym owner reads their gym", () => getDoc(doc(gita, "gyms/gita")));
  await deny("trainer in the gym reads the gym record (it holds the front-desk code)", () => getDoc(doc(coach, "gyms/gita")));
  await deny("client reads someone's gym", () => getDoc(doc(bob, "gyms/gita")));

  console.log("Challenges, notes and alerts");
  await allow("client reads their trainer's challenge", () => getDoc(doc(asha, "challenges/c1")));
  await deny("other client reads the challenge", () => getDoc(doc(bob, "challenges/c1")));
  await allow("client joins their trainer's challenge", () => setDoc(doc(asha, "challenges/c1/entries/asha"), {name: "Asha", value: 0}));
  await deny("client joins another trainer's challenge", () => setDoc(doc(bob, "challenges/c1/entries/bob"), {name: "Bob", value: 0}));
  await deny("client reads the trainer's private notes", () => getDoc(doc(asha, "trainers/coach/notes/n1")));
  await allow("trainer reads their own notes", () => getDoc(doc(coach, "trainers/coach/notes/n1")));
  await allow("client sends their trainer a workout alert", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", title: "Day B"}));
  await deny("client sends an alert pretending to be someone else", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "bob", title: "Day B"}));
  await deny("client sends an alert to a trainer they don't have", () => addDoc(collection(bob, "trainers/coach/alerts"), {clientId: "bob", title: "Day B"}));
  await allow("client sends a full workout alert", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", clientName: "Asha", sessionId: "s2", title: "Day B", day: "B", date: "2026-11-03", week: 2, sets: 14, durationMin: 52, backPain: null, result: null, weight: 61, notes: "Felt strong", read: false}));
  await allow("client sends a profile-change alert", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", clientName: "Asha", kind: "profile", title: "updated their profile", text: "Changed: goal. Review their program.", date: "2026-11-03", read: false}));
  await deny("client sends an alert with extra fields", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", title: "Day B", approved: true}));
  await deny("client sends a very long alert", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", title: "Day B", notes: "x".repeat(2001)}));
  await deny("client sends an alert of an unknown kind", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", kind: "message", text: "Hi"}));
  await deny("client sends an alert marked as already read", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", title: "Day B", read: true}));
  await allow("client finds their own alerts", () => getDocs(query(collection(asha, "trainers/coach/alerts"), where("clientId", "==", "asha"))));
  await deny("client lists all of the trainer's alerts", () => getDocs(collection(asha, "trainers/coach/alerts")));

  console.log("Approval, attendance and classes");
  await deny("client logs a workout that says it's approved", () => setDoc(doc(asha, "users/asha/sessions/s3"), {date: "2026-11-06", approved: {by: "coach", at: "2026-11-06"}}));
  await deny("client approves their own workout", () => updateDoc(doc(asha, "users/asha/sessions/s9"), {approved: {by: "asha", at: "2026-11-05"}}));
  await deny("client removes their trainer's approval", () => setDoc(doc(asha, "users/asha/sessions/ok1"), {date: "2026-11-04", title: "Day B"}));
  await allow("client edits an approved workout and keeps the approval", () => setDoc(doc(asha, "users/asha/sessions/ok1"), {date: "2026-11-04", title: "Day B edited", approved: {by: "coach", at: "2026-11-04"}}));
  await allow("trainer approves their client's workout", () => updateDoc(doc(coach, "users/asha/sessions/s9"), {approved: {by: "coach", at: "2026-11-05"}}));
  await deny("another trainer approves the workout", () => updateDoc(doc(coach2, "users/asha/sessions/s2"), {approved: {by: "coach2", at: "2026-11-05"}}));
  await allow("trainer records attendance for their client", () => setDoc(doc(coach, "trainers/coach/attendance/w_s9"), {clientId: "asha", date: "2026-11-05", kind: "workout"}));
  await deny("trainer records attendance for someone else's client", () => setDoc(doc(coach, "trainers/coach/attendance/w_x"), {clientId: "bob", date: "2026-11-05", kind: "workout"}));
  await deny("client writes their own attendance", () => setDoc(doc(asha, "trainers/coach/attendance/fake"), {clientId: "asha", date: "2026-11-05", kind: "class"}));
  await deny("client reads the trainer's attendance", () => getDoc(doc(asha, "trainers/coach/attendance/w_ok1")));
  await allow("gym owner reads their trainer's attendance", () => getDocs(collection(gita, "trainers/coach/attendance")));
  await deny("another trainer reads the attendance", () => getDocs(collection(coach2, "trainers/coach/attendance")));
  await allow("trainer creates a class", () => setDoc(doc(coach, "classes/k2"), {trainerId: "coach", title: "Evening strength", days: [2, 4]}));
  await deny("client creates a class", () => setDoc(doc(asha, "classes/k3"), {trainerId: "asha", title: "Fake", days: [1]}));
  await deny("trainer creates a class in another trainer's name", () => setDoc(doc(coach2, "classes/k4"), {trainerId: "coach", title: "Fake", days: [1]}));
  await allow("client reads their trainer's classes", () => getDocs(query(collection(asha, "classes"), where("trainerId", "==", "coach"))));
  await deny("other client reads the trainer's classes", () => getDoc(doc(bob, "classes/k1")));
  await allow("gym owner reads their trainer's class", () => getDoc(doc(gita, "classes/k1")));
  await deny("another trainer edits the class", () => updateDoc(doc(coach2, "classes/k1"), {title: "Mine now"}));
  await deny("trainer hands a class to another trainer", () => updateDoc(doc(coach, "classes/k1"), {trainerId: "coach2"}));
  await allow("trainer deletes their class", () => deleteDoc(doc(coach, "classes/k2")));

  console.log("Security audit: one person reading or changing another's data");
  const mallory = as("mallory"), ravi2 = as("ravi2"), olga = as("olga");
  for (const col of ["sessions", "cardio", "body", "dexa", "reports"]){
    await deny(`stranger lists a client's ${col}`, () => getDocs(collection(mallory, `users/asha/${col}`)));
  }
  await deny("stranger lists every user", () => getDocs(collection(mallory, "users")));
  await deny("stranger lists every public summary", () => getDocs(collection(mallory, "public")));
  await deny("stranger writes into a client's workouts", () => setDoc(doc(mallory, "users/asha/sessions/x1"), {date: "2026-11-09"}));
  await deny("stranger changes a client's program", () => updateDoc(doc(mallory, "users/asha"), {program: {days: [], name: "Hacked"}}));
  await deny("signed-out visitor lists challenges", () => getDocs(collection(anon, "challenges")));
  await deny("client reads another client of the same trainer", () => getDoc(doc(ravi2, "users/asha")));
  await deny("client reads another client's workouts (same trainer)", () => getDocs(collection(ravi2, "users/asha/sessions")));
  await deny("client reads another client's check-ins (same trainer)", () => getDocs(collection(ravi2, "users/asha/body")));
  await deny("client reads their trainer's private notes list", () => getDocs(collection(ravi2, "trainers/coach/notes")));
  await deny("client reads their trainer's attendance list", () => getDocs(collection(ravi2, "trainers/coach/attendance")));

  console.log("Security audit: trainers see only their own clients");
  await allow("trainer lists their own clients", () => getDocs(query(collection(coach, "users"), where("trainerId", "==", "coach"))));
  await deny("trainer lists every user", () => getDocs(collection(coach, "users")));
  await deny("trainer reads a stranger's profile", () => getDoc(doc(coach, "users/mallory")));
  await deny("trainer lists a stranger's workouts", () => getDocs(collection(coach, "users/mallory/sessions")));
  await deny("other trainer lists the client's check-ins", () => getDocs(collection(coach2, "users/asha/body")));
  await deny("other trainer lists the client's DEXA scans", () => getDocs(collection(coach2, "users/asha/dexa")));
  await deny("trainer reads another trainer's notes", () => getDoc(doc(coach, "trainers/coach2/notes/n9")));
  await deny("trainer changes a client's settings or consent", () => updateDoc(doc(coach, "users/asha"), {"settings.intake": {}}));
  await deny("trainer rewrites what a client logged in a workout", () => updateDoc(doc(coach, "users/asha/sessions/s1"), {title: "Changed by trainer", exercises: []}));
  await allow("trainer approves a workout (only the approval changes)", () => updateDoc(doc(coach, "users/asha/sessions/s1"), {approved: {by: "coach", at: "2026-11-09"}}));
  await deny("trainer approves and changes the weights in one go", () => updateDoc(doc(coach, "users/asha/sessions/s1"), {approved: {by: "coach", at: "2026-11-10"}, exercises: []}));
  await deny("trainer overwrites a client's workout with a new one", () => setDoc(doc(coach, "users/asha/sessions/s1"), {date: "2026-11-02", title: "Replaced"}));
  await allow("trainer saves a new workout for a client from the gym screen", () => setDoc(doc(coach, "users/asha/sessions/g2"), {date: "2026-11-09", loggedOn: "gym screen", approved: {by: "coach", at: "2026-11-09"}}));

  console.log("Security audit: gym owners see summaries of their own trainers' clients only");
  await deny("gym owner lists a client's check-ins", () => getDocs(collection(gita, "users/asha/body")));
  await deny("gym owner lists a client's DEXA scans", () => getDocs(collection(gita, "users/asha/dexa")));
  await deny("gym owner reads the trainer's private notes", () => getDocs(collection(gita, "trainers/coach/notes")));
  await deny("gym owner reads the trainer's alerts", () => getDocs(collection(gita, "trainers/coach/alerts")));
  await deny("gym owner reads a trainer outside their gym", () => getDoc(doc(gita, "users/coach2")));
  await deny("another gym's owner reads this trainer's attendance", () => getDocs(collection(olga, "trainers/coach/attendance")));
  await deny("another gym's owner reads this trainer's client summaries", () => getDocs(query(collection(olga, "public"), where("trainerId", "==", "coach"))));
  await deny("another gym's owner reads this trainer's classes", () => getDoc(doc(olga, "classes/k1")));

  console.log("Security audit: gym codes");
  await deny("stranger takes over a gym's join code", () => setDoc(doc(mallory, "gymcodes/GYM123"), {gymId: "mallory", name: "Fake gym"}));
  await deny("another gym owner takes over a gym's join code", () => setDoc(doc(olga, "gymcodes/GYM123"), {gymId: "olga", name: "Other gym"}));
  await deny("a client (not a gym owner) creates a gym join code", () => setDoc(doc(mallory, "gymcodes/MAL999"), {gymId: "mallory", name: "Not a gym"}));
  await allow("gym owner creates their own gym join code", () => setDoc(doc(olga, "gymcodes/OLG123"), {gymId: "olga", name: "Other gym"}));
  await allow("gym owner renames their own gym join code", () => updateDoc(doc(gita, "gymcodes/GYM123"), {name: "Primal Gym HSR"}));
  await deny("gym owner hands their join code to another gym", () => updateDoc(doc(gita, "gymcodes/GYM123"), {gymId: "olga"}));
  await deny("trainer joins a gym through a code that points elsewhere", () => updateDoc(doc(coach2, "users/coach2"), {gymId: "mallory", gymCode: "GYM123"}));
  await allow("gym owner deletes their own join code", () => deleteDoc(doc(olga, "gymcodes/OLG123")));

  console.log("Retention: pauses, membership end, call list");
  await allow("client pauses their own training", () => updateDoc(doc(asha, "users/asha"), {pauses: [{from: "2026-12-01", to: "2026-12-07", why: "travel", by: "member"}]}));
  await allow("trainer pauses their client", () => updateDoc(doc(coach, "users/asha"), {pauses: [{from: "2026-12-01", to: "2026-12-10", why: "ill", by: "trainer"}]}));
  await allow("trainer sets their client's membership end date", () => updateDoc(doc(coach, "users/asha"), {memberEnd: "2027-01-31"}));
  await deny("trainer changes their client's settings", () => updateDoc(doc(coach, "users/asha"), {settings: {phone: "123"}}));
  await deny("trainer sets a malformed membership end", () => updateDoc(doc(coach, "users/asha"), {memberEnd: "x".repeat(40)}));
  await deny("another trainer pauses someone else's client", () => updateDoc(doc(coach2, "users/asha"), {pauses: []}));
  await deny("stranger pauses a client", () => updateDoc(doc(mallory, "users/asha"), {pauses: []}));
  await allow("trainer copies pause dates to the client's summary", () => updateDoc(doc(coach, "public/asha"), {pauses: [{from: "2026-12-01", to: "2026-12-10"}], memberEnd: "2027-01-31"}));
  await deny("trainer changes other fields of the client's summary", () => updateDoc(doc(coach, "public/asha"), {streak: 99}));
  await deny("another trainer edits the client's summary", () => updateDoc(doc(coach2, "public/asha"), {memberEnd: "2027-01-31"}));
  await allow("trainer records a follow-up call", () => setDoc(doc(coach, "trainers/coach/calls/asha_2026-11-23"), {clientId: "asha", clientName: "Asha", week: "2026-11-23", date: "2026-11-24", outcome: "called", why: "No workout for 15 days"}));
  await allow("trainer changes the outcome", () => updateDoc(doc(coach, "trainers/coach/calls/asha_2026-11-23"), {outcome: "back"}));
  await deny("trainer records an unknown outcome", () => setDoc(doc(coach, "trainers/coach/calls/asha_x"), {clientId: "asha", week: "2026-11-23", outcome: "shouted"}));
  await deny("trainer adds extra data to a call", () => setDoc(doc(coach, "trainers/coach/calls/asha_y"), {clientId: "asha", week: "2026-11-23", outcome: "called", weight: 61}));
  await deny("trainer records a call about someone else's client", () => setDoc(doc(coach, "trainers/coach/calls/bob_1"), {clientId: "bob", week: "2026-11-23", outcome: "called"}));
  await deny("someone writes into another trainer's call list", () => setDoc(doc(coach2, "trainers/coach/calls/asha_z"), {clientId: "asha", week: "2026-11-23", outcome: "lost"}));
  await allow("gym owner reads the trainer's follow-up outcomes", () => getDocs(collection(gita, "trainers/coach/calls")));
  await deny("another gym's owner reads the follow-ups", () => getDocs(collection(as("olga"), "trainers/coach/calls")));
  await deny("a client reads the trainer's call list", () => getDocs(collection(asha, "trainers/coach/calls")));
  await deny("gym owner writes a follow-up", () => setDoc(doc(gita, "trainers/coach/calls/asha_w"), {clientId: "asha", week: "2026-11-23", outcome: "lost"}));
  await allow("trainer deletes a follow-up", () => deleteDoc(doc(coach, "trainers/coach/calls/asha_2026-11-23")));

  console.log("Gym web app: members, payments, check-in, front desk");
  const deepa = as("deepa"), dan = as("dan"), newdesk = as("newdesk"), olga2 = as("olga");
  const pay = (by, extra = {}) => ({memberId: "m1", memberName: "Ravi Kumar", kind: "plan", planName: "Monthly", total: 1770, paid: 1770, due: 0, mode: "upi", receipt: "PG/2026-27/0002", n: 2, date: "2026-11-25", by, byName: "x", ...extra});
  await allow("gym owner reads their members", () => getDocs(collection(gita, "gyms/gita/members")));
  await allow("front desk reads the gym's members", () => getDocs(collection(deepa, "gyms/gita/members")));
  await allow("front desk reads the gym record", () => getDoc(doc(deepa, "gyms/gita")));
  await deny("trainer at the gym reads the member list", () => getDocs(collection(coach, "gyms/gita/members")));
  await deny("trainer at the gym reads payments", () => getDocs(collection(coach, "gyms/gita/payments")));
  await deny("a client reads the gym's members", () => getDocs(collection(asha, "gyms/gita/members")));
  await deny("another gym's owner reads the members", () => getDocs(collection(olga2, "gyms/gita/members")));
  await deny("removed front desk reads the members", () => getDocs(collection(dan, "gyms/gita/members")));
  await deny("removed front desk reads the gym record", () => getDoc(doc(dan, "gyms/gita")));
  await allow("front desk adds a member", () => setDoc(doc(deepa, "gyms/gita/members/m2"), {name: "Neha", phone: "9845000002", status: "active", due: 0, uid: null, created: "2026-11-25", by: "deepa"}));
  await deny("front desk links a member to an app account", () => updateDoc(doc(deepa, "gyms/gita/members/m2"), {uid: "asha"}));
  await allow("owner links a member to an app account", () => updateDoc(doc(gita, "gyms/gita/members/m2"), {uid: "asha"}));
  await deny("front desk adds a member with extra data", () => setDoc(doc(deepa, "gyms/gita/members/m3"), {name: "X", status: "active", weight: 80}));
  await deny("front desk adds a member without a name", () => setDoc(doc(deepa, "gyms/gita/members/m4"), {name: "", status: "active"}));
  await deny("front desk deletes a member", () => deleteDoc(doc(deepa, "gyms/gita/members/m1")));
  await allow("front desk records a payment", () => setDoc(doc(deepa, "gyms/gita/payments/p2"), pay("deepa")));
  await deny("front desk records a payment in someone else's name", () => setDoc(doc(deepa, "gyms/gita/payments/p3"), pay("gita")));
  await deny("front desk records a zero payment", () => setDoc(doc(deepa, "gyms/gita/payments/p4"), pay("deepa", {paid: 0})));
  await deny("front desk changes a recorded payment", () => updateDoc(doc(deepa, "gyms/gita/payments/p1"), {paid: 10}));
  await deny("front desk deletes a payment", () => deleteDoc(doc(deepa, "gyms/gita/payments/p1")));
  await allow("owner corrects a payment", () => updateDoc(doc(gita, "gyms/gita/payments/p1"), {ref: "corrected"}));
  await deny("trainer records a payment", () => setDoc(doc(coach, "gyms/gita/payments/p5"), pay("coach")));
  await allow("front desk takes the next receipt number", () => setDoc(doc(deepa, "gyms/gita/counters/receipt-2026-27"), {n: 2}));
  await deny("receipt numbers can't skip or go back", () => setDoc(doc(deepa, "gyms/gita/counters/receipt-2026-27"), {n: 1}));
  await allow("front desk checks a member in", () => setDoc(doc(deepa, "gyms/gita/checkins/m1_2026-11-25"), {memberId: "m1", name: "Ravi Kumar", date: "2026-11-25", time: "07:10", by: "deepa"}));
  await deny("someone outside the gym checks a member in", () => setDoc(doc(bob, "gyms/gita/checkins/m1_2026-11-26"), {memberId: "m1", name: "Ravi", date: "2026-11-26", time: "07:10", by: "bob"}));
  await deny("front desk changes membership plans", () => setDoc(doc(deepa, "gyms/gita/plans/cheap"), {name: "Free", months: 12, price: 1}));
  await allow("owner adds a membership plan", () => setDoc(doc(gita, "gyms/gita/plans/q"), {name: "Quarterly", months: 3, price: 4000}));
  await deny("front desk changes the gym's settings", () => updateDoc(doc(deepa, "gyms/gita"), {gstin: "x"}));
  await allow("front desk account joins with the gym's desk code", () => setDoc(doc(newdesk, "gyms/gita/staff/newdesk"), {name: "New desk", email: "n@x.in", code: "DESK1234", added: "2026-11-25"}));
  await deny("joining with the trainers' gym code instead of the desk code", () => setDoc(doc(dan, "gyms/gita/staff/dan"), {name: "Dan", email: "d@x.in", code: "GYM123", added: "2026-11-25"}));
  await deny("a client makes themselves front desk", () => setDoc(doc(bob, "gyms/gita/staff/bob"), {name: "Bob", email: "b@x.in", code: "DESK1234", added: "2026-11-25"}));
  await deny("front desk adds someone else as staff", () => setDoc(doc(deepa, "gyms/gita/staff/mallory"), {name: "M", email: "m@x.in", code: "DESK1234", added: "2026-11-25"}));
  await deny("front desk lists the gym's staff", () => getDocs(collection(deepa, "gyms/gita/staff")));
  await allow("front desk account links itself to the gym with the desk code", () => updateDoc(doc(newdesk, "users/newdesk"), {gymId: "gita", gymCode: "DESK1234"}));
  await deny("a client turns themselves into front desk", () => updateDoc(doc(bob, "users/bob"), {role: "desk"}));
  await allow("owner removes a front desk's access", () => deleteDoc(doc(gita, "gyms/gita/staff/newdesk")));
  await deny("removed front desk records a payment", () => setDoc(doc(newdesk, "gyms/gita/payments/p6"), pay("newdesk")));

  console.log("Build 4: live workout edits, pain alerts, trainer deletes, form videos");
  await allow("client shares the workout they're doing", () => setDoc(doc(asha, "users/asha/live/now"), {sid: "s51", title: "Day B", active: true, ex: [], cmds: []}));
  await allow("trainer reads their client's live workout", () => getDoc(doc(coach, "users/asha/live/now")));
  await allow("trainer adds an exercise to the live workout", () => updateDoc(doc(coach, "users/asha/live/now"), {cmds: [{id: "c1", op: "add", n: "Goblet squat"}]}));
  await deny("trainer changes anything else in the live workout", () => updateDoc(doc(coach, "users/asha/live/now"), {title: "Hacked"}));
  await deny("another trainer changes the live workout", () => updateDoc(doc(coach2, "users/asha/live/now"), {cmds: []}));
  await deny("a stranger reads the live workout", () => getDoc(doc(bob, "users/asha/live/now")));
  await deny("gym owner reads the live workout", () => getDoc(doc(gita, "users/asha/live/now")));
  await allow("client ends their live workout", () => deleteDoc(doc(asha, "users/asha/live/now")));
  await deny("trainer deletes a workout the client logged", () => deleteDoc(doc(coach, "users/asha/sessions/s9")));
  await deny("another trainer deletes the gym-screen workout", () => deleteDoc(doc(coach2, "users/asha/sessions/gym1")));
  await allow("trainer deletes a workout they logged on the gym screen", () => deleteDoc(doc(coach, "users/asha/sessions/gym1")));
  await allow("client tells their coach something hurts", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", clientName: "Asha", kind: "pain", title: "Knee pain 6/10", text: "Sharp on squats", date: "2026-11-29", read: false}));
  await deny("client sends an alert of an unknown kind", () => addDoc(collection(asha, "trainers/coach/alerts"), {clientId: "asha", kind: "promo", title: "x", read: false}));
  await allow("client watches their coach's form videos", () => getDocs(collection(asha, "trainers/coach/videos")));
  await deny("someone else's client reads the coach's videos", () => getDocs(collection(bob, "trainers/coach/videos")));
  await allow("trainer saves a YouTube form video", () => setDoc(doc(coach, "trainers/coach/videos/back-squat"), {n: "Back squat", url: "https://www.youtube.com/watch?v=abcdefghijk", at: "2026-11-29"}));
  await deny("trainer saves a link to some other website", () => setDoc(doc(coach, "trainers/coach/videos/deadlift"), {n: "Deadlift", url: "https://evil.example.com/x", at: "2026-11-29"}));
  await deny("a client adds a video to their coach's list", () => setDoc(doc(asha, "trainers/coach/videos/x"), {n: "X", url: "https://youtu.be/abcdefghijk", at: "2026-11-29"}));

  console.log("Switching trainer (build 5)");
  const kiran = as("kiran"), coach3 = as("coach3");
  const mv = (over = {}) => ({clientId: "kiran", clientName: "Kiran", from: "coach", to: "coach3", toName: "Meera", toCode: "MEERA333", gymId: "gita", gymName: "Primal Gym", keep: false, status: "pending", created: "2026-11-10", ...over});
  await deny("another gym's owner asks to move the client", () => setDoc(doc(olga, "transfers/kiran"), mv({gymId: "olga"})));
  await deny("gym owner moves a client to a trainer outside the gym", () => setDoc(doc(gita, "transfers/kiran"), mv({to: "coach2"})));
  await deny("gym owner moves a client from a trainer they aren't with", () => setDoc(doc(gita, "transfers/kiran"), mv({from: "coach3", to: "coach"})));
  await deny("a trainer sends a move request", () => setDoc(doc(coach, "transfers/kiran"), mv()));
  await deny("move request with extra fields", () => setDoc(doc(gita, "transfers/kiran"), mv({note: "x"})));
  await allow("gym owner asks to move a client to another trainer at the gym", () => setDoc(doc(gita, "transfers/kiran"), mv()));
  await allow("client reads the move request", () => getDoc(doc(kiran, "transfers/kiran")));
  await deny("a stranger reads the move request", () => getDoc(doc(bob, "transfers/kiran")));
  await allow("gym owner lists their gym's move requests", () => getDocs(query(collection(gita, "transfers"), where("gymId", "==", "gita"))));
  await deny("another owner lists the gym's move requests", () => getDocs(query(collection(olga, "transfers"), where("gymId", "==", "gita"))));
  await deny("client changes where the request moves them", () => updateDoc(doc(kiran, "transfers/kiran"), {to: "coach2"}));
  await allow("client says no to the move", () => updateDoc(doc(kiran, "transfers/kiran"), {status: "declined"}));
  await allow("gym owner sends the request again", () => setDoc(doc(gita, "transfers/kiran"), mv()));
  await allow("gym owner publishes the gym's trainer list", () => setDoc(doc(gita, "gympub/gita"), {name: "Primal Gym", coaches: [{id: "coach", name: "Ravi", code: "ABC123"}, {id: "coach3", name: "Meera", code: "MEERA333"}], coachIds: ["coach", "coach3"]}));
  await deny("a trainer edits the gym's trainer list", () => setDoc(doc(coach, "gympub/gita"), {name: "x", coaches: [], coachIds: []}));
  await allow("a client looks up their gym's trainer list", () => getDoc(doc(kiran, "gympub/gita")));
  await deny("anyone lists every gym", () => getDocs(collection(bob, "gympub")));
  await deny("client switches with a code that belongs to someone else", () => updateDoc(doc(kiran, "users/kiran"), {trainerId: "coach2", trainerCode: "MEERA333"}));
  await allow("client accepts: switches to the new trainer, fresh start", () => updateDoc(doc(kiran, "users/kiran"), {trainerId: "coach3", trainerCode: "MEERA333", trainerName: "Meera", trainerFrom: "2026-11-10"}));
  await allow("client removes the request once done", () => deleteDoc(doc(kiran, "transfers/kiran")));
  await deny("the old trainer reads the client's profile", () => getDoc(doc(coach, "users/kiran")));
  await deny("the old trainer reads the client's workouts", () => getDoc(doc(coach, "users/kiran/sessions/new")));
  await allow("the new trainer reads the client's profile", () => getDoc(doc(coach3, "users/kiran")));
  await allow("the new trainer reads a workout from after the switch", () => getDoc(doc(coach3, "users/kiran/sessions/new")));
  await deny("fresh start: the new trainer reads a workout from before the switch", () => getDoc(doc(coach3, "users/kiran/sessions/old")));
  await allow("fresh start: the new trainer lists workouts from the switch date", () => getDocs(query(collection(coach3, "users/kiran/sessions"), where("date", ">=", "2026-11-10"))));
  await deny("fresh start: the new trainer lists all workouts", () => getDocs(collection(coach3, "users/kiran/sessions")));
  await deny("fresh start: the new trainer lists scans from before the switch", () => getDocs(collection(coach3, "users/kiran/dexa")));
  await allow("fresh start: the new trainer lists scans from the switch date", () => getDocs(query(collection(coach3, "users/kiran/dexa"), where("date", ">=", "2026-11-10"))));
  await allow("client shares their full history later", () => updateDoc(doc(kiran, "users/kiran"), {trainerFrom: null}));
  await allow("after sharing, the new trainer reads older workouts", () => getDoc(doc(coach3, "users/kiran/sessions/old")));
  await allow("client switches themselves to a trainer at their gym, keeping history", () => updateDoc(doc(kiran, "users/kiran"), {trainerId: "coach", trainerCode: "ABC123", trainerName: "Ravi", trainerFrom: null}));
  await deny("gym owner reads a client's profile after a move", () => getDoc(doc(gita, "users/kiran")));

  console.log("Races, race groups, city board, buddies by email (build 5)");
  const race = (over = {}) => ({name: "Bengaluru 10K", kind: "10k", date: "2027-05-16", ym: "2027-05", gm: ["IN|2027-05", "South Asia|2027-05", "Asia|2027-05", "W|2027-05"], city: "Bengaluru", ck: "bengaluru",
    state: "Karnataka", region: "South India", country: "IN", sub: "South Asia", cont: "Asia", venue: null, url: "https://example.com/race", by: "kiran", byName: "Kiran", src: "user", created: "2026-11-29", reports: [], ...over});
  await deny("signed-out visitor reads races", () => getDocs(collection(anon, "races")));
  await allow("member adds a race", () => setDoc(doc(kiran, "races/r1"), race()));
  await deny("member adds a race in someone else's name", () => setDoc(doc(bob, "races/r2"), race({by: "kiran"})));
  await deny("member adds a race pretending it was found online", () => setDoc(doc(kiran, "races/r3"), race({src: "auto"})));
  await deny("race with a link that isn't https", () => setDoc(doc(kiran, "races/r4"), race({url: "javascript:alert(1)"})));
  await deny("race with extra fields", () => setDoc(doc(kiran, "races/r5"), race({promo: "x"})));
  await allow("anyone signed in reads the calendar", () => getDocs(query(collection(bob, "races"), where("gm", "array-contains-any", ["IN|2027-05"]), limit(300))));
  await deny("listing races without a cap (flooding)", () => getDocs(query(collection(bob, "races"), where("gm", "array-contains-any", ["IN|2027-05"]))));
  await deny("listing more than 300 races at once", () => getDocs(query(collection(bob, "races"), limit(1000))));
  await deny("someone else overwrites a listing", () => setDoc(doc(bob, "races/r1"), race({by: "bob", name: "Changed"})));
  await deny("someone else edits a listing", () => updateDoc(doc(bob, "races/r1"), {name: "Changed"}));
  await allow("someone reports a wrong listing", () => updateDoc(doc(bob, "races/r1"), {reports: ["bob"]}));
  await deny("reporting on someone else's behalf", () => updateDoc(doc(asha, "races/r1"), {reports: ["bob", "mallory"]}));
  await deny("someone removes the reports", () => updateDoc(doc(mallory, "races/r1"), {reports: []}));
  await deny("someone else deletes a listing", () => deleteDoc(doc(bob, "races/r1")));
  await allow("member joins a race's group", () => setDoc(doc(kiran, "races/r1/people/kiran"), {name: "Kiran", city: "Bengaluru", country: "IN", goal: 3000, share: true, prep: {s4: 12, km4: 80, min4: 600, long8: 15}, result: null, updated: "2026-11-29"}));
  await deny("member adds someone else to a race's group", () => setDoc(doc(bob, "races/r1/people/asha"), {name: "Asha"}));
  await deny("race group entry with body weight", () => setDoc(doc(bob, "races/r1/people/bob"), {name: "Bob", prep: {s4: 1, weight: 90}}));
  await allow("anyone signed in sees who's doing the race", () => getDocs(query(collection(bob, "races/r1/people"), limit(200))));
  await deny("listing a race group without a cap", () => getDocs(collection(bob, "races/r1/people")));
  await allow("member adds their result", () => updateDoc(doc(kiran, "races/r1/people/kiran"), {result: {secs: 2950, place: 120}}));
  await deny("someone changes another person's result", () => updateDoc(doc(bob, "races/r1/people/kiran"), {result: {secs: 100, place: 1}}));
  await allow("the person who added the race deletes it", () => deleteDoc(doc(kiran, "races/r1")));
  await allow("member joins their city board", () => setDoc(doc(kiran, "cityboard/kiran"), {name: "Kiran", ck: "bengaluru", city: "Bengaluru", country: "IN", week: "2026-11-23", cw: "bengaluru|2026-11-23", weekPoints: 40, weekSessions: 3, streak: 2}));
  await deny("member puts someone else on the city board", () => setDoc(doc(bob, "cityboard/asha"), {name: "Asha", weekPoints: 999}));
  await deny("city board entry with extra fields", () => setDoc(doc(bob, "cityboard/bob"), {name: "Bob", weekPoints: 1, trainerId: "coach"}));
  await allow("anyone signed in reads a city board", () => getDocs(query(collection(bob, "cityboard"), where("cw", "==", "bengaluru|2026-11-23"), limit(200))));
  await deny("listing a city board without a cap", () => getDocs(query(collection(bob, "cityboard"), where("cw", "==", "bengaluru|2026-11-23"))));
  const sha = e => require("crypto").createHash("sha256").update(e).digest("hex");
  const kiranE = env.authenticatedContext("kiran", {email: "Kiran@Example.com"}).firestore();
  await allow("member lets friends find them by their own email", () => setDoc(doc(kiranE, "emaillookup/" + sha("kiran@example.com")), {uid: "kiran", name: "Kiran", code: "KIRAN777"}));
  await deny("member claims someone else's email", () => setDoc(doc(kiranE, "emaillookup/" + sha("asha@example.com")), {uid: "kiran", name: "Kiran", code: "KIRAN777"}));
  await allow("a friend looks up one email", () => getDoc(doc(bob, "emaillookup/" + sha("kiran@example.com"))));
  await deny("anyone lists every email", () => getDocs(collection(bob, "emaillookup")));
  await deny("someone else removes the email entry", () => deleteDoc(doc(bob, "emaillookup/" + sha("kiran@example.com"))));
  await allow("member switches email finding off", () => deleteDoc(doc(kiranE, "emaillookup/" + sha("kiran@example.com"))));

  console.log("Deleting an account");
  await deny("stranger deletes a client's account", () => deleteDoc(doc(bob, "users/asha")));
  await deny("trainer deletes their client's account", () => deleteDoc(doc(coach, "users/asha")));
  await allow("client deletes their own alert", () => deleteDoc(doc(asha, "trainers/coach/alerts/a1")));
  await allow("client deletes their own workouts", () => deleteDoc(doc(asha, "users/asha/sessions/s1")));
  await allow("client deletes their own public summary", () => deleteDoc(doc(asha, "public/asha")));
  await allow("client deletes their own buddy code", () => deleteDoc(doc(asha, "buddycodes/ASHA77")));
  await allow("client deletes their own account", () => deleteDoc(doc(asha, "users/asha")));

  await env.cleanup();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed){ console.log(`::error title=Database rules tests::${failed} rule check(s) failed — see the log above`); process.exit(1); }
  process.exit(0);
})().catch(e => { console.log("::error title=Database rules tests::" + (e && e.message || e)); process.exit(1); });

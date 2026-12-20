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
    await setDoc(doc(db, "users/asha/reports/shared"), {type: "blood", shared: true, sharedTo: "coach", date: "2026-11-01"});
    await setDoc(doc(db, "users/asha/reports/oldflag"), {type: "blood", shared: true, date: "2026-10-01"});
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
    await setDoc(doc(db, "users/kiran/reports/oldrep"), {type: "blood", date: "2026-11-01", shared: true, sharedTo: "coach"});
    await setDoc(doc(db, "users/kiran/sessions/new"), {date: "2026-11-12", title: "After the move"});
    await setDoc(doc(db, "users/kiran/dexa/d1"), {date: "2026-10-01"});
    // build 8: a class with 1 space, an approved and an unapproved workout, a call outcome, enquiries
    await setDoc(doc(db, "classes/k5"), {trainerId: "coach", title: "Small group", days: [1], cap: 1, members: null});
    await setDoc(doc(db, "users/ravi2/sessions/apx"), {date: "2026-12-01", title: "Day A", approved: {by: "coach", at: "2026-12-01"}});
    await setDoc(doc(db, "users/ravi2/sessions/nap"), {date: "2026-12-02", title: "Day B"});
    await setDoc(doc(db, "trainers/coach/calls/ravi2_2026-11-30"), {clientId: "ravi2", outcome: "back", week: "2026-11-30"});
    await setDoc(doc(db, "gyms/gita/leads/l7"), {name: "Joined lead", status: "won", tid: "coach"});
    await setDoc(doc(db, "gyms/gita/leads/l8"), {name: "Open lead", status: "new", tid: "coach"});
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
  await allow("trainer reads a health report shared with them", () => getDoc(doc(coach, "users/asha/reports/shared")));
  await allow("trainer lists the reports shared with them", () => getDocs(query(collection(coach, "users/asha/reports"), where("sharedTo", "==", "coach"))));
  await deny("trainer reads a report only marked shared, without their name on it", () => getDoc(doc(coach, "users/asha/reports/oldflag")));
  await deny("trainer lists every shared report", () => getDocs(query(collection(coach, "users/asha/reports"), where("shared", "==", true))));
  await deny("client shares a report with someone who isn't their trainer", () => setDoc(doc(asha, "users/asha/reports/x9"), {type: "blood", shared: true, sharedTo: "mallory"}));
  await allow("client shares a report with their trainer", () => setDoc(doc(asha, "users/asha/reports/x9"), {type: "blood", shared: true, sharedTo: "coach", date: "2026-11-02"}));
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
  await deny("trainer change: the new trainer reads a report shared with the old trainer (before any tidy-up)", () => getDoc(doc(coach3, "users/kiran/reports/oldrep")));
  await deny("trainer change: the old trainer reads the report they were shared", () => getDoc(doc(coach, "users/kiran/reports/oldrep")));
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

  console.log("Gym points, rewards, seasons, Hall of Fame (build 6)");
  const pe = (over = {}) => ({uid: "ravi2", mid: "m1", name: "Ravi K.", pts: 10, kind: "checkin", why: "Check-in", date: "2026-11-30", by: "deepa", byName: "Deepa", ...over});
  await allow("front desk records check-in points", () => setDoc(doc(deepa, "gyms/gita/points/ci_m1_2026-11-30"), pe()));
  await deny("front desk records a check-in worth 100 points", () => setDoc(doc(deepa, "gyms/gita/points/ci_m1_x"), pe({pts: 100})));
  await deny("front desk records a second check-in for the same day under another id", () => setDoc(doc(deepa, "gyms/gita/points/ci_m1_2026-11-30b"), pe()));
  await deny("check-in points under someone else's id", () => setDoc(doc(deepa, "gyms/gita/points/ci_m2_2026-11-30"), pe()));
  await deny("front desk gives a free award", () => setDoc(doc(deepa, "gyms/gita/points/aw1"), pe({kind: "award", pts: 500})));
  await deny("front desk records points in someone else's name", () => setDoc(doc(deepa, "gyms/gita/points/ci_m1_y"), pe({by: "gita"})));
  await allow("front desk redeems a reward", () => setDoc(doc(deepa, "gyms/gita/points/rd1"), pe({kind: "redeem", pts: -300, reward: "Protein shake", value: 150})));
  await deny("a 'redemption' that adds points", () => setDoc(doc(deepa, "gyms/gita/points/rd2"), pe({kind: "redeem", pts: 300})));
  await deny("front desk changes a points entry", () => updateDoc(doc(deepa, "gyms/gita/points/ci_m1_2026-11-30"), {pts: 50}));
  await deny("removed front desk records points", () => setDoc(doc(dan, "gyms/gita/points/ci_m1_z"), pe({by: "dan"})));
  await allow("gym owner gives a season prize", () => setDoc(doc(gita, "gyms/gita/points/aw2"), pe({kind: "award", pts: 500, by: "gita"})));
  await allow("trainer at the gym: points for their athlete's approved workout", () => setDoc(doc(coach, "gyms/gita/points/w_r1"), pe({kind: "workout", mid: null, by: "coach"})));
  await deny("trainer gives points to someone who isn't their athlete", () => setDoc(doc(coach, "gyms/gita/points/w_x"), pe({kind: "workout", uid: "bob", mid: null, by: "coach"})));
  await deny("trainer gives check-in points", () => setDoc(doc(coach, "gyms/gita/points/ci_x"), pe({kind: "checkin", by: "coach"})));
  await deny("trainer from another gym gives points", () => setDoc(doc(coach2, "gyms/gita/points/w_y"), pe({kind: "workout", by: "coach2"})));
  await allow("member reads their own points", () => getDocs(query(collection(ravi2, "gyms/gita/points"), where("uid", "==", "ravi2"))));
  await deny("member reads everyone's points", () => getDocs(collection(ravi2, "gyms/gita/points")));
  await deny("member gives themselves points", () => setDoc(doc(ravi2, "gyms/gita/points/me"), pe({by: "ravi2"})));
  await allow("front desk reads the points ledger", () => getDocs(collection(deepa, "gyms/gita/points")));
  await allow("gym owner deletes a wrong entry", () => deleteDoc(doc(gita, "gyms/gita/points/aw2")));
  await deny("front desk deletes an entry", () => deleteDoc(doc(deepa, "gyms/gita/points/rd1")));
  await allow("gym owner adds a reward", () => setDoc(doc(gita, "gyms/gita/rewards/shake"), {name: "Protein shake", pts: 300, value: 150, active: true}));
  await deny("front desk adds a reward", () => setDoc(doc(deepa, "gyms/gita/rewards/x"), {name: "Free month", pts: 1, active: true}));
  await allow("front desk sees the rewards", () => getDocs(collection(deepa, "gyms/gita/rewards")));
  await deny("a member reads the gym's reward costs", () => getDocs(collection(ravi2, "gyms/gita/rewards")));
  await allow("gym owner publishes rewards, points and seasons", () => setDoc(doc(gita, "gympub/gita"), {name: "Primal Gym", coaches: [], coachIds: [], rewards: [{id: "shake", name: "Protein shake", pts: 300}], visitPts: 10, refPts: 200,
    seasons: [{id: "s1", name: "Monsoon", from: "2026-11-23", to: "2027-01-03", target: 18}], board: {sid: "s1", at: "2026-11-30", rows: [{n: "Ravi K.", p: 40}]}}));
  await deny("gym owner adds an unknown field to the gym's public page", () => updateDoc(doc(gita, "gympub/gita"), {phones: ["9845000001"]}));
  await deny("front desk changes the gym's public page", () => updateDoc(doc(deepa, "gympub/gita"), {board: {}}));
  await allow("gym owner links a member to their app account", () => setDoc(doc(gita, "memberlinks/ravi2"), {gid: "gita", mid: "m1", gymName: "Primal Gym"}));
  await deny("another gym's owner takes over the link", () => setDoc(doc(olga, "memberlinks/ravi2"), {gid: "olga", mid: "x", gymName: "Other"}));
  await allow("member reads their gym link", () => getDoc(doc(ravi2, "memberlinks/ravi2")));
  await deny("someone else reads a member's gym link", () => getDoc(doc(bob, "memberlinks/ravi2")));
  await allow("front desk records who referred a new member", () => setDoc(doc(deepa, "gyms/gita/members/m9"), {name: "New friend", status: "active", due: 0, uid: null, refBy: "m1", refName: "Ravi Kumar"}));
  await allow("referral bonus for the member named as referrer", () => setDoc(doc(deepa, "gyms/gita/points/rf_m9"), pe({kind: "referral", pts: 200, friend: "m9"})));
  await deny("referral bonus for someone who didn't refer the friend", () => setDoc(doc(deepa, "gyms/gita/points/rf_m9x"), pe({kind: "referral", pts: 200, mid: "m2", friend: "m9"})));
  await deny("a second referral bonus for the same friend", () => setDoc(doc(deepa, "gyms/gita/points/rf_m9"), pe({kind: "referral", pts: 200, friend: "m9"})));
  const rec = {squat_Open: {n: "Ravi K.", v: 180, date: "2026-11-30", by: "coach", byName: "Ravi"}};
  await allow("trainer at the gym confirms a Hall of Fame record", () => setDoc(doc(coach, "fame/gita"), {records: rec, updated: "2026-11-30"}));
  await deny("trainer from another gym writes the Hall of Fame", () => setDoc(doc(coach2, "fame/gita"), {records: {}, updated: "2026-11-30"}));
  await deny("a member writes the Hall of Fame", () => setDoc(doc(ravi2, "fame/gita"), {records: rec, updated: "2026-11-30"}));
  await deny("front desk writes the Hall of Fame", () => setDoc(doc(deepa, "fame/gita"), {records: rec, updated: "2026-11-30"}));
  await allow("anyone signed in looks at the gym's Hall of Fame", () => getDoc(doc(bob, "fame/gita")));

  console.log("Front office (build 7)");
  const lead = (o = {}) => ({name: "Walk-in Priya", phone: "9845000123", source: "walkin", note: "evening batch", status: "new", next: "2026-12-02", trial: null, log: [{d: "2026-12-01", t: "Came in"}], created: "2026-12-01", by: "deepa", wonMid: null, ...o});
  await allow("front desk records an enquiry", () => setDoc(doc(deepa, "gyms/gita/leads/l1"), lead()));
  await deny("enquiry with an unknown status", () => setDoc(doc(deepa, "gyms/gita/leads/l2"), lead({status: "vip"})));
  await deny("enquiry with extra fields", () => setDoc(doc(deepa, "gyms/gita/leads/l3"), lead({aadhaar: "1234"})));
  await allow("front desk marks an enquiry as joined", () => updateDoc(doc(deepa, "gyms/gita/leads/l1"), {status: "won", wonMid: "m9"}));
  await deny("a trainer reads the gym's enquiries", () => getDocs(collection(coach, "gyms/gita/leads")));
  await deny("a member reads the gym's enquiries", () => getDocs(collection(ravi2, "gyms/gita/leads")));
  await deny("removed front desk adds an enquiry", () => setDoc(doc(dan, "gyms/gita/leads/l4"), lead({by: "dan"})));
  await deny("front desk deletes an enquiry", () => deleteDoc(doc(deepa, "gyms/gita/leads/l1")));
  await allow("gym owner deletes an enquiry", () => deleteDoc(doc(gita, "gyms/gita/leads/l1")));
  await allow("front desk marks reminders sent", () => setDoc(doc(deepa, "gyms/gita/remind/2026-12-01"), {sent: {renew_m1_2026_12_05: true}}));
  await deny("a member reads the reminder list", () => getDoc(doc(ravi2, "gyms/gita/remind/2026-12-01")));
  await allow("front desk adds a card number, birthday and freeze", () => updateDoc(doc(deepa, "gyms/gita/members/m1"), {card: "0012345678", dob: "1990-12-01", freezes: [{from: "2026-12-01", to: "2026-12-14", days: 14, why: "travel"}], end: "2027-01-15"}));
  await allow("check-in by QR code", () => setDoc(doc(deepa, "gyms/gita/checkins/m1_2026-12-01"), {memberId: "m1", name: "Ravi Kumar", date: "2026-12-01", time: "07:02", by: "deepa", how: "qr"}));
  await allow("payment with an upgrade credit", () => setDoc(doc(deepa, "gyms/gita/payments/p9"), {memberId: "m1", memberName: "Ravi Kumar", kind: "plan", total: 3000, paid: 3000, due: 0, credit: 770, mode: "upi", receipt: "PG/2026-27/0099", date: "2026-12-01", by: "deepa"}));

  console.log("Class booking, quests, trainer points (build 8)");
  await allow("athlete books a class", () => setDoc(doc(ravi2, "classes/k5/book/2026-12-07"), {going: ["ravi2"], wait: [], names: {ravi2: "Ravi"}}));
  await deny("athlete books a full class", () => updateDoc(doc(kiran, "classes/k5/book/2026-12-07"), {going: ["ravi2", "kiran"], names: {ravi2: "Ravi", kiran: "Kiran"}}));
  await allow("athlete joins the waitlist", () => updateDoc(doc(kiran, "classes/k5/book/2026-12-07"), {wait: ["kiran"], names: {ravi2: "Ravi", kiran: "Kiran"}}));
  await deny("athlete removes someone else's booking", () => updateDoc(doc(kiran, "classes/k5/book/2026-12-07"), {going: [], wait: ["kiran"]}));
  await deny("someone who isn't the trainer's athlete books", () => setDoc(doc(bob, "classes/k5/book/2026-12-14"), {going: ["bob"], wait: [], names: {bob: "Bob"}}));
  await allow("trainer records no-shows", () => updateDoc(doc(coach, "classes/k5/book/2026-12-07"), {noshow: ["ravi2"]}));
  await allow("athlete cancels their booking", () => updateDoc(doc(ravi2, "classes/k5/book/2026-12-07"), {going: [], names: {kiran: "Kiran"}}));
  await deny("a stranger reads a class's bookings", () => getDoc(doc(bob, "classes/k5/book/2026-12-07")));
  await allow("trainer sets a weekly quest", () => setDoc(doc(coach, "trainers/coach/quests/default"), {goals: [{k: "workouts", n: 3}], note: "", updated: "2026-12-01"}));
  await allow("athlete reads their trainer's quest", () => getDoc(doc(ravi2, "trainers/coach/quests/default")));
  await deny("someone else's athlete reads the quest", () => getDoc(doc(bob, "trainers/coach/quests/default")));
  await deny("athlete changes the quest", () => setDoc(doc(ravi2, "trainers/coach/quests/default"), {goals: [], note: "", updated: "x"}));
  // Session packs (build 11)
  const pk = (o = {}) => ({clientId: "ravi2", clientName: "Ravi K.", n: 12, price: 6000, days: 45, start: "2026-12-07", end: "2027-01-20", nsCounts: true, lcCounts: false, log: [], status: "open", upi: "coach@okhdfcbank", upiName: "Coach", created: "2026-12-07", updated: "2026-12-07", ...o});
  await allow("trainer starts a session pack for their athlete", () => setDoc(doc(coach, "trainers/coach/packs/p1"), pk()));
  await allow("trainer marks a session attended", () => updateDoc(doc(coach, "trainers/coach/packs/p1"), {log: [{d: "2026-12-08", st: "att"}], updated: "2026-12-08"}));
  await allow("athlete reads their own pack", () => getDoc(doc(ravi2, "trainers/coach/packs/p1")));
  await allow("athlete lists their own packs", () => getDocs(query(collection(ravi2, "trainers/coach/packs"), where("clientId", "==", "ravi2"))));
  await deny("athlete lists every pack of the trainer", () => getDocs(collection(ravi2, "trainers/coach/packs")));
  await deny("another athlete reads the pack", () => getDoc(doc(asha, "trainers/coach/packs/p1")));
  await deny("athlete changes their own pack (adds sessions)", () => updateDoc(doc(ravi2, "trainers/coach/packs/p1"), {n: 50}));
  await deny("trainer makes a pack for someone who isn't their athlete", () => setDoc(doc(coach, "trainers/coach/packs/p2"), pk({clientId: "bob"})));
  await deny("trainer moves a pack to another athlete", () => updateDoc(doc(coach, "trainers/coach/packs/p1"), {clientId: "asha"}));
  await deny("pack with a silly number of sessions", () => setDoc(doc(coach, "trainers/coach/packs/p3"), pk({n: 5000})));
  await deny("pack with extra data in it", () => setDoc(doc(coach, "trainers/coach/packs/p4"), pk({weight: 70})));
  await deny("pack with an unknown status", () => setDoc(doc(coach, "trainers/coach/packs/p5"), pk({status: "paid-in-full"})));
  await deny("another trainer writes into the pack", () => updateDoc(doc(coach2, "trainers/coach/packs/p1"), {log: []}));
  await deny("gym owner reads a trainer's pack", () => getDoc(doc(gita, "trainers/coach/packs/p1")));
  await allow("trainer closes the pack", () => updateDoc(doc(coach, "trainers/coach/packs/p1"), {status: "closed"}));
  await allow("trainer deletes a pack", () => deleteDoc(doc(coach, "trainers/coach/packs/p1")));
  // Invite to the app (build 14): gym team invites a member for one of the gym's trainers
  const INV = {gid: "gita", mid: "m1", name: "Ravi Kumar", at: "2026-12-20", by: "deepa", joined: null};
  await allow("front desk invites a member for the gym's trainer", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m1"), INV));
  await allow("front desk marks the member invited", () => updateDoc(doc(deepa, "gyms/gita/members/m1"), {invited: {tid: "coach", at: "2026-12-20"}}));
  await deny("member record with a malformed invited field", () => updateDoc(doc(deepa, "gyms/gita/members/m1"), {invited: {tid: "coach", at: "2026-12-20", x: 1}}));
  await deny("front desk invites for a trainer outside the gym", () => setDoc(doc(deepa, "trainers/coach2/invites/gita_m1"), INV));
  await deny("invite whose id doesn't match the gym and member", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m9"), INV));
  await deny("invite already marked joined by the desk", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m3"), {...INV, mid: "m3", joined: "bob"}));
  await deny("invite written in someone else's name", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m3"), {...INV, mid: "m3", by: "gita"}));
  await deny("another gym's owner invites for this gym", () => setDoc(doc(olga, "trainers/coach/invites/olga_m1"), {...INV, gid: "olga", by: "olga"}));
  await deny("a client invites themselves", () => setDoc(doc(bob, "trainers/coach/invites/gita_m4"), {...INV, mid: "m4", by: "bob"}));
  await allow("trainer lists who is invited and not joined yet", () => getDocs(query(collection(coach, "trainers/coach/invites"), where("joined", "==", null), limit(100))));
  await allow("gym owner reads an invite", () => getDoc(doc(gita, "trainers/coach/invites/gita_m1")));
  await deny("another trainer reads the invites", () => getDocs(collection(coach2, "trainers/coach/invites")));
  await deny("a client reads the invites", () => getDoc(doc(bob, "trainers/coach/invites/gita_m1")));
  await deny("a member not connected to the trainer claims the invite", () => updateDoc(doc(bob, "trainers/coach/invites/gita_m1"), {joined: "bob", joinedAt: "2026-12-20"}));
  await deny("the trainer's athlete claims it for someone else", () => updateDoc(doc(ravi2, "trainers/coach/invites/gita_m1"), {joined: "bob", joinedAt: "2026-12-20"}));
  await deny("the athlete changes the name while claiming", () => updateDoc(doc(ravi2, "trainers/coach/invites/gita_m1"), {joined: "ravi2", name: "x"}));
  await allow("the trainer's new athlete marks the invite joined", () => updateDoc(doc(ravi2, "trainers/coach/invites/gita_m1"), {joined: "ravi2", joinedAt: "2026-12-20"}));
  await deny("a joined invite can't be claimed again", () => updateDoc(doc(ravi2, "trainers/coach/invites/gita_m1"), {joined: "ravi2", joinedAt: "2026-12-21"}));
  await deny("the desk resets who joined", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m1"), INV));
  await allow("the desk invites again (keeps who joined)", () => setDoc(doc(deepa, "trainers/coach/invites/gita_m1"), {gid: "gita", mid: "m1", name: "Ravi Kumar", at: "2026-12-21", by: "deepa"}, {merge: true}));
  await allow("the trainer removes an invite from their list", () => deleteDoc(doc(coach, "trainers/coach/invites/gita_m1")));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "gyms/gita/members/m1"), {invited: null}));
  // Trainer's own program templates
  await allow("trainer saves a program template", () => setDoc(doc(coach, "trainers/coach/templates/t1"), {name: "Beginner 3-day", program: {days: []}, created: "2026-12-07", updated: "2026-12-07"}));
  await allow("trainer reads their templates", () => getDocs(collection(coach, "trainers/coach/templates")));
  await deny("athlete reads the trainer's templates", () => getDoc(doc(ravi2, "trainers/coach/templates/t1")));
  await deny("another trainer copies the templates", () => getDocs(collection(coach2, "trainers/coach/templates")));
  await deny("template without a name", () => setDoc(doc(coach, "trainers/coach/templates/t2"), {name: "", program: {days: []}}));
  await allow("trainer deletes a template", () => deleteDoc(doc(coach, "trainers/coach/templates/t1")));
  const tp = (o = {}) => ({tid: "coach", tname: "Ravi", kind: "approve", pts: 2, why: "Day A", uid: "ravi2", aname: "Ravi K.", sid: "apx", date: "2026-12-01", by: "coach", ...o});
  await allow("trainer earns points for a workout they approved", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-01"), tp()));
  await deny("trainer gives themselves more points than the rule", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-03"), tp({pts: 50, date: "2026-12-03"})));
  await deny("points for a workout the trainer didn't approve", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-02"), tp({sid: "nap", date: "2026-12-02"})));
  await deny("points for someone who isn't their athlete", () => setDoc(doc(coach, "gyms/gita/tpoints/r90_bob"), tp({kind: "r90", pts: 50, uid: "bob", sid: null})));
  await allow("trainer earns the 90-day keeper points", () => setDoc(doc(coach, "gyms/gita/tpoints/r90_ravi2"), tp({kind: "r90", pts: 50, sid: null})));
  await deny("90-day points twice under another id", () => setDoc(doc(coach, "gyms/gita/tpoints/r90_ravi2_again"), tp({kind: "r90", pts: 50, sid: null})));
  await allow("trainer earns follow-up and back-training points", () => setDoc(doc(coach, "gyms/gita/tpoints/bk_ravi2_2026-11-30"), tp({kind: "back", pts: 25, sid: "ravi2_2026-11-30"})));
  await deny("follow-up points without a recorded call", () => setDoc(doc(coach, "gyms/gita/tpoints/fu_ravi2_2026-11-23"), tp({kind: "followup", pts: 5, sid: "ravi2_2026-11-23"})));
  await deny("class points without a roll call", () => setDoc(doc(coach, "gyms/gita/tpoints/cl_c_k1_2026-12-01_ravi2"), tp({kind: "class", sid: "c_k1_2026-12-01_ravi2"})));
  await allow("class points after the roll call", async () => { await setDoc(doc(coach, "trainers/coach/attendance/c_k1_2026-12-01_ravi2"), {clientId: "ravi2", date: "2026-12-01", kind: "class", classId: "k1"}); return setDoc(doc(coach, "gyms/gita/tpoints/cl_c_k1_2026-12-01_ravi2"), tp({kind: "class", sid: "c_k1_2026-12-01_ravi2"})); });
  await deny("a trainer from another gym earns points here", () => setDoc(doc(coach2, "gyms/gita/tpoints/x"), tp({tid: "coach2", by: "coach2"})));
  await deny("trainer writes points for another trainer", () => setDoc(doc(coach, "gyms/gita/tpoints/y"), tp({tid: "coach3"})));
  await deny("an athlete writes trainer points", () => setDoc(doc(ravi2, "gyms/gita/tpoints/z"), tp({by: "ravi2"})));
  await allow("front desk gives the enquiry bonus for a lead that joined", () => setDoc(doc(deepa, "gyms/gita/tpoints/ld_l7"), {tid: "coach", tname: "Ravi", kind: "lead", pts: 100, why: "joined", sid: "l7", date: "2026-12-01", by: "deepa"}));
  await deny("enquiry bonus for a lead that hasn't joined", () => setDoc(doc(deepa, "gyms/gita/tpoints/ld_l8"), {tid: "coach", tname: "Ravi", kind: "lead", pts: 100, why: "x", sid: "l8", date: "2026-12-01", by: "deepa"}));
  await deny("front desk gives a trainer a bonus", () => setDoc(doc(deepa, "gyms/gita/tpoints/aw"), {tid: "coach", kind: "award", pts: 500, date: "2026-12-01", by: "deepa"}));
  await allow("gym owner gives a trainer a bonus", () => setDoc(doc(gita, "gyms/gita/tpoints/aw"), {tid: "coach", kind: "award", pts: 500, why: "Trainer of the season", date: "2026-12-01", by: "gita"}));
  await allow("front desk redeems a trainer reward", () => setDoc(doc(deepa, "gyms/gita/tpoints/rd"), {tid: "coach", kind: "redeem", pts: -300, reward: "Gym hoodie", date: "2026-12-01", by: "deepa"}));
  await allow("trainer reads their own points", () => getDocs(query(collection(coach, "gyms/gita/tpoints"), where("tid", "==", "coach"))));
  await deny("trainer reads every trainer's points", () => getDocs(collection(coach, "gyms/gita/tpoints")));
  await allow("gym owner reads all trainer points", () => getDocs(collection(gita, "gyms/gita/tpoints")));
  await allow("gym owner removes a wrong entry", () => deleteDoc(doc(gita, "gyms/gita/tpoints/aw")));
  await allow("gym owner adds a reward for trainers", () => setDoc(doc(gita, "gyms/gita/rewards/hoodie"), {name: "Gym hoodie", pts: 300, value: 1200, active: true, for: "trainer"}));
  await deny("reward for an unknown audience", () => setDoc(doc(gita, "gyms/gita/rewards/x"), {name: "X", pts: 1, active: true, for: "everyone"}));

  console.log("Custom points, ranks and badges (build 13)");
  await allow("gym owner saves its own points, ranks and badges", () => updateDoc(doc(gita, "gyms/gita"), {game: {xp: {workout: 150}, tp: {approve: 5}, badges: {w10: {n: 15}}}}));
  await allow("gym owner publishes them for its athletes and trainers", () => updateDoc(doc(gita, "gympub/gita"), {game: {xp: {workout: 150}, ranks: [0, 1000, 3000, 8000, 20000], tp: {approve: 5}, tpCap: 80, badges: {w10: {n: 15, name: "Ten"}}}}));
  await deny("unknown setting on the gym's public page", () => updateDoc(doc(gita, "gympub/gita"), {game: {cash: 1}}));
  await deny("a trainer changes the gym's points", () => updateDoc(doc(coach, "gympub/gita"), {game: {tp: {approve: 500}}}));
  await allow("trainer earns the gym's own value for an approved workout", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-05"), tp({pts: 5, date: "2026-12-05"})));
  await deny("trainer earns the app's old value once the gym changed it", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-06"), tp({pts: 2, date: "2026-12-06"})));
  await allow("an unchanged kind keeps the app's value", () => setDoc(doc(coach, "gyms/gita/tpoints/r180_ravi2"), tp({kind: "r180", pts: 100, sid: null})));
  await allow("gym owner switches a kind off", () => updateDoc(doc(gita, "gympub/gita"), {game: {tp: {approve: 0}}}));
  await deny("no points for a kind the gym switched off", () => setDoc(doc(coach, "gyms/gita/tpoints/ap_ravi2_2026-12-07"), tp({pts: 0, date: "2026-12-07"})));
  await allow("trainer saves badge settings for their athletes", () => setDoc(doc(coach, "trainers/coach/game/settings"), {badges: {w10: {n: 12}, km5: {off: true}}, updated: "2026-12-16"}));
  await allow("their athlete reads them", () => getDoc(doc(ravi2, "trainers/coach/game/settings")));
  await deny("someone else's athlete reads them", () => getDoc(doc(bob, "trainers/coach/game/settings")));
  await deny("an athlete changes their trainer's badges", () => setDoc(doc(ravi2, "trainers/coach/game/settings"), {badges: {}, updated: "2026-12-16"}));
  await deny("trainer badge settings under another name", () => setDoc(doc(coach, "trainers/coach/game/other"), {badges: {}, updated: "2026-12-16"}));
  await deny("trainer adds points settings (only the gym may)", () => setDoc(doc(coach, "trainers/coach/game/settings"), {badges: {}, tp: {approve: 50}, updated: "2026-12-16"}));

  /* "Change 42 to 43" (security video, 9 Dec 2026): a signed-in stranger who knows or guesses a record's id opens it
     directly. Logged in is not enough: every private record must check that it belongs to them. */
  console.log("Opening someone else's record by its id");
  const ids = {
    "users/asha/sessions/idor1": {id: "idor1", date: "2026-12-01", title: "Day A", exercises: []},
    "users/asha/body/idor2": {id: "idor2", date: "2026-12-01", weight: 70},
    "users/asha/reports/idor3": {type: "blood", date: "2026-12-01"},
    "users/asha/live/now": {title: "Day A", exercises: []},
    "gyms/gita/members/idor4": {name: "Member", phone: "9999999999", status: "active"},
    "gyms/gita/payments/idor5": {memberId: "idor4", paid: 1000, date: "2026-12-01"},
    "gyms/gita/leads/idor6": {name: "Lead", phone: "8888888888", status: "new"},
    "gyms/gita/checkins/idor4_2026-12-01": {memberId: "idor4", date: "2026-12-01"},
    "gyms/gita/points/idor7": {uid: "asha", pts: 10, kind: "award", date: "2026-12-01"},
    "trainers/coach/packs/idor8": {clientId: "ravi2", n: 10, price: 5000, days: 30, log: []},
    "trainers/coach/notes/idor9": {clientId: "asha", text: "private"},
    "trainers/coach/calls/idor10": {clientId: "asha", outcome: "msg"},
    "trainers/coach/alerts/idor11": {clientId: "asha", title: "Pain", kind: "pain"},
    "trainers/coach/templates/idor12": {name: "Plan", program: {days: []}},
    "trainers/coach/attendance/idor13": {clientId: "asha", date: "2026-12-01", kind: "workout"},
    "transfers/asha": {clientId: "asha", gymId: "gita", status: "open"}
  };
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(); for (const [p, d] of Object.entries(ids)) await setDoc(doc(db, p), d); });
  for (const p of Object.keys(ids)) await deny(`a signed-in stranger opens ${p} by its id`, () => getDoc(doc(mallory, p)));
  for (const p of Object.keys(ids)) await deny(`a stranger changes ${p} by its id`, () => updateDoc(doc(mallory, p), {x: 1}));
  await deny("a stranger opens another person's account by its id", () => getDoc(doc(mallory, "users/asha")));
  await deny("a stranger lists another person's workouts", () => getDocs(collection(mallory, "users/asha/sessions")));
  await deny("someone not signed in opens a workout by its id", () => getDoc(doc(anon, "users/asha/sessions/idor1")));

  console.log("Error reports (build 12)");
  {
    const { serverTimestamp } = require("firebase/firestore");
    const er = (x = {}) => ({at: serverTimestamp(), build: 80, where: "today", kind: "error", msg: "TypeError: x is undefined", stack: "at render (index.html:1:1)", client: "Android app", ...x});
    await allow("signed-in person sends an error report", () => addDoc(collection(asha, "errors"), er()));
    await deny("signed-out visitor sends an error report", () => addDoc(collection(env.unauthenticatedContext().firestore(), "errors"), er()));
    await deny("error report with a made-up time", () => addDoc(collection(asha, "errors"), er({at: "2020-01-01"})));
    await deny("error report with extra fields (e.g. an email)", () => addDoc(collection(asha, "errors"), er({email: "a@b.in"})));
    await deny("error report with a very long message", () => addDoc(collection(asha, "errors"), er({msg: "x".repeat(301)})));
    await deny("error report of an unknown kind", () => addDoc(collection(asha, "errors"), er({kind: "note"})));
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "errors/e1"), {at: new Date(), kind: "error", msg: "old"}); });
    await deny("anyone reads error reports in the app", () => getDoc(doc(asha, "errors/e1")));
    await deny("anyone lists error reports in the app", () => getDocs(query(collection(coach, "errors"), limit(5))));
    await deny("anyone changes an error report", () => updateDoc(doc(asha, "errors/e1"), {msg: "changed"}));
    await deny("anyone deletes an error report", () => deleteDoc(doc(gita, "errors/e1")));
  }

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

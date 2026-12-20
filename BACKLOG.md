# Backlog

Requested features, not yet built.

> Process: when Manas next asks for changes or additions, go through every item below and ask whether it should go into the next build. Release a new build once 4–5 items are agreed.

## Build 14 (Manas, 20 Dec 2026: "Split it in two and start build 14" — GO given 20 Dec 2026)

**Status: released 20 Dec 2026 as build-90** (rules published and checked). All four items done; rules change for invites (`trainers/{tid}/invites`, member `invited`); privacy policy 1.12 (no new consent).

Requests: 18 Dec 2026 "Add I also coach and progress over years to next build"; 19 Dec 2026 "add new template to build 14"; 20 Dec 2026 "Yes, add it to build 14" (connect a trainer later), "Yes, add invite to the app to build 14", "I also want to make it easier for a coach to build a program" (all four builder changes + wide layout). Split in two on 20 Dec 2026: build 14 = the four items below, build 15 = I also coach + Progress over years.

1. **New template without an athlete** — a "New template" button on the trainer's Programs screen opens the program builder with no athlete (from scratch or from a ready-made program) and saves straight to "My templates" (`trainers/{tid}/templates`); edit and delete templates there too. Today the builder only opens from an athlete, so a trainer can't prepare programs before anyone joins. No rules change (templates rules already allow the trainer to write their own).
2. **Connect a trainer later, made clear** — an athlete on the questionnaire (starter) plan reported they "can't add a coach". Tested 20 Dec 2026: Today → "Working with a trainer?" → Add code → Settings → Account → Connect works and the trainer sees them, so no bug found; the problem is that it is hard to find and nothing seems to change afterwards. Build: (a) a "Connect your trainer" step in the Getting started list (`gsItems`) that opens a code box directly (not the long Settings sheet); (b) after connecting, a clear message on Today until the trainer sends a program: "You're connected to <name>. They can see you now and will send your program. Keep using your starter plan until then." (replaces "A trainer can build your full program"); (c) a smoke test for questionnaire plan → connect later; (d) if the code belongs to nobody because the "coach" is a gym owner, say so ("Ask your gym for their trainer's code"), and point to I also coach. No rules change.
3. **Invite to the app** — gym member records (`gyms/{gid}/members`) are not app accounts, so a trainer doesn't see a member the desk added until that person signs up with the trainer's code (Manas, 19 Dec 2026: "The app is not showing members on the coach side after the member has been added"). Build: on a member record the owner/desk picks the member's trainer and taps "Invite to the app" → WhatsApp message with the invite link (`?code=` of that trainer, plus the member record id so the new account is linked to the member record automatically, like `memberlinks`); the trainer's Athletes screen lists "Invited, not joined yet" (name only, from an invite record the desk writes) until they join; the member record shows Invited / Joined. Rules change (invite records readable by the chosen trainer; linking on sign-up).
4. **Easier program builder** (Manas, 20 Dec 2026; chose all of these) — today every exercise in `viewBuilder` shows ~9 boxes at once.
   - (a) **Short rows + set chips:** each exercise is one line ("Back squat · 4×6 · 80 kg · +2.5/wk"); tap to open its details (the current boxes). Add exercises with the build 13 search (`pickResults`, Best match card, set chips `setChoices`) and drag/move handles.
   - (b) **Copy a day or a week:** duplicate a day (Day A → new Day B), copy one exercise to other days, copy a day from another athlete's program or from a template/ready-made program.
   - (c) **Type or paste a workout:** text box, one line per exercise ("Squat 4x6 80kg", "Pull-ups 3xAMRAP", "Plank 3x45s", "Run 5 km"), uses `Core.matchScore` to find the exercise; lines it can't read are listed to fix or keep as "your own". Parser in `core.js` with unit tests.
   - (d) **Smart fill and progression:** "Fill this day" (push / pull / legs / upper / lower / full body) suggests exercises for the athlete's goal, sport, equipment and pain areas (reuse `swapSuggestions`, `sportFits`, `PAIN_MUSCLES`), each removable; one block-wide progression setting ("+2.5 kg a week on main lifts, +1 rep a week on the rest") instead of per-exercise boxes (per-exercise still possible in the details).
   - (e) **Wide layout on a computer:** on the gym web address / wide screens (≥900px) days sit side by side in columns, exercises move between days. May be split out if build 14 gets too big — tell Manas before starting.
   No rules change.

Release needs: database rules change for item 3 (invite records). Automatic rules publishing worked at the last release (build-88: "published and checked"), so nothing for Manas to do.

## Build 15 (agreed 20 Dec 2026, after build 14; NOT "go" yet)

1. **I also coach** — see "Requested, not yet in a build" below for the details and open questions.
2. **Progress over years** — see "Later" below: lifetime totals and monthly summaries kept in the database as records are saved, so multi-year charts, all-time PBs, points, ranks and badges count everything without "Load older history" (and without reading old records again).

Release needs: database rules change for both (owner acting as trainer; a new summary record under each user).

## Requested, not yet in a build

### "I also coach": one account for an owner who also trains people (Manas, 18 Dec 2026: "add I also coach to the backlog")

Small gyms where the owner is also the only trainer. Today each account has one role, so they need two accounts (owner + trainer, e.g. `name@gmail.com` and `name+coach@gmail.com`) and must sign out to switch on one phone.

- A switch on the owner account, "I also coach" (offered when the gym is created, and in Settings later).
- Adds the trainer screens (Athletes, Programs, call list, session packs, templates) to the same account, with a simple "Gym" / "Coaching" toggle; the owner gets an invite code and joins their own gym as a trainer automatically.
- Owner dashboard and trainer ranking still count them as a trainer; trainer points for themselves probably off (an owner awarding points to themselves means nothing).
- **Database rules change:** the rules now assume one role per account (trainer checks use `role == "trainer"`), so they must allow an owner with the coaching switch to act as a trainer for their own athletes, without opening owner powers to trainers. Needs careful rules tests.
- Decided 18 Dec 2026: **no merge**: it's a new switch only; owners with two accounts keep both, or move athletes with the existing "move to another trainer" feature. **The front desk does not see the owner's own athletes**: the owner's coaching stays private from the desk.

### App in Hindi, Kannada and Tamil (Manas, 18 Dec 2026: "add Hindi, Kannada and Tamil to the backlog")

Why: roughly doubles the gyms the app suits (independent gyms in smaller towns where the front desk and members work in the local language). Estimate given 18 Dec 2026: ~16,000–17,000 extra organised gyms; extra income over 3 years ₹23 lakh (low) / ₹70 lakh (middle) / ₹1.8 crore (high) at ~₹1,499 a month per gym. Selling outside big cities, not translation, is the real limit. Suggested first: show the app to ~10 smaller-town gyms (Mysuru, Hubballi, Coimbatore, Madurai, Lucknow, Indore) to confirm English is a blocker.

- **Language system (once):** move every screen text (~1,300 texts, ~240 pop-up messages, ~85 box hints; ~3,000–4,000 phrases) into a word list; language choice at sign-up and in Settings, saved per person; owner, desk, trainer and athlete each pick their own.
- **Order:** Hindi first (biggest market), then Kannada and Tamil in one smaller build. Members and front desk screens matter most; owners mostly manage in English.
- **Translation:** Claude drafts; a native speaker who knows gyms checks each language (a trainer or tester from Manas's network, or a paid translator). Exercise names stay in English; Hindi in everyday gym style (English gym words mixed in).
- **Screens:** check fit on small phones (Tamil words run long); phones already have the fonts.
- **Stays English:** what trainers type (programs, notes), receipts' format, ₹ and numbers. WhatsApp templates and badge names get translated.
- **Privacy policy:** professional translation (people agree to it).
- **Tests:** smoke test runs key screens in each language; a test fails if a screen shows text missing from the word list.
- Free plan; no database rules change. Every later feature then needs its text in all four languages.
- Needs from Manas: a native-speaker reviewer for each language; the go-ahead after checking with gyms.

## Build 13: gym web app (Manas, 15 Dec 2026: "Add reports, phone tabs and the gym web address"; list agreed 15 Dec 2026; "go" 16 Dec 2026: "Start build 13") — RELEASED as build-88 (16 Dec 2026)
1. **Gym web address:** its own link (e.g. `…/gym`) that opens straight to the gym sign-in (owner and front desk), with its own name and icon so it can be pinned / installed on the front-desk PC or tablet like an app. Same app and data underneath; athletes and trainers keep the normal link.
2. **Owner on a phone: 5 tabs** (Dashboard, Members, Check-in, Payments, More; the rest under More). The wide computer layout keeps its side menu. (Moved from "Later".)
3. **Reports:** revenue by month, by payment method (cash/UPI/card…) and by plan; GST summary for a chosen period (taxable value, GST, total, with GSTIN); daily cash total for the desk at closing time (by person who took it); download as Excel/CSV. Built from the payments already recorded (no new data). Owner sees all; front desk sees the daily total only (confirmed 15 Dec 2026).
4. **Update pop-up** (from tester feedback, added 15 Dec 2026): when a new build is out, a clear pop-up once per build with 2–3 lines of what's new and step-by-step update instructions; check on every app open. Found 16 Dec 2026 (Manas ignored the message and it didn't come back): today the app asks the server only once a day (`ps-upd-day`), so a build released later that day isn't seen until tomorrow, and "Later" (`upd-later` → `ps-upd-seen`) hides the message for that build for good. Fix: check on every open, and "Later" hides it only until the next time the app is opened.
5. **Badge names on theme** (added 15 Dec 2026): names proposed 7 Dec 2026 (First Roar, Knuckle Walker, Canopy Climber, Iron Ape, Legend of the Troop, Full Circle, Chest Beater, Unstoppable Beast, New Territory, Apex Hunter, Lord of the Iron, Hunt Complete, Tracker, Herd Lifter, Mammoth, First Prowl, Long Prowl, Half Migration, Great Migration, Territory Marked, Target Down, Found My Troop, Den Keeper, Elder of the Troop); plain "how to earn it" line stays under each. Names approved by Manas 15 Dec 2026.
6. **Clear dashboard numbers** (F05, added 15 Dec 2026): each dashboard number says what it counts (active member = paid and not frozen; visit = desk check-in or trainer-approved workout, not a home workout).
7. **Smooth screen changes and loading placeholders** ("20 details" 4–6, added 15 Dec 2026): view transitions on tab and sheet changes (off when the phone asks for less motion); grey skeletons instead of "Loading…" on screens that wait for the internet; soft placeholder while the welcome pictures load.
8. **Gyms and trainers set their own points and badge milestones** (Manas, 15 Dec 2026): a gym can change the points it gives and the milestones for badges (e.g. workouts for each badge); a trainer can change badge milestones for their own athletes. Nothing set = today's defaults. Decided 15 Dec 2026: **trainer wins** for their own athletes, then the gym's settings, then the app defaults. A gym can change **member points** (visit, referral, points for badges and streaks), **trainer points** (each kind and the monthly cap per athlete) and **rank levels**. Gyms and trainers can **rename badges, change their milestones and switch badges off**. Badges already earned are **kept** when a milestone is raised.
9. **New add and swap exercise screens** (added 16 Dec 2026): designs 6 and 8, details in the section "New add and swap exercise screens" below.
Not in build 13: bringing data over from other apps (still needs sample files).
Release needs: rules change for item 8 (new settings on the gym and trainer records); the rest probably reads existing records only.

## New add and swap exercise screens (Manas, 16 Dec 2026: "I am not happy about how the add and swap exercises work"; chose "Mix 6 and 8"; AGREED for build 13, 16 Dec 2026)
Designs: https://claude.ai/artifact/HCFgMtzYtuNC4iSSiPhKbC (screens 6 and 8). Replaces today's picker and swap sheets (`pickerHTML/pickResults/pickExercise`, swap sheet in `sheetHTML`); same library, `swapSuggestions()` and `setRef()` weights, no new data.
- **Add = "just type it" (screen 6):** one search box that forgives short forms and typos ("db row" → One-arm DB row); the best match on top as a card with set chips (3×8, 3×10, 3×12, 4×6, preselected from the program) and one "Add 3 × 10 to today" button; other matches below with the matching words in bold, one tap each; before typing: recent and suggested exercises; nothing found → "Add "…" as your own". Works for the workout, the builder and the trainer's add.
- **Swap = one menu for every change (screen 8):** tapping an exercise opens one short sheet: name, today's sets and muscles; "Swap for today" = 3 cards with a suggested weight each; then a list: More swaps (full search as above), Change it for good (program, trainer or self-coached), Skip today, Move up or down, Watch how it's done, Remove from today (red, with Undo).
- Keeps the existing behaviour underneath: `added` / `D.changes`, trainer alerts, pain-area hints, equipment filter, live workout commands.
- Smoke test: button crawl covers the new sheets; tests for search short forms, set chips and each menu action.
Release needs: no rules change expected.

## Next build = build 12 (agreed 15 Dec 2026; "go" 15 Dec 2026) — released 15 Dec 2026
- **Next block** (section "Next block" below): repeat as is, repeat with changes (weight +% / +kg / from what they lifted, +1 rep, +1 set, length, deloads, preview), new block from this one, rule-based exercise suggestions, block summary, "Blocks ending" list.
- **"20 details" 1, 2, 3**: Undo instead of "This can't be undone"; back gesture on iPhone / web closes sheets; swipe down to close sheets.
- **iPhone date boxes** (Tester feedback): one shared style so every date box lines up with the other boxes on iPhone Safari.
- **Backups** (Nine weak spots 1), proposed free route: a weekly GitHub Actions job (`FIREBASE_SERVICE_ACCOUNT`) exports every collection, encrypts it with a passphrase only Manas holds (new repo secret `BACKUP_KEY`) and keeps it as a run artifact (90 days); the repo is public, so never unencrypted. Restore script + a test restore into the emulator with made-up data; handbook section 5. Reads: one read per record per backup, within the free 50,000/day for now.
- **Error tracking** (Nine weak spots 2), proposed free route: the app records errors (message, screen, build, phone type; no names, emails or health data) in a capped `errors` collection (create-only, shape-checked by the rules, at most a few per phone per day); the weekly job summarises them in its run summary and deletes old ones. Crashlytics not used (Android only, needs the native plugin).
- Release needs: database rules change (`errors` collection); the last release's rules job said "published and checked", so publishing works. Manas approved the free routes (15 Dec 2026); he adds the `BACKUP_KEY` secret (steps given 15 Dec 2026).

## Earlier builds (agreed 4–7 Dec 2026): split into two releases (Manas, 7 Dec 2026; "go" given 7 Dec 2026)
- **Build 10 (quick wins on the new screens):** RELEASED as build-73 (see Built). Items 5–10 below: hide race calendar / city board / DEXA; progress bars that never start empty; welcome screen showing the real app; one yellow button per screen; "You're all set" moment after sign-up.
- **Build 11 (trainer money and coaching tools):** RELEASED as build-74 (see Built). Items 1–4 below: session packs; trainer-saved templates; share a workout on WhatsApp; volume trend in the radar. Changes the database rules (published automatically on release).

### "20 details" check (video, 9 Dec 2026) — 1, 2, 3 AGREED for the next build (Manas, 9 Dec 2026; confirmed 15 Dec 2026); 4–6 not agreed
Already in the app: optimistic updates (speed pass), stale-while-revalidate (phone cache + memo), bigger tap targets (UX audit), safe-area insets, tabular numbers, balanced headlines, idempotency keys (payment ids, fixed ids for check-ins, points and attendance; receipt numbers in a transaction), password autofill. Not relevant: command menu and shortcut hints (phone app; maybe later for the gym desk PC), pre-rendering (one-page app), one-time-code autofill (no SMS codes), Amazon safe triangle (no hover menus), smooth "squircle" corners (only newest Chrome), interruptible animations (the few animations are CSS and already interruptible).
Worth doing:
1. Undo instead of "This can't be undone": deleting a workout, cardio session or check-in happens at once with an Undo button on the message for a few seconds.
2. Back gesture on iPhone / web: swiping back or the browser Back button closes the open sheet or goes back a screen instead of leaving the app (Android's back button already does this).
3. Swipe down to close bottom sheets.
4. Smooth screen changes (view transitions) when switching tabs and opening sheets; off for people who turn motion down.
5. Skeleton placeholders instead of "Loading…" text on the few screens that wait for the internet (gym rewards, trainer points, race calendar).
6. A soft grey placeholder while the welcome pictures load.

### UX audit (9 Dec 2026) — 1, 3, 4, 6 RELEASED in build-79 (9 Dec 2026); 2 and 5 wait for the Progress split / 5 tabs
Automatic checks on a phone-sized screen (375 px, light and dark) plus a look at each main screen. Passed: nothing spills sideways, every input has a label, every button has a name, no text under 12 px, dark mode readable, one main button per screen.
1. Bigger tap targets in the workout logger (used mid-set, sweaty hands): about 28 controls are under the 44 px finger size (header icons 40, how-to/notes 38, rest-time chip and Auto-fill 30 tall, set ticks 40). Delete buttons in the Cardio and Body lists are only 20 px wide.
2. Progress is about 12 phone screens long and shows the body weight and waist charts twice; "Export for Claude review" is shown to athletes; an empty "km run –" tile. (Goes with "Progress split" in Later.)
3. Workout logger: two save buttons (small "Save" at the top, "Save workout" at the bottom); side plank shows an empty Kg column.
4. Today: three number tiles leave a gap in the grid; the streak pill is slightly too faint (4.0:1, needs 4.5:1); the "Log" cardio link is small.
5. Six tabs at the bottom (guideline is 5) — same as "tab bar 6→5" in Later.
6. Small links on the first screen: "Read the full privacy policy" (20 px tall) and country "Change" (26 px).

### Speed pass (Manas: "Use these and run through the app. Fix everything", 9 Dec 2026) — RELEASED as build-79 (9 Dec 2026) with UX 1, 3, 4, 6
- Taps show their result at once instead of waiting for the server (pack sessions, call list, approvals, desk check-in, members, enquiries, plans, freezes, sending a workout to many, live workout changes, deletes). Payments and receipt numbers still wait, on purpose.
- Slow one-by-one database work now runs side by side: account deletion, health-data removal, loading older history, saving a class roll call, daily trainer points.
- Gym info, rewards, records and weekly quests are kept on the phone for 10–30 minutes, so reopening the app doesn't read them again (saves free-plan reads).
- Checked every database query: none needs an extra index; a test now keeps it that way.
- Welcome pictures load only when needed.
- "Change 42 to 43" check (security video, 9 Dec 2026): every private record is locked to its owner by the database rules, not only by sign-in. New rules test section: a signed-in stranger opens and changes 16 kinds of private record by id (workouts, body, reports, live workout, gym members, payments, enquiries, check-ins, points, packs, notes, calls, alerts, templates, attendance, transfers): all refused. Access codes now use the secure random generator.
- Fix found on the way: deleting a trainer account now also deletes their session packs, templates and attendance records.

### Bring members' data over from other apps (Manas, 15 Dec 2026; not agreed for a build yet)
Trainers and gyms upload an athlete's member details, health information, training history and progress from another app (Trainerize and others).
- How: export from the old app (CSV / Excel) → upload on the trainer's Athletes screen or the gym web app → the app recognises the columns (like the member import, `Core.mapColumns`), with ready-made layouts for apps whose export file we have seen → preview ("Priya: 212 workouts, 18 body check-ins, 2 health notes") → import. Read on the phone or PC, so no Firebase Storage or Blaze plan.
- What comes in: details (name, phone, email, start date) · workouts (date, exercise, sets, reps, weight, time/distance; exercise names matched to `LIB`, unknown ones kept as custom) · progress (weight, waist, body fat, measurements, test results) · health (injuries, conditions, notes) · maybe the current program later.
- Privacy (proposed): the history belongs to the athlete. The upload waits in a holding area; when the athlete joins or opens the app they see "Ravi brought over your history from Trainerize: keep it?" and accept, and health information only comes in if they agree to health data (`healthOK`). Decision for Manas: may the trainer see the training history before the athlete accepts? Privacy policy update (data now also comes from a trainer or gym); probably a new `CONSENT_V`.
- Free plan: imports are written in a few large holding records; workouts are copied into the account on accepting. A whole gym's history at once can use a big share of the 20,000 writes a day, so big imports go in over a few days.
- Needs from Manas: sample export files from Trainerize and any other app his trainers or gym use, made with a test account (not real members' health data).
- Database rules change (new holding collection; trainer writes only for their own athletes or gym members; only the athlete accepts).

### Next block: repeat or build on a finished block (Manas, 15 Dec 2026) — AGREED for the next build (15 Dec 2026)
Today, when a block ends (`phaseOf` → "Block complete") the athlete sees "Ask your trainer for your next block" and the trainer rebuilds in the builder by hand.
- **Trainer prompt:** "Blocks ending" on the Athletes screen (2 weeks before the end and after it) and a "Next block" button on the athlete's overview, opening a sheet `nextblk`. Self-coached athletes get the same sheet for themselves.
- **Choices:** (1) Repeat as is; (2) Repeat with changes; (3) New block from this one: copy into the builder (`S.builder`) to add, remove or swap exercises. Start this Monday or next Monday; the old block is kept for comparison.
- **Changes, for all exercises or one at a time, with a preview table (old → new):** weight +X % or +X kg (rounded to 2.5 kg), or "from what they actually lifted" (best working set of the last 2 weeks, from the logs, via `setRef`); reps +1; sets +1; weekly step (`kgInc`); deload weeks; block length. Exercises the athlete stalled on (no progress in 3 weeks) or flagged pain on aren't increased, and are marked.
- **Suggestions (rule-based, free; AI version waits for the Blaze plan):** for each exercise, the reason and 2–3 alternatives from `swapSuggestions` (same muscle, the athlete's equipment and sport): stalled for 3+ weeks; done for 2+ blocks in a row (variety); pain flagged; often skipped or swapped mid-workout. Plus muscle groups trained little for the athlete's sport (`EX_MUSCLES`, `CAT_MUSCLES`) → an exercise to add. The trainer ticks which suggestions to accept.
- **Block summary** on the sheet: sessions done out of planned, PBs, weight change per main lift, so the trainer sees the result before choosing.
- Database: the program is already the trainer's to write; probably no rules change (to confirm when building). Keep past blocks small (summary + days) on the program.

### Tester feedback (7 Dec 2026, not agreed for a build yet)
- **Body check-in: the date box doesn't line up with the weight box on iPhone** (Safari screenshot: date box shorter and wider, overlapping the weight box). Cause: iPhone Safari ignores the padding and width on date boxes. Fix once in the shared style, so every date box in the app (check-in, pauses, membership end, packs, payments…) matches the other boxes.
- **Tell people to update when a new build is out** (Manas, 7 Dec 2026). Already there since build-65: the Android app checks once a day and shows a small bar "A new version of the app is ready · Update · Later". Proposed improvements: check every time the app opens; a clear pop-up once per new build with 2–3 lines of what's new and step-by-step update instructions (Update → download → open → Install; if the phone says "App not installed", uninstall and install again, records are safe in the account; on-device-only users back up first); "App version · Check for updates" in Settings; a "New version, tap to refresh" bar on the web/iPhone version; a ready-to-send WhatsApp message from Claude after every release.
- **Badge names more on theme** (primal / gorilla / jungle) instead of "First workout", "10 workouts"… Keep the plain description under each name so people know how to earn it. Names proposed to Manas 7 Dec 2026, waiting for his pick.

### Nine weak spots check (Manas's "vibe-coded apps" post, 8 Dec 2026; not agreed for a build yet)
Strong already: database rules (394 tests), logins (Firebase sign-in, password reset), checking what people type (rules check every field's shape and size; everything shown goes through the safety net), no surprise bills (free plan can't charge).
To do:
1. **Backups (biggest gap):** none, never tested. Either Blaze plan daily backups (+ budget alert) or a free weekly export through GitHub Actions; then a test restore.
2. **Error tracking:** none; crashes and failed saves on people's phones are invisible. Free option: the app records errors (message, screen, build, no personal data) in a small capped collection; a weekly summary in the handbook routine. Or Firebase Crashlytics for Android.
3. **Package updates:** Firebase SDK 10.14 (3 major versions behind), Capacitor 7 (latest 9); npm audit flags old packages (mostly test/build tools). Monthly update-and-test routine, e.g. a reminder + Dependabot.
4. **Keys:** only the Firebase web key is in the code (normal, not secret), but App Check is off and the key isn't restricted to our website and Android app (Google Cloud console). The signing-key password ("android") is written in CLAUDE.md in a public repo: the key file itself stays secret, but make a new strong password next time the key is handled.
5. **Logins:** minimum password is 6 characters and email check is off. Set a stronger password rule in Firebase Authentication settings; consider switching email verification back on.
6. **Costs/limits:** the free plan stops (doesn't charge) at 50,000 reads a day; nobody is told when it gets close. Check usage weekly; if moving to Blaze, set a budget alert first.
7. **Owner:** handbook names Manas; "backup person" is still blank in the handbook.

### Items (from the strategy document "Problem & Product Strategy for Gym Owners and Trainers" and two onboarding videos)
1. Session packs for personal training: a trainer sets up a pack for an athlete (e.g. 12 sessions, ₹6,000, valid 45 days); sessions left shown to both; each session marked Attended / No-show / Late cancel, counted against the pack by the trainer's policy; renewal alert with a ready WhatsApp message at 2 sessions left or 7 days to go; payment by UPI QR (no gateway); no-show rate per athlete for the last 30 days.
2. Program templates trainers save themselves and reuse for other athletes.
3. Share a workout on WhatsApp (as text).
4. Training-volume trend in the retention radar (e.g. "volume down 35% over 3 weeks") alongside visit frequency.
5. Turn off (hide, don't delete) the race calendar, city board and DEXA scan tracking; can be switched back on if a gym asks.
6. Progress bars that feel close to the finish (from the "goal-gradient" video, 7 Dec 2026):
   - Questionnaire bar never starts empty: count welcome, "Who are you?" and privacy as done (opens at about 20%); show the bar on the privacy and "Save your plan" screens too.
   - Near the end, show what's left: "3 to go", "2 to go", "Last question"; "Last step" on Save your plan.
   - Setup lists (trainer, gym, athlete Getting started) start with the step already finished ticked ("Create your account / gym / plan ✓"), quickest step next (gym: UPI ID or front-desk code; trainer: send invite), and switch to "2 to go" once past halfway.
   - Progress bar during a workout: "Exercise 3 of 6", then "2 exercises to go".
   - After a win, don't drop to empty: a new season starts with a small head start from the last one (e.g. 10% of last season's points, shown as "Carried over"); a bar toward the next rank that keeps extra points after a rank-up; on Monday show last week's result next to the new rings ("Last week: full week ✓"). No fake progress in training numbers, attendance or session packs.
7. Welcome screen shows the real app (from the CleanPlate video, 7 Dec 2026): a phone frame looping real screenshots of Today, logging a set with the rest timer, progress and PBs, and the coach view, about 3 seconds each with a one-line caption; silent (screenshots, not video, ~150 KB); tap to enlarge and swipe. Screenshots taken automatically by the release build from the app running with made-up demo people (never real data), so they always match the current app. Replaces the drawn `heroMock()`; headline, Get started and "I already have an account" stay.
8. One accent colour on the main button (Von Restorff, "UX laws" video, 7 Dec 2026): yellow (`.btn.primary`) only for the single main action on each screen; other buttons plain (no competing blue `.btn.blue`). E.g. Body has 1 yellow + 2 blue today. Audit every main screen and sheet; add a check to the smoke test's button crawl (at most one primary per screen).
10. Fonts (7 Dec 2026): bold weight (700) of the heading font Barlow Semi Condensed for big headings and numbers; fewer "boxes": on busy screens (Today, Progress) some sections drop the card border and use a heading and spacing, so the one main card stands out.
9. End onboarding on a win (peak-end rule): after "Save your plan" creates the account, a short "You're all set" screen with a little confetti (reuse the after-workout celebration), the plan name, "Week 1 starts today" and one big "Start my first workout" button.

### Later (from the "UX laws" video, 7 Dec 2026; check with testers first: they change navigation people know)
- Athlete tab bar from 6 tabs to 5 (Jakob's law): merge Cardio into Workouts as one "Train" tab (strength + cardio).
- Gym owner on a phone: 5 tabs — moved to build 13 (15 Dec 2026).
- Progress screen (about 3 phone screens, 7 buttons; Hick's law): split into its sections (Stats, Trophies, Lifts) as tabs at the top, one obvious action per view.
Later (needs the paid Firebase plan, keys or verification): AI-drafted nudges, Razorpay payment links with automatic "paid", WhatsApp channel for members without the app, pricing tiers. Dropped: fingerprint check-in, the weekly race search (job's schedule switched off 4 Dec 2026), deeper billing (payroll, more GST features).

## Onboarding (own review 4 Dec 2026; Manas: "add all of these 11") — BUILT in the onboarding build (see Built)

Goal: a new person gets something useful fast, and the common case (a gym member with a trainer's code) is the main path. Not yet agreed for a build.

**Athletes**
1. Trainer code first: the first questionnaire question is "Did your trainer or gym give you a code?" (Yes → code box). Fix the plan screen's outdated "Settings → Trainer" wording.
2. Invite links and QR: trainer's "Share invite on WhatsApp" sends a link that opens the app with the code filled in (`?code=`), plus a QR code to show at the gym. Note: on Android the link opens the website version (opening the installed app from a link needs app-link setup on a domain we control; GitHub Pages project sites can't host it), so the web page should offer "Open in the app" or carry the code into sign-up.
3. Shorter start: privacy screen = privacy only; country guessed and moved into the questionnaire; ask age once (date of birth and age are duplicated today); optional parts can be done later.
4. Sport list: 6 common sports + "More sports"; one-choice questions move on as soon as an answer is tapped (no scrolling to Next).
5. First week Today: a "Getting started" checklist (first workout, add weight, connect trainer, reminders) instead of quests, rings, points and rank; those appear after the first workout.
6. "Start today" as well as "Start Monday" on the plan screen.

**Trainers**
7. Setup checklist for a new trainer: share invite, profile photo and WhatsApp number, first program, first class.
8. WhatsApp share button on the trainer's invite code card (with 2).

**Gym owners**
9. Setup checklist with progress on an empty dashboard: gym details and GSTIN, plans, UPI ID, invite trainers, front-desk code, add members.
10. Import members from Excel/CSV (name, phone, plan, end date, balance due), with a preview and duplicate check by phone. Biggest barrier for a gym switching from a register or another tool.

**Sign-up**
11. "Who are you?" first (athlete, trainer, gym owner, front desk as four big buttons), then a short form for that role only.

My priority picks: 1, 2, 10, 9, 5.

**From the onboarding video Manas shared (4 Dec 2026; five tips: no name question, no sign-in on the welcome screen, one question per screen, natural inputs, sell the outcome)**
12. No name at sign-up for athletes: ask it when it matters ("What should your trainer call you?" when connecting, or on the plan screen). Trainers and owners keep it.
13. New welcome screen: a picture of a real plan / Today screen, an outcome headline, big "Get started", small "I already have an account". Athletes create their account at the END ("Save your plan: create your account", email + password only); the questionnaire runs before sign-up and its answers move into the new account (the guest-to-account move already exists).
14. One question per screen, moving on as soon as an answer is tapped: split sign-up, privacy (one short screen with one tick; the agreement stays, Indian data law), "Your week", "About you", goal/event/date and health. Drop the strength numbers from onboarding (week 1 finds starting weights).
15. Natural inputs: age bands as buttons instead of date of birth (the iPhone date box shows mm/dd/yyyy), sex as big buttons, height/weight as wheels or − / + with sensible starting values, country guessed with "Change".
16. Sell the outcome on the plan screen: "In 4 weeks: 12 workouts, a 3-a-week habit, stronger…", first workout only with "See all workouts", no jargon (RIR, "3m rest").
Item 3 is replaced by 14 and 15. Flow: Welcome → Who are you? → (athletes) trainer code? → one-at-a-time questions → plan → create account.

## Architecture review follow-ups (review of 30 Nov 2026; agreed 2 Dec 2026)

The outside architecture review (PDF, findings F01–F10). F01 payments, F03 trainer change/report sharing and F04 health-data removal are fixed in the classes build. The rest, for build 9 and later:

**Next build (agreed 2 Dec 2026)**
- BUILT (onboarding build): "Not syncing" warning (F10): about 30 database listeners ignore errors; show a visible bar on staff and athlete screens when updates stop (lost connection, permissions), and when offline storage couldn't start. (The new `#sbar` status bar is the place for it.)
- Write down what each business number means (F05): gym visit = desk check-in or trainer-approved workout, not a home workout; active member = paid and not frozen; show the definition next to dashboard numbers.
- Plus the "Later" items below when Manas picks them.

**Decisions for Manas (from the review)**
- First launch: rely on in-app payments and balances from day one, or run the gym's current billing alongside for a while?
- Visits: confirm a home workout doesn't count as a gym visit.
- Trainer leaves a gym: old attendance and call history should stay with the old gym (today it follows the trainer's current gym; see F06 below).
- Business continuity: write down who else can get into GitHub, Firebase and the signing key if Manas can't; keep the backup signing key safe.
- Backups: Firebase managed backups need Blaze; on the free plan, a weekly encrypted export through GitHub is possible. Decide which.

**Later (when needed)**
- Gym identity separate from the owner's account (F06): a gym id that survives an owner change; gym-owned attendance tagged with the gym at the time. Cheaper before lots of data builds up; needed for a change of owner or a second branch.
- Member list paging and search (F07): the gym screens load the whole member list; fine for a few hundred members, switch to search-and-page when it gets slow. Measure reads first.
- Keep splitting the code (F08): more rules into `www/js/core.js` as they're touched (risk score `riskOf`, points values, retention numbers); `withCtx` must never be used with async work. Gradually, no rewrite.
- Test restore with made-up data, once a backup method is chosen (handbook section 5).
- Small server for payments/deletion (F01/F04): only if the paid Blaze plan is adopted; the in-app fixes cover it for now.

## Build plan (agreed 24 Nov 2026)

Builds in order. Each groups items that share setup; later builds depend on earlier ones. Build numbers on GitHub follow the run count, so they're named here, not numbered.

**1. Coach tools on the gym floor — BUILT 24 Nov 2026 (see Built, coach tools build)**
- Workout timers: AMRAP, EMOM, Tabata, For Time, with a full-screen landscape mode.
- One workout to many clients, with each client's weights and reps set from their own history.
- Trainer approves a logged workout; an approved workout counts as attendance (for trainer and gym billing).
- Classes: recurring sessions for a troop (e.g. Mon/Wed/Fri 7 am); clients see their class schedule.
- Coach challenges by sport (swim metres, rounds, HYROX time and more).

**2. Retention — BUILT 24 Nov 2026 (see Built, retention build)**
- Personal risk score (each member against their own usual pattern).
- Trainer weekly call list with WhatsApp link and outcomes (Called / Back training / Lost).
- Pause / holiday mode.
- Comeback plan (lighter first week after 10+ days off).
- Monthly report card, shareable as an image.
- Retention dashboard for owner and trainer (30/90/180-day cohorts, trends).
- Also: membership end date entered by hand (item 8), first-60-days watch (item 9), anniversary badges (item 15).

**3. Gym web app — BUILT 25 Nov 2026 (see Built, gym web app build)** (moved up from the old build 7)
- A web app (opens in a browser on the front-desk PC, laptop, tablet or phone; no install) instead of a desktop app. Wide layout for big screens. Can be wrapped as a desktop app later if a gym needs entry gates, biometric attendance or receipt printers.
- Logins for the gym owner and front-desk staff (new "front desk" role, joins with a desk code from the owner; owner can remove them).
- Members: the gym's own member list, including people who don't use the app (name, phone, plan, start and end dates, trainer), linked to the member's app account when they have one.
- Membership plans: monthly, quarterly, 6-monthly, yearly (owner sets prices).
- Payments recorded by hand at the desk (cash, UPI, card, bank transfer), renewing the membership; dues; GST receipt with a sequential number (tax invoice when the gym has a GSTIN); payments list and .csv export. Online payments stay for build 8.
- Desk check-in: search a member, tap check in; today's visits.
- Owner action lists: clients needing a new program, new clients without a program, defaulters (overdue or unpaid), memberships ending in 30 days.
- Extras from the retention backlog: revenue at risk (item 20), owner win-back list (item 11), exit reason (item 16), trainer retention ranking (item 17).

**4. Workout editing and form videos — BUILT 29 Nov 2026 (see Built, workout editing build)** (Events and community moves to 5)
- Form videos (A): a "How to do it" button on every exercise. Curated YouTube demo videos (played in the app, or opened in the YouTube app if the player is blocked); trainers can add their own demo video link per exercise. Start with the most-used 30–40 exercises; Manas or a trainer approves each video. OPEX: confirm their channel/playlist and ask permission.
- Trainers delete workouts they logged for a client (gym screen) and one-offs they sent (C). Client-logged history stays the client's.
- Clients, during a workout (D): add an exercise (from the library or search), remove/skip an exercise, start an empty workout. For trainer-managed clients this changes that session only; the trainer's alert shows what was added or skipped.
- Self-coached clients edit their own program with the program builder (E).
- Searchable exercise picker everywhere an exercise is chosen (program builder, one workout to many, swap, add exercise during a workout), replacing the long drop-down: search box that filters as you type (name, muscle, equipment), filter chips by category and equipment, recently used and suggested swaps at the top, each row showing muscle and equipment, and "add your own exercise" when nothing matches. Requested by trainers (29 Nov 2026): "the drop-down interface for exercise selection… can it be improved", "a search bar… so you can instantly search an exercise instead of scrolling".
- Trainers add or remove individual exercises in a client's workout that isn't logged yet: an upcoming session, or the session the client is doing right now (live). Reason: pain during a session, or not enough work. Needs the in-progress workout shared through the database (new rules).
- Decisions (29 Nov 2026): a trainer's change to an upcoming workout → the trainer picks "Just this session" or "Every week from now" each time. Live changes apply straight away on the client's phone with a banner and Undo (exercises already started are never removed). "Tell my coach" pain button during a workout (where + 0–10), trainer alerted; only for clients with health consent. Videos: Claude drafts the list for the top 30–40 exercises, Manas or a trainer approves each; exercises without an approved video fall back to a YouTube search for "<exercise> form".
- Later (needs the paid Firebase plan): MuscleWiki videos (B).

**5. Events, community and trainer switching — BUILT and released as build-59, 29 Nov 2026 (see Built, events and community build)**
- Switching a client's trainer (see the section of that name below): the gym moves clients, or a client picks another trainer at their gym; keep history or start fresh. Decision: when the gym moves a client, the client gets a notice and taps Accept; until then the old trainer stays.
- Event calendar of races, filtered city → state → region → country → part of a continent → continent → world.
- Same-event community: find people targeting the same event (HYROX, CrossFit…), compare prep, option to share event-prep progress.
- Event leaderboard not limited by location.
- Nearby race suggestions, and gym city for city-wide leaderboards.
- Buddies by email (with permission).
- Race listings (decided 29 Nov 2026): trainers and members add races, and the app also looks online once a week and adds new races to the list. The weekly look needs a scheduled job: plan a free GitHub Actions weekly job that writes to the database with a Firebase service-account key (stored as a GitHub secret; Manas creates it in the Firebase console), so no paid Firebase plan is needed. Sources still to choose: only race sites or feeds whose terms allow automated collection (check each before use); never scrape sites that forbid it. Duplicates merged by name + date + city; members can report a wrong listing.

**6. Gym rewards, referrals, seasons and naming — BUILT and released as build-62, 30 Nov 2026 (see Built, rewards build)**
- Rename "client" in the app (decided 30 Nov 2026): people on the gym's side (the gym's member list, owner and front-desk screens, gym reports) are **members**; people using the app for training or a sport, with or without a trainer, are **athletes** (e.g. a trainer's "Clients" tab becomes "Athletes"). On-screen words only: no change to accounts or data, code identifiers can stay. Also update the privacy policy wording, the What's New doc and the store listing.
- Gym rewards shop (gamification idea 1): members spend points on real rewards the gym sets up (free PT session, protein shake, merch, ₹ off renewal); front desk marks a reward redeemed; owner sees what was redeemed and what it cost.
- Bring-a-friend quests (idea 2): invite a friend for a trial, badge + reward when they join; the gym sees who referred whom (referral count per member, joined/not yet).
- Seasons (idea 3): 6–8 week themed seasons (e.g. "Monsoon Season", "Road to HYROX") lined up with program blocks; season boards reset so newcomers can compete; season badges; a natural renewal moment.
- Gym Hall of Fame (idea 4): gym records board (heaviest lifts, fastest 5 km, longest streak…), records confirmed by a trainer, shown on the gym TV screen.

**7. Front office: selling against Yoactiv — agreed 1 Dec 2026: QR + card check-in, leads, freeze/upgrade/transfer, UPI pay, today's list BUILT and released as build-63 (see Built, front office build); fingerprint check-in and class booking moved to the next build**
- Check-in by QR, fingerprint and card (decided 30 Nov 2026: support all three):
  - QR: each member has a QR code in the app (or printed on a card); the desk scans it with the PC/tablet camera, or the member scans a QR code at the gym entrance with their phone. Free. Earns gym points like any check-in.
  - Card (RFID/NFC): most desk card readers act as a USB keyboard, so a tap types the card number into the check-in screen; link each card to a member once. Works in the web app with no extra service.
  - Fingerprint: standalone biometric terminals common in Indian gyms (eSSL / ZKTeco) send each punch to a server over the internet. Needs a small always-on receiver: either Firebase Cloud Functions (paid Blaze plan, usually a few rupees a month at gym scale) or a free "bridge" left running on the front-desk PC. Decide which when building; fingerprints stay on the device, the app only receives "member X entered at 7:02".
  - Optional later: door or turnstile release on a valid, paid-up check-in.
- Leads and enquiries: walk-ins, phone, Instagram and website enquiries; follow-up dates and a daily follow-up list; trial visits; converted or lost (with reason); source report (where members come from).
- Membership freeze, upgrade and transfer at the desk: a freeze moves the end date automatically (with a freeze fee if the gym charges one); upgrade to a longer plan with the unused amount credited; transfer to another person.
- Pay by UPI: a UPI QR or payment link with the amount filled in, paid straight to the gym's own UPI ID (no payment company, no fees); the desk confirms it arrived and the GST receipt follows. Card/auto-pay stays in build 12.
- Daily reminder list: renewals due, dues, birthdays, trial follow-ups and lapsed members in one list, each with a ready WhatsApp message (one tap each). Fully automatic WhatsApp/SMS sending needs a paid WhatsApp Business provider: later.
- Class booking: members book classes in the app with spaces and a waitlist; trainers see who's coming; no-shows tracked.
- Later (paid services or bigger work): automatic WhatsApp/SMS/email campaigns, selling products at the desk (supplements, merchandise) with stock, staff payroll and trainer commissions, several branches with one pass, a member app in the gym's own name, diet and meal plans, PT and physio appointments, EMI.

**8. Class booking and more gamification — BUILT 1 Dec 2026, released as build-65 (see Built, classes and trainer points build)**
- Class booking (below).
- Team battles (gamification idea 6): troops compete inside the gym with team points, a captain and team badges.
- Weekly quests (idea 7): small weekly goals set by the trainer or picked automatically ("3 workouts, 1 mobility, 1 class"), with bonus points.
- Streak freezes (idea 9): earn a freeze every 4 consistent weeks; spend it to save a streak.
- Trainer badges and boards (idea 12): badges for client retention and attendance, building on the trainer ranking.
- Trainer points and rewards (requested 1 Dec 2026): trainers at a gym earn points the gym can vouch for and redeem them for bonuses and swag the gym offers (the rewards shop gets "for members" / "for trainers"). Proposed point values, to confirm with Manas: +2 per workout approved or class attendee marked (max once per athlete per day); +5 per call-list follow-up recorded, +25 when the athlete is "Back training"; +50 for each athlete still training at 90 days and +100 at 180 days (once each); +20 per Hall of Fame record confirmed; +100 when an enquiry the trainer looked after joins; owner can award or take away points (e.g. best trainer of the season). Owner sees every trainer's points and what they redeemed; trainers see their own balance, history and the trainer rewards.
  - Confirmed 1 Dec 2026: the values above are right. Points come from three areas: keeping members (above), members' progress, and members' engagement in classes and events.
  - Progress benchmarks (proposed, to confirm): for each athlete, at most once per benchmark per 8 weeks, and only when the result is in a workout or test the trainer approved:
    - Strength: a new personal best on a main lift (squat, bench, deadlift, overhead press, or the sport's main lifts), or strength score up 5+ points: +15.
    - Endurance: a faster 5 km / 10 km / race time than their previous best: +15.
    - Sport fitness test improved on retest (e.g. 2 km row, max pull-ups, sit-to-stand): +15.
    - Body: waist down 3+ cm, or body weight 2+ kg towards the athlete's stated goal (lose or gain): +15.
    - Consistency: athlete meets their weekly workout target 4 weeks in a row: +20.
  - Engagement (proposed): athlete attends 8+ classes in a month: +10; athlete takes part in a race or competition (logged result): +20; athlete earns the gym's season badge: +20; athlete completes a trainer challenge: +10.
  - Caps so points can't be farmed: per-athlete monthly cap (e.g. 100 points per athlete per month from progress and engagement); owner can review and remove any entry.
- ~~Fingerprint check-in waits until Manas has the terminal's make and model~~ Dropped 4 Dec 2026.

**Fingerprint check-in — DROPPED 4 Dec 2026** (strategy review: door/attendance hardware is what billing vendors already sell; class booking was built in build 8). Notes kept below for reference.
- Fingerprint (decided 1 Dec 2026: a free program on the front-desk PC, no Blaze plan): a small Windows program ("Primal Strength desk bridge") that the fingerprint terminal (eSSL / ZKTeco, set to send punches to a server on the local network) talks to. It signs in with a front-desk account (so the normal database rules apply; no secret keys), matches the terminal's user number to the member record (the desk enters each member's fingerprint ID once, like the card number), and records the check-in (how: "finger") and its gym points. Runs only while the PC is on; punches made while it's off are picked up from the terminal when it starts again. Built in CI as a downloadable .exe. Needs from Manas: the terminal's make and model, and a Windows PC at the desk that stays on during gym hours on the same network as the terminal.
- Class booking: members book classes in the app with a limit on spaces and a waitlist; trainers see who's coming; no-shows tracked.

**9. Play Store and phone features**
- Play Store readiness: signed release bundle (.aab), target Android 16 (API 36), final app ID decision, store listing, Data safety and health declarations, 12-tester / 14-day closed test.
- Firebase App Check.
- Wearables via Health Connect (steps, heart rate, sleep, workouts, VO2 max; covers Fitbit, Samsung, Oura, Whoop, Strava, Ultrahuman and others).
- Wearable data on the gym big screen (coach chooses what to show).
- Email verification back on, after Firebase emails are sent through your own Gmail (SMTP).

**10. Blaze plan: storage, notifications, AI** (switch on Firebase's paid Blaze plan once)
- Health report files on all devices (shared with the trainer only when the report is shared).
- Progress photos for bodybuilding/physique.
- Push notifications for trainer alerts and buddy high-fives.
- AI insights for trainers and AI coaching (Claude API key).
- Age verification and parental consent for under-18s (DPDP Act).

**11. Video coaching**
- Scheduled call links per session (Google Meet / Jitsi), logged against the client.
- Form-check videos: client records a set, trainer replies later (needs storage from build 10).
- In-app video calls through a provider (100ms, Agora, Daily).

**12. Online payments**
- Paid client plans: app only / weekly check-in without or with video / video every workout.
- Billing and payouts for independent trainers (Razorpay Route, trainer KYC).
- Members pay online through Razorpay, with GST invoices (needs the Blaze plan, a Razorpay business account with KYC, and a small server). Builds on the gym web app's hand-recorded payments (build 3).
- Privacy documents: gym terms, 72-hour breach plan, retention rule for inactive accounts.

**Alongside: iPhone app** — starts once the Apple Developer account exists (TestFlight, then App Store, then Apple Health).

## Gamification for gyms and trainers (requested 30 Nov 2026)
Ideas from a look at other gamified fitness apps, chosen for what gyms and trainers pay for (members who stay longer, come more often, bring friends and buy PT; clients who stick with a trainer). Ideas 1–4 are proposed for build 6.
1. **Gym rewards shop** — points buy real rewards the gym chooses; front desk redeems. *(build 6)*
2. **Bring-a-friend quests** — referral badge + reward; gym sees who referred whom. *(build 6)*
3. **Seasons** — 6–8 week themed seasons tied to program blocks, season boards and badges. *(build 6)*
4. **Gym Hall of Fame** — trainer-confirmed gym records on the TV screen. *(build 6)*
5. **Gym vs gym league** — monthly league between gyms or branches ("guilds" = gyms); spreads the app to other gyms.
6. **Team battles** *(build 8)* — troops compete inside the gym with team points, a captain and team badges (builds on troops and challenges).
7. **Weekly quests** *(build 8)* — small weekly goals set by the trainer or picked automatically ("3 workouts, 1 mobility, 1 class"), bonus points.
8. **Athlete stats** — stat card (Strength, Endurance, Mobility, Consistency) from logged data; type (Lifter, Runner, Hybrid) from sport.
9. **Streak freezes** *(build 8)* — earn a freeze every 4 consistent weeks; spend it to save a streak.
10. **Rescue a buddy** — nudge a buddy who's gone quiet; points for bringing them back.
11. **Group journeys** — a troop or the whole gym covers a shared route ("Kashmir to Kanyakumari") with a progress map.
12. **Trainer badges and boards** *(build 8)* — badges for client retention and attendance (builds on the trainer ranking).
- Keep light / skip: full RPG story, character art and classes (costly content that wears off; seasons and group journeys give the story feel); mental-health prompts only as a light weekly check-in under the health consent, no medical advice; no paid items or loot boxes.

## Switching a client's trainer (requested 29 Nov 2026, in build 5)
- **Gym moves clients to another trainer:** when a trainer leaves, the gym owner moves their clients (one, several or all) to another trainer at the gym, from the gym web app. Also usable when a new trainer starts for a specific sport (e.g. a HYROX or swimming coach).
- **Client switches trainer in the app:** a client picks another trainer at their gym (e.g. the gym's new sport coach), without needing a new invite code.
- **Keep history or start fresh:** whoever makes the switch chooses whether the new trainer sees the client's past workouts, check-ins and progress, or only what's logged from the switch date. The client's own log is never deleted by the gym (it's the client's data); "start fresh" hides older history from the new trainer.
- To work out when building: does the client need to agree before a gym-initiated move (their data goes to a new trainer, so recommended: the client gets a notice and taps Accept); whether the old trainer's private notes, program and one-offs carry over (notes stay with the old trainer unless the gym chooses to hand them over); the gym member record and attendance follow the new trainer; the old trainer loses access at once. Needs new database rules (today only the client can change their trainer, through an invite code).

## Retention features (requested 24 Nov 2026)

Goal: spot members slipping earlier, get trainers and owners to act, give members reasons to stay, and show owners what works. Most of this runs on the free Firebase plan; exceptions are marked.

### Built in the retention build (items 1–6 plus 8, 9 and 15)
1. **Personal risk score.** Compare each member with their own usual pattern (average workouts per week over the last 4–8 weeks), not a fixed 14 days. Flag when this week falls clearly below their norm (e.g. 3/week → 1/week). Show the reason on the owner and trainer views.
2. **Trainer weekly call list.** Each trainer sees "members to contact this week" from the risk score. A one-tap WhatsApp button opens a wa.me link with a ready-made message (free, no WhatsApp API). Trainer records the outcome: Called / Back training / Lost. Owner sees the outcomes.
3. **Pause / holiday mode.** Member (or trainer) pauses for travel or illness with a start and end date. Streaks, rings and the risk status freeze during the pause.
4. **Comeback plan.** After a gap of 10 days or more, the first week back is automatically lighter (fewer sets, lower targets), then returns to the normal program.
5. **Monthly report card.** On the 1st of each month: workouts, personal bests, total kg lifted, km run, body changes, streak. Shareable as an image (WhatsApp/Instagram). Trainers and owners see summaries only, following the existing privacy rules.
6. **Retention dashboard (owner and trainer).** For members who joined in a given month, the share still training at 30, 90 and 180 days. Split by trainer, class/troop and program. Also: active members trend and at-risk count trend.

### Later retention items (backlog)
7. **More warning signs** in the risk score: missed planned workouts, missed class roll calls, shorter sessions, pain flags, program finished with no new one assigned, membership ending within 30 days while not training.
8. **Membership end date** entered by hand on the member profile (until full memberships arrive in the payments/gym-management build).
9. **First-60-days watch.** New members get a stricter risk threshold and a highlighted "new member" tag for trainers.
10. **First-30-days journey.** Goal set on day 1; check-ins in week 1 and week 2; celebration of the first personal best; prompt for a trainer intro.
11. **Owner win-back list.** (Going into build 3, gym web app.) Inactive members with their trainer named, plus an owner-defined comeback offer text to send via WhatsApp link.
12. **Re-test days.** Benchmark workout every 4–6 weeks matched to the member's sport (e.g. 5 km time, estimated 1-rep max, HYROX stations), with the result compared with last time.
13. **Troop accountability.** Optional: a buddy or troop is told when a member misses a planned session. Team challenges where a missed session costs the team points.
14. **Gym rewards.** Gym defines rewards for points (free PT session, merchandise, shake), handed over at the desk; the app tracks points and redemptions.
15. **Anniversary badges.** 3, 6 and 12 months as a member.
16. **Exit reason.** (Going into build 3, gym web app.) One question when a member goes inactive or deletes their account: cost, time, injury, moved, lost interest, other. Owner sees totals.
17. **Trainer retention ranking.** (Going into build 3, gym web app.) Owner view ranking trainers by how long their clients keep training.
18. **Member reminders by push**, e.g. "You planned Mon/Wed/Fri, missed Wednesday", plus a streak-saver reminder. Needs push notifications (Blaze plan, build 10).
19. **WhatsApp automated reminders** through the WhatsApp Business API. Charged per message; later.
20. **Revenue at risk.** (Going into build 3, gym web app.) At-risk members × membership fee. Needs membership fees (payments build) or a fee entered by hand.

### Notes for building
- Keep privacy rules: owners see statuses, counts and summaries only, never weights, health data or trainer notes.
- Extend test/smoke.js for the risk score, pause mode, call-list outcomes and the dashboard; add rules tests for any new collections (call-list outcomes, exit reasons, pauses).
- Database rules will likely change; give Manas the full firestore.rules to paste after release.

## From Manas's notes (18 Nov 2026)

**Priority**
- **iPhone app ASAP.** Native iPhone app (TestFlight first, then App Store). Needs the Apple Developer Program (US$99/year). Replaces the "iPhone TestFlight" item under Later.

**Sign-up by sport**
- Sign-up asks for the user's sport (one main sport, optional second). The whole app environment changes with it, not just the plan:
  - exercise library, swap suggestions and templates show only what fits the sport (a triathlete never sees back squats unless they ask; a strength athlete isn't shown swim drills);
  - log screen fields fit the sport (pace, distance, splits, heart rate, rounds, time, weight);
  - Today screen, rings and weekly targets (e.g. swim/bike/run minutes for triathlon instead of lifts);
  - progress, trophies, milestones, challenge metrics and the trainer's view.
  - Sport can be changed later in Edit profile; a "general fitness" option keeps today's mixed layout.

**Events and community**
- Track events (races, competitions) as workouts.
- Event calendar of races people can browse, filtered from city → state → region → country → part of a continent → continent → world.
- Connect with others targeting the same event (HYROX, CrossFit etc.) and compare event prep; option to share event-prep progress; event leaderboard that isn't limited by location.
- Buddies: with permission, find and add buddies by email address.

**Progress by sport**
- Progress screens differ by sport instead of one fixed layout, showing what an athlete or trainer in that sport cares about. Cover every sport offered at sign-up:
  - General fitness / weight loss: workouts per week, body weight, waist, body fat, steps, cardio minutes.
  - Strength / powerlifting: squat, bench, deadlift estimated maxes, Wilks/DOTS-style total, volume, rep PBs.
  - Bodybuilding / physique: volume per muscle group, measurements, body composition, progress photos.
  - Olympic weightlifting: snatch, clean and jerk, front squat; technique-lift PBs.
  - HYROX: 1 km run splits and pace, each station time (ski, sled push, sled pull, burpee broad jumps, row, farmers carry, lunges, wall balls), Roxzone time, finish time.
  - CrossFit / functional fitness: benchmark workouts (Fran, Grace, Murph…), Open scores, gymnastics skills, lifts, engine (row/bike calories).
  - Running (5 km to marathon): pace, weekly distance, long run, race times, heart-rate zones, VO2 max.
  - Triathlon: swim pace per 100 m, bike power/speed and distance, run pace, weekly volume per sport, brick sessions, race splits and transitions.
  - Cycling: distance, speed, power (FTP), climbing, cadence.
  - Swimming: pace per 100 m, distance, stroke, intervals.
  - Obstacle racing (Spartan, Devil's Circuit, Yoddha): run pace, grip and carry tests, obstacle skills, race times.
  - Team sports (football, cricket, hockey, basketball, rugby): sprint, agility (5-10-5), jump, Yo-Yo or beep test, strength.
  - Racquet sports (tennis, badminton, squash, padel, pickleball): agility, sprint, jump, shoulder and core strength, endurance.
  - Combat sports (boxing, MMA, Brazilian jiu-jitsu, wrestling): rounds and conditioning, strength-to-weight, weight-class tracking.
  - Calisthenics: pull-ups, dips, push-ups, skills (muscle-up, handstand, front lever).
  - Rowing: 500 m split, 2 km time, stroke rate, distance.
  - Climbing / bouldering: grades sent, finger strength, pull-ups.
  - Yoga / mobility: sessions, mobility scores, consistency.
  - Older adults / rehab: balance, sit-to-stand, walking speed, grip strength, pain trend.

- Body tab: add HYROX, CrossFit and other event result reports.
- AI insights for trainers: correlate progress, event results, VO2 max, DEXA and other reports, and give the trainer insights. Build the AI logic and confirm it works (links to AI coaching under Later).

**Trainer tools**
- Build a workout once and send it to several clients; each client's weights and reps are set from their own history.
- Trainer approves a logged workout; an approved workout counts as attendance, so trainer and gym can track attendance for billing.
- AMRAP and other smart timers (EMOM, Tabata, For Time), with a landscape full-screen mode so the timer is as big as possible.
- Gym big screen: also show live heart rate, SpO2 and other wearable data; the coach chooses what to display (needs the wearables item).
- Classes: trainer schedules regular recurring classes (e.g. Mon/Wed/Fri 7 am) for the same group or sub-group of clients (troops), separate from one-off events; clients see their class schedule.

**Video coaching and paid plans (added 18 Nov 2026)**
- Video calls between client and trainer, in the app, to watch form live and give feedback. Options: a video provider's SDK (e.g. 100ms, Agora, Daily) for in-app calls, or a simpler first step that creates a scheduled Google Meet / Jitsi link per session. Calls logged against the client (date, length, notes).
- Suggested extra: clients record a short form-check video of a set and send it to the trainer for feedback later (no live call needed).
- Independent trainers (not linked to a gym) can sign clients up and bill them through the app.
- Client plans:
  1. Basic: app only (self-coached).
  2. Weekly check-in with an in-house trainer: one rate without video, a higher rate with a video call.
  3. Premium: a trainer on a video call for every workout.
- Needs: subscriptions and payments (e.g. Razorpay subscriptions with GST invoices), payouts to independent trainers with the platform's commission (e.g. Razorpay Route, needs trainer KYC), trainer availability and booking, and a server (Firebase Blaze). Shares the billing foundation with the gym management item.

**Gym management (web app and backend)**
- Web app for gyms and trainers (large-screen layout, no install; can be wrapped as a desktop app later if a gym needs entry gates, biometric attendance or receipt printers), with a proper backend, covering client and trainer data: missed sessions, progress alerts, member tenure, billing.
- Views: (a) existing clients who need a new program; (b) new clients and whether they've been given a program; (c) defaulters (overdue payments); (d) clients nearing the end of their membership.
- Memberships: monthly, quarterly, 6-monthly and yearly.
- Payments in the app with invoices for clients and gyms; tax (GST) calculated for accounting.

## White label: the app in a gym's own name (Manas, 15 Dec 2026; future, not in a build)
- Sell the app to gyms (or chains) under their own brand: their name, logo, colours, app icon and splash, welcome pictures, web address (e.g. app.theirgym.in) and their own Android app listing (and iPhone once that exists). Same features and code underneath.
- How (to work out): one code base with a per-gym brand file (name, colours, logo, links) picked at build time; CI builds one APK per brand with its own app ID (each white-label app needs its own ID, signing key and store listing; the main app keeps `com.strengthlog.app`). Web: one address per brand, or the same app reading the brand from the address.
- Data: either the shared Firebase project (simplest; the brand is just a gym id) or a separate Firebase project per big customer (data kept apart; more work and cost for each).
- Pricing: a set-up fee plus a higher monthly fee than the standard gym plan.
- Needs from Manas: decide shared vs separate data, Play Console developer account (and Apple account for iPhone), a first gym to pilot it.

## Later
- **Progress over years (history older than 6 months)** — IN BUILD 14 (agreed 18 Dec 2026). Since the security audit (Nov 2026) the app loads the last 6 months by default to keep database reads low; older history loads with "Load older history" on Progress and then stays on that phone. Make long-term progress work without that tap: multi-year charts, all-time PBs, and points/ranks/badges that keep counting workouts older than 6 months (today they're worked out from the records loaded, so an account older than 6 months would see its totals drop until older history is loaded). Likely approach: keep running lifetime totals and monthly summaries in the database, updated as records are saved.
- Email verification for new accounts: built, then switched off (Nov 2026) because Firebase's confirmation emails weren't arriving. Before switching it back on, send Firebase's emails through your own Gmail (Authentication → Templates → SMTP settings) or a custom domain, and show Firebase's error code if sending fails.
- **Wearable and health-app data (Google Health / Fitbit, Health Connect, Apple Health, Garmin, Strava, Oura, Whoop and others)**: bring in steps, heart rate and resting heart rate, sleep, workouts and cardio sessions (counting toward the cardio ring), body weight and VO2 max.
  - Android, recommended first route: Health Connect, read on the phone. One connection covers apps that write to it (Fitbit/Pixel via the Google Health app, Samsung Health, Oura, Whoop, Strava and others). Needs a Health Connect plugin in the Android app, a permissions screen and Play's Health Connect declaration, so it fits with Play Store readiness.
  - iPhone: Apple Health (HealthKit) needs the native iPhone app, so it follows the TestFlight item.
  - Cloud route: the Google Health API replaced the Fitbit Web API (switched off 2 Nov 2026); every scope is "Restricted" and needs Google's privacy and security review, and Google paused onboarding of new projects in October. Garmin, Oura, Whoop and Strava have their own APIs (Garmin needs business approval). Cloud routes need a server (Firebase Cloud Functions on the Blaze plan).
  - Ultrahuman Ring: writes sleep, heart rate, HRV, resting heart rate, SpO2, skin temperature, steps and workouts to Health Connect and Apple Health, so the Health Connect route covers it. A direct link is also possible through Ultrahuman's Partnership API (OAuth; base https://partner.ultrahuman.com/api/partners/v1, daily metrics endpoint; no workouts) but needs Partnership API access from Ultrahuman and a small server to hold the client secret and poll hourly.
  - Only with the user's health-data consent; privacy policy updated to name each connected service.
- Age verification: 18+ check at sign-up, and verifiable parental consent for under-18s under India's DPDP Act (needs email sending: Firebase Blaze plan + Cloud Function). Removed from the app for now; date of birth is asked but optional.
- Location-aware event suggestions (nearby races) and gym city for city-wide leaderboards.
- Firebase App Check: switch on together with Play Store readiness (Android check only works for apps installed from the Play Store).
- Play Store readiness: signed release bundle (.aab) with an upload key and Play App Signing, target Android 16 (API 36), decide the final app ID, store listing assets, Data safety and health declarations, 12-tester / 14-day closed test.
- AI coaching (Cloud Functions + Claude API): post-workout feedback, weekly review, trainer suggestions. Needs Anthropic API key and Firebase Blaze plan.

## Ideas (not yet requested)
- Privacy documents: terms for gyms using the app, a data-breach response plan (72-hour reporting), a data-retention rule for inactive accounts.
- Health report files on all devices: files uploaded to Firebase Storage so they appear on every signed-in device; trainer sees a file only when the report is shared. Needs Firebase's Blaze plan.
- Push notifications for trainer alerts and buddy high-fives (needs Firebase Cloud Messaging).

## Built (16 Dec 2026, build 13: gym web app, own points, new add and swap) — released as build-88 (16 Dec 2026)

1. **Gym web address:** `…/Primal-Strength/gym/` opens the gym sign-in, with its own name ("Primal Strength Gym") and icon when added to a home screen or desktop.
2. **Owner on a phone:** 4 tabs + More (Reports, Rewards, Settings…); computers keep the full side menu.
3. **Reports:** revenue by month, payment method, plan and person; GST by rate (CGST/SGST split); periods this/last month, quarter, financial year (from 1 April) or custom; CSV downloads. Front desk sees only today's cash by method.
4. **Update pop-up:** checks on every open; first time a pop-up with what's new and how to update, then a bar every open; "Later" only until the next open. Release notes come from `version.json` `notes`.
5. **Badge names on theme:** First Roar, Troop Regular, … (Silverback and Primal unchanged).
6. **Clear dashboard numbers:** every tile says what it counts; "check-in" instead of "visit".
7. **Smooth screens:** screen fade, sheet slide (off when the phone asks for reduced motion), grey loading placeholders instead of "Loading…".
8. **Own points and badges:** gym owner sets member points, trainer points (0 = off) and rank levels, and renames, re-numbers or switches off badges; trainers do the same for badges for their athletes. Trainer wins, then gym, then the app. Earned badges are kept. Rules changed: `gympub.game`, `trainers/{tid}/game/settings`, trainer point values checked against the gym's settings.
9. **New add and swap screens (designs 6 + 8):** tapping an exercise opens one menu: 3 quick swaps with your last weight, more swaps, change it for good, skip (with Undo), move up/down, video, note. Search understands short forms and small typos, shows a Best match with set choices (add), other matches in bold, and "+ Add as your own".

## Built (December 2026, build 11: trainer money and coaching tools) — released as build-74 (7 Dec 2026)
- Session packs: the trainer starts a pack on the athlete's overview (sessions, ₹ price, valid days, start date, whether no-shows and late cancels use a session, their UPI ID); marks each session Attended / No-show / Late cancel with Undo; sees sessions left, the no-show rate for the last 30 days and a "Time to renew" note at 2 sessions left or 7 days to go, with a ready WhatsApp message. The Athletes screen lists packs to renew and shows sessions left and high no-show rates. The athlete sees their pack on Today and, when it's time to renew, a UPI QR to pay the trainer directly.
- Trainer templates: "Save as my template" in the builder and on an athlete's program; "My templates" when starting a new program; delete there too.
- Share a workout on WhatsApp as text: athletes from the workout screen; trainers from each day of an athlete's program (to the athlete's number if they gave one).
- Training-volume trend: "Training volume dropping" card on the trainer's retention screen (last 3 weeks vs the 3 before, 25% or more), also on the call list and the athlete's status. Gym owners never see it.
- Database rules change (packs, templates; 22 new rule checks). Privacy policy 1.10 (no new consent).

## Built (December 2026, build 10: quick wins) — released as build-73 (7 Dec 2026)
- Race calendar, city board and DEXA hidden (switch `FEAT` in `www/index.html` to bring any back; the smoke test still tests them).
- Progress bars never start empty: questionnaire bar from about 20%, also on privacy and Save your plan ("Last step"); "3 questions to go", "Last question"; setup lists start with the finished step ticked and say "2 to go" past halfway; workout bar "Exercise 3 of 6" → "2 exercises to go"; new season starts with 10% of last season's points ("Carried over"); bar to the next rank; Monday–Wednesday "Last week" line by the rings.
- Welcome screen: a phone frame looping 4 real screenshots (Today, logging with the rest timer, progress, coach view) with captions; tap to see them large and swipe. Taken by the release build from made-up demo people (`tools/screens.js`); the committed pictures are kept if the build can't take new ones.
- One yellow button per screen (others turn plain automatically); fewer boxes on Today and Progress; bold heading font.
- "You're all set" with confetti after sign-up, plan name, Start my first workout.
- Database rules unchanged; no privacy policy change.

## Built (December 2026, onboarding build) — released as build-70
- Welcome screen with a picture of the app and the outcome ("Your coach's plan, in your pocket"), Get started / I already have an account; "Who are you?" first (athlete, trainer, gym owner, front desk).
- Athletes answer the questions before creating an account; "Save your plan" at the end asks only email and password. No name question (taken from the email unless they give one for their trainer).
- Trainer code is the first question; invite links (`?code=`) fill it in; codes given before the account exists connect automatically.
- One question per screen, moving on when an answer is tapped: 6 common sports + More, days and minutes separate, age bands instead of date of birth, sex as buttons, height and weight sliders with − / +, health data as its own question, strength numbers optional for experienced lifters only.
- Plan screen leads with the outcome (in the next 4 weeks), shows the first workout (all on request), no jargon; Start today or Start Monday.
- Privacy screen: one tick, country guessed with Change.
- Today, first days: Getting started list (first workout, weight, trainer, buddy) instead of quests, rings and points until the first workout.
- Trainers: WhatsApp invite, QR code, copy link; Get set up list. Gym owners: Set up your gym list with progress; WhatsApp share of the gym code; Import members from Excel/Google Sheets (paste) or CSV with preview, skipped rows explained, duplicates by phone.
- "Not getting updates" bar with Reload when a main live connection stops; offline note.
- Privacy policy 1.9. Database rules unchanged.

## Built (December 2026, classes and trainer points build)
- Class booking: trainers set the number of spaces on a class; athletes book from Today (spaces left), join a waitlist when it's full, cancel, and take a freed space from the waitlist. Trainers see bookings and the waitlist for each class this week; the roll call starts from who booked, and anyone booked but not ticked is recorded as a no-show.
- Team battles: a challenge for two or more troops can be a team battle; each troop is a team (first athlete is captain), ranked by its members' average so troop size doesn't matter. Athletes see the team table; winners get a Team champion badge.
- Weekly quests: trainers set this week's goals (workouts, cardio minutes, running km, mobility sessions, classes) for all their athletes, for one week or every week; others get an automatic quest from their plan. Progress on Today; completing a quest is worth 100 points.
- Streak freezes: every 4 weeks in a row earns a freeze (up to 2 saved); a missed week uses one instead of breaking the streak. Shown as ❄️ next to the streak; Today says when one was used.
- Trainer points and rewards: trainers at a gym earn points (values agreed with Manas): approvals and class attendance +2, follow-ups +5, athlete back training +25, athletes still training at 90 days +50 and 180 days +100, Hall of Fame records +20, enquiries they looked after that join +100, athlete progress +15 (personal best on a main lift, faster race, fitness test improved, waist or weight towards their goal; each at most once per 8 weeks), consistency +20, 8+ classes a month +10, races +20, completed challenges +10; at most 100 points per athlete per month from progress and engagement; points last 12 months. Owner gives bonuses and removes wrong entries; owner or desk redeems trainer rewards (bonus, swag, a day off) added on the Rewards page "for trainers". Trainers see their points, badges, history and the trainer rewards (Account).
- Trainer badges (bronze/silver/gold): Member keeper, Attendance, Comeback coach, Progress maker, Record setter, Recruiter, Event coach; shown to the trainer and the owner.
- Privacy policy 1.8. Database rules: class bookings, quests, trainer points (values and evidence checked), rewards "for", gympub trainer rewards, lead trainer.
- Architecture review fixes: a payment towards a balance now takes it down correctly (owing ₹1,000 and paying ₹400 leaves ₹600; it used to show ₹1,600); the balance is read from the database at the moment of saving, so two people at the desk can't overwrite each other, and a payment larger than the current balance is refused; a payment keeps one id while its sheet is open, so a double tap or a retry after a dropped connection can't record it twice. Health reports are now shared with a named trainer (`sharedTo`), and the database only lets that trainer read them, so a new trainer can never read a report shared with the old one. Switching off health data now searches the whole database (not just history on the phone), removes pain alerts sent to the trainer and the live workout copy, says honestly if something couldn't be removed, and retries next time the app opens (`healthErasePending`). Account deletion stops and says so if the person's own records couldn't all be removed, instead of claiming success.
- Also from the review: save status bar ("Saved on this phone · waiting to sync", "Synced", "Couldn't be saved · Retry", refused saves kept on the phone); rules published automatically on release and read back to check (`tools/publish-rules.js`, needs the `FIREBASE_SERVICE_ACCOUNT` secret); "please update" notice in the Android app (build number stamped by CI, `version.json` with `latest`/`min`); honest workout totals ("Workouts since …" with Load all, `totalSince` in the public summary); business rules moved into `www/js/core.js` with 40 unit tests; service handbook `docs/HANDBOOK.md`.
- 372 rule checks, 1,307 app checks and 40 unit tests pass.

## Built (December 2026, front office build)
- Check-in by QR code and card: scan box on the Check-in page for USB QR scanners and card readers (they type and press Enter), and a camera scanner (works on phones, tablets and laptops). Members' check-in QR in the app (Troop → Show my check-in QR code, once the owner has linked their record); printable member card with QR for members without the app; card numbers linked on the member record. Check-ins record how they were made (desk, QR, card). Android app asks for the camera only when scanning.
- Membership freeze (from date, days, reason, optional fee added to dues): the end date moves; "Frozen" status; check-in still works with a note. Upgrade: start a new plan today with credit for the unused days of the current one (shown on the receipt). Transfer: the rest of a membership moves to another member or a new person; the original member is marked as left.
- Pay by UPI: the gym's UPI ID in Settings; the payment sheet shows a UPI QR code with the amount for any UPI app, and a WhatsApp payment request. Money goes straight to the gym; the desk checks it arrived and saves the payment as usual.
- Leads and enquiries (new Follow-ups page, owner and front desk): name, phone, where they came from, interest, status (new, trial, following up, joined, lost with reason), next follow-up and trial dates, history notes; "Joined" opens the member form pre-filled and links the two. Owner: where members come from (90 days, conversion by source) and why enquiries were lost.
- Today's list (Follow-ups page): renewals (ending or ended within 7 days), balances due, birthdays (optional birthday on the member record), members not seen for 14 days (gyms using check-in), and enquiry follow-ups and trials, each with a ready WhatsApp message (owner can edit the messages in Settings) and a Done mark shared by everyone at the desk.
- Privacy policy 1.7. Database rules: leads, remind, new member fields (card, dob, freezes, xferNote), check-in `how`, payment `credit`. 329 rule checks pass.

## Built (November 2026, rewards build)
- Words: people who train are "athletes" (trainer's Athletes tab, sign-up "Athlete"); the gym side says "members". On-screen only.
- Gym points, earned only for verified visits: desk check-in, a workout or class the trainer approves (gym screen included), a friend who joins. Owner sets points per visit (default 10) and for a referral (default 200); owner can award or correct points. Ledger in the database, never edited.
- Rewards shop (gym web app → Rewards): owner adds rewards (points needed, what it costs the gym); front desk or owner searches a member, sees the balance and history, and redeems; owner sees what was redeemed this month and its cost. Members see their points, the rewards, how far they are from the next one, and recent points (Troop).
- Bring-a-friend: "Referred by" when adding a member; the referrer gets the bonus automatically on the friend's first plan payment; owner sees who brought whom. Members invite friends on WhatsApp and get a 🤝 Recruiter badge.
- Seasons: owner creates themed seasons (start, 4–12 weeks, visits needed for the badge). Season board (top 20 by season points) on the Rewards page and in members' apps (top 10); season progress on Today; 🏅 season badges for members who reached the target. Members can stay off the gym's boards.
- Hall of Fame: back squat, bench press, deadlift, overhead press (heaviest weight lifted), 5 km run, longest streak, in Open, Men and Women divisions. Trainers confirm records from the athlete's overview; shown in members' Troop tab, on the Rewards page and full screen on the gym TV (trainer: Troop → Show on the big screen; owner/desk: Rewards → Hall of Fame screen).
- Privacy policy 1.6 (no new agreement needed). Database rules: points ledger, rewards, memberlinks, fame, gympub extended, member referral fields. 315 rule checks pass.

## Built (November 2026, events and community build)
- Switching trainer. Gym owner: trainer detail → "Move clients" → pick clients, the new trainer, and "Keep history" or "Start fresh" → each client gets a request on Today and taps Accept (or "Not for me"); until then the old trainer stays. The owner sees Waiting / Said no and can cancel. Client: Settings → Trainer → "Switch to another trainer" lists the gym's other trainers (or enter any invite code), with the same keep/fresh choice. Old and new trainer get an alert; the old trainer's notes stay private to them; the program carries over; the gym's member record follows the new trainer. "Start fresh" means the database only lets the new trainer read records dated from the switch day (older shared health reports are un-shared); the client can share their full history later from Account.
- Race calendar (Troop → Race calendar; trainers: Troop → Race calendar): next 12 months, filtered City → State → Region (India: North/South/East/West/Northeast/Central) → Country → Part of continent → Continent → World, and by race type. Members and trainers add races (name, type, date, place, venue, organiser link); duplicates (same date, city and name) are refused; "Report a wrong listing" hides a listing after 3 reports; the person who added it can delete it.
- Race groups: "I'm doing this race" joins that race's group, open to everyone in the app wherever they live: goal time, result after the race (filled in from the event you logged that day), results leaderboard (fastest first), "Your prep vs the group" (workouts, distance and cardio minutes over 4 weeks, longest outing in 8 weeks; sharing can be switched off). "Make it my goal race" times the member's own program to race day.
- Today: "Your next race" and "Races near you" (one small look per phone per day).
- City board (Troop, opt in): weekly points board for everyone in the app in the same city.
- Buddies by email: "Friends can find me by my email" (off by default; only a SHA-256 fingerprint of the email is stored, and the database checks it is the person's own sign-in email); a friend types the email to add them.
- Weekly online look for races: GitHub Actions job (`.github/workflows/fetch-races.yml`, Sundays 21:17 UTC) runs `tools/fetch-races.js` (no packages) on the sources in `tools/race-sources.json`, which is **empty until Manas approves sources**. Needs the repo secret `FIREBASE_SERVICE_ACCOUNT`.
- Privacy policy 1.5 (no new agreement needed: everything new is opt in). Database rules: transfers, gympub, "start fresh" read limit, races and race groups, city board, email lookup. 268 rule checks pass.

## Built (November 2026, workout editing build)
- Searchable exercise picker everywhere an exercise is chosen (program builder, one workout to many, swap, add exercise): search as you type by name, muscle or equipment; filters by type and equipment; suggested swaps and recently used at the top; rows show muscles and equipment; "add your own exercise" when nothing matches.
- Clients during a workout: add an exercise, remove one (from the exercise's ⓘ menu), and start an empty workout (Workouts tab). Changes are saved on the workout and listed on the trainer's alert ("Added: …; Skipped: …").
- Self-coached clients edit or build their own program with the program builder (Settings → Program).
- Trainers on a client's Program tab: "+ Add exercise" and × per exercise, then "Just this session" (shown as "Added/Skipped for next session") or "Every week from now".
- Live: while a client trains, the trainer sees "Training now" on the client's overview (exercises and sets done) and can add or remove exercises; the client's phone applies them straight away with a notice and Undo; exercises already started aren't removed.
- "Something hurts? Tell my coach" during a workout (health consent only): where + 0–10 + note → trainer alert; opens the client's overview to adjust the live workout.
- Trainers delete workouts they logged on the gym screen (and their attendance) and remove one-off workouts they sent. Client-logged workouts stay the client's (database rule).
- Form videos: ▶ on every exercise in a workout and "How to do it" in its ⓘ menu. Trainers choose a video per exercise (Account → Form videos; YouTube, Vimeo, Google Drive or Instagram links only); clients see it embedded. Without one, a YouTube search for the exercise.
- Database rules: live workout doc (client writes, trainer may only add commands), trainer delete of their own gym-screen workouts, pain alerts, trainers' videos (host-restricted). 205 rule checks pass. Privacy policy v1.4.

## Built (November 2026, gym web app build)
- Gym owners and a new **Front desk** login get a web app with a side menu on big screens (front-desk PC, laptop, tablet) and bottom tabs on phones. Owner: Dashboard, Members, Check-in, Payments, Retention, Settings. Front desk: Check-in, Members, Payments, Account.
- Front desk joins with a front-desk code from the owner (Settings → Front desk); the owner sees who has access and can remove them at once. Front desk can't see gym figures, retention, settings, can't edit or delete payments, change plans, delete members or link app accounts (database rules).
- Members: the gym's own list, including people who don't use the app (name, phone, email, trainer, join date, notes); filters Current / Ending in 30 days / Overdue / Left; search as you type; app members not yet on the list are offered to add and link.
- Plans (owner sets name, length, price before GST). Settings: gym name, address, GSTIN (checked), GST rate (default 18%), SAC code, receipt prefix, win-back message.
- Payments recorded by hand (UPI, cash, card, bank transfer, reference); renewals start the day after the current membership ends; part payments leave a balance due; "balance due only" payments. Receipt numbers run in order per financial year (e.g. PGH/2026-27/0001); with a GSTIN the receipt is a tax invoice with CGST + SGST. Print (web) or send on WhatsApp. Payments page by month with totals by payment method, GST and .csv export (owner).
- Desk check-in: search by name or phone, one tap; warns when a membership has expired or a balance is due; today's visits. Check-ins give a training status for members who don't use the app.
- Owner dashboard: paid-up members, received this month, balance due; revenue at risk (monthly value of paid-up members who are slipping); to-do lists: need a new program, new without a program, overdue, ending in 30 days.
- Retention tab: trainer ranking (90/30/180-day retention, average membership length, follow-ups), win-back list with a WhatsApp offer, why members left (exit reasons). Members can give an optional reason when deleting their app account (sent to their trainer).
- Database rules: new gyms/{gid}/plans, members, payments, checkins, counters, staff; "desk" role. 187 rule checks pass. Privacy policy v1.3 (gym membership records), Play Data safety notes updated (purchase history).

## Built (November 2026, retention build)
- Personal risk score: each member is compared with their own usual training (average workouts a week over up to 6 earlier weeks, skipping paused weeks). At risk = last week clearly below their norm (e.g. 3 → 1), or a long gap for them, or 14 days with no workout; inactive after 30 days. The reason is shown ("1 workout last week; usually 3 a week"). Replaces the fixed 14-day rule on the owner dashboard.
- First-60-days watch: new members are flagged sooner (7 days, smaller drops) and tagged "New" for trainers and owners; new members with no workout after a week are listed too.
- Trainer weekly call list on Clients: "Members to contact this week", newest members first, with the reason, a one-tap WhatsApp link with a ready message (uses the member's number if they added one; Indian numbers get +91), and Called / Back training / Lost buttons. "Back training" drops them for the week; "Lost" hides them until they train again. Owner sees the outcomes.
- Pause / holiday: member (Settings → Pause / holiday) or trainer (client overview → Pause training) sets first and last day off and a reason. Streaks don't break, rings shrink for paused days, the risk status shows "Paused", and paused weeks don't count in the usual pattern. Owner sees only the dates. "Illness"/"Injury" reasons are offered only with health consent and are cleared if health data is switched off.
- Comeback week: after 10+ days off, the next 7 days are lighter (about a third fewer sets, about 10% less weight, 20% shorter runs/cardio). Banner on Today with "Train as normal instead"; trainer sees it on the client overview.
- Monthly report card: workouts, personal bests, total kg lifted, km run, cardio minutes, streak, weight/waist change. Shows on Today in the first week of the month, and on Progress for this and the last 3 months; "Share as image" (WhatsApp/Instagram on Android; on the web the image opens to long-press and save). Trainers see it on the client's Progress tab; owners don't.
- Retention dashboard: owner gets a new Retention tab; trainers open it from the call list. Members still training at 30/90/180 days by month joined; compare by trainer, class, troop (trainer only) and program; active and at-risk members per week for the last 6 weeks; trainer follow-up table for the owner.
- Membership end date: member (Edit profile) or trainer (client overview) enters it; trainers see "Membership ends in N days" for the last 30 days, owners see it in the client table.
- Anniversary badges: 3 months, 6 months and one year as a member.
- WhatsApp number (optional) in Edit profile, seen only by the trainer.
- Database rules changed: trainers may set a client's pauses and membership end date (and copy them to the client's summary); new trainers/{tid}/calls collection (trainer writes, gym owner reads). 149 rule checks pass. Privacy policy v1.2 and Play Data safety notes updated (optional phone number, pauses, follow-ups); no new consent needed.

## Built (November 2026, coach tools build)
- Workout timers: AMRAP (tap +1 round), EMOM, Tabata and For Time (Done button, optional time cap), with a 10-second countdown, beeps at every change and 3-2-1, pause, full screen and landscape (numbers fill the screen sideways). Open from Workouts → Timer, the rest-timer button in a workout, a "Timer" button on metcon/race-simulation groups, and the gym big screen. Result can be added to the workout notes.
- One workout to many clients: Clients → "Send one workout to several clients". Build it once, pick clients (or a whole troop), preview each client's weights and reps from their last 4 months (estimated max → working weight; bodyweight and holds at 75–80% of their best), then send as a one-off for a date or as a new day in their weekly program. Clients see one-offs on Today under "From your trainer".
- Approval = attendance: trainer approves a logged workout from the alert list or the workout itself; gym-screen workouts are approved automatically. Clients see "✓ Approved" but can't approve or un-approve themselves (database rule).
- Classes: new Classes tab for trainers. Recurring classes (days, time, length, place, start/end, all clients or selected troops); this week's schedule; roll call ("Take attendance"). Clients see "Your classes" on Today.
- Attendance report per month (workouts + classes per client), exported as .csv, for the trainer (Classes tab) and the gym owner (trainer detail) for billing.
- Coach challenges by sport: swim metres, cycling km, rowing metres, swim/bike/run minutes, combat rounds, races, climbing sessions, yoga/mobility sessions, best race time (e.g. HYROX, with an h:mm:ss target) and best fitness-test result.
- Database rules changed (classes, attendance, approval protection); 78 rule checks pass on the Firestore emulator. Privacy policy updated (gym owner sees attendance).

## Built (November 2026, sport build)
- Sign-up by sport: 19 sports (main sport plus optional second sport), asked in the coach questionnaire and editable in Edit profile; trainer is alerted when it changes and sees it in intake answers and the client list.
- The app adapts to the sport: exercise list and swap suggestions show exercises for the sport (search or "Show all sports" shows everything; trainers always see all); ready-made programs for the sport are listed first; 13 new sport programs (triathlon, cycling, swimming, weightlifting, obstacle racing, team sports, racquet sports, combat, calisthenics, rowing, climbing, yoga/mobility, older adults/rehab) and ~40 new exercises; the coach questionnaire builds a starter plan from the sport's program.
- Sport log: the Cardio tab ("Training log") offers the sport's session types with matching fields (distance, pace, metres and stroke, power, cadence, climb, stroke rate, splits, rounds, grades, effort); average heart rate on cardio exercises inside workouts; pace shown for runs, swims and rows.
- Weekly targets by sport on Today (e.g. swim/bike/run minutes, running km and long run, metres swum, rounds, sessions), editable in Settings; the ring is labelled for the sport.
- Progress by sport for all 19 sports (estimated maxes, powerlifting total with DOTS, weightlifting total, rep PBs, sets per muscle, measurements, pace trends, distance per week, HYROX run/station splits, benchmarks, test trends, heart-rate zones, rounds, strength-to-weight, weight class, grades, consistency…), shown to the trainer too; general stats stay below.
- Events as workouts: log races and competitions (HYROX with all run and station splits, running races, triathlon/duathlon splits, cycling, swimming, rowing, obstacle races, CrossFit Open, powerlifting/weightlifting meets, fights, matches, climbing comps). Each counts as a workout (streaks, rings, points, cardio minutes, running km) and alerts the trainer; results with PBs in Body → Event results; "Log your result" prompt after the event date.
- Sport fitness tests in Body (e.g. CSS, FTP, 2 km row, 5-10-5, Yo-Yo, max pull-ups, sit-to-stand), with trends in Progress. VO2 max, resting heart rate and pain tests need health consent.
- Privacy policy text updated for sport, race results and tests (no database rule change).

## Built (November 2026, privacy release)
- Privacy and consent screen before anything else: privacy policy agreement, date of birth (optional), country and city; separate optional health-data consent.
- Health data switch in Settings → Privacy; switching off deletes DEXA scans, reports, screening answers and pain scores and hides those features.
- Delete my account (password confirm) removes login, all records, public summary, buddy links, challenge entries; trainer is told and their notes are removed. Web page: delete-account.html.
- Privacy policy page (privacy.html), linked from the app and download page; not-medical-advice note on consent, questionnaire, plan and reports.
- Units by country (kg/lb, km/mi, cm/in, km/h/mph) with manual override; local running milestones by city/country; "Use my location" looks up the city once and stores only city and country.
- Database rules tested on the official Firestore emulator in CI (57 checks across clients, trainers, gym owners, strangers).

## Built (November 2026, build 26)
- Whole program viewable week by week (Workouts tab week picker; Today offers next week's workouts once this week is done).
- Today opens on your program (next workout, this week's list) and the rings, streak, rank and trophies.
- All cardio counts toward the weekly target, including cardio inside workouts; speed and incline logged for walks and runs; cardio settings (speed, incline, weekly incline increase, effort) in programs and the trainer builder.
- Screen stays on while the app is open; loud beep when rest ends, timer clears itself (no Done button).
- Swap suggestions by muscles worked and equipment, with equipment filter and one-tap swap for today or from now on.
- Change the weight and the target reps recalculate for the same effort.
- Edit profile in Settings; trainer alerted when goal, schedule, equipment or injuries change.
- Squad renamed Troop with the three-gorilla mark.

## Built (October 2026)
- Gym big-screen view: up to 6 clients side by side, log sets on the touch screen, saves to each client.
- Health reports: blood work, VO2 max, blood pressure and custom results with trends; share-with-trainer switch, off by default.
- DEXA-based balance work: weaker side (≥5% less lean mass) goes first with an extra set; replaces the fixed right-side bias.
- Master gym and owner dashboard: gym code for trainers, trainer KPIs, client status, retention, gym leaderboard — summaries only.
- Custom coach challenges and squads: 13 metrics plus custom mixes and exercise-specific challenges, squads, period presets, repeating challenges, targets.

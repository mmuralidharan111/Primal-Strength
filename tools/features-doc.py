import html, sys
E = html.escape
TITLE = "Primal Strength: Features for Gyms and Trainers"
INTRO = [
 "Primal Strength keeps members training, so they stay longer and renew. Members get a clear plan and a reason to come back every week. Trainers coach more people with less chasing. Owners see who is slipping before they leave, and run the front desk, payments and GST receipts from the same place.",
 "It runs as an Android app and as a website (which also works on iPhone), for four kinds of user: members, trainers, gym owners and front-desk staff. Gym owners see training summaries only, never members' body weight, health data or notes.",
]
S = []
def sec(name, blurb, rows): S.append((name, blurb, rows))

sec("Training for members", "What every member gets on their phone.", [
 ("Personal program", "Today's workout, the whole program week by week, and the sets, reps and weights to aim for.", "Members walk in knowing exactly what to do, so visits feel productive and trainers don't repeat themselves."),
 ("Coach questionnaire and starter plan", "New members answer a few questions (goal, experience, days, equipment, injuries, sport) and get a starter plan straight away. Includes a pre-exercise health screening.", "Members start training on day one, even before a trainer is assigned; the trainer gets the answers ready-made."),
 ("Fast workout logging", "One tap per set. Weights are suggested from last time; change the weight and the target reps adjust for the same effort.", "Logging takes seconds between sets, so members actually do it, and trainers get real data."),
 ("Rest timer", "Starts after each set, with a loud beep when rest ends. The screen stays on while the app is open.", "Keeps sessions moving at peak hours."),
 ("Searchable exercise library", "Search as you type by name, muscle or equipment, with filters. Members and trainers can add their own exercises.", "Faster program building for trainers, and no endless scrolling for members."),
 ("Smart swaps", "Swap an exercise for one that works the same muscles with the equipment that's free, for today or from now on.", "Busy machines at 7 pm no longer stop a workout."),
 ("Form videos", "A play button on every exercise. Trainers choose their own demo video per exercise; otherwise it shows a YouTube search.", "Fewer form questions, safer training, and the trainer's own videos keep the gym's coaching style."),
 ("Change a workout on the day", "Add or skip an exercise mid-workout, or start an empty workout. The trainer sees what changed.", "Real gym days don't go to plan; members keep logging instead of giving up."),
 ("Cardio and training log", "Walks, runs, rides, swims, rows and more, with speed, incline, distance, heart rate and pace. All cardio counts towards a weekly target.", "Members who mostly do cardio stay engaged too."),
 ("Body check-ins", "Weight and waist, with trends.", "Members see results beyond the mirror, which keeps them motivated."),
 ("DEXA scans and health reports (optional)", "Record DEXA scans, blood work, blood pressure and VO2 max. The weaker side gets extra work automatically. Shared with the trainer only if the member chooses.", "A premium service gyms can offer, with privacy members trust."),
 ("Progress", "Estimated maxes, personal bests, sets per muscle, distance and pace trends, and more, for every sport.", "Visible progress is the strongest reason members stay."),
 ("Ready-made programs", "General, strength and 13 sport programs (triathlon, cycling, swimming, HYROX-style, team sports, combat, yoga and mobility, older adults and rehab, and more). Self-coached members can build their own.", "Every member has a plan, even those without a trainer."),
 ("Works offline", "Workouts save on the phone without signal and sync later.", "Basement gyms and poor network don't lose a single set."),
 ("Metric or imperial", "Units follow the member's country, with a manual switch.", "Ready for members and gyms outside India too."),
])
sec("Motivation and gamification", "Reasons to come back every week.", [
 ("Points, ranks and levels", "Members earn points for workouts, cardio and personal bests and climb through ranks.", "A simple, constant reason to show up."),
 ("Streaks and weekly rings", "Weekly streaks and rings for workouts and cardio, frozen during a planned break.", "Habit-building that doesn't punish holidays or illness."),
 ("Badges and trophies", "Badges for milestones, including 3-month, 6-month and 1-year anniversaries.", "Celebrates loyalty at exactly the points members tend to drop off."),
 ("Personal-best celebrations", "Confetti and a summary when a member sets a new best.", "Turns progress into a moment members remember and share."),
 ("Strength score", "One number for overall strength, compared with body weight.", "An easy way for members to see improvement over months."),
 ("Local distance milestones", "Total distance shown as local journeys, for example \"Bengaluru to Mysuru\".", "Makes cardio feel like an achievement, in local terms."),
 ("Monthly report card", "Workouts, personal bests, kilos lifted, distance and streak for the month, shareable as an image on WhatsApp or Instagram.", "Members show off their progress, which is free marketing for the gym."),
 ("Training buddies and high-fives", "Add friends with a buddy code or by email (only if the friend allows it), see their week and send high-fives.", "Members with training friends skip fewer sessions."),
 ("Troop: challenges and weekly boards", "Trainer-set challenges (13 measures plus custom mixes and sport challenges) and a weekly points board for the trainer's group.", "Friendly competition keeps groups training together."),
 ("City board (optional)", "A weekly points board for everyone in the app in the same city.", "Wider competition for members who want it."),
])
sec("Sports, races and community", "For members training for a sport or an event.", [
 ("19 sports", "Members choose a main sport (and a second one). The exercises, programs, logs, weekly targets and progress screens adapt to it.", "Runners, swimmers, fighters and lifters all feel the app is built for them."),
 ("Races and competitions as workouts", "Log HYROX with every split, running races, triathlons, cycling, swimming, obstacle races, CrossFit Open, lifting meets, fights and matches. Each counts as a workout.", "Gyms can serve event athletes, a fast-growing market."),
 ("Sport fitness tests", "Sport-specific tests (for example 2 km row, FTP, max pull-ups, sit-to-stand), with trends.", "Trainers can test and retest members and show measurable progress."),
 ("Race calendar", "Races for the next 12 months, filtered from the member's city up to state, region, country, continent and the whole world. Members and trainers can add races.", "Gives members a goal date, the best motivator there is."),
 ("Race groups and results", "\"I'm doing this race\" joins everyone in the app doing that race: goal times, training compared with the group, and a results board after race day.", "Community around events keeps members training for months."),
 ("Goal race timing", "The member's program is timed to peak on race day.", "Members train with purpose, and the gym gets credit for their result."),
])
sec("For trainers", "Coach more people, with less chasing.", [
 ("Athlete list with live status", "Every athlete in one list, with a status (active, at risk, inactive, paused or new). Athletes join with the trainer's invite code.", "Trainers see at a glance who needs attention."),
 ("Program builder", "Build programs day by day with the exercise search, cardio settings and templates.", "Professional programs in minutes."),
 ("One workout to many athletes", "Build a workout once and send it to several athletes or a whole group. Each athlete's weights and reps are set from their own history.", "Group and semi-private training without writing ten programs."),
 ("Edit upcoming and live workouts", "Add or remove exercises for the next session or every week, and change an athlete's workout while they are doing it. The athlete sees the change with an Undo.", "Trainers adjust for pain, fatigue or a busy gym in real time, even remotely."),
 ("Alerts", "Notified when an athlete finishes a workout, changes their profile or reports pain during a workout.", "Trainers react quickly without checking every athlete."),
 ("Private notes", "Notes on each athlete that only the trainer sees.", "Better coaching, and nothing lost between sessions."),
 ("Gym big screen", "Up to 6 athletes' workouts side by side on a touch screen or TV; each athlete logs on their own column.", "Run small-group sessions from one screen."),
 ("Workout timers", "AMRAP, EMOM, Tabata and For Time, with beeps, countdowns and a full-screen landscape view.", "No separate timer app or wall clock needed for classes."),
 ("Classes and roll call", "Recurring classes (days, time, place), shown to athletes; one-tap attendance.", "Organised group classes and a record of who came."),
 ("Approval and attendance report", "Trainers approve logged workouts; approved workouts and classes form a monthly attendance report (.csv).", "Simple, trustworthy billing for PT sessions and classes."),
 ("Pause and holiday", "The trainer or member sets a break (travel, illness, work). Streaks and risk scores freeze.", "Members come back instead of feeling they've failed."),
 ("Comeback week", "After 10 or more days off, the next week is automatically lighter.", "Fewer injuries and less soreness, so returners stay."),
 ("Switch trainer", "Athletes can move to another trainer at the gym, keeping their history or starting fresh.", "Members stay with the gym even when they outgrow or change trainer."),
])
sec("Keeping members (retention)", "Spot who is slipping before they leave.", [
 ("Personal risk score", "Each member is compared with their own usual training, with the reason shown (\"1 workout last week; usually 3\").", "Early warning that is fair to both 3-a-week and 6-a-week members."),
 ("First 60 days watch", "New members are flagged sooner and tagged \"New\".", "The first two months are when most members quit; this is where attention pays off."),
 ("Weekly call list", "Each trainer gets a list of members to contact, with the reason, a one-tap WhatsApp message and Called / Back training / Lost buttons. The owner sees the outcomes.", "Turns retention into a 10-minute weekly routine."),
 ("Retention dashboard", "Members still training at 30, 90 and 180 days, by month joined, compared by trainer, class, group and program, with 6-week trends.", "Shows what actually keeps members, so the gym can do more of it."),
 ("Membership end dates", "Reminders when a membership ends within 30 days.", "Renewal conversations happen on time."),
 ("Trainer ranking", "Trainers compared on member retention, average membership length and follow-ups.", "Owners reward the trainers who keep members."),
 ("Win-back list", "Lapsed and at-risk members with a ready WhatsApp offer the gym writes.", "Recovers members who would otherwise be lost for good."),
 ("Why members left", "Exit reasons recorded at the desk or when someone deletes their app account.", "Fix the real reasons people leave."),
 ("Revenue at risk", "The monthly value of paid-up members who are slipping.", "Puts a rupee figure on retention, so it gets priority."),
])
sec("Gym web app: owner and front desk", "Runs in a browser on the front-desk PC, laptop, tablet or phone. No install.", [
 ("Front-desk logins", "Receptionists join with a front-desk code. They can add members, record payments and check people in, but can't see gym figures, edit payments or change plans. The owner can remove access at once.", "Staff do their job without seeing more than they need."),
 ("Member list", "All members, including people who don't use the app, with phone, plan, trainer, dues and last visit. Filters for current, ending soon, overdue and left. App users can be linked to their record.", "One list for the whole gym, replacing registers and spreadsheets."),
 ("Membership plans", "Monthly, quarterly, 6-monthly and yearly plans with prices before GST.", "Consistent pricing at the desk."),
 ("Payments and dues", "Record payments by UPI, cash, card or bank transfer. Renewals start the day after the current membership ends; part payments leave a balance due.", "No missed dues and no arithmetic at the desk."),
 ("GST receipts", "Numbered receipts per financial year; with a GSTIN they are tax invoices showing CGST and SGST. Print or send on WhatsApp.", "Professional, compliant receipts in seconds."),
 ("Payments page and export", "Payments by month with totals by method and GST, and a .csv export.", "Accounts and GST filing are quicker."),
 ("Desk check-in: QR, card or name", "Members check in by scanning their QR code (from the app or a printed member card), tapping a card on a reader, or by name or phone at the desk. Warns if the membership has expired, is frozen or money is due.", "Entry in a second, and dues get collected at the door."),
 ("Owner dashboard", "Paid-up members, money received this month, balance due, revenue at risk, and to-do lists: members needing a new program, new members without one, overdue and ending soon.", "The owner sees the whole business on one screen each morning."),
 ("Trainer performance", "For each trainer: members, active rate, workouts per member, adherence, personal bests, challenges and attendance.", "Manage trainers on results, not impressions."),
 ("Gym leaderboard", "The top members across the gym each week.", "Gym-wide buzz and recognition."),
 ("Move members between trainers", "When a trainer leaves, or a member needs a specialist, the owner moves members to another trainer, keeping history or starting fresh. Each member accepts in their app.", "Members stay with the gym when a trainer leaves."),
])
sec("Privacy, security and running costs", "", [
 ("Privacy built in", "Clear consent before anything is stored, a separate opt-in for health data, and a one-tap way for members to delete their account. Written for India's DPDP Act.", "Gyms can offer the app with confidence; members trust it with their data."),
 ("Owners see summaries only", "Gym owners and front desk never see body weight, measurements, health reports, pain scores or trainers' notes.", "Members are happy for the gym to use it."),
 ("Security-tested", "Every update is checked against 329 automatic security tests of who can see what, plus full security reviews and a safety filter on every screen.", "Member data stays private, and the gym's reputation stays safe."),
 ("Low running cost", "Runs on Google Firebase, on its free plan at current size.", "Affordable for gyms of any size."),
])
sec("Rewards, seasons and Hall of Fame", "Turns showing up into something members can see and spend.", [
 ("Gym rewards shop", "Members earn points only for visits the gym can vouch for (desk check-in, a workout or class the trainer approves, a friend who joins) and spend them on rewards the gym chooses: a free PT session, a protein shake, merchandise or money off renewal. The front desk redeems in seconds; the owner sees what was redeemed and what it cost.", "Points become real, which brings members in more often and drives PT and renewal sales."),
 ("Bring-a-friend", "Members invite friends on WhatsApp. The desk records who referred a new member, and the referrer gets bonus points automatically when the friend first pays, plus a Recruiter badge.", "New members at almost no cost, and the owner sees who brings them."),
 ("Seasons", "Themed seasons of 4–12 weeks (for example \"Monsoon Season\" or \"Road to HYROX\") with a season board, progress on members' Today screen and a badge for reaching the visit target.", "A fresh start for newcomers and a natural renewal moment."),
 ("Gym Hall of Fame", "Gym records (squat, bench, deadlift, overhead press, 5 km, longest streak; Open, Men and Women) confirmed by a trainer, shown in the app and full screen on the gym TV. Members can keep themselves off the boards with one switch.", "Pride in the gym, and something members talk about."),
])

sec("Front office", "Added December 2026: the everyday work of the front desk.", [
 ("Pay by UPI QR", "The payment screen shows a UPI QR code with the amount filled in, paid straight to the gym's own UPI ID from any UPI app, and can send a payment request on WhatsApp.", "Faster collection with no payment-company fees."),
 ("Freeze, upgrade and transfer", "Freeze a membership (the end date moves automatically, with an optional fee), upgrade to a bigger plan with credit for unused days, or transfer the rest of a membership to someone else.", "Handles everyday desk requests correctly without manual date or money calculations."),
 ("Leads and enquiries", "Record walk-ins, calls, Instagram and WhatsApp enquiries with follow-up dates, trial visits, notes and joined or lost (with the reason). See which sources bring members.", "Fewer lost prospects, and marketing spend goes where it works."),
 ("Today's follow-up list", "Every morning: renewals due, balances due, birthdays, members not seen in two weeks and enquiry follow-ups, each with a ready WhatsApp message the gym can edit and a Done mark shared by the desk.", "The desk knows exactly who to contact today, in minutes."),
])

def build(for_pdf):
    css = ""
    if for_pdf:
        css = """<style>
@page { size: A4; margin: 16mm 14mm 16mm 14mm; }
body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1b2430; font-size: 10pt; line-height: 1.4; }
h1 { font-size: 22pt; margin: 0 0 4pt; color: #14213d; }
.sub { color: #5a6472; margin: 0 0 12pt; }
h2 { font-size: 14pt; color: #14213d; margin: 18pt 0 2pt; border-bottom: 2px solid #f2a541; padding-bottom: 3pt; page-break-after: avoid; }
p.blurb { margin: 2pt 0 6pt; color: #5a6472; page-break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
th { background: #14213d; color: #fff; text-align: left; padding: 5pt 6pt; font-size: 9.5pt; }
td { border-bottom: 1px solid #dde1e6; padding: 5pt 6pt; vertical-align: top; font-size: 9.5pt; }
tr { page-break-inside: avoid; }
td.n { width: 22pt; color: #5a6472; } td.f { width: 120pt; font-weight: 700; } td.w { width: 34%; }
</style>"""
    out = [f"<html><head><meta charset='utf-8'><title>{E(TITLE)}</title>{css}</head><body>", f"<h1>{E(TITLE)}</h1>"]
    if for_pdf: out.append("<p class='sub'>Everything the app does for gyms, trainers and their members · 1 December 2026</p>")
    else: out.append("<p><i>Everything the app does for gyms, trainers and their members · 1 December 2026</i></p>")
    out += [f"<p>{E(p)}</p>" for p in INTRO]
    n = 0
    for name, blurb, rows in S:
        out.append(f"<h2>{E(name)}</h2>")
        if blurb: out.append(f"<p class='blurb'>{E(blurb)}</p>")
        out.append("<table border='1' cellpadding='5'><tr><th>#</th><th>Feature</th><th>What it is</th><th>Why it matters for gyms and trainers</th></tr>")
        for f, w, y in rows:
            n += 1
            out.append(f"<tr><td class='n'>{n}</td><td class='f'><b>{E(f)}</b></td><td>{E(w)}</td><td class='w'>{E(y)}</td></tr>")
        out.append("</table>")
    out.append("</body></html>")
    return "\n".join(out), n

d = sys.argv[1]
h, n = build(False); open(d + "/features-gdoc.html", "w").write(h)
h, n = build(True); open(d + "/features-pdf.html", "w").write(h)
print(n, "features")

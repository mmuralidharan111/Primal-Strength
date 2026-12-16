# Primal Strength: service handbook

What runs the app, who controls it, how releases work, and what to do when something goes wrong. Written for Manas, the gym's staff lead, and any developer who takes over. Keep it short and up to date. Last updated 2 December 2026.

## 1. What the service is made of

| Part | What it is | Where | Who controls it |
| --- | --- | --- | --- |
| Code | The app, tests, database rules, this handbook | GitHub: `mmuralidharan111/Primal-Strength` | Manas (owner). Backup person: _to fill in_ |
| Database and logins | Firebase project `primal-strength-a9ddf` (free Spark plan): sign-in and Firestore | console.firebase.google.com | Manas's Google account. Backup person: _to fill in_ |
| Android app | Signed APK, published on GitHub Releases | github.com/…/releases | GitHub Actions builds it; signing key below |
| Signing key | Proves new versions come from us, so phones accept updates | Repo secret `ANDROID_KEYSTORE_B64`; Manas holds a backup copy | Manas. **If this key is lost, installed apps can't be updated; everyone must reinstall.** |
| Website | Web version (also the iPhone option), download page, privacy policy | GitHub Pages: mmuralidharan111.github.io/Primal-Strength | Published by every release |
| Database rules | Who may read and change what | `firestore.rules` in the repo | Published by every release (see 3) |
| Rules key | Lets releases publish the rules, the weekly backup copy the database (and the race job add races) | Repo secret `FIREBASE_SERVICE_ACCOUNT` | Manas. Set and verified 4 Dec 2026 (see 3) |
| Backup password | Encrypts the weekly backups; needed to open one | Repo secret `BACKUP_KEY` + Manas's password manager | Manas. Without his copy, backups can't be opened (see 5) |

**Business continuity:** at least one other trusted person should be able to get into GitHub and Firebase (as a second owner, not by sharing passwords), and know where the signing-key backup is. Write their name above.

## 2. How a release works

1. Changes are tested on a branch; releasing means merging them into `main`.
2. GitHub Actions (about 10 minutes) runs, in order:
   - Unit tests: the business rules in `www/js/core.js`.
   - App test: `test/smoke.js`.
   - Database rule checks: `test/rules.test.js`.
   - Build: the signed Android app.
3. If everything passes, three things happen:
   - **Android app:** published as release `build-N`.
   - **Website:** updated.
   - **Database rules:** published and read back to confirm the live rules match the tested file.
4. Check the run on GitHub → Actions. The run's summary says whether the rules were published.

**Version numbers:** each build is numbered by GitHub (`build-N`). The website publishes `version.json` (`latest` = N). The Android app checks it every time it opens (and after 30 minutes in the background); offline it remembers the last answer:
- **Newer version out:** the first time, a pop-up with "What's new" and how to update; after that a slim bar on every open. "Later" hides it only until the next open.
- **Too old:** a "please update" notice that stays.

**Release notes:** before each release, edit `"notes"` in `www/version.json` by hand (up to 3 short lines in plain English, about 60 characters each). They show in the update pop-up. CI keeps them when it stamps the build number.

**Making old apps update:** set `"min"` in `www/version.json` to the oldest build allowed and release. Use this when a change would break older apps, for example a rules change they can't follow. The notice only reaches apps from build 8 onwards; older ones have no notice code.

## 3. One-time setup: automatic rules publishing

**Done on 4 December 2026** (the key was added and a test publish read the live rules back correctly). If the key is ever replaced, follow these steps again; until it works, releases warn "Database rules not published" and the rules must be pasted into Firebase by hand (Firestore → Rules → Publish).

1. Firebase console → ⚙️ Project settings → **Service accounts** → **Generate new private key**. A `.json` file downloads.
2. GitHub → the repo → Settings → Secrets and variables → Actions → **New repository secret**:
   - Name: `FIREBASE_SERVICE_ACCOUNT`.
   - Value: the whole contents of the `.json` file.
3. Delete the downloaded file from your computer.
4. If a release later says "permission refused": Google Cloud console → IAM → find the `firebase-adminsdk` account → add the role **Firebase Rules Admin**.

The same secret switches on the weekly race job.

## 4. When something goes wrong

| What people see | What staff do meanwhile | What the maintainer does |
| --- | --- | --- |
| Bar: "Saved on this phone · waiting to sync" for a long time | Nothing: the entry is safe on the phone; it sends when the internet is back. Don't uninstall or sign out. | If many people see it with good internet, check Firebase status and the free-plan limit (below). |
| Bar: "… couldn't be saved to the cloud · Retry" | Tap Retry. If it comes back, take a screenshot and tell the maintainer. | "The database refused it" usually means the live rules don't match the app: check the last release's rules step, re-publish. |
| App doesn't load data anywhere (Firebase down or free daily limit reached) | Front desk: paper register for check-ins, cash book for payments; enter them in the app later. Payments need a connection to make a receipt. | Firebase status page; Firebase console → Usage. The free plan allows 50,000 reads a day; it resets around 1:30 pm India time. If it's hit regularly, consider the Blaze plan. |
| A release broke something | Use the website or keep using the old app (don't update). | Undo the change on `main` (git revert) and push: a new build goes out. A rollback doesn't undo data already changed by the bad version; check and repair those records. |
| New APK won't install over the old one | Don't uninstall (that deletes on-phone-only data). | The build was signed with the wrong key: check the `ANDROID_KEYSTORE_B64` secret and rebuild. |
| Someone asks to delete their data | Point them to Account → Delete my account, or delete-account.html. | If they can't, delete their records in the Firebase console within 7 days and confirm by email (the promise on delete-account.html). |
| "Health data couldn't be deleted yet" | Nothing: the app retries on the next open. | If it persists, find `healthErasePending` on their user record and remove the pain fields by hand. |

## 5. Backups and restore

**How it works (from build 12, chosen 15 Dec 2026: the free route):**
- Every week (Monday 02:53 India time) the GitHub job **Weekly backup** (`.github/workflows/backup.yml`) copies every record in the database with `tools/backup.js` (all collections and sub-collections, values exactly as stored).
- The copy is gzipped and **encrypted with the `BACKUP_KEY` secret** (AES-256), checked that it opens, and kept as the run's artifact for **90 days** (about 13 weekly copies). The repository is public, so the unencrypted copy is never uploaded; the job stops before copying anything if `BACKUP_KEY` isn't set.
- Needs two repo secrets: `FIREBASE_SERVICE_ACCOUNT` (already set for the rules) and `BACKUP_KEY` (Manas's password; **he keeps a copy in his password manager: without it no backup can be opened**).
- The run summary shows how many records were copied per collection, and the week's **error reports from phones** (see below).
- Cost: each backup reads every record once (counts toward the free 50,000 reads a day; fine at today's size, check when the database passes ~30,000 records).
- **What could be lost:** up to a week of changes. Phones keep unsent entries; guest (no-login) users can save their own backup file in the app.

**Check it's working (monthly, 2 minutes):** GitHub → Actions → Weekly backup: the last run is green and its summary says "records copied". A red run sends GitHub's failure email.

**Restore (a Claude Code session does this; Manas gives the password):**
1. Download the artifact `primal-backup-YYYY-MM-DD` from the run (GitHub → Actions → Weekly backup → the run → Artifacts) and unzip it.
2. Decrypt: `BACKUP_KEY='…' openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 -pass env:BACKUP_KEY -in primal-backup-YYYY-MM-DD.json.gz.enc | gunzip > backup.json`
3. **First restore into the emulator** and look: `npx firebase emulators:start --only firestore --project demo-restore`, then in another terminal `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT=demo-restore node tools/backup.js restore backup.json`.
4. Only then, to the live database: `FIREBASE_SERVICE_ACCOUNT="$(cat key.json)" node tools/backup.js restore backup.json --to-live`. This writes every record from the backup over the live one (records created after the backup are kept, not deleted). Delete `backup.json` and the key afterwards.

**Restore test:** automatic. Every build runs `test/backup.test.js` on the emulator with made-up records: export, encrypt, wrong password refused, decrypt, wipe, restore, and every record must come back exactly. A real-data drill (step 3 above with the latest backup) every 3 months is still a good habit.

**Error reports (build 12):** when something breaks on a phone, the app sends a short technical note to the `errors` collection (what went wrong, screen, build, kind of phone; never names, emails, ids or health data; at most 5 a day per phone). Nobody can read them in the app. The weekly backup job lists them in its run summary and deletes those older than 28 days.

**Targets to agree with the gym** (suggestions):
- **How much recent work could be lost:** up to 1 week (daily needs the Blaze plan's backups).
- **How long the app can be down:** up to 1 day. Staff use paper meanwhile.

## 6. Handing over to another developer

- **Read first:** `CLAUDE.md` (how the app is organised), `docs/ARCHITECTURE.md`, `BACKLOG.md`.
- **Run the tests:**

  ```bash
  npm ci
  node test/unit.test.js
  node test/smoke.js
  npx firebase emulators:exec --only firestore --project demo-primal "node test/rules.test.js"
  ```

  The last one needs Java 21.
- **Business rules** (money, membership, sharing, health removal, totals, versions) are in `www/js/core.js`, with tests in `test/unit.test.js`. Change a rule there and its test together.
- **What must never change:**
  - The Android app ID `com.strengthlog.app`.
  - The signing key.
  - The Firebase project ID.

## 7. Incident log

Write one line per incident: date, what happened, who noticed, what was done, and anything to change.

| Date | What happened | Fixed by | Follow-up |
| --- | --- | --- | --- |
| | | | |

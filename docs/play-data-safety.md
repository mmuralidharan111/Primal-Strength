# Play Console: Data safety answers

Ready to paste into Play Console → App content → Data safety when the app goes on the Play Store. Matches privacy policy v1.11 (`www/privacy.html`). Re-check this file whenever the app starts collecting something new, and before switching on App Check with reCAPTCHA (see the end).

## Data collection and security

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (Firebase and BigDataCloud are HTTPS only) |
| Do you provide a way for users to request that their data is deleted? | **Yes**: in the app (Settings → Privacy → Delete my account) and on the web: https://mmuralidharan111.github.io/Primal-Strength/delete-account.html |
| Is your app's data shared with third parties? | **No.** Firebase (Google) and BigDataCloud only process data for the app (service providers, which Play doesn't count as sharing). Trainers and gym owners see data only after the user connects to them with a code, or accepts a move to another trainer at their gym (user-initiated). Race groups, the city board and "find me by email" are opt-in and visible to other app users. |

## Data types

For every type below: **Collected = Yes, Shared = No, Processed ephemerally = No** (unless stated), **Purpose = App functionality** (plus Account management where noted). Nothing is used for analytics, advertising, marketing or fraud prevention.

| Category | Data type | Required or optional | Purposes | What it is in the app |
| --- | --- | --- | --- | --- |
| Personal info | Name | Required | App functionality, Account management | Account name shown to the user's trainer, buddies and boards |
| Personal info | Email address | Required | Account management, App functionality | Sign-in; optionally a one-way fingerprint (SHA-256) so friends who know the email can add the user as a buddy |
| Personal info | User IDs | Required | App functionality, Account management | Firebase account ID |
| Personal info | Phone number | Optional | App functionality | WhatsApp number the member may add so their trainer can message them; seen only by their trainer |
| Personal info | Other info | Optional | App functionality | Date of birth, sex, height, sport, goal, experience, membership end date |
| Financial info | Purchase history | Optional | App functionality | Gym membership payments recorded by the gym's owner or front desk (amount, GST, method, receipt number); gym reward points and rewards redeemed; personal-training session packs (sessions, price, dates, attended / no-show / late cancel) and the trainer's UPI ID; no card or bank details |
| Health and fitness | Fitness info | Required | App functionality | Workouts, sets and weights, cardio, races and results (and, if the user joins a race group, goal, result and 4-week training totals visible to that group), fitness tests, body weight and waist, attendance, training pauses, follow-ups a trainer records (Called / Back training / Lost), gym desk check-ins |
| Health and fitness | Health info | Optional (separate health consent) | App functionality | DEXA results, health reports, pre-exercise screening answers, pain scores (including "Tell my coach" pain reports during a workout), resting heart rate and VO2 max tests |
| Location | Approximate location | Optional | App functionality | City and country (typed, or looked up once with "Use my location"); coordinates are rounded to about 100 m, sent to BigDataCloud once and not stored |
| App activity | Other user-generated content | Optional | App functionality | Workout notes and event notes |
| App info and performance | Crash logs / Diagnostics | Required (automatic) | App functionality (fixing bugs) | Error reports: error message, screen, app version, kind of device; no name, email, account ID or typed text; not linked to the user; deleted after about 4 weeks |

Camera: used only to read QR codes at the front desk; no photos or video are stored or sent. Not collected: precise location, card or bank details, messages, photos and videos, audio, files and docs (report files stay on the phone), calendar, contacts, web browsing, app info and performance (no crash or diagnostics SDK), device or other IDs.

## Other declarations to expect

- **Health apps declaration** (App content → Health apps): fitness and health tracking; no medical device claims (the app says it isn't medical advice).
- **Target audience**: 18+ (the app is not designed for children).
- **Ads**: the app contains no ads.

## Before switching on App Check (reCAPTCHA)

reCAPTCHA sends device and usage signals to Google to tell people from bots. When `APP_CHECK_SITE_KEY` is set, add **Device or other IDs: Collected, Required, purpose Fraud prevention, security and compliance** here, and add a line about reCAPTCHA to the privacy policy.

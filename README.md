# FeeDesk

FeeDesk is a local, single-administrator fee manager for a coaching institute. Teachers can sign in with individual permissions. Students can sign in to their own enrolment page and change their password. The app records money received and returned. No bank, card or UPI account is connected.

**Working on the code?** The [feature guide](docs/CODE_MAP.md) links each screen to its files and walks through how a payment reaches MongoDB.

## Examination setup and question bank

1. Sign in as administrator. Open **Examinations → Syllabus**, add a class subject and create a chapter. Topics are optional.
2. In **Teachers → Edit access**, select examination permissions, subjects and batches. Teachers start with no access. Selecting **All** includes future entries. Only staff with all-batch access can use shared questions. Give authors create and edit-own permissions. Reviewers need approval and answer-key permissions.
3. Open **Examinations → Add question**. Choose a single-answer MCQ or integer question. Wrap formulas in dollar signs. You can attach PNG, JPEG or WebP diagrams up to 500 KiB each and 2 MiB total per upload.
4. Save a draft or submit for review. A reviewer can approve it or request changes with a note. Only the administrator can approve their own work. Edits create new drafts and preserve older versions. Duplicate a question to change its subject or batch.

## Running a test

1. Go to **Examinations → Exam papers → Create paper**. Select the batches. For multiple batches use shared questions. Teachers need every assigned subject and batch, including **All batches** for shared questions.
2. Create sections manually or choose the six editable JEE practice sections. Pick approved questions, set the correct marks and wrong-answer penalty per section and save the draft. Section marks override question defaults. For the full practice preset, assign class subjects to Mathematics, Physics and Chemistry. Each group gets 20 MCQs and 5 integers (75 questions, 180 minutes). The short preset uses 4 MCQs and 1 integer per group (15 questions, 36 minutes). Both start with +4 and −1 marking. Use **Fill preset gaps** to sample approved questions without duplicates. Shortages are shown per section. Fill the remaining places or convert to custom sections before saving.
3. Preview the draft. Set **Opens at** and **Last start** in the displayed local timezone. The entire last-start minute is included. For **Start now**, the last start defaults to one test duration after opening if you leave it blank. Starting a scheduled paper early preserves its selected cutoff. The paper keeps approved versions when scheduled. Return a future exam to draft to edit it. Cancellation ends student access and preserves attempts.
4. Students sign in, open **My tests**, refresh at the start time and expand **Instructions**. Each new test gives each student the full duration from first entry. A one-hour test with an 8 AM to 11 AM entry window ends at 9 AM for an 8 AM entrant and noon for an 11 AM entrant. Students may resume after entry closes until their personal deadline. Existing fixed sittings keep their original deadlines. Students need a browser supporting fullscreen when the requirement is enabled. Use HTTPS or localhost.
5. Open **Monitor** for attendance, last sync, current position, answer counts and the latest 50 events per attempt. Live and scheduled exams refresh every 15 seconds while the monitor is visible. Filters cover batch, name, roll, student ID, connectivity and flags. A tab change can trigger more than one event. Treat these as review signals. A browser cannot detect every form of assistance.

In the test room, filter the question palette to find marked, unanswered or unvisited questions. The submit dialog lets you return to a section. Question times estimate time spent with the question visible. These estimates are informational only. The server controls the deadline.

Each student has one attempt. Reopen it in the same tab to resume. After switching devices, allow 45 seconds for the old connection to expire. Staff with the connection recovery permission can release a connection immediately from the monitor. Check the student identity first. This invalidates the previous connection. The student can reopen the test at the last saved position without restarting the timer. Answers auto-save, including answers marked for review. An interrupted connection retries while the tab stays open. At the deadline the server treats the last saved answers as final. Changes that never reached the server are lost. A cancelled test or a change of batch can end access.

### Connection interruptions

New windows check in every 10 seconds when idle. Detected connection failures cover the questions and block editing. The server counts time lost beyond 15 seconds since the last check-in, for up to two interruptions totaling at most 10% of the test duration or 120 seconds, whichever is shorter. The clock continues after the allowance runs out. Keep the exam tab open and focused. Losing focus, leaving fullscreen and switching tabs do not qualify. Check individual deadlines and credited interruptions in **Monitor**. A browser cannot prove why a connection failed.

Results remain private until new entry is closed and all attempts have finished, including any eligible pause time. No background timer service is required.

## Results, analysis and review

1. After the deadline open **Examinations → Results** and select a closed paper. The first request automatically grades attempts and stores scores. This avoids a background scoring job. Cancelled papers are excluded.
2. Use the batch filter to compare groups. Search by name, ID or roll number to find a student in the ranking. Expand the subject, section, chapter and question reports for response counts. Staff with student access can open the student's profile to see previously calculated results.
3. The default is **Private**. Choose **Publish scores only** for personal scores and comparisons. **Publish scores and solutions** also reveals questions, keys, explanations and diagrams in each student's original order. All participating batches share one release setting. **Hide results** stops future access. Material already viewed or copied cannot be recalled.
4. Students can open **My results** or **My tests → View result**. The progress chart compares percentages across the latest six published tests. The mean gives every test equal weight. Students retain their own published history after a batch transfer.

### Correcting an answer key

Open a closed paper under **Results**. If results are published, hide them first. In **Answer key and regrading**, choose the paper-order question, enter a corrected answer and optionally replace the explanation. Confirm to recalculate scores, ranks and averages across all participating batches. Check the new results before publishing again. Only the current paper changes. The original question bank entry is preserved. Restoring the original answer also restores its explanation and diagram. Changing the key hides the original solution and solution image for that question.

### Results permissions

Corrections require both **Correct private exam keys and regrade** and answer-key access. The separate recovery permission includes monitoring and does not allow changing marks.

Teachers need **View exam scores, ranks and analysis** with the paper's subject and batch access. **Publish or hide scores** includes viewing results. Releasing solutions additionally requires **View other authors’ keys and solutions**. Review the questions before releasing answers if you plan to reuse them in another test.

Section marking applies to the pinned version. Blank answers earn zero. Answered questions marked for review count normally. Wrong answers deduct the section penalty. Accuracy is the percentage correct among answered questions. Manual submissions and attempts automatically closed at the deadline count toward averages and ranks. Students who never entered are excluded. Equal scores share ranks (1, 2, 2, 4). The percentile is the percentage of participants at or below the score in that paper. No cross-session normalization is applied.

## Start on Windows

1. Install a current release of Node.js 22 or later that supports `--env-file-if-exists`. Install MongoDB Community Server and start the MongoDB service. Compass is optional.
2. Open a terminal in the project folder. On a fresh installation run `npm ci` once. To customize local settings, copy `.env.example` to `.env` if you do not already have one. Run `npm start` and keep the terminal open. In PowerShell you can use `npm.cmd`.
3. Open [FeeDesk](http://127.0.0.1:3000) or the address shown in the terminal.
4. On a new database, enter the private code shown in the terminal and create the administrator. Setup signs you in. On an existing database, use the existing administrator login.

Use Ctrl+C in the server terminal to stop. Run only one FeeDesk server per database.

The default MongoDB server is `mongodb://127.0.0.1:27017`. The database name is `feedesk1`. Keep your existing `.env`. The `MONGODB_DB` setting selects the database independently of the database path in `MONGODB_URI`. If the setup screen appears unexpectedly, check this setting before creating an administrator.

On phones the bottom bar opens Overview, Fees and Students when permitted. Use **More** for Batches, Teachers, Reports, Settings and Sign out. Tap the refresh icon beside the date to reload.

## Branding

Only the administrator can change the name, subtitle or logo in Settings. For a clear logo, use a 512 × 512 px transparent PNG with a small margin. PNG, JPEG and WebP are supported up to 5 MB and 16 megapixels. The browser fits the whole image onto a transparent 192 × 192 canvas. The server accepts the canvas pixels and generates a lossless WebP. The original file and its metadata stay out of the database. At startup, incompatible saved logos fall back to the site initial until an administrator selects a replacement.

## Data storage

Each student document holds the period ledger, payment splits, corrections, refunds, waivers and batch transfers. A single version-checked write updates all affected periods together on standalone MongoDB. Retry identifiers prevent a repeated submission from posting twice. If the network drops, retry the same form with unchanged details or check the student's history before starting a new payment.

## Students and rates

- Create a batch with a unique name, class and monthly fee before adding students.
- In **Students → Add student** choose the batch and joining date. Parent or guardian name and phone number are optional. Select **Set custom monthly fee** to enter a lower fee. Zero is allowed for a full concession. A custom fee stays fixed when the batch price changes.
- In **View details → Edit details**, change the custom fee or clear the checkbox to return to the batch rate. Price changes apply to future unbilled periods. Existing bills and previously booked advances keep their recorded prices. Use **Waive** to reduce a current balance.
- In **View details → Transfer**, select the new batch and choose whether to keep an existing custom rate. The original joining day stays in effect. **Changes** lists transfers and waivers. Batches with current or previous enrolments are retained.
- **Archive** stops future dues. Started periods remain payable. Previously collected advances remain in payment history and can be refunded. Unstarted archived periods add nothing to Total due.

## Student profiles and login

Select **Students → View details** for a bookmarkable profile. The browser Back button returns to the filtered list. Staff with fee access can open **Fees**, **Payments** and **Activity**. Total paid includes advances and deducts refunds. Activity includes transfers, payments, corrections, refunds, waivers and archiving.

- **Sign in** by checking **Student login** and entering the student ID and password. The ID is case-insensitive. Passwords are case-sensitive. Students see their own class, batch, roll number, joining date and password form.
- **New admissions** automatically receive a login. Only an administrator can specify a custom initial password. A blank password defaults to the student ID as printed. Students can keep this password, so anyone who knows the ID could sign in until it changes. Set private passwords before real exams.
- **Manage access** under **View details → More → Manage login** as administrator. Sign out all devices, disable or enable login, set a custom password or explicitly reset it to the ID. Resetting a password leaves a disabled login disabled. Changing login access preserves fees and enrolment. Archiving blocks sign-in.
- **Older students** can receive a login individually in Manage login. For bulk creation, verify the configured database before running `npm run create-student-accounts`. This creates missing accounts for active students using their student IDs as initial passwords and skips existing accounts. IDs shorter than the configured minimum require a custom password.
- Student accounts use the same MongoDB _id as the student record. Include the `student_accounts` collection when backing up. The `ST-` prefix is reserved for student IDs.

## Roll numbers and batch filters

Each batch starts at roll 1, including separate batches of the same class. On first use, existing students are numbered in order of joining date, then creation date and record ID for ties. New admissions take the next number even if backdated. Archiving reserves the number. A transfer gives the student a number in the destination batch. Returning to an earlier batch restores their previous number there.

Use **Batch** and **Roll no.** together in Students, Fees or the collection picker. Leaving the roll field empty shows the whole batch. Students and the picker use the current enrolment. Fees uses the batch and roll associated with the billed period. **Batches → View fees** opens all statuses for that batch. Totals cover every page matching the selected filters.

## Collecting fees

A student joining on 10 January has monthly boundaries on 10 February, 10 March and so on. The end date is the start of the next period. Short months use the last day, followed by the original joining day whenever available. The local calendar is Asia/Kolkata. A period becomes due on its first day. Unpaid balances remain due until paid or waived. Starting the app after time offline creates any missing periods.

1. Select **Collect fee** on Overview or Fees, or **Collect** next to a student or period.
2. Choose **Enter amount** to enter the money received without choosing months. The oldest unpaid balances are covered first. Any remaining amount goes to future periods in order, up to ten years ahead. Archived students can pay existing dues only.
3. To choose specific periods instead, use **Select months**. This is the default when opening an individual fee period. Select individual months, **Select all dues**, or open **Advance payments**. Check the payment breakdown before saving. In either mode, partial amounts are supported and only periods receiving money are booked as advances.
4. Choose the method, enter an optional note, and select **Collect payment**.

The **Fees** page opens on **Due**, which includes every started period with a remaining balance. **Paid** includes periods fully covered by payments or waivers. **All** also shows future periods with partial advances. Their balances are marked **Not due yet** until the period starts.

**Total due** adds up the remaining balances after payments and waivers. **Students with dues** counts each student once, even if they owe several months. **Collected this month** includes advances received this month and deducts refunds made this month. **Refresh** updates the dashboard after activity in another tab.

## Adjustments and reports

- **View details → Payments → Correct** changes the original amount or method with an optional reason. Enter the corrected total before refunds. Zero reverses a mistaken payment with no refunds. Corrections keep the previous values and apply to the original payment date. A corrected payment is confined to the months it originally covered.
- **Refund** records money already returned, starting with the latest payment allocation. A refund reopens the corresponding balance for active periods. The gross payment stays in its original date range.
- **View details → Periods → Waive** reduces all or part of a started period's remaining balance. Reasons are optional for waivers, refunds and corrections.
- **Reports** supports a day, month, calendar year, or inclusive date range. Net collection is corrected collections less refunds in the range. Advances count on the date paid. Discounts use the period start date. Waivers use the date granted. Total due always refers to today. Tables show the method, recorded batch name and daily totals.

### Staff activity

Administrators can filter **Reports → Staff activity** by date range, account and action. The list shows each collection, waiver, refund and correction as entered, newest first. Use the totals above it for the corrected financial figures. Staff filters only affect the activity list. Times are shown in India Standard Time.

The server saves the signed-in account ID, username and display name with each new action. Renaming, disabling or removing an account preserves this history. Older entries without a known account are marked as unrecorded. Administrators can also see who collected a payment under Recent payments and in each student's history.

## Teacher access

Under Teachers, choose Add teacher or Edit access. Subject, phone number and email are optional. Existing records need a username and password before first login. Usernames are case-insensitive and unique across accounts. The default minimum is five characters for teachers and ten for administrators. Use longer, unique passwords. Staff can change their own password in Settings. Students use the password form on their home page. The default student minimum is eight characters.

New accounts start without permissions. Only the administrator can assign permissions, disable accounts, reset teacher passwords, edit teacher profiles or change branding. Delegated teacher creation gives the new account no permissions. Fee actions include individual student records and payment history. The totals permission also enables the full fee list and reports. Someone with access to individual histories can still calculate totals manually. Student admission and editing include custom monthly rates.

## Administration

Sessions expire after 12 hours. Sign out on shared devices. To recover the administrator password, stop the server and run `npm run reset-admin` locally. Check the displayed database and username before typing `RESET`. Enter the new password twice. This signs out all sessions and keeps institute records. Protect access to the local terminal, database and `.env` file.

The default host is loopback only. Keep MongoDB private. For an HTTPS deployment configure private database credentials, `NODE_ENV=production` and an appropriate `HOST`. A new production database needs a private `SETUP_TOKEN` of at least 32 characters. Production mode does not display this value. Set `TRUST_PROXY=1` only for a verified single trusted reverse proxy. Production session cookies require HTTPS.

## Production checklist

- Include `package.json`, `package-lock.json`, `server.js` and the complete `server/` and `public/` folders. Include `scripts/` wherever you use `npm run reset-admin`.
- Install a supported Node.js release and run `npm ci --omit=dev` on the target system. Include optional dependencies for the platform-specific Sharp image encoder. Use `npm start` with a single running app instance.
- Configure HTTPS, `NODE_ENV=production`, the private MongoDB credentials and a separate production database. Set `MIN_PASSWORD_LENGTH=15` for password-only sign-in. This increases the minimum for new and changed passwords, including resets. Rotate existing short passwords before going live. The setting does not retroactively replace passwords.
- Keep the setup token private and remove it from the host after the administrator is created. Keep secrets, database dumps and backups outside the repository and the public directory.
- Allow a 200 KiB JSON request for the authenticated settings route. Authenticated question creation and revision requests allow 3 MiB for diagrams. Other JSON routes allow 64 KiB. Keep the site and API on the same origin. Configure static asset compression at the host if available. Avoid caching API responses.
- Use `GET /healthz` for process liveness. It does not test the database. Enable encrypted backups at the database host and verify that a restore works.
- Before release, run `npm audit --omit=dev` and `npm test`. Review tracked files for private values before pushing.

## Tests

Run `npm test`. The tests exercise month boundaries, Indian date rollover, rates, transfers, advances, payment adjustments, report totals and pagination. The integration test uses its own temporary standalone MongoDB instance and synthetic records. It runs if the default MongoDB 9 Windows executable is available or `FEEDESK_TEST_MONGOD` points to a local `mongod` executable. It checks storage, server restart, authentication, simultaneous submissions and retry handling.

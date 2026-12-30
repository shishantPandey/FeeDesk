# Where to change FeeDesk

Start with the screen or symptom below. For a display problem, check the browser file. For an incorrect value, check the API response in the browser's Network tab. If the value is already wrong there, follow the server links.

## Find a feature

| Screen or symptom                                                        | Browser                                                                                                                                                                                   | Server                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First setup or sign-in                                                   | [Login page](../public/js/pages/login.js), [session startup](../public/js/core/session.js)                                                                                                | [Setup code](../server/services/setup.js), [auth routes](../server/routes/auth.js), [sessions](../server/auth/sessions.js)                                                                                                                   |
| Overview totals and recent payments                                      | [Overview](../public/js/pages/overview.js)                                                                                                                                                | [Data route](../server/routes/overview.js), [summary](../server/reports/overview.js)                                                                                                                                                         |
| Due list, student grouping, month toggle or sorting on Fees and Overview | [Fee rows and toggle](../public/js/pages/fees.js), [month cards](../public/js/fees/display.js)                                                                                            | [Fee filters, grouping and pagination](../server/reports/fee-list.js)                                                                                                                                                                        |
| Monthly fee, joining date or a missing bill                              | [Student form](../public/js/pages/students.js), [student details](../public/js/pages/student-profile.js)                                                                                  | [Monthly boundaries](../server/fees/dates.js), [rates, billing and status](../server/fees/ledger.js), [daily updates](../server/services/school-data.js)                                                                                     |
| Collect fees or distribute an amount across months                       | [Student picker](../public/js/fees/student-picker.js), [collection dialog](../public/js/fees/collection.js)                                                                               | [Fee routes](../server/routes/fees.js), [allocation](../server/fees/payments.js), [paise and balances](../server/fees/money.js)                                                                                                              |
| Waiver, correction or refund                                             | [Adjustment forms](../public/js/fees/adjustments.js), [history](../public/js/fees/details.js)                                                                                             | [Payment changes](../server/fees/payments.js), [saving and retries](../server/services/student-actions.js)                                                                                                                                   |
| Student profile, links and tabs                                          | [Routing](../public/js/core/router.js), [profile](../public/js/pages/student-profile.js), [history](../public/js/student-profile/history.js), [styles](../public/css/student-profile.css) | [Profile calculations and pagination](../server/reports/student-profile.js)                                                                                                                                                                  |
| Student access and password resets                                       | [Manage login](../public/js/student-profile/manage-login.js), [student home](../public/js/pages/student-dashboard.js), [password form](../public/js/ui/password-form.js)                  | [Admin controls](../server/routes/student-logins.js), [account creation](../server/auth/student-accounts.js), [existing students](../scripts/create-student-accounts.js), [student profile and password endpoints](../server/routes/auth.js) |
| Admission, transfer or archive                                           | [Students](../public/js/pages/students.js), [confirmations](../public/js/events/confirmations.js)                                                                                         | [Student routes](../server/routes/students.js), [transfer rules](../server/fees/ledger.js)                                                                                                                                                   |
| Batches, prices or roll numbers                                          | [Batches](../public/js/pages/batches.js), [batch and roll filters](../public/js/ui/roster-filters.js)                                                                                     | [Batch routes](../server/routes/batches.js), [roll assignment](../server/services/roll-numbers.js)                                                                                                                                           |
| Teachers and permissions                                                 | [Teacher form](../public/js/pages/teachers.js), [visible controls](../public/js/core/permissions.js)                                                                                      | [Teacher routes](../server/routes/teachers.js), [access rules](../server/auth/permissions.js)                                                                                                                                                |
| Reports and staff activity                                               | [Reports](../public/js/pages/reports.js), [staff filters](../public/js/pages/staff-activity.js)                                                                                           | [Report routes](../server/routes/reports.js), [financial totals](../server/reports/financial.js), [activity log](../server/reports/activity.js)                                                                                              |
| Site name, display name or logo                                          | [Settings](../public/js/pages/settings.js), [branding](../public/js/ui/branding.js), [image preparation](../public/js/ui/logo.js)                                                         | [Settings route](../server/routes/settings.js), [logo processing](../server/services/logo.js)                                                                                                                                                |
| Change or reset a password                                               | [Settings](../public/js/pages/settings.js)                                                                                                                                                | [Password route](../server/routes/auth.js), [password helpers](../server/auth/passwords.js), [local admin reset](../scripts/reset-admin.js)                                                                                                  |

## Follow a payment

1. [Collection](../public/js/fees/collection.js) builds the dialog in `payForm`. Check `updateSelection` if the payment preview looks wrong.
2. [Form submission](../public/js/events/forms.js) builds the payload in `requestFor`. The [API client](../public/js/core/api.js) sends `POST /api/students/:id/payments`.
3. The [protected route](../server/http/protected-route.js) checks the session, permission and [allowed fields](../server/validation/forms.js). If the request is rejected, check the HTTP status and error message here.
4. The [fee route](../server/routes/fees.js) calls `collect` in [payments.js](../server/fees/payments.js). This function decides which periods receive money. The [student action](../server/services/student-actions.js) checks for retries, records who acted and saves the updated student in MongoDB.
5. The [session code](../public/js/core/session.js) refreshes the screen. If the saved splits are correct but totals differ, check the relevant calculation in [server/reports](../server/reports/).

## Shared code

- [server.js](../server.js) connects the database, creates shared services and registers routes. [Configuration](../server/config.js) reads environment settings. [Database connection](../server/db/connection.js) defines collections and indexes.
- [public/app.js](../public/app.js) starts the browser app. [Navigation](../public/js/ui/navigation.js) maps each page to its label, icon and view. [State](../public/js/core/state.js) holds the current selection and filters.
- For a button, find its `data-action` in [clicks.js](../public/js/events/clicks.js). For a search box or dropdown, check [filters.js](../public/js/events/filters.js). Shared fields, dialogs, icons and buttons live in [ui](../public/js/ui/).
- For a new form field, update the page, the [submitted payload](../public/js/events/forms.js), the [allowed fields](../server/validation/forms.js) and the matching [route](../server/routes/). Shared value checks live in [fields.js](../server/validation/fields.js).
- The server enforces permissions. Protected routes without a teacher access rule require an administrator. [HTTP middleware](../server/http/middleware.js) handles headers and request limits. [Errors](../server/http/errors.js) converts failures to API responses.

## Styles and small screens

[index.html](../public/index.html) loads the styles in order. Start with the feature stylesheet, then check responsive rules if the problem depends on screen width.

| What needs changing                                            | Stylesheets                                                                                                            |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Colors, fonts, sidebar and navigation                          | [Base](../public/css/base.css), [layout](../public/css/layout.css)                                                     |
| Shared controls, dialogs, inputs and settings                  | [Components](../public/css/components.css), [forms](../public/css/forms.css), [accounts](../public/css/accounts.css)   |
| Lists, payments and reports                                    | [Lists](../public/css/lists.css), [fees](../public/css/fees.css), [reports](../public/css/reports.css)                 |
| Tables turning into cards, compact navigation or phone spacing | [Container rules](../public/css/table-cards.css), [tablet](../public/css/tablet.css), [phone](../public/css/phone.css) |

## Run and check a change

Run `npm start` from the project root. Restart after server changes. Reload the browser after changing JavaScript or CSS. The browser loads ES modules directly, so there is no build step.

Use lowercase names with hyphens for new browser files, for example `public/js/fees/student-picker.js`. Import JavaScript with the `.js` extension and link new stylesheets in [index.html](../public/index.html). [Public file routing](../server/http/public-files.js) controls which paths the browser can load.

Run `npm test` for the full suite or `node --test test/ledger.test.js` for fee rules alone. See the [test setup](../README.md#tests) for MongoDB requirements. The [public file test](../test/public-files.test.js) runs without MongoDB.

## Examinations and question bank

- `server/exams/config.js` defines permissions, scope checks, question types and action rules. `server/auth/permissions.js` derives dashboard and bank visibility.
- `server/exams/storage.js` creates indexes for subjects, chapters, questions, question_versions, question_images, exam_papers and exam_attempts. Back up all seven collections together.
- `server/http/exam-route.js` checks the session and permissions independently of the fee queue. `server/routes/question-bank.js` handles syllabus updates, scoped queries, review, revision conflicts and private images.
- `server/exams/questions.js` validates content and converts diagrams to WebP. Each save inserts a version and conditionally links it to the question. Only linked versions are readable. Scheduled papers pin the approved versions.
- `public/js/question-bank/` contains dashboard and search, syllabus forms, the question editor, math preview, review controls and teacher scope inputs. Layout rules live in `public/css/exams.css`.

## Paper builder and student attempts

- `server/exams/papers.js` validates assignments and sections, computes exam and attempt states from server time and limits student responses to public question fields.
- `server/routes/papers.js` handles draft revisions, scheduling, manual starts, cancellation and monitoring. The server evaluates start and end times on each request. No cron job is needed.
- `server/exams/timing.js` defines the last allowed entry, personal deadlines, pause accounting and the latest possible close. The paper closes early for results after entry ends and all attempts are final. `test/timing.test.js` and `test/helpers/timing.js` cover the clock and the API flow.
- `server/routes/attempts.js` validates the current enrolment, protects diagrams and accepts sequenced saves. One attempt is stored per student and paper. Shuffling changes display order within sections. Responses always use the original zero-based paper index, including MCQ answers stored as strings from 0 through 3. Use attemptState for automatic closure, since submittedAt records manual submission only.
- `public/js/papers/` separates the builder, staff management, student listing, test room and save logic. New exam windows use 10-second idle heartbeats. Older fixed sittings use 20 seconds. `public/css/papers.css` handles the layouts.
- `test/helpers/papers.js` runs against the disposable MongoDB instance in the server integration suite.

## Examination results

- `server/exams/scoring.js` reads pinned keys, scores responses in canonical order, ranks attempts and produces the breakdowns.
- `server/routes/results.js` calculates and caches compact summaries on closed attempts when staff first request the report. Publication is controlled by the paper's release field and revision. The student routes check the authenticated student ID and current release setting on every request, including diagrams.
- `public/js/results/staff.js` shows rankings and staff controls. `history.js` and `display.js` render student performance and trends. `review.js` loads released questions in the student's display order. Styles live in `public/css/results.css`.
- `test/scoring.test.js` covers score calculations. `test/helpers/results.js` checks permissions, publication, privacy and review through the server integration suite.

## Paper selection, recovery and regrading

- `public/js/papers/presets.js` defines the two practice presets. `server/exams/selection.js` filters by staff permissions, selected batches, approved status and optional filters before sampling. Paper validation rechecks selected versions, section targets, question types and subjects on save and scheduling.
- `public/js/papers/room.js` stores the displayed question position and estimates time per question in canonical order. `sync.js` retries the same sequence after network errors. Time estimates are client-reported and never affect scoring.
- `public/js/papers/monitor.js` polls only when visible. `server/routes/papers.js` checks the last-seen timestamp before releasing an attempt and records the staff action. The next entry issues a fresh connection token.
- `public/js/results/corrections.js` edits private paper keys. `server/exams/corrections.js` stores overrides separately from pinned questions and increments the grading revision. The results route recomputes stale summaries and guards against older writes. The audit log includes actor, time, question and answer changes.
- Run `node --test test/scoring.test.js` for the synthetic 1,000-attempt scoring and ranking regression. The complete test suite includes disposable MongoDB checks for selection, reconnect, corrections, access controls and restoration.

# Test report

## 20 December 2026: Phase 5, copy of a chamber and deleting it

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test`, 3 times in a row | 279 of 279 passed each time, 23 files, real PostgreSQL and a real S3 server |
| Nothing left behind | A chamber with a row in **every** table that has a `firm_id`, read from the database itself, was deleted beside an equal one | 0 rows and 0 files left; the other chamber unchanged. A new table that is forgotten fails this test |
| Do the tests catch mistakes? | Removed 17 protections one at a time, such as the password, the waiting time, whose session the download belongs to | 16 failed a test at once. The 17th, leaving the files of a suspended chamber alone, had no test; it has one now |
| Flow in Chrome | Password, saving both files, wrong name, banner for owner and lawyer, SMS, cancelling, Super Admin, closed after the day | All passed, no server errors |
| Downloaded files | Opened with openpyxl, LibreOffice and Python's zipfile | All sheets and the Bangla file names are read correctly |
| Layout | Settings with the banner at 1440, 768 and 320 px | No sideways scrolling |

Also fixed: one older SMS test failed when the tests ran before noon. The code it tests was right.

Not checked: a chamber with many gigabytes of papers, Microsoft Excel itself, real R2, and a real SMS. The activity sheet shows the short English names of actions, such as `client.created`.

## 19 December 2026: Phase 5, landing page, privacy policy and terms

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 265 of 265 passed, 21 files, real PostgreSQL |
| Flow in Chrome | Landing page in both languages, prices switched on and off, draft and approved texts, sign-up from the page, a signed-in visitor | 24 of 24 checks passed, no server errors |
| API down | The landing page with an API address that does not answer | Still shown, with the support phone |
| Layout | Landing page at 1440, 1024, 768, 390 and 320 px; legal texts at 1440 and 320 px | No sideways scrolling |

Not checked: the legal texts by a lawyer, the printed policy, and how search engines show the page.

## 19 December 2026: Phase 5, two-step login and security review

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test`, 8 times in a row | 262 of 262 passed each time, 20 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed 20 protections one at a time, such as the code itself, its limits, whose device it is, and the password for the switch | A test failed each time |
| Every route closed | All routes in `docs/api-contract.md`, without a login, with made-up cookies, as an owner in the admin area and as an admin in a firm | All 401. A new test, so a new open route fails it |
| Flow in Chrome | New device, wrong code, known device, signing a device out, a clerk's own choice, English | 21 of 21 checks passed, no server errors |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar, documents, fees, reports, hearing SMS, notes | All passed |
| Layout | Login code at 320 px; settings at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

### What the review found, all fixed

| Weight | Problem | Fix |
|---|---|---|
| High | An owner's password alone opened the whole chamber | A code by SMS on a new device |
| Medium | A stranger could keep requesting codes for a number, and so keep its owner or the Super Admin from getting a login code | Login codes have their own limit |
| Medium | An owner who was removed could come back through an invitation sent earlier to another number | Their open invitations are cancelled |
| Medium | Ten wrong passwords kept the owner out for 15 minutes, again and again | A known device has its own limit |
| Medium | A web address in the firm name went into SMS to any number, in our name | Refused in the name |
| Low | If a script ever got into a page, nothing stopped it | The browser runs only our scripts, and pages send data only to us and the file storage |
| Low | Old codes, with phone numbers, and old sessions were kept for ever | Removed every day |

### Tried without success

Reading or changing another firm's data, another person's device cookie, guessing a code in parallel, using a password code for login, a script in a client's name, a fake `X-Forwarded-For` (on GitHub), and Super Admin reading cases (Row-Level Security and the routes both refuse).

Read in the code only: every SQL query passes its values as parameters. A search of the backend's git history for common key formats found none.

### Still open

- Whoever holds the phone, or takes over its SIM, can reset the password and sign in.
- A firm on trial can send 30 SMS with its own words to any number. The limit and the phone check at sign-up are the only brakes.
- Uploaded files are checked for their type, not for viruses.
- This was a review by the builder. Somebody else should test it before many firms use it.

The tests now use one server for each file. Before, each request opened a port, and many runs in a row could use them all up. The local database also keeps less write-ahead log (`max_wal_size` 96 MB), after it filled the owner's disk.

## 19 December 2026: Phase 5, server package, backup and restore

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test`, here and on GitHub | 239 of 239 passed, 18 files, real PostgreSQL |
| Dependency audit | On GitHub, in both projects | Passed, no high or critical issue |
| The whole server | `deploy/test/stack-test.sh` on GitHub: builds every image and starts them together | Passed: HTTPS, only Caddy reachable, sign-up and 3 clients |
| Faked address | Health check with a made-up `X-Forwarded-For` | Counted by the real address |
| Backup and restore | A test database with 10 firms here, and a new one on GitHub; both databases dumped and compared | Same tables, rules and rows, apart from login sessions, which GitHub does not compare |
| Backup protection | Another key, an existing database name, a wrong storage password, a wrong database password | All refused, with an error |
| Going live too early | Production settings without an SMS company | The API refuses to start |

Not tested: a real server, Cloudflare R2 with its lock rules, a real certificate, and `deploy/deploy.sh` as a whole. The earlier flows in Chrome were not repeated, because no page changed.

## 19 December 2026: Phase 4, notes, SMS templates and sending by hand

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 238 of 238 passed, 18 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed 21 protections one at a time, such as each permission, the feature lock, the client's refusal, the repeat check and "own notes only" | A test failed for 20. Nothing noticed a repeated request for another client; that test was added and now fails too |
| Old messages | The migration on a database that already had a hearing SMS | The message kept its case and got its client |
| Flow in Chrome | Templates, filled-in SMS, a refused SMS, a lost connection, notes, search, clerk, accountant, English | 28 of 28 checks passed, sent once |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar, documents, fees, reports, hearing SMS | All passed |
| Layout | 6 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

Not tested: a real SMS. No provider is connected, so messages are printed in the API's terminal.

Found and fixed: a hearing date that had passed without a result would have been filled in as the "next date".

The case page now makes about 13 requests to the API. The limit of 600 a minute, counted for each signed-in browser, leaves room for about 45 such pages. The script for clients and cases reached it by opening 50 pages within seconds, so it now pauses first.

## 19 December 2026: Phase 4, reports

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 212 of 212 passed, 16 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed eight rules one at a time, such as the money permission, leaving out cancelled payments, and months in Dhaka time | A test failed for seven. The eighth, counting only closed cases, is also kept by clearing the closing date when a case is opened again |
| Same numbers everywhere | Money of this month in the report and on the fees page, above the limit of a 4-byte number | Equal |
| Flow in Chrome | Empty report, full month, month before, wrong months, links, printing, lawyer, clerk, English | 12 of 12 checks passed, no server errors |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar, documents, fees, hearing SMS | All passed, no server errors |
| Layout | The report at 1440, 1100, 768, 390 and 320 px, and on A4 | No sideways scrolling; the month and the present fill a page each |

Found and fixed: on paper, the amounts ran over their labels and a card was cut between two pages.

## 19 December 2026: Phase 4, hearing SMS, and receipts by everyone at court

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 203 of 203 passed, 15 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed eleven protections one at a time, such as the hours, the client's refusal, the monthly limit, the hearing lock and "own receipts only" | A test failed for ten. The eleventh, the chamber's switch, is checked in two places, so the other one still held |
| Sent once | 5 runs at the same moment for 3 hearings | 3 messages |
| Flow in Chrome | Switching on, each state, sending, log, refusal by a client, clerk, accountant, English | 18 of 18 checks passed, no server errors |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar, documents, fees | Passed, no server errors |
| Layout | The new page at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

Not tested: a real SMS. No provider is connected, so messages are printed in the API's terminal.

Found and fixed: the list said "please call" without showing the phone number. Earlier reports below said that both projects pass lint, but the backend never had a linter; they are corrected.

## 18 December 2026: Phase 4, fees and receipts

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 186 of 186 passed, 14 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed seven protections one at a time: the firm lock, the due limit, the repeat check, the second-cancel check, the fee limit, the archived-client check, the cancelled-fee filter | A test failed each time |
| Payments at the same moment | 6 payments of 300 taka against 1000 due | 3 saved with receipts 1, 2, 3; 3 refused |
| Firm isolation | 8 changes and reads from another firm, and the same 8 signed out | All 404, all 401 |
| Flow in Chrome | Fee, part payment, lost connection after saving, receipt, print, cancelling, search, accountant, junior, another firm, English | 36 of 36 checks passed, no server errors |
| Amount in words | 1 to 99 in Bangla read one by one; larger amounts in both languages | Correct |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar, documents | 22 of 22, 31 of 31, 34 of 34, 41 of 41 and 35 of 35 passed |
| Layout | 6 pages at 1440, 1100, 768, 390 and 320 px; the receipt on A5 | No sideways scrolling; the receipt fits one page |

Found and fixed: the printed receipt ran onto a second A5 page. A search for receipt 2 also listed every case with a 2 in its number.

The case page now makes 10 requests to the API for a person who sees money. The limit of 600 a minute leaves room for about 55 such pages a minute. A test script reached it; a person should not.

## 18 December 2026: Phase 3, documents

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 169 of 169 passed, 13 files, real PostgreSQL and a local S3 server |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Storage rules | `npm run storage:setup` on the local S3 server | 8 of 8 passed: wrong size refused, no replacing, no reading without a link |
| Do the tests catch mistakes? | Removed five protections one at a time: the content check, the block on replacing a file, the firm lock, the finished-upload check, the case check | A test failed each time |
| Flow in Chrome | Upload with progress, stopping, network failure, open, download, wrong and disguised files, archive, search, accountant, another firm, English | 35 of 35 checks passed, no server errors |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases, tasks and calendar | 22 of 22, 31 of 31, 34 of 34 and 41 of 41 passed |
| Layout | 4 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

Found and fixed: the server log contained the full address of each request, and so the names and phone numbers people searched for. It now holds only the path.

## 18 December 2026: Phase 3, tasks, appointments and calendar

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 150 of 150 passed, 12 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed four protections one at a time: the active-member check, the feature check in the calendar, the lock on finished tasks, the case check | A test failed each time |
| Firm isolation | 12 changes from another firm, and the same 12 signed out | All 404, all 401. A link to another firm's case is refused by a foreign key |
| Flow in Chrome | Tasks, appointments, month and day view, moved hearing, accountant, features switched off, wrong dates, English | 41 of 41 checks passed, no server errors |
| Earlier flows in Chrome | Accounts, Super Admin, clients and cases | 22 of 22, 31 of 31 and 34 of 34 passed |
| Layout | 10 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

Found and fixed: a date that does not exist, such as 30 February in the address bar, broke the daily list page. Dialogs put the focus on the close button instead of the first field.

## 18 December 2026: Phase 3, clients, cases and hearings

| Check | How | Result |
|---|---|---|
| Type check; lint | Types in both projects; lint in the frontend only, because the backend has no linter | Passed |
| Tests | `npm test` | 136 of 136 passed, 11 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed four protections one at a time: the case lock, the archived-client check, the future-date check, Bangla text normalising | A test failed each time |
| Firm isolation | 15 requests from another firm, and the same 15 signed out | All 404, all 401. A link to another firm's client is refused by a foreign key |
| Flow in Chrome | Client, case, date, result with next date, closing, accountant, another firm, English | 34 of 34 checks passed, no server errors |
| Earlier flows in Chrome | Phase 1 and Phase 2 | 22 of 22 and 31 of 31 passed |
| Layout | 10 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

Found by the browser test and fixed: the limit of 300 requests a minute per IP address was too low. The dashboard makes about 9 requests, and mobile networks put many people behind one address, so ordinary users would have been locked out. Each signed-in browser now has its own limit.

Not solved: requesting SMS codes is still limited to 20 an hour per address, to control the SMS bill. Many new users on one mobile network could reach it. Decide on this with the real SMS provider in Phase 4.

## 18 December 2026: Phase 2, plans, limits and Super Admin

| Check | How | Result |
|---|---|---|
| Type check | `npm run typecheck` in both projects | Passed |
| Tests | `npm test`, 8 runs in a row | 112 of 112 passed each time, 9 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed four protections one at a time | Tests failed without the admin login check, the monthly limit, the team lock and the global switch |
| Super Admin flow in Chrome | Login in two steps, plan, feature off and on, limits, subscription change, grace, expiry, suspension, audit, language | 31 of 31 checks passed, no server errors |
| Phase 1 flow in Chrome | Repeated | 22 of 22 checks passed |
| Layout | 7 admin pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

One test failed now and then. The cause was a real fault: the overview counted firms at slightly different moments, so the numbers could disagree while someone was signing up. All counts now come from one moment, and a test that failed in 3 of 4 runs before the fix covers it.

No business module exists yet. The feature gate is proven with test routes, and on real routes with the team and SMS limits.

## 18 December 2026: Phase 1, accounts

| Check | How | Result |
|---|---|---|
| Type check | `npm run typecheck` | Passed |
| Tests | `npm test` | 75 of 75 passed, 6 files, real PostgreSQL |
| Dependency audit | `npm audit` | 0 vulnerabilities, after overriding `effect`, used by the Prisma command line |
| Do the tests catch mistakes? | Removed four protections one at a time | Tests failed without the code-attempt limit, the session check and the owner lock. Removing the explicit sign-out of disabled members changed nothing, because the status check on each request also blocks them |
| Full flow in Chrome | Sign-up, invitation, junior joins, access removed, rename, language, logout | 22 of 22 checks passed, no server errors |
| Layout | 5 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling, menu icons aligned |

### What the isolation tests prove

- Firm A gets 404, or only its own rows, for members, invitations, activity and firm switching of firm B.
- When code forgets the firm filter, PostgreSQL still hides and protects other firms' rows.
- The API role cannot change or delete the activity log.

## Known limits

- The frontend returns HTTP 200 with a "page not found" message for unknown addresses, because the loading screen is sent first.
- A visitor can fake their IP address if Next.js is open to the internet without a proxy that overwrites `X-Forwarded-For`. It is a blocker in the deployment check.

## Not tested

- A real Cloudflare R2 bucket. Run `npm run storage:setup` against it first
- A real printer
- Real SMS delivery: no provider is connected
- Firefox, Safari, a real phone, a screen reader
- Load and performance
- Production deployment

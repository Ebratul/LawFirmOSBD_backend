# Implementation plan

Each phase ends with something that works and has been tested. The owner approved the launch items, PostgreSQL with Prisma, manual bKash/Nagad first, Bangla by default, and the interface design on 18 December 2026.

| Phase | Result | Contents | Done when |
|---|---|---|---|
| 0. Foundation | Project ready to build on | Claude setup, docs, Express app, config, error handling, tests, UI preview | **Done** |
| 1. Accounts | A lawyer can sign up and invite a junior | Database, firms, users, login, OTP, roles, permissions, activity log, Next.js shell and design tokens | **Done.** Firm A cannot reach firm B's data in any test |
| 2. Control | Super Admin controls plans and features | Plans, features, overrides, limits, subscription states, Super Admin panel | **Done.** Switching a feature off blocks its API at once |
| 3. Daily work (**built**) | A lawyer can run a day in court from a phone | Clients, cases, court data, diary, hearings, calendar, tasks, documents | 3 to 5 real lawyers use it for a week |
| 4. Money and messages (**fees and receipts done**) | Dues are visible and reminders go out | Client fees, receipts, notification engine, SMS, communication log, reports | Hearing reminders arrive once, on time |
| 5. Launch | First paying firms | Subscription payment, landing page, privacy policy, terms, backup and restore test, security review | `deployment-check` passes |
| 6. AI | AI sold as an extra | Message, note and case summary; then OCR, document summary, extraction; then Q&A | Cost per firm is visible and limited |

AI comes after launch because it depends on real case data, OCR and the limits built in Phase 2.

A `rag_agent` from a separate repository will be integrated later, when the owner provides it. It should sit behind the AI module, so that permissions, limits and firm isolation still apply.

## Decided in Phase 2

- Order for every feature: switched off for everyone, then the firm's own override, then the plan. Otherwise off.
- Trial: 14 days, no grace. Paid plans: 7 days of grace. After that a firm can read everything but not add or change business data.
- Limits in the seeded plans are proposals. Prices are 0 and the paid plans are inactive until the owner sets them.
- A suspended firm is signed out at once. Its data is kept.

## Decided in Phase 3

- A case has at most one date without a result, its next date. Writing the result and setting the next date happen in one step. The database also enforces this.
- An open case without a next date, and a past date without a result, are shown in red on the dashboard.
- Nothing is deleted. A client is archived, which needs all their cases closed. A case is closed with an outcome and can be opened again.
- Everyone in the chamber sees every case. Only the head of chamber and lawyers can close one. The accountant can read but not change.
- Case type, court name and purpose are free text with suggestions, because courts name them differently. **A practising lawyer should check the suggestions and the court levels** in the frontend's `src/lib/suggestions.ts` and `messages`.

- The calendar stores nothing. It counts hearings, appointments and tasks where they live, so a moved date is right everywhere at once.
- A task has one person or nobody. Everyone in the chamber sees every task and can finish it. The accountant can also use tasks, but only read appointments.
- A task can link to a closed case, because work such as collecting a copy comes after the judgment.
- A finished task can be opened again. A cancelled task or appointment leaves every list, and its row stays in the database.

- Files are kept in a private Cloudflare R2 bucket. The browser sends them straight to R2, so large scans do not slow the API. Any storage with the S3 interface can replace it.
- Every file is opened through the API, which checks the person and the firm and then gives a link for 60 seconds. Someone who copies that link can use it until it ends.
- The accountant has no access to documents, because they are privileged.
- Documents are archived, never deleted. Archived files still use the firm's storage.
- The document categories are proposals. **A practising lawyer should check them.**

## Decided in Phase 4

- Dues are counted for each case, or for the client when there is no case. Payments are not tied to a single fee, because clients pay in parts toward the whole case.
- A payment cannot be larger than what is due. For an advance, the fee is added first.
- A payment is never changed or deleted; the database refuses it. A wrong one is cancelled with a reason, by a second row with the same amount below zero, on the same day.
- Only the head of chamber and the accountant see money. Lawyers, juniors and clerks do not. **The owner should confirm this**, because in many chambers the clerk collects cash.
- A fee can be lowered, for a discount, but not below what was received.
- The receipt is a page that prints on A5 or A4, or is saved as PDF by the browser. It has no place for a revenue stamp, VAT or tax. **An accountant should check what a receipt must show.**

## Left for later from Phase 4

| Item | Phase |
|---|---|
| SMS to the client about dues or a receipt | 4, with the SMS provider |
| Payment dates agreed in advance (instalments), and what is overdue | When lawyers ask for it |
| Expenses, monthly statement, export to Excel | After launch (approved list, later) |
| Address, phone and logo of the chamber on the receipt | With chamber settings |

## Left for later from Phase 3

| Item | Phase |
|---|---|
| Reminders before a hearing, an appointment or a due date | 4 |
| Deleting a document for good, to free its space | Needs the owner's decision |
| Removing unfinished uploads on a schedule; until then the firm's next upload does it | 4 |
| Virus scan of uploaded files | 5 |
| Document versions, expiry dates and sharing with clients | After launch (approved list, P1) |
| Recurring tasks, and a warning when two appointments overlap | When lawyers ask for it |
| Several clients in one case, and several people responsible for one case | When lawyers ask for it |
| Warning when a new client is the opposing party elsewhere, printable daily list, import from Excel | After launch (approved list, P1) |

## Left for later from Phase 2

| Item | Phase |
|---|---|
| Firms sending a bKash or Nagad reference themselves; until then the Super Admin records it in the note | 5 |
| A message to the firm before its subscription ends; until then only a banner | 4 |

## Left for later from Phase 1

| Item | Phase |
|---|---|
| Real SMS provider; until then codes are printed in the API terminal | 4 |
| Two-factor login, list of active sessions | 5 |
| Removing expired codes and sessions on a schedule | 4 |
| Shared store for rate limits, needed for more than one API instance | 5 |

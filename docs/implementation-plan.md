# Implementation plan

Each phase ends with something that works and has been tested. The owner approved the launch items, PostgreSQL with Prisma, manual bKash/Nagad first, Bangla by default, and the interface design on 18 December 2026.

| Phase | Result | Contents | Done when |
|---|---|---|---|
| 0. Foundation | Project ready to build on | Claude setup, docs, Express app, config, error handling, tests, UI preview | **Done** |
| 1. Accounts | A lawyer can sign up and invite a junior | Database, firms, users, login, OTP, roles, permissions, activity log, Next.js shell and design tokens | **Done.** Firm A cannot reach firm B's data in any test |
| 2. Control | Super Admin controls plans and features | Plans, features, overrides, limits, subscription states, Super Admin panel | **Done.** Switching a feature off blocks its API at once |
| 3. Daily work (**all but documents done**) | A lawyer can run a day in court from a phone | Clients, cases, court data, diary, hearings, calendar, tasks, documents | 3 to 5 real lawyers use it for a week |
| 4. Money and messages | Dues are visible and reminders go out | Client fees, receipts, notification engine, SMS, communication log, reports | Hearing reminders arrive once, on time |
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

Still to build in Phase 3: documents. They need a decision on file storage first.

## Left for later from Phase 3

| Item | Phase |
|---|---|
| Reminders before a hearing, an appointment or a due date | 4 |
| Recurring tasks, and a warning when two appointments overlap | When lawyers ask for it |
| Several clients in one case, and several people responsible for one case | When lawyers ask for it |
| Warning when a new client is the opposing party elsewhere, printable daily list, import from Excel | After launch (approved list, P1) |

## Left for later from Phase 2

| Item | Phase |
|---|---|
| Counting stored files against the storage limit | 3, with documents |
| Firms sending a bKash or Nagad reference themselves; until then the Super Admin records it in the note | 5 |
| A message to the firm before its subscription ends; until then only a banner | 4 |

## Left for later from Phase 1

| Item | Phase |
|---|---|
| Real SMS provider; until then codes are printed in the API terminal | 4 |
| Two-factor login, list of active sessions | 5 |
| Removing expired codes and sessions on a schedule | 4 |
| Shared store for rate limits, needed for more than one API instance | 5 |

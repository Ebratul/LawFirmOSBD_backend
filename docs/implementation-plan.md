# Implementation plan

Each phase ends with something that works and has been tested. The owner approved the launch items, PostgreSQL with Prisma, manual bKash/Nagad first, Bangla by default, and the interface design on 18 December 2026.

| Phase | Result | Contents | Done when |
|---|---|---|---|
| 0. Foundation | Project ready to build on | Claude setup, docs, Express app, config, error handling, tests, UI preview | **Done** |
| 1. Accounts | A lawyer can sign up and invite a junior | Database, firms, users, login, OTP, roles, permissions, activity log, Next.js shell and design tokens | **Done.** Firm A cannot reach firm B's data in any test |
| 2. Control | Super Admin controls plans and features | Plans, features, overrides, limits, subscription states, Super Admin panel | **Done.** Switching a feature off blocks its API at once |
| 3. Daily work (**built**) | A lawyer can run a day in court from a phone | Clients, cases, court data, diary, hearings, calendar, tasks, documents | 3 to 5 real lawyers use it for a week |
| 4. Money and messages (**done, except the real SMS provider**) | Dues are visible and reminders go out | Client fees, receipts, notification engine, SMS, communication log, reports | Hearing reminders arrive once, on time |
| 5. Launch (**server package, backup, restore, security review and landing page done; not yet on a server**) | First paying firms | Subscription payment, landing page, privacy policy, terms, backup and restore test, security review | `deployment-check` passes |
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
- Only the head of chamber and the accountant see the accounts: agreed fees, totals, and everyone's receipts. Only they can cancel a payment.
- Lawyers, juniors and clerks can take money and give a receipt in their own name, because clients hand cash to whoever is at court. They see what is due on that case and their own receipts. The person who took the cash cannot cancel it.
- A fee can be lowered, for a discount, but not below what was received.
- The receipt is a page that prints on A5 or A4, or is saved as PDF by the browser. It has no place for a revenue stamp, VAT or tax. **An accountant should check what a receipt must show.**
- A note of a call or meeting belongs to its writer: only they change it, and the head of chamber can remove it. Juniors and clerks write them too, because they take most calls.
- Lawyers decide the words of SMS templates; everyone at court can send one. The sender sees the finished SMS first.
- A client who refuses SMS gets none at all, not only no reminders.
- Hearing SMS is off until the head of chamber turns it on: it goes out in the chamber's name. A client can refuse it.
- It is sent the day before, from 10:00 to 21:00. Chambers sit in the evening and write the diary then, so a date entered at 8 pm still goes out.
- It names the chamber, the date, the case number and the court. It never names the other side or the subject, because others may see the phone.
- After a failure where the message may have arrived, it is not sent twice. The list shows in red whom to call.
- Reports are for the head of chamber, lawyers and the accountant. Lawyers see the work without the money. Juniors and clerks have no reports.
- A report shows one month beside the month before, and how things stand now. It stores nothing: every number is counted from the cases and receipts themselves.

## Decided in Phase 5

- Everything runs on one rented server with Docker. That is cheapest, one person can look after it, and it can move to another company within hours.
- A backup every 6 hours, not once a day, because chambers write the diary in the evening. At most 6 hours of work can be lost.
- The server can make backups but not read them. The owner keeps the key that opens them.
- A restore always makes a new database and never replaces one.
- Every push to GitHub builds the whole server and tests a backup and a restore.
- An owner always needs a code by SMS on a new device. Others choose. It comes by SMS and not from an app, because many lawyers use one simple phone, and a lost app would lock them out.
- This stops someone who learned the password. It does not stop someone who holds the phone or took over its SIM, because the password can be reset by SMS too. An authenticator app could be added for those who want more.
- A firm name cannot hold a web address, because it goes into SMS that we send.
- Codes are removed after a day, and sessions a month after they end.
- The landing page takes its prices from the plans. A plan appears there when the Super Admin gives it a price and switches it on.
- The privacy policy and terms are **drafts**. They say so on the page until `LEGAL_DATE` is set, and the server does not start without it.
- Whoever opens an account is told that they accept both texts. No separate record is kept; the date of the account shows it.
- An owner can download everything of the chamber, also after the subscription ended, so that nobody stays only because their files are with us. Records come as Excel, which chambers know, and papers in folders named after the client and the case.
- Only owners, and only after giving the password again, because one click carries out every client's secrets.
- An owner can delete the chamber. It waits 14 days, and every owner gets an SMS, because a chamber cannot get these papers back. Any owner can cancel. During those days all work goes on.
- A suspended chamber is not deleted, since it may be suspended because of a dispute or an order.
- After that nothing of the chamber stays except our own log of its account and payments, and the date with three numbers (clients, cases, documents).
- People who belong to no other chamber lose their account with it.
- The steps are in `docs/deployment.md`. **Where personal data may be kept should be checked by a lawyer before a server is chosen** (Personal Data Protection Act, 63 of 2026).

### How a chamber works, as assumed here

The owner asked on 19 December 2026 to decide by how an ordinary chamber in Bangladesh works. Two of these points have a source. The rest is general knowledge, so **a practising lawyer should confirm it**.

| Practice | Basis | Decision |
|---|---|---|
| A lawyer must tell the client promptly about money received for them, and keep it apart from their own | [Bar Council canons of 1969, chapter II, clause 6](https://aclawresearch.blogspot.com/2012/12/bangladesh-bar-council-canons-of.html), in an unofficial copy | Every payment gives a numbered receipt that cannot be changed |
| Clients miss hearings because nobody told them | [A case reported in July 2026](https://bdnews24.com/bangladesh/d783c2bd70b3) | Hearing SMS came before reports |
| The clerk (muhuri) and juniors take cash at court | General knowledge; no source found | They can give receipts, without seeing the accounts |
| One diary is shared by the whole chamber | General knowledge | Juniors and clerks go on seeing every case |
| The accountant does not need case papers | General knowledge | No access to documents |
| Case papers are kept for years, for appeals and copies | General knowledge; no fixed period found | Documents are archived, never deleted |

## Still to do in Phase 5

| Item | Waits for |
|---|---|
| Real SMS provider; the API refuses to go live without it | The owner's choice |
| Renting the server, domain and R2 | The owner's choice |
| Prices, support phone, name and address of the operator | The owner |
| Approval of the privacy policy and terms | A lawyer; the questions are below |
| An independent security test by somebody else, before many firms use it | The owner's choice |
| A message when a backup fails; until then `docker compose ps` shows it | An address to send it to |

### Questions for the lawyer

Read in the [official text of the Personal Data Protection Act, 63 of 2026](https://bdlaws.minlaw.gov.bd/act-print-1692.html) on 19 December 2026, by the developer and not by a lawyer:

| Section | What it seems to say | Question |
|---|---|---|
| 2(21) | Criminal proceedings and accusations, health and religion are sensitive | |
| 5, 7 | Consent, or a contract, or a need in legal proceedings. Section 7 is narrower for sensitive data | On what basis may a chamber keep facts about the **other side** of a case? |
| 8 | The chamber answers for what we do on its behalf | Is a separate agreement on data needed beside the terms? |
| 11 to 13 | Rights to see, copy, correct, withdraw and delete | May a client have papers deleted while a case or appeal is open? |
| 15(2) | What people must be told | Does the policy cover every point? |
| 19 | Records of processing for at least 5 years | Which records, and by whom? |
| 20 | The Authority must be told of a serious leak | Is there a time limit in the regulations yet? |
| 29(3), 29(4) | Data may go abroad with consent or for a contract, and only to suitable countries | Does the chamber's contract with us cover **its clients'** data? Are Singapore and Cloudflare R2 allowed? |
| 29(6) | The Authority must be told when much data on crimes is sent abroad | How much is much? |
| 1(3) | Sections 23 and 31 to 35 (complaints, fines) start later, by a notice in the Gazette | Has it been published? |

Terms that were chosen without advice: no money back for a month that has started, liability up to the last 3 months' payments, the courts of Dhaka, 15 and 30 days' notice.

## Left for later from Phase 4

| Item | Phase |
|---|---|
| Real SMS provider. It must throw `SmsRejected` only when the message was certainly not delivered | 4, when the owner chooses a company |
| Reports over a longer time, for one person, or as an Excel file | When lawyers ask for it |
| Handing over cash that a clerk or junior received, and how much each still holds | When lawyers ask for it |
| SMS to the client about dues or a receipt | 4, with the SMS provider |
| Payment dates agreed in advance (instalments), and what is overdue | When lawyers ask for it |
| Expenses, monthly statement, export to Excel | After launch (approved list, later) |
| Address, phone and logo of the chamber on the receipt | With chamber settings |

## Left for later from Phase 3

| Item | Phase |
|---|---|
| Reminders before an appointment or a due date (hearings are done) | 4 |
| Deleting a document for good, to free its space | Decided: not offered. See Phase 4 |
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
| Shared store for rate limits, needed for more than one API instance | 5 |

# API contract

Base URL: `/api/v1`. JSON only. Design rules: `.claude/rules/api-design.md`.

## Envelopes

Success (`meta` appears only on paginated lists). A `204` has no body.

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 57 } }
```

Error (`details` appears only for validation errors):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "body.name", "message": "..." }],
    "requestId": "7a55e7e6-..."
  }
}
```

`requestId` equals the `X-Request-Id` response header. Use it to find the matching server log.

## Signing in

Login sets the `lfos_session` cookie: `HttpOnly`, `SameSite=Lax`, 14 days, and `Secure` in production. The firm and role are read from the database on every request. A request that changes data must come from an origin in `CORS_ORIGINS`.

Phone numbers are accepted as `01712-345678`, `8801712345678` or in Bangla digits, and returned as `+8801712345678`.

Roles: `OWNER`, `LAWYER`, `JUNIOR`, `CLERK`, `ACCOUNTANT`. An owner has every permission below. See `src/config/permissions.ts` for the others.

## Endpoints

All are implemented. "Public" needs no session; "Signed in" needs one.

### Health

| Method and path | Access | Result |
|---|---|---|
| `GET /health` | Public | 200 `{ status, uptimeSeconds }`; 503 `DATABASE_UNAVAILABLE` |

### Prices

| Method and path | Access | Result |
|---|---|---|
| `GET /plans` | Public | 200 `{ trial: { days, features }, graceDays, plans[{ name, monthlyPricePoisha, features[{ key, limit }] }] }`. Only active plans with a price. A feature that is off for everyone is left out |

### Auth

| Method and path | Access | Body | Result |
|---|---|---|---|
| `POST /auth/signup/otp` | Public | `phone` | 202, same reply whether or not the number has an account |
| `POST /auth/signup` | Public | `phone`, `code`, `name`, `firmName`, `password` | 201 and a session; creates the firm with this person as owner |
| `POST /auth/login` | Public | `phone`, `password`, and `code` in the second step | 200 and a session, in the firm used last; or 202 `{ signedIn: false, resendAfterSeconds }` when a code was sent and is needed |
| `POST /auth/password/otp` | Public | `phone` | 202, same reply for unknown numbers |
| `POST /auth/password/reset` | Public | `phone`, `code`, `password` | 204; ends every session of this person, and forgets every known device but this one |
| `GET /auth/me` | Signed in | | 200 `{ user, twoStep: { enabled, required }, firm, role, permissions, firms, subscription, features }`; `firm.deletionDueAt` is set while the firm waits to be deleted; `features` lists what the firm can use now |
| `POST /auth/switch-firm` | Signed in | `firmId` | 204; 404 if not a member |
| `POST /auth/logout` | Signed in | | 204 |
| `PUT /auth/two-step` | Signed in | `enabled`, `password` | 204; 400 `WRONG_PASSWORD`, 409 `TWO_STEP_REQUIRED` for an owner who turns it off |
| `GET /auth/sessions` | Signed in | | 200, where this person is signed in: `{ id, userAgent, createdAt, seenAt, current }` |
| `DELETE /auth/sessions/:sessionId` | Signed in | | 204; signs that browser out and forgets it. 404 for someone else's |
| `POST /auth/sessions/end-others` | Signed in | | 204; every browser but this one |

A code has 6 digits, lasts 5 minutes, works once and allows 5 tries. A number can request one code a minute and five an hour. Login codes are counted apart from the codes that anyone can request, so a stranger cannot use up the owner's. Passwords have 10 to 128 characters.

**Known devices.** An owner of any firm, and anyone who turned it on, needs a code by SMS to sign in on a new browser. A browser is known for 90 days after its person used a code or a link from an SMS there. It holds one cookie for each person, because people in a chamber share a computer.

### Users, firm and team

| Method and path | Permission | Body | Result |
|---|---|---|---|
| `PATCH /users/me` | Signed in | `name` | 200 `{ id, name, phone }` |
| `PATCH /firm` | `firm:manage` | `name` | 200 `{ id, name }` |
| `GET /members` | `member:read` | | 200, the whole team, disabled members included |
| `PATCH /members/:memberId` | `member:manage` | `role`, `status` (one or both) | 200; `DISABLED` ends that person's sessions in this firm |
| `GET /activity?page&limit` | `activity:read` | | 200, newest first, paginated |

### A copy of the firm, and deleting it

Only for owners (`firm:manage`). No feature or subscription is needed, so a firm that stopped paying can still take its data and leave.

| Method and path | Body | Result |
|---|---|---|
| `POST /firm/export` | `password` | 200 `{ documents: [{ part, files, bytes }] }`, and a cookie that opens the two paths below for 60 minutes, in this session only; 400 `WRONG_PASSWORD` |
| `GET /firm/export/records` | | Excel file with every record, one sheet for each kind; 403 `EXPORT_PASS_NEEDED` |
| `GET /firm/export/documents/:part` | | Zip file with the documents, archived ones included, at most 500 MB or 2000 files in a part; 403 `EXPORT_PASS_NEEDED`, 404 `EXPORT_PART_NOT_FOUND` |
| `POST /firm/deletion` | `password`, `firmName` | 200 `{ deletionDueAt }`, the end of the 14th day in Dhaka. Every owner gets an SMS. 400 `WRONG_PASSWORD`, `WRONG_FIRM_NAME`; 409 `DELETION_PENDING` |
| `DELETE /firm/deletion` | | 204; any owner can cancel |

Until that time the firm works as before. After it nobody can sign in, and within about two hours every row and file is gone. While the Super Admin has suspended a firm, nothing is deleted; activating it starts a new 14 days. We keep our own log of the firm's account, with the payments it made to us, and the date and numbers of what was deleted.

### Invitations

| Method and path | Access | Body | Result |
|---|---|---|---|
| `GET /invitations` | `member:manage` | | 200, pending ones only |
| `POST /invitations` | `member:manage` | `phone`, `role` | 201; sends the link by SMS and cancels an earlier one for the same number |
| `DELETE /invitations/:invitationId` | `member:manage` | | 204 |
| `POST /invitations/lookup` | Public | `token` | 200 `{ firmName, role, phone (masked), hasAccount }` |
| `POST /invitations/accept` | Public | `token`, `password`, and `name` for a new account | 200 and a session |

An invitation lasts 7 days and works once. The API never returns its link, because having the link proves who owns the phone.

### Clients

Needs the feature `CLIENTS`, and `client:read` or `client:write`. A list is paginated and sorted by name.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /clients` | `search` (name, phone, contact), `archived`, `page`, `limit` | 200, with `openCaseCount` |
| `POST /clients` | `type` (`INDIVIDUAL`, `ORGANIZATION`), `name`, and optionally `phone`, `contactName`, `address`, `note`, `smsAllowed` (`true` for a new client) | 201 `{ id }` |
| `GET /clients/:clientId` | | 200 |
| `PUT /clients/:clientId` | Same as `POST`; a missing optional field is cleared, but a missing `smsAllowed` stays as it was | 204 |
| `POST /clients/:clientId/archive`, `/restore` | | 204; archiving needs every case closed |

### Cases

Needs the feature `CASES`, and `case:read`, `case:write` or `case:close` (owner and lawyer).

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /cases` | `search` (number, `123/2024`, either party, client's phone), `status`, `category`, `clientId`, `responsibleId`, `undated`, `page`, `limit` | 200, newest first, with `nextHearing` |
| `POST /cases` | `clientId`, `clientRole`, `opposingParty`, `category`, `courtLevel`, `district`, and optionally `caseType`, `number`, `year`, `courtName`, `lawSections`, `filedOn`, `responsibleId`, `note` | 201 `{ id }` |
| `GET /cases/:caseId` | | 200 |
| `PUT /cases/:caseId` | Same as `POST` | 204 |
| `POST /cases/:caseId/close` | `outcome`, `closedOn`, `closingNote` | 204; also cancels the next date |
| `POST /cases/:caseId/reopen` | | 204 |

`district` is a key from `src/config/districts.ts`. It is required, except in the Supreme Court, where it must be empty. A `number` needs a `year`.

### Hearings

Needs the feature `HEARINGS`, and `case:read` or `case:write`. A date is a plain `YYYY-MM-DD` in Dhaka.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /hearings` | `from`, `to`, `responsibleId`, `pending` (past dates without a result), `page`, `limit` | 200, by date, each with its case |
| `GET /cases/:caseId/hearings` | `page`, `limit` | 200, the diary, newest date first |
| `POST /cases/:caseId/hearings` | `date`, `purpose` | 201 `{ id }`; 409 if the case already has a next date |
| `PATCH /hearings/:hearingId` | `date` and `purpose` before the result; `purpose` and `result` after it | 204 |
| `POST /hearings/:hearingId/result` | `status` (`HELD`, `ADJOURNED`), `result`, `next` (`{ date, purpose }` or `null`) | 204; saves the result and the next date together |

### Tasks

Needs the feature `TASKS`, and `task:read` or `task:write` (everyone, the accountant included).

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /tasks` | `status` (`TODO` by default, `DONE`, `CANCELLED`), `assigneeId`, `caseId`, `dueOn`, `overdue`, `page`, `limit` | 200; waiting tasks by due date, others newest first |
| `POST /tasks` | `title`, and optionally `note`, `caseId`, `assigneeId`, `dueOn`, `urgent` | 201 `{ id }` |
| `PUT /tasks/:taskId` | Same as `POST` | 204; 409 when the task is finished |
| `PUT /tasks/:taskId/status` | `status` | 204; sending the same status again changes nothing |

### Appointments and calendar

Needs the feature `CALENDAR`, and `calendar:read` or `calendar:write` (the accountant can only read). Times are `HH:MM`, 24 hours, in Dhaka.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /appointments` | `from`, `to`, `clientId` (also through a case), `caseId`, `memberId`, `page`, `limit` | 200, by date and time, without cancelled ones |
| `POST /appointments` | `title`, `date`, `startTime`, and optionally `endTime`, `place`, `note`, `clientId`, `caseId`, `memberId` | 201 `{ id }` |
| `PUT /appointments/:appointmentId` | Same as `POST` | 204 |
| `POST /appointments/:appointmentId/cancel` | | 204; cannot be undone |
| `GET /calendar` | `from`, `to` (at most 62 days), `memberId` | 200 `[{ date, hearings, appointments, tasks }]`, only days that hold something |

The calendar leaves out hearings or tasks when the firm does not have that feature. With `memberId` it counts hearings of the cases that person is responsible for.

### Documents

Needs the feature `DOCUMENTS`, and `document:read` or `document:write` (everyone except the accountant). PDF, JPG, PNG, DOC and DOCX, up to 25 MB.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /documents` | `search`, `category`, `clientId` (also through a case), `caseId`, `archived`, `page`, `limit` | 200, newest first, only finished uploads |
| `POST /documents` | `fileName`, `size` in bytes, `title`, `category`, and optionally `caseId` or `clientId`, not both | 201 `{ id, upload: { url, headers } }` |
| `POST /documents/:documentId/finish` | | 204; the document appears in lists |
| `GET /documents/:documentId/file` | `download` | 302 to a link that works for 60 seconds |
| `PUT /documents/:documentId` | `title`, `category`, `caseId`, `clientId` | 204 |
| `POST /documents/:documentId/archive`, `POST /documents/:documentId/restore` | | 204 |

The file does not pass through the API. To upload: call `POST /documents`, send the file with `PUT` to `upload.url` with exactly `upload.headers`, then call `finish`. The upload link works once, for 10 minutes, and only for a file of the stated size. `finish` reads the start of the file and refuses it when the content is not what the name says. An upload that is not finished within an hour gives its space back when the firm next uploads something.

Archived documents still count toward the storage limit.

### Fees and payments

What a client owes the firm and pays it. Not the same as what the firm pays us, which is under Subscription. Needs the feature `FEES`, and `fee:read` or `fee:write` (owner and accountant).

Lawyers, juniors and clerks have only `payment:receive`. It opens the endpoints marked *. They can take money and give a receipt, and read only the payments they received; another one is a 404.

Money belongs to one case, or to one client for work without a case. Due = fees that are not cancelled - payments, and it is never below zero. Amounts are integer poisha, at most one crore taka each.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /fees/totals` | `caseId` or `clientId` (with all their cases); neither for the whole firm | 200 `{ agreedPoisha, paidPoisha, duePoisha, paidTodayPoisha, paidThisMonthPoisha }` |
| `GET /fees/due` * | `caseId` or `clientId` | 200 `{ duePoisha }` of that one account |
| `GET /fees/dues` | `caseId`, `clientId`, `search` (as in `/cases`), `page`, `limit` | 200, cases and clients that owe money, largest first, with the client's phone |
| `GET /fees` | `caseId`, `clientId`, `page`, `limit` | 200, newest first, without cancelled fees |
| `POST /fees` | `caseId` or `clientId`, `title`, `amountPoisha`, `agreedOn` | 201 `{ id }` |
| `PUT /fees/:feeId` | `title`, `amountPoisha`, `agreedOn` | 204 |
| `POST /fees/:feeId/cancel` | | 204; cannot be undone |
| `GET /fee-payments` * | `caseId`, `clientId`, `search`, `from`, `to`, `page`, `limit` | 200, newest first. `cancelled` is `null` or `{ reason, at, by }` |
| `POST /fee-payments` * | `requestId`, `caseId` or `clientId`, `amountPoisha`, `paidOn`, `method` (`CASH`, `BKASH`, `NAGAD`, `BANK`, `CHEQUE`, `OTHER`), and optionally `reference`, `payerName` | 201 `{ id }` |
| `GET /fee-payments/:paymentId` * | | 200, everything on the receipt |
| `POST /fee-payments/:paymentId/cancel` | `reason` | 204; cannot be undone |

- `requestId` is a UUID made by the browser for each payment. Sending the same one again returns the first payment and saves nothing new. With other details it gives 409.
- Receipt numbers are 1, 2, 3 in each firm, without gaps. A cancelled payment keeps its number.
- A `search` of up to 6 digits in `/fee-payments` means that receipt number only. Find a case with its year, `123/2026`.
- `duePoisha` of a payment is what was due just after it, and `payerName` is kept as written, so a receipt never changes.

### Hearing reminders

An SMS to the client the day before a hearing. Needs the feature `COMMUNICATION`, and `sms:read` (everyone but the accountant). Only `firm:manage` can change the setting.

| Method and path | Body or filters | Result |
|---|---|---|
| `GET /reminders/settings` | | 200 `{ enabled, sms: { enabled, used, limit }, sample, sampleParts }` |
| `PUT /reminders/settings` | `enabled` | 204 |
| `GET /reminders/tomorrow` | `page`, `limit` | 200, tomorrow's hearings, each with its case, the client's phone and a `state` |

- `state` is the result of the message (`SENDING`, `SENT`, `FAILED`, `UNKNOWN`), or why there is none: `WAITING`, `OFF`, `NO_PHONE`, `NOT_ALLOWED`, `TOO_LATE`.
- The API process looks every minute and sends between 10:00 and 21:00 in Dhaka. A hearing gets one message for each date. A refused message is tried 3 times, 10 minutes apart. One with an unknown result is never sent again.
- A long text counts as several SMS against the monthly limit, as the provider charges it. Nothing is sent when the limit is used up, the feature is locked, or the subscription has ended.

### SMS and notes of talks

Needs the feature `COMMUNICATION`. Everyone but the accountant can read and write; only the owner and lawyers can change templates (`template:write`).

| Method and path | Body or query | Result |
|---|---|---|
| `GET /messages` | `clientId`, `caseId`, `page`, `limit` | 200, every SMS to clients, newest first, with `status`. `sentBy` is `null` for a hearing reminder, `hearingDate` is `null` for the others |
| `POST /messages` | `caseId` or `clientId`, `requestId` (a UUID), `text` (2 to 500) | 201 `{ id, status }` |
| `GET /sms-templates` | | 200, by title |
| `POST /sms-templates` | `title`, `text` | 201 `{ id }`; `TOO_MANY_TEMPLATES` after 50 |
| `PUT /sms-templates/:templateId` | Same as `POST` | 204 |
| `POST /sms-templates/:templateId/remove` | | 204 |
| `GET /notes` | `search` (text, client, phone), `clientId`, `caseId`, `page`, `limit` | 200, latest day first |
| `POST /notes` | `caseId` or `clientId`, `kind` (`CALL`, `MEETING`, `OTHER`), `happenedOn` (not in the future), `text` (2 to 5000) | 201 `{ id }` |
| `PUT /notes/:noteId` | `kind`, `happenedOn`, `text` | 204; only the writer, otherwise `NOT_YOUR_NOTE` |
| `POST /notes/:noteId/remove` | | 204; the writer or the owner |

- The API adds the name of the chamber to the end of every SMS.
- **Check `status` after a 201.** `SENT`: the provider took it. `FAILED`: it was refused. `UNKNOWN`: it may have arrived, so sending again can deliver it twice. All three count against the monthly limit.
- Send the same `requestId` again after a lost connection: the first result comes back and nothing is sent twice. The same id with another text or client gives `MESSAGE_ALREADY_SENT`.
- Refused before sending: `CLIENT_HAS_NO_PHONE`, `SMS_NOT_ALLOWED` (the client said no), `QUOTA_REACHED`.
- A template can hold `{নাম}`, `{মামলা}`, `{তারিখ}`, `{name}`, `{case}` and `{date}`. The form fills them in; `POST /messages` refuses any text that still has one.

### Reports

Needs the feature `REPORTS`, and `report:read` (owner, lawyer, accountant).

| Method and path | Filters | Result |
|---|---|---|
| `GET /reports/month` | `month` (`2026-12`; this month when left out) | 200 `{ current, previous }`, two months in the same form: `{ month, work, money }` |
| `GET /reports/open-cases` | | 200 `{ total, categories, courtLevels, responsible }`, as they are now, the largest first |

- `money` is `null` without `fee:read` or the feature `FEES`. `work` is `null` without the feature `CASES`, and `work.hearings` without `HEARINGS`.
- Hearings, payments, fees and closed cases count by their own day. New cases and clients count by the day they were written here, in Dhaka time.
- Cancelled hearings, fees and payments are left out. A payment cancelled later changes the report of the month it was paid in.

### Subscription

| Method and path | Permission | Result |
|---|---|---|
| `GET /subscription` | `subscription:read` (owner, accountant) | 200 `{ status, plan, periodEnd, graceEndsAt, features[{ key, kind, enabled, limit, used, source }] }` |

`status` is `TRIAL`, `ACTIVE`, `GRACE` or `EXPIRED`. `kind` is `SWITCH`, `MONTHLY` (starts again each calendar month in Dhaka) or `CAPACITY`. A `null` limit means no limit. `source` is `PLAN`, `OVERRIDE` or `SWITCHED_OFF`.

### Super Admin

Every path starts with `/admin` and needs the `lfos_admin` cookie (10 hours), except the first two. A firm session is never accepted, and an admin session opens no firm route. Every change is written to a log that the API cannot edit or delete.

| Method and path | Body | Result |
|---|---|---|
| `POST /admin/auth/code` | `phone`, `password` | 202; sends a code if both are right |
| `POST /admin/auth/login` | `phone`, `password`, `code` | 200 and an admin session |
| `GET /admin/auth/me`, `POST /admin/auth/logout` | | 200, 204 |
| `GET /admin/overview` | | 200, counts by status, expected monthly amount, usage, subscriptions ending within 7 days |
| `GET /admin/firms?search&status&page&limit` | | 200, paginated; searches name, owner and phone |
| `GET /admin/firms/:firmId` | | 200, owners, entitlements and overrides |
| `PATCH /admin/firms/:firmId` | `status` (`ACTIVE`, `SUSPENDED`), `reason` | 204; activating a firm that waits to be deleted starts its 14 days again |
| `PUT /admin/firms/:firmId/subscription` | `planId`, `periodEnd` (`YYYY-MM-DD`), `note` | 204 |
| `PUT /admin/firms/:firmId/features/:key` | `enabled`, and optionally `limit`, `expiresOn`, `reason` | 204 |
| `DELETE /admin/firms/:firmId/features/:key` | | 204; the plan applies again |
| `GET /admin/plans`, `POST /admin/plans`, `PUT /admin/plans/:planId` | `name`, `monthlyPricePoisha`, `isActive`, `features[{ key, limit }]` | 200, 201, 204 |
| `GET /admin/features`, `PATCH /admin/features/:key` | `isActive` | 200, 204; switches a feature for every firm |
| `GET /admin/audit?firmId&page&limit` | | 200, newest first, paginated |

## Error codes

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field is missing, wrong or unknown |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 400 | `INVALID_OTP` | The code is wrong, expired, used, or tried too often |
| 400 | `FILE_TYPE_MISMATCH` | The content of the file is not what its name says |
| 400 | `WRONG_PASSWORD`, `WRONG_FIRM_NAME` | The change must be confirmed with these |
| 401 | `UNAUTHENTICATED` | No valid session |
| 401 | `INVALID_CREDENTIALS` | Wrong phone or password |
| 403 | `FORBIDDEN` | The role does not allow it |
| 403 | `NO_ACTIVE_FIRM` | Right password, but no active membership |
| 403 | `ORIGIN_NOT_ALLOWED` | A change was requested from another site |
| 403 | `FEATURE_LOCKED` | The firm does not have this feature |
| 403 | `SUBSCRIPTION_EXPIRED` | A change was requested after the grace period |
| 403 | `EXPORT_PASS_NEEDED` | Give the password again to download |
| 404 | `EXPORT_PART_NOT_FOUND` | The copy has no such part |
| 404 | `PLAN_NOT_FOUND` | No such plan |
| 404 | `ROUTE_NOT_FOUND`, `FIRM_NOT_FOUND`, `MEMBER_NOT_FOUND`, `INVITATION_NOT_FOUND`, `CLIENT_NOT_FOUND`, `CASE_NOT_FOUND`, `HEARING_NOT_FOUND`, `TASK_NOT_FOUND`, `APPOINTMENT_NOT_FOUND`, `DOCUMENT_NOT_FOUND`, `FEE_NOT_FOUND`, `PAYMENT_NOT_FOUND` | Missing, **or belongs to another firm** |
| 404 | `INVITATION_INVALID` | Expired, cancelled or used |
| 409 | `ACCOUNT_EXISTS`, `ALREADY_MEMBER`, `CANNOT_CHANGE_SELF` | Conflict with the current state |
| 409 | `DELETION_PENDING` | The firm already waits to be deleted |
| 409 | `LIMIT_REACHED` | The team is full; pending invitations count |
| 409 | `PLAN_NOT_AVAILABLE`, `PLAN_NAME_TAKEN`, `TRIAL_PLAN_REQUIRED` | Conflict in plan settings |
| 409 | `CLIENT_ARCHIVED`, `CLIENT_HAS_OPEN_CASES` | Restore the client, or close their cases first |
| 409 | `CASE_CLOSED`, `CASE_OPEN` | The case is not in the state the action needs |
| 409 | `TASK_FINISHED` | A finished task cannot be changed until it is opened again |
| 409 | `NEXT_DATE_EXISTS`, `HEARING_RECORDED`, `HEARING_IN_FUTURE`, `RESULT_NOT_RECORDED` | The diary does not allow this step now |
| 409 | `UPLOAD_MISSING` | `finish` was called, but the file did not arrive |
| 409 | `STORAGE_FULL` | The file does not fit in the firm's storage limit |
| 409 | `PAYMENT_TOO_LARGE`, `FEE_BELOW_PAID` | The case or client would have paid more than the fees |
| 409 | `PAYMENT_ALREADY_SAVED` | This `requestId` was used for a payment with other details |
| 409 | `FEE_CANCELLED` | A cancelled fee cannot be changed |
| 413 | `PAYLOAD_TOO_LARGE` | JSON body over 100 KB |
| 429 | `RATE_LIMITED`, `OTP_COOLDOWN` | Too many requests or codes |
| 429 | `QUOTA_REACHED` | This month's limit is used up |
| 500 | `INTERNAL_ERROR` | Unexpected failure; details stay in the server log |

## Rate limits

| What | Limit |
|---|---|
| Everything, per signed-in browser, or per IP when signed out | 600 a minute |
| Everything, per IP | 5000 a minute. Higher, because mobile networks put many people behind one address |
| Requesting codes, per IP | 20 an hour |
| Failed logins | 10 per phone and 50 per IP in 15 minutes |
| Wrong password when confirming a change, per person | 10 in 15 minutes |
| Failed sign-up or reset codes, per IP | 30 in 15 minutes |
| Failed invitation links, per IP | 30 in 15 minutes |
| Sending invitations, per IP | 30 an hour |
| Failed admin logins | 5 per phone and 20 per IP in 15 minutes |
